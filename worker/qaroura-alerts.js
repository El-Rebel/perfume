/**
 * قارورة Qaroura — إشعارات السعر الحقيقية
 * Cloudflare Worker · ملف واحد · من غير imports ومن غير build step.
 *
 * الوظائف:
 *   POST /subscribe    { subscription, perfume:{id,name,price} }  → يخزّن المتابعة
 *   POST /unsubscribe  { endpoint, id }                            → يشيل المتابعة
 *   GET  /list?endpoint=…                                          → إيه اللي متابع على الجهاز ده
 *   POST /test         { endpoint }                                → إشعار تجربة فوري
 *   GET  /health                                                   → حالة الخدمة
 *   scheduled()        cron كل ٦ ساعات: يقرا أسعار data.js ويبعت إشعار لو سعر اتغير
 *
 * التخزين: KV باسم WATCH_KV. المفاتيح:
 *   s:<sha256(endpoint)> → { endpoint, p256dh, auth, watches:{id:{name,price}}, created, last }
 *   meta:lastrun         → آخر تشغيل للـ cron
 *
 * الأسرار: VAPID_PRIVATE (مفتاح خاص base64url)، VAPID_PUBLIC، VAPID_SUB
 */

const CATALOG_URL = "https://el-rebel.github.io/perfume/data.js";
const SITE_URL = "https://el-rebel.github.io/perfume/";
const VERSION = "2027-01-01-1";
const CATALOG_TTL = 1800;
const MAX_WATCHES_PER_DEVICE = 300;
const MAX_DEVICES = 5000;

const ALLOWED_ORIGINS = [
  "https://el-rebel.github.io",
  "http://localhost:8080",
  "http://127.0.0.1:8080"
];

/* ------------------------------------------------------------------ *
 * أدوات صغيرة
 * ------------------------------------------------------------------ */

function corsHeaders(origin) {
  const allow = ALLOWED_ORIGINS.indexOf(origin) !== -1 ? origin : ALLOWED_ORIGINS[0];
  return {
    "access-control-allow-origin": allow,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400",
    "vary": "Origin"
  };
}

function json(obj, status, origin, extra) {
  const headers = Object.assign(
    { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    corsHeaders(origin || ""),
    extra || {}
  );
  return new Response(JSON.stringify(obj), { status: status || 200, headers });
}

function b64uToBytes(s) {
  s = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64u(bytes) {
  let bin = "";
  const arr = new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function concatBytes() {
  let len = 0;
  for (let i = 0; i < arguments.length; i++) len += arguments[i].length;
  const out = new Uint8Array(len);
  let off = 0;
  for (let i = 0; i < arguments.length; i++) {
    out.set(arguments[i], off);
    off += arguments[i].length;
  }
  return out;
}

function utf8(s) {
  return new TextEncoder().encode(s);
}

async function sha256Hex(s) {
  const d = await crypto.subtle.digest("SHA-256", utf8(s));
  return Array.from(new Uint8Array(d)).map(function (b) {
    return b.toString(16).padStart(2, "0");
  }).join("");
}

function deviceKey(endpoint) {
  return sha256Hex(endpoint).then(function (h) {
    return "s:" + h.slice(0, 40);
  });
}

function validEndpoint(url) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && /(\.googleapis\.com|\.mozilla\.com|\.windows\.com|\.apple\.com|\.push\.services|notify\.windows\.com)$/.test(u.hostname) ? true : u.protocol === "https:";
  } catch (e) {
    return false;
  }
}

function cleanPrice(v) {
  const n = Number(v);
  if (!isFinite(n) || n < 0) return 0;
  return Math.round(n);
}

/* ------------------------------------------------------------------ *
 * كتالوج الموقع: الأسعار الحالية من data.js
 * ------------------------------------------------------------------ */

let priceCache = { at: 0, map: null, updated: null, count: 0 };

function extractPerfumes(js) {
  const at = js.indexOf("window.PERFUMES");
  if (at === -1) throw new Error("PERFUMES not found");
  const start = js.indexOf("[", at);
  if (start === -1) throw new Error("array not found");
  let depth = 0, inStr = false, quote = "", esc = false, end = -1;
  for (let i = start; i < js.length; i++) {
    const ch = js[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === quote) inStr = false;
      continue;
    }
    if (ch === '"' || ch === "'") { inStr = true; quote = ch; continue; }
    if (ch === "[") depth++;
    else if (ch === "]") { depth--; if (depth === 0) { end = i + 1; break; } }
  }
  if (end === -1) throw new Error("array not closed");
  return JSON.parse(js.slice(start, end));
}

function brandKeyOf(p) {
  const raw = String((p && (p.brandEn || p.brand)) || "").trim().toLowerCase();
  return raw.replace(/\s+/g, " ");
}

async function getPrices() {
  if (priceCache.map && Date.now() - priceCache.at < CATALOG_TTL * 1000) return priceCache;
  const js = await (await fetch(CATALOG_URL, { cf: { cacheTtl: CATALOG_TTL } })).text();
  const list = extractPerfumes(js);
  const map = {};
  const brands = {};
  for (const p of list) {
    if (!p || !p.id) continue;
    map[p.id] = { price: cleanPrice(p.price), name: String(p.name || p.id), brand: String(p.brandEn || p.brand || "") };
    const bk = brandKeyOf(p);
    if (!bk) continue;
    if (!brands[bk]) brands[bk] = { name: String(p.brand || p.brandEn || bk), ids: [] };
    brands[bk].ids.push(p.id);
  }
  const m = /window\.CATALOG_UPDATED\s*=\s*"([^"]+)"/.exec(js);
  priceCache = { at: Date.now(), map, brands, updated: m ? m[1] : null, count: list.length };
  return priceCache;
}

/* ------------------------------------------------------------------ *
 * Web Push: VAPID + aes128gcm (RFC 8291 / 8292)
 * ------------------------------------------------------------------ */

let vapidKeyCache = null;

async function vapidKey(env) {
  if (vapidKeyCache) return vapidKeyCache;
  const pub = b64uToBytes(env.VAPID_PUBLIC); // 65 بايت: 0x04 || X || Y
  if (pub.length !== 65 || pub[0] !== 4) throw new Error("bad VAPID_PUBLIC");
  const jwk = {
    kty: "EC",
    crv: "P-256",
    d: String(env.VAPID_PRIVATE),
    x: bytesToB64u(pub.slice(1, 33)),
    y: bytesToB64u(pub.slice(33, 65))
  };
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  vapidKeyCache = { key, pub: env.VAPID_PUBLIC };
  return vapidKeyCache;
}

async function vapidHeader(endpoint, env) {
  const { key, pub } = await vapidKey(env);
  const aud = new URL(endpoint).origin;
  const header = bytesToB64u(utf8(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payload = bytesToB64u(utf8(JSON.stringify({
    aud,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: env.VAPID_SUB || "mailto:ahmedragaey889@gmail.com"
  })));
  const signingInput = utf8(header + "." + payload);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, signingInput);
  const jwt = header + "." + payload + "." + bytesToB64u(sig);
  return "vapid t=" + jwt + ", k=" + pub;
}

async function hkdf(salt, ikm, info, len) {
  const base = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, base, len * 8);
  return new Uint8Array(bits);
}

async function encryptPayload(sub, payloadObj) {
  const uaPub = b64uToBytes(sub.p256dh);
  const authSecret = b64uToBytes(sub.auth);
  if (uaPub.length !== 65) throw new Error("bad p256dh");
  if (!authSecret.length) throw new Error("bad auth");

  const uaKey = await crypto.subtle.importKey(
    "jwk",
    { kty: "EC", crv: "P-256", x: bytesToB64u(uaPub.slice(1, 33)), y: bytesToB64u(uaPub.slice(33, 65)) },
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );
  const eph = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  let ephPub;
  try {
    ephPub = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  } catch (e) {
    const j = await crypto.subtle.exportKey("jwk", eph.publicKey);
    ephPub = concatBytes(new Uint8Array([4]), b64uToBytes(j.x), b64uToBytes(j.y));
  }
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, eph.privateKey, 256));

  const ikm = await hkdf(authSecret, shared, concatBytes(utf8("WebPush: info\x00"), uaPub, ephPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, utf8("Content-Encoding: aes128gcm\x00"), 16);
  const nonce = await hkdf(salt, ikm, utf8("Content-Encoding: nonce\x00"), 12);

  const plaintext = utf8(JSON.stringify(payloadObj));
  const record = concatBytes(plaintext, new Uint8Array([2]));

  const aesKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, aesKey, record));

  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096, false);
  const header = concatBytes(salt, rs, new Uint8Array([ephPub.length]), ephPub);
  return concatBytes(header, cipher);
}

async function sendPush(sub, payloadObj, env, ttl) {
  const body = await encryptPayload(sub, payloadObj);
  const auth = await vapidHeader(sub.endpoint, env);
  const res = await fetch(sub.endpoint, {
    method: "POST",
    headers: {
      "authorization": auth,
      "content-encoding": "aes128gcm",
      "content-type": "application/octet-stream",
      "ttl": String(ttl || 86400),
      "urgency": "normal"
    },
    body
  });
  const text = res.status === 201 || res.status === 200 || res.status === 202 ? "" : await res.text().catch(function () { return ""; });
  return { status: res.status, ok: res.status >= 200 && res.status < 300, gone: res.status === 404 || res.status === 410, body: text.slice(0, 300) };
}

/* ------------------------------------------------------------------ *
 * التخزين
 * ------------------------------------------------------------------ */

async function readDevice(env, endpoint) {
  const key = await deviceKey(endpoint);
  const raw = await env.WATCH_KV.get(key);
  if (!raw) return { key, rec: null };
  try {
    return { key, rec: JSON.parse(raw) };
  } catch (e) {
    return { key, rec: null };
  }
}

async function writeDevice(env, key, rec) {
  await env.WATCH_KV.put(key, JSON.stringify(rec));
}

async function countDevices(env) {
  let cursor = undefined, watches = 0;
  const endpoints = new Set();
  for (let page = 0; page < 40; page++) {
    const res = await env.WATCH_KV.list({ prefix: "s:", cursor });
    for (const k of res.keys) {
      try {
        const raw = await env.WATCH_KV.get(k.name);
        if (!raw) continue;
        const rec = JSON.parse(raw);
        if (rec.endpoint) endpoints.add(rec.endpoint);
        else endpoints.add(k.name);
        watches += Object.keys(rec.watches || {}).length;
      } catch (e) { /* skip */ }
    }
    if (res.list_complete) break;
    cursor = res.cursor;
  }
  /* جهاز واحد = endpoint واحد، مهما كان متابع كام عطر */
  return { devices: endpoints.size, watches };
}

/* ------------------------------------------------------------------ *
 * المسارات
 * ------------------------------------------------------------------ */

async function recordAttempt(env, entry) {
  try {
    const raw = await env.WATCH_KV.get("meta:attempts");
    let list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) list = [];
    list.unshift(entry);
    if (list.length > 60) list = list.slice(0, 60);
    await env.WATCH_KV.put("meta:attempts", JSON.stringify(list));
  } catch (e) {
    /* التسجيل مش حرج: لو فشل بنكمّل عادي */
  }
}

async function handleSubscribeFail(req, env, origin) {
  let body = {};
  try { body = await req.json(); } catch (e) { body = {}; }
  await recordAttempt(env, {
    at: Date.now(),
    kind: "fail",
    reason: String((body && body.reason) || "unknown").slice(0, 40),
    id: String((body && body.id) || "").slice(0, 80),
    ua: String((body && body.ua) || "").slice(0, 120)
  });
  return json({ ok: true }, 200, origin);
}

async function handleStats(req, env, origin) {
  const key = req.headers.get("x-cron-key") || "";
  const allowed = (env.CRON_KEY && key === env.CRON_KEY) || (await sessionOk(req, env));
  if (!allowed) return json({ ok: false, error: "forbidden" }, 403, origin);
  let attempts = [];
  try { attempts = JSON.parse((await env.WATCH_KV.get("meta:attempts")) || "[]"); } catch (e) { attempts = []; }
  let lastRun = null;
  try { lastRun = JSON.parse((await env.WATCH_KV.get("meta:lastrun")) || "null"); } catch (e) { lastRun = null; }
  let lastBroadcast = null;
  try { lastBroadcast = JSON.parse((await env.WATCH_KV.get("meta:broadcast")) || "null"); } catch (e) { lastBroadcast = null; }
  const counts = await broadcastStats(env);
  return json({ ok: true, devices: counts.devices, watches: counts.watches, attempts, lastRun, lastBroadcast }, 200, origin);
}

async function handleSubscribe(req, env, origin) {
  let body;
  try { body = await req.json(); } catch (e) { return json({ ok: false, error: "bad_json" }, 400, origin); }
  const sub = body && body.subscription;
  const perfume = body && body.perfume;
  if (!sub || !sub.endpoint || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) {
    return json({ ok: false, error: "bad_subscription" }, 400, origin);
  }
  if (!validEndpoint(sub.endpoint)) return json({ ok: false, error: "bad_endpoint" }, 400, origin);
  if (!perfume || !perfume.id) {
    await recordAttempt(env, { at: Date.now(), kind: "rejected", error: "bad_perfume" });
    return json({ ok: false, error: "bad_perfume" }, 400, origin);
  }

  const { key, rec } = await readDevice(env, sub.endpoint);
  const now = Date.now();
  const device = rec || { endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, watches: {}, created: now, last: now };
  device.p256dh = sub.keys.p256dh;
  device.auth = sub.keys.auth;
  device.on = true;
  device.last = now;
  device.watches = device.watches || {};
  if (!device.watches[perfume.id] && Object.keys(device.watches).length >= MAX_WATCHES_PER_DEVICE) {
    return json({ ok: false, error: "too_many_watches" }, 429, origin);
  }
  device.watches[perfume.id] = {
    name: String(perfume.name || perfume.id).slice(0, 120),
    price: cleanPrice(perfume.price),
    at: now
  };
  await writeDevice(env, key, device);
  const total = Object.keys(device.watches).length;
  await recordAttempt(env, { at: now, kind: "ok", id: perfume.id, n: total });
  return json({ ok: true, id: perfume.id, watching: total }, 200, origin);
}

async function handleDevice(req, env, origin) {
  let body;
  try { body = await req.json(); } catch (e) { return json({ ok: false, error: "bad_json" }, 400, origin); }
  const sub = body && body.subscription;
  if (!sub || !sub.endpoint || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) {
    await recordAttempt(env, { at: Date.now(), kind: "rejected", error: "bad_device" });
    return json({ ok: false, error: "bad_subscription" }, 400, origin);
  }
  if (!validEndpoint(sub.endpoint)) return json({ ok: false, error: "bad_endpoint" }, 400, origin);
  const { key, rec } = await readDevice(env, sub.endpoint);
  const now = Date.now();
  const device = rec || { endpoint: sub.endpoint, watches: {}, created: now };
  device.p256dh = sub.keys.p256dh;
  device.auth = sub.keys.auth;
  device.watches = device.watches || {};
  device.on = true;
  device.last = now;
  await writeDevice(env, key, device);
  await recordAttempt(env, { at: now, kind: "device_on", n: Object.keys(device.watches).length });
  return json({ ok: true, on: true, watching: Object.keys(device.watches).length }, 200, origin);
}

async function handleDeviceOff(req, env, origin) {
  let body;
  try { body = await req.json(); } catch (e) { return json({ ok: false, error: "bad_json" }, 400, origin); }
  const endpoint = body && body.endpoint;
  if (!endpoint) return json({ ok: false, error: "bad_endpoint" }, 400, origin);
  const { key, rec } = await readDevice(env, endpoint);
  if (rec) await env.WATCH_KV.delete(key);
  await recordAttempt(env, { at: Date.now(), kind: "device_off" });
  return json({ ok: true, on: false }, 200, origin);
}

async function handleBrandFollow(req, env, origin) {
  let body;
  try { body = await req.json(); } catch (e) { return json({ ok: false, error: "bad_json" }, 400, origin); }
  const sub = body && body.subscription;
  const brand = body && body.brand;
  if (!sub || !sub.endpoint || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) {
    return json({ ok: false, error: "bad_subscription" }, 400, origin);
  }
  if (!brand || !brand.key) return json({ ok: false, error: "bad_brand" }, 400, origin);

  let currentIds = null;
  try {
    const cat = await getPrices();
    if (cat.brands && cat.brands[brand.key]) currentIds = cat.brands[brand.key].ids.slice();
  } catch (e) {
    currentIds = null;
  }

  const { key, rec } = await readDevice(env, sub.endpoint);
  const now = Date.now();
  const device = rec || { endpoint: sub.endpoint, watches: {}, created: now };
  device.p256dh = sub.keys.p256dh;
  device.auth = sub.keys.auth;
  device.on = true;
  device.last = now;
  device.watches = device.watches || {};
  device.brands = device.brands || {};
  device.brands[String(brand.key).slice(0, 80)] = {
    name: String(brand.name || brand.key).slice(0, 80),
    ids: currentIds,
    at: now
  };
  await writeDevice(env, key, device);
  await recordAttempt(env, { at: now, kind: "brand_on", id: String(brand.key).slice(0, 60) });
  return json({ ok: true, brand: brand.key, brands: Object.keys(device.brands).length }, 200, origin);
}

async function handleBrandOff(req, env, origin) {
  let body;
  try { body = await req.json(); } catch (e) { return json({ ok: false, error: "bad_json" }, 400, origin); }
  const endpoint = body && body.endpoint;
  const key = body && body.key;
  if (!endpoint || !key) return json({ ok: false, error: "bad_request" }, 400, origin);
  const { key: devKey, rec } = await readDevice(env, endpoint);
  if (rec && rec.brands && rec.brands[key]) {
    delete rec.brands[key];
    const empty = !Object.keys(rec.brands).length && !Object.keys(rec.watches || {}).length;
    if (empty && rec.on !== true) await env.WATCH_KV.delete(devKey);
    else await writeDevice(env, devKey, rec);
  }
  await recordAttempt(env, { at: Date.now(), kind: "brand_off", id: String(key).slice(0, 60) });
  return json({ ok: true }, 200, origin);
}

async function handleUnsubscribe(req, env, origin) {
  let body;
  try { body = await req.json(); } catch (e) { return json({ ok: false, error: "bad_json" }, 400, origin); }
  const endpoint = body && body.endpoint;
  const id = body && body.id;
  if (!endpoint) return json({ ok: false, error: "bad_endpoint" }, 400, origin);
  const { key, rec } = await readDevice(env, endpoint);
  if (!rec) return json({ ok: true, watching: 0 }, 200, origin);
  if (id && rec.watches && rec.watches[id]) {
    delete rec.watches[id];
    const noWatches = Object.keys(rec.watches).length === 0;
    const noBrands = !rec.brands || Object.keys(rec.brands).length === 0;
    if (noWatches && noBrands && rec.on !== true) await env.WATCH_KV.delete(key);
    else await writeDevice(env, key, rec);
  }
  return json({ ok: true, watching: rec.watches ? Object.keys(rec.watches).length : 0 }, 200, origin);
}

async function handleList(url, env, origin) {
  const endpoint = url.searchParams.get("endpoint");
  if (!endpoint) return json({ ok: false, error: "bad_endpoint" }, 400, origin);
  const { rec } = await readDevice(env, endpoint);
  const watches = rec && rec.watches ? rec.watches : {};
  const out = Object.keys(watches).map(function (id) {
    return { id, name: watches[id].name, price: watches[id].price };
  });
  const brands = rec && rec.brands ? rec.brands : {};
  const brandOut = Object.keys(brands).map(function (k) {
    return { key: k, name: brands[k].name };
  });
  return json({ ok: true, watches: out, brands: brandOut }, 200, origin);
}

async function handleTest(req, env, origin) {
  let body;
  try { body = await req.json(); } catch (e) { return json({ ok: false, error: "bad_json" }, 400, origin); }
  const endpoint = body && body.endpoint;
  if (!endpoint) return json({ ok: false, error: "bad_endpoint" }, 400, origin);
  const { rec } = await readDevice(env, endpoint);
  const sub = rec || { endpoint, p256dh: body && body.p256dh, auth: body && body.auth };
  if (!sub.p256dh || !sub.auth) return json({ ok: false, error: "unknown_device" }, 404, origin);
  const result = await sendPush(sub, {
    title: "قارورة Qaroura",
    body: "الإشعارات شغالة. أول ما سعر عطر متابع يتغير هتلاقي الخبر هنا.",
    url: SITE_URL,
    tag: "qaroura-test"
  }, env, 3600);
  return json({ ok: result.ok, status: result.status, gone: result.gone, detail: result.body }, result.ok ? 200 : 502, origin);
}

async function handleHealth(env, origin) {
  let counts = { devices: 0, watches: 0 };
  try { counts = await countDevices(env); } catch (e) { /* KV مش مربوط */ }
  let lastrun = null;
  try { lastrun = await env.WATCH_KV.get("meta:lastrun"); } catch (e) { /* skip */ }
  return json({
    ok: true,
    service: "qaroura-alerts",
    version: VERSION,
    kv: typeof env.WATCH_KV !== "undefined",
    devices: counts.devices,
    watches: counts.watches,
    routes: ["/subscribe", "/unsubscribe", "/device", "/device/off", "/list", "/test", "/subscribe-fail", "/stats", "/health", "/broadcast", "/probe"],
    catalogUpdated: priceCache.updated,
    catalogCount: priceCache.count,
    lastRun: lastrun ? JSON.parse(lastrun) : null,
    attemptsLogged: await (async function () {
      try {
        const a = JSON.parse((await env.WATCH_KV.get("meta:attempts")) || "[]");
        return Array.isArray(a) ? a.length : 0;
      } catch (e) {
        return 0;
      }
    })()
  }, 200, origin);
}

/* ------------------------------------------------------------------ *
 * الفحص الدوري: cron
 * ------------------------------------------------------------------ */

function money(n) {
  return Number(n).toLocaleString("en-US");
}

function changeLine(watch, now) {
  const was = cleanPrice(watch.price);
  const name = watch.name || "عطر";
  if (!was) return name + ": السعر بقى " + money(now) + " ج.م";
  if (now < was) return name + ": نزل من " + money(was) + " لـ " + money(now) + " ج.م";
  return name + ": طلع من " + money(was) + " لـ " + money(now) + " ج.م";
}

async function runPriceCheck(env, cron) {
  const started = Date.now();
  const prices = await getPrices();
  const map = prices.map || {};
  const report = { at: new Date(started).toISOString(), cron: cron || "", devices: 0, changed: 0, sent: 0, failed: 0, gone: 0, catalog: prices.count };
  const seen = new Set();

  let cursor = undefined;
  for (let page = 0; page < 40; page++) {
    const res = await env.WATCH_KV.list({ prefix: "s:", cursor });
    for (const k of res.keys) {
      let rec = null;
      try { rec = JSON.parse(await env.WATCH_KV.get(k.name)); } catch (e) { continue; }
      if (!rec || !rec.watches) continue;
      if (rec.endpoint) {
        if (seen.has(rec.endpoint)) continue;
        seen.add(rec.endpoint);
      }
      report.devices++;

      const lines = [];
      const brandLines = [];
      const brandUpdates = {};
      const changedIds = [];
      const newPrices = {};
      const brandMap = (prices && prices.brands) || {};
      for (const id of Object.keys(rec.watches)) {
        const watch = rec.watches[id];
        const live = map[id];
        if (!live || !live.price) continue;
        const was = cleanPrice(watch.price);
        if (was === live.price) continue;
        lines.push(changeLine(watch, live.price));
        changedIds.push(id);
        newPrices[id] = live.price;
      }
      /* براندات متابعة: بنقارن قايمة عطور البراند دلوقتي باللي كانت وقت المتابعة */
      const brands = rec.brands || {};
      for (const bkey of Object.keys(brands)) {
        const bw = brands[bkey];
        const cur = brandMap[bkey] ? brandMap[bkey].ids : null;
        if (!cur) continue;
        if (!bw.ids) {
          bw.ids = cur.slice();
          brandUpdates[bkey] = cur;
          continue;
        }
        const known = new Set(bw.ids);
        const fresh = cur.filter(function (x) {
          return !known.has(x);
        });
        if (fresh.length) {
          const names = fresh.slice(0, 3).map(function (x) {
            return (map[x] && map[x].name) || x;
          });
          brandLines.push(
            "جديد من " + (bw.name || bkey) + ": " + names.join("، ") + (fresh.length > 3 ? " و" + (fresh.length - 3) + " كمان" : "")
          );
          brandUpdates[bkey] = cur;
        }
      }

      if (!lines.length && !brandLines.length) continue;
      report.changed += lines.length + brandLines.length;

      const first = changedIds[0];
      const allLines = lines.concat(brandLines);
      const payload = {
        title:
          allLines.length === 1
            ? lines.length
              ? "سعر اتغير في قارورة"
              : "جديد في قارورة"
            : allLines.length + " حاجات جديدة في قارورة",
        body: allLines.slice(0, 4).join("\n"),
        url: SITE_URL + (first ? "#p=" + encodeURIComponent(first) : ""),
        tag: "qaroura-price-" + (first || "multi"),
        count: allLines.length
      };

      const result = await sendPush(rec, payload, env, 86400);
      if (result.ok) {
        report.sent++;
        for (const id of Object.keys(newPrices)) {
          if (rec.watches[id]) rec.watches[id].price = newPrices[id];
        }
        for (const bkey of Object.keys(brandUpdates)) {
          if (rec.brands && rec.brands[bkey]) rec.brands[bkey].ids = brandUpdates[bkey];
        }
        try { await writeDevice(env, k.name, rec); } catch (e) { /* skip */ }
      } else if (result.gone) {
        report.gone++;
        try { await env.WATCH_KV.delete(k.name); } catch (e) { /* skip */ }
      } else {
        report.failed++;
        console.log("push failed", result.status, result.body);
      }
    }
    if (res.list_complete) break;
    cursor = res.cursor;
  }

  report.ms = Date.now() - started;
  try { await env.WATCH_KV.put("meta:lastrun", JSON.stringify(report)); } catch (e) { /* skip */ }
  return report;
}


/* ------------------------------------------------------------------ *
 * صفحة تشخيص: بتسجّل اشتراك حقيقي وبتورّي أي إشعار بيوصل للخدمة.
 * مفيدة للتأكد إن الإشعارات بتوصل فعلًا من غير ما نفتح الموقع.
 * ------------------------------------------------------------------ */

const PROBE_SW = `
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener("push", function (event) {
  var data = null;
  try { data = event.data ? event.data.json() : null; } catch (e) { try { data = { raw: event.data.text() }; } catch (e2) { data = null; } }
  event.waitUntil(Promise.all([
    self.registration.showNotification((data && data.title) || "probe", { body: (data && data.body) || "", tag: "probe" }),
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      list.forEach(function (c) { c.postMessage({ type: "push", data: data }); });
    })
  ]));
});
`;

const PROBE_HTML = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Qaroura push probe</title>
<style>body{font-family:system-ui,sans-serif;margin:0;padding:18px;background:#fdf8ec;color:#241914}
button{font:inherit;padding:10px 16px;border-radius:999px;border:1px solid #b89448;background:#fff;margin:0 6px 10px 0}
pre{background:#241914;color:#fdf8ec;padding:12px;border-radius:10px;white-space:pre-wrap;font-size:12px;line-height:1.7}</style>
<h2>Qaroura push probe</h2>
<p id="perm"></p>
<div><button id="sub">1) subscribe</button><button id="send">2) send test push</button></div>
<pre id="log">…</pre>
<script>
var log = function (m) { var el = document.getElementById("log"); el.textContent = (el.textContent === "…" ? "" : el.textContent) + m + "\\n"; };
var endpoint = null;
function show() { document.getElementById("perm").textContent = "permission=" + (window.Notification ? Notification.permission : "none") + " | endpoint=" + (endpoint ? endpoint.slice(0, 48) + "…" : "—"); }
navigator.serviceWorker.addEventListener("message", function (e) { if (e.data && e.data.type === "push") log("PUSH RECEIVED: " + JSON.stringify(e.data.data)); });
navigator.serviceWorker.register("/probe-sw.js", { scope: "/" }).then(function (reg) {
  log("sw registered scope=" + reg.scope);
  show();
  return reg.pushManager.getSubscription().then(function (s) { if (s) { endpoint = s.endpoint; show(); } });
});
document.getElementById("sub").addEventListener("click", function () {
  navigator.serviceWorker.ready.then(function (reg) {
    var p = Notification.permission === "granted" ? Promise.resolve("granted") : Notification.requestPermission();
    return p.then(function (res) {
      log("requestPermission → " + res);
      if (res !== "granted") { show(); return; }
      return fetch("/probe-key").then(function (r) { return r.json(); }).then(function (k) {
        var raw = atob(k.publicKey.replace(/-/g, "+").replace(/_/g, "/"));
        var arr = new Uint8Array(raw.length);
        for (var i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
        return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: arr });
      }).then(function (s) {
        endpoint = s.endpoint;
        log("subscribed");
        show();
        window._sub = s.toJSON();
      });
    });
  }).catch(function (err) { log("ERROR " + err); });
});
document.getElementById("send").addEventListener("click", function () {
  if (!window._sub) { log("subscribe first"); return; }
  fetch("/test", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: window._sub.endpoint, p256dh: window._sub.keys.p256dh, auth: window._sub.keys.auth }) })
    .then(function (r) { return r.json(); }).then(function (j) { log("server: " + JSON.stringify(j)); })
    .catch(function (err) { log("ERROR " + err); });
});
</script></html>`;


/* ------------------------------------------------------------------ *
 * إشعار لكل المشتركين: صفحة خاصة بصاحب الموقع بس.
 * الدخول: الموقع بيبعت توكن Firebase بتاعه، السيرفر يتأكد إنه إيميله هو،
 * ويرجّع لينك بيفتح الصفحة مرة واحدة ويحط كوكي على الدومين ده.
 * ------------------------------------------------------------------ */

const BROADCAST_COOKIE = "qb";
const SESSION_DAYS = 180;
const BROADCAST_COOLDOWN_MS = 60 * 1000;
const MAX_TITLE = 80;
const MAX_BODY = 300;

function cookieValue(req, name) {
  const raw = req.headers.get("cookie") || "";
  const parts = raw.split(";");
  for (const part of parts) {
    const i = part.indexOf("=");
    if (i === -1) continue;
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

async function verifyFirebaseToken(idToken, env) {
  const key = env.FIREBASE_KEY;
  if (!key || !idToken) return null;
  const res = await fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + encodeURIComponent(key), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ idToken })
  });
  if (!res.ok) return null;
  const data = await res.json().catch(function () { return null; });
  const user = data && data.users && data.users[0];
  if (!user) return null;
  return { email: String(user.email || "").toLowerCase(), verified: !!user.emailVerified, uid: user.localId };
}

async function handleBroadcastLogin(req, env, origin) {
  let body;
  try { body = await req.json(); } catch (e) { return json({ ok: false, error: "bad_json" }, 400, origin); }
  const admin = String(env.ADMIN_EMAIL || "").toLowerCase();
  if (!admin) return json({ ok: false, error: "not_configured" }, 500, origin);
  const user = await verifyFirebaseToken(body && body.idToken, env);
  if (!user || user.email !== admin) return json({ ok: false, error: "forbidden" }, 403, origin);

  const token = bytesToB64u(crypto.getRandomValues(new Uint8Array(24)));
  await env.WATCH_KV.put("sess:" + token, JSON.stringify({ at: Date.now(), email: user.email }), {
    expirationTtl: SESSION_DAYS * 86400
  });
  return json({ ok: true, url: new URL(req.url).origin + "/broadcast?k=" + token }, 200, origin);
}

async function sessionOk(req, env) {
  const token = cookieValue(req, BROADCAST_COOKIE);
  if (!token) return false;
  const raw = await env.WATCH_KV.get("sess:" + token);
  return !!raw;
}

async function broadcastStats(env) {
  const counts = await countDevices(env);
  const devices = counts.devices;
  let last = null;
  try { last = await env.WATCH_KV.get("meta:broadcast"); } catch (e) { /* skip */ }
  return { devices, watches: counts.watches, last: last ? JSON.parse(last) : null };
}

async function handleBroadcastStats(req, env, origin) {
  if (!(await sessionOk(req, env))) return json({ ok: false, error: "forbidden" }, 403, origin);
  const stats = await broadcastStats(env);
  return json({ ok: true, devices: stats.devices, last: stats.last }, 200, origin);
}

async function handleBroadcastSend(req, env, origin) {
  if (!(await sessionOk(req, env))) return json({ ok: false, error: "forbidden" }, 403, origin);
  let body;
  try { body = await req.json(); } catch (e) { return json({ ok: false, error: "bad_json" }, 400, origin); }
  const title = String((body && body.title) || "").trim().slice(0, MAX_TITLE);
  const text = String((body && body.body) || "").trim().slice(0, MAX_BODY);
  const nonce = String((body && body.nonce) || "").slice(0, 60);
  if (!title || !text) return json({ ok: false, error: "empty" }, 400, origin);
  if (!nonce) return json({ ok: false, error: "no_nonce" }, 400, origin);

  const prevRaw = await env.WATCH_KV.get("meta:broadcast");
  const prev = prevRaw ? JSON.parse(prevRaw) : null;
  if (prev && prev.nonce === nonce) {
    return json({ ok: false, error: "already_sent", sent: prev.sent, at: prev.at }, 409, origin);
  }
  if (prev && Date.now() - prev.at < BROADCAST_COOLDOWN_MS) {
    return json({ ok: false, error: "too_soon", at: prev.at }, 429, origin);
  }

  const started = Date.now();
  const report = { at: started, nonce, title, body: text, devices: 0, sent: 0, failed: 0, gone: 0 };
  const seen = new Set();
  const payload = { title, body: text, url: SITE_URL, tag: "qaroura-broadcast-" + started };

  let cursor = undefined;
  for (let page = 0; page < 40; page++) {
    const res = await env.WATCH_KV.list({ prefix: "s:", cursor });
    for (const k of res.keys) {
      let rec = null;
      try { rec = JSON.parse(await env.WATCH_KV.get(k.name)); } catch (e) { continue; }
      if (!rec || !rec.endpoint) continue;
      if (seen.has(rec.endpoint)) continue;
      seen.add(rec.endpoint);
      report.devices++;
      const out = await sendPush(rec, payload, env, 86400);
      if (out.ok) report.sent++;
      else if (out.gone) {
        report.gone++;
        try { await env.WATCH_KV.delete(k.name); } catch (e) { /* skip */ }
      } else {
        report.failed++;
      }
    }
    if (res.list_complete) break;
    cursor = res.cursor;
  }

  if (report.devices === 0) {
    return json({ ok: false, error: "no_devices", devices: 0 }, 400, origin);
  }
  report.ms = Date.now() - started;
  await env.WATCH_KV.put("meta:broadcast", JSON.stringify(report));
  return json({ ok: true, sent: report.sent, failed: report.failed, gone: report.gone, devices: report.devices, ms: report.ms }, 200, origin);
}

const BROADCAST_HTML = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>إشعارات المشتركين — قارورة</title>
<style>
*{box-sizing:border-box}
body{margin:0;padding:20px 16px 40px;background:#fdf8ec;color:#241914;font-family:"IBM Plex Sans Arabic",system-ui,-apple-system,sans-serif;line-height:1.8}
h1{font-size:19px;margin:0 0 4px;font-weight:700}
.sub{font-size:12.5px;color:#8a7a6b;margin-bottom:18px}
.card{background:#fff;border:1px solid #e6ddcf;border-radius:16px;padding:16px;max-width:520px;margin:0 auto}
label{display:block;font-size:12.5px;color:#6b5b4d;margin:14px 0 6px;font-weight:600}
input,textarea{width:100%;font:inherit;font-size:14px;padding:11px 13px;border:1px solid #d8cdbb;border-radius:12px;background:#fdfbf6;color:#241914}
textarea{min-height:96px;resize:vertical}
button{font:inherit;font-weight:700;font-size:14px;width:100%;margin-top:18px;padding:13px;border-radius:999px;border:0;background:#241914;color:#fdf8ec;cursor:pointer}
button:disabled{opacity:.55;cursor:default}
.count{font-size:13px;background:#f6efdf;border:1px solid #e8dcc4;border-radius:12px;padding:10px 12px;color:#5b4a3a}
.count b{color:#241914}
.note{font-size:12px;color:#8a7a6b;margin-top:14px}
.out{margin-top:14px;font-size:13.5px;padding:12px;border-radius:12px;display:none}
.out.ok{display:block;background:#eaf5ea;border:1px solid #cbe3cb;color:#245c24}
.out.bad{display:block;background:#fdecec;border:1px solid #f0c9c9;color:#8a2020}
</style>
<h1>إشعارات المشتركين</h1>
<div class="sub">بصفتك صاحب الموقع — بيوصل لكل جهاز مسجّل إشعارات الأسعار.</div>
<div class="card">
  <div class="count" id="count">بنعدّ المشتركين…</div>
  <label for="t">العنوان</label>
  <input id="t" maxlength="80" placeholder="مثال: عروض الشتاء وصلت">
  <label for="b">النص</label>
  <textarea id="b" maxlength="300" placeholder="اكتب اللي عايز تقوله في سطرين"></textarea>
  <button id="send">ابعت للكل</button>
  <div class="out" id="out"></div>
  <div class="note">الإشعار بيتبعت مرة واحدة لكل جهاز. لو دُست تاني بسرعة، السيرفر بيرفض التكرار.</div>
</div>
<script>
var nonce = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2));
var out = document.getElementById("out");
var btn = document.getElementById("send");
function show(kind, text) { out.className = "out " + kind; out.textContent = text; }
function loadCount() {
  fetch("/broadcast/stats", { credentials: "same-origin" })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      if (!j.ok) { document.getElementById("count").textContent = "الصفحة دي محتاجة تسجيل دخول من الموقع."; return; }
      var t = "هيوصل لـ " + j.devices + " جهاز";
      if (j.last) {
        var d = new Date(j.last.at);
        t += " · آخر إشعار: " + d.toLocaleString("ar-EG", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
      }
      document.getElementById("count").textContent = t;
    })
    .catch(function () { document.getElementById("count").textContent = "مش قادر أجيب العدد دلوقتي."; });
}
loadCount();
btn.addEventListener("click", function () {
  var title = document.getElementById("t").value.trim();
  var body = document.getElementById("b").value.trim();
  if (!title || !body) { show("bad", "اكتب العنوان والنص الأول."); return; }
  btn.disabled = true;
  btn.textContent = "بيبعت…";
  fetch("/broadcast/send", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title: title, body: body, nonce: nonce })
  })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      if (j.ok) {
        show("ok", "اتبعت لـ " + j.sent + " من " + j.devices + " جهاز" + (j.gone ? " (شيلنا " + j.gone + " جهاز مش شغال)" : "") + ".");
        document.getElementById("b").value = "";
        nonce = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2));
        btn.textContent = "ابعت للكل";
        loadCount();
        return;
      }
      if (j.error === "already_sent") show("ok", "الإشعار ده اتبعت خلاص قبل كده.");
      else if (j.error === "too_soon") show("bad", "استنى شوية قبل ما تبعت تاني.");
      else if (j.error === "no_devices") show("bad", "مفيش أجهزة مسجّلة لسه.");
      else if (j.error === "forbidden") show("bad", "الصفحة دي محتاجة تسجيل دخول من الموقع.");
      else show("bad", "مش اتبعت. جرّب تاني.");
      btn.disabled = false;
      btn.textContent = "ابعت للكل";
    })
    .catch(function () { show("bad", "مشكلة في النت، جرّب تاني."); btn.disabled = false; btn.textContent = "ابعت للكل"; });
});
</script></html>`;

const LOCKED_HTML = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>قارورة</title>
<body style="margin:0;padding:40px 20px;background:#fdf8ec;color:#241914;font-family:system-ui,sans-serif;text-align:center;line-height:1.9">
<div style="font-size:20px;font-weight:700">الصفحة دي خاصة</div>
<div style="font-size:13.5px;color:#8a7a6b;margin-top:8px">افتحها من زر «إشعارات» في الموقع بعد ما تسجّل دخول.</div>
</body></html>`;

async function handleBroadcastPage(req, env, url) {
  const key = url.searchParams.get("k");
  if (key) {
    const raw = await env.WATCH_KV.get("sess:" + key);
    if (raw) {
      return new Response(null, {
        status: 302,
        headers: {
          location: "/broadcast",
          "set-cookie": BROADCAST_COOKIE + "=" + key + "; Path=/; Max-Age=" + SESSION_DAYS * 86400 + "; HttpOnly; Secure; SameSite=Lax"
        }
      });
    }
  }
  if (!(await sessionOk(req, env))) {
    return new Response(LOCKED_HTML, { status: 401, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  }
  return new Response(BROADCAST_HTML, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

/* ------------------------------------------------------------------ *
 * الدخول
 * ------------------------------------------------------------------ */

async function handleRequest(req, env) {
  const url = new URL(req.url);
  const origin = req.headers.get("origin") || "";

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }

  if (url.pathname === "/health" && req.method === "GET") return handleHealth(env, origin);

  if (url.pathname === "/broadcast/login" && req.method === "POST") return handleBroadcastLogin(req, env, origin);
  if (url.pathname === "/broadcast/stats" && req.method === "GET") return handleBroadcastStats(req, env, origin);
  if (url.pathname === "/broadcast/send" && req.method === "POST") return handleBroadcastSend(req, env, origin);
  if (url.pathname === "/broadcast" && req.method === "GET") return handleBroadcastPage(req, env, url);

  if (url.pathname === "/probe" && req.method === "GET") {
    return new Response(PROBE_HTML, { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  }
  if (url.pathname === "/probe-sw.js" && req.method === "GET") {
    return new Response(PROBE_SW, { status: 200, headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-store" } });
  }
  if (url.pathname === "/probe-key" && req.method === "GET") {
    return json({ publicKey: env.VAPID_PUBLIC }, 200, origin);
  }
  if (url.pathname === "/list" && req.method === "GET") return handleList(url, env, origin);
  if (url.pathname === "/subscribe" && req.method === "POST") return handleSubscribe(req, env, origin);
  if (url.pathname === "/subscribe-fail" && req.method === "POST") return handleSubscribeFail(req, env, origin);
  if (url.pathname === "/stats" && req.method === "GET") return handleStats(req, env, origin);
  if (url.pathname === "/unsubscribe" && req.method === "POST") return handleUnsubscribe(req, env, origin);
  if (url.pathname === "/device" && req.method === "POST") return handleDevice(req, env, origin);
  if (url.pathname === "/brand" && req.method === "POST") return handleBrandFollow(req, env, origin);
  if (url.pathname === "/brand/off" && req.method === "POST") return handleBrandOff(req, env, origin);
  if (url.pathname === "/device/off" && req.method === "POST") return handleDeviceOff(req, env, origin);
  if (url.pathname === "/test" && req.method === "POST") return handleTest(req, env, origin);

  if (url.pathname === "/run" && req.method === "POST") {
    // تشغيل الفحص يدوي بمفتاح CRON_KEY (للاختبار بس)
    if (!env.CRON_KEY || req.headers.get("x-cron-key") !== env.CRON_KEY) {
      return json({ ok: false, error: "forbidden" }, 403, origin);
    }
    const report = await runPriceCheck(env, "manual");
    return json({ ok: true, report }, 200, origin);
  }

  if (url.pathname === "/" && req.method === "GET") {
    return json({ ok: true, service: "qaroura-alerts", version: VERSION, routes: ["/subscribe", "/unsubscribe", "/list", "/test", "/health"] }, 200, origin);
  }

  return json({ ok: false, error: "not_found" }, 404, origin);
}

export default {
  async fetch(request, env) {
    try {
      return await handleRequest(request, env);
    } catch (err) {
      return json({ ok: false, error: String(err && err.message || err) }, 500, request.headers.get("origin") || "");
    }
  },
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runPriceCheck(env, controller && controller.cron));
  }
};
