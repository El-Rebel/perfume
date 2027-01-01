/* اختبار محلي لكود إشعارات السعر: تخزين وهمي + خدمة دفع وهمية تفك التشفير بنفسها */
import fs from "node:fs";

const worker = (await import("../qaroura-alerts.js")).default;

const vapid = JSON.parse(fs.readFileSync("/workspace/qaroura-alerts/vapid.json", "utf8"));
const b64u = (b) => Buffer.from(b).toString("base64url");
const fromB64u = (s) => new Uint8Array(Buffer.from(s, "base64url"));

/* ---------- KV وهمي ---------- */
function fakeKV() {
  const m = new Map();
  return {
    _m: m,
    async get(k) { return m.has(k) ? m.get(k) : null; },
    async put(k, v) { m.set(k, v); },
    async delete(k) { m.delete(k); },
    async list({ prefix = "", cursor } = {}) {
      const keys = [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name }));
      return { keys, list_complete: true };
    }
  };
}

/* ---------- مستخدم وهمي: مفاتيح اشتراك حقيقية ---------- */
const ua = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
const uaPub = new Uint8Array(await crypto.subtle.exportKey("raw", ua.publicKey));
const authSecret = crypto.getRandomValues(new Uint8Array(16));
const ENDPOINT = "https://push.example.test/send/abc123";

/* ---------- خدمة الدفع الوهمية ---------- */
const received = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input.url;
  if (url === ENDPOINT) {
    const body = new Uint8Array(init.body);
    const headers = new Headers(init.headers);
    const plain = await decryptPush(body, headers);
    received.push({ headers, plain, bytes: body.length });
    return new Response(null, { status: 201 });
  }
  return realFetch(input, init);
};

async function hkdf(salt, ikm, info, len) {
  const base = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, base, len * 8);
  return new Uint8Array(bits);
}

async function decryptPush(body, headers) {
  const salt = body.slice(0, 16);
  const idlen = body[20];
  const asPub = body.slice(21, 21 + idlen);
  const cipher = body.slice(21 + idlen);

  const asKey = await crypto.subtle.importKey(
    "jwk",
    { kty: "EC", crv: "P-256", x: b64u(asPub.slice(1, 33)), y: b64u(asPub.slice(33, 65)) },
    { name: "ECDH", namedCurve: "P-256" }, false, []
  );
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: asKey }, ua.privateKey, 256));
  const info = new Uint8Array([...Buffer.from("WebPush: info\x00"), ...uaPub, ...asPub]);
  const ikm = await hkdf(authSecret, shared, info, 32);
  const cek = await hkdf(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\x00"), 16);
  const nonce = await hkdf(salt, ikm, Buffer.from("Content-Encoding: nonce\x00"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]);
  const out = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce, tagLength: 128 }, key, cipher));
  // شيل البادينج وفاصل آخر سجل
  let end = out.length;
  while (end > 0 && out[end - 1] === 0) end--;
  if (out[end - 1] !== 2) throw new Error("bad delimiter");
  const text = Buffer.from(out.slice(0, end - 1)).toString("utf8");

  // تحقّق من توقيع VAPID
  const auth = headers.get("authorization") || "";
  const t = /t=([^,]+), k=(.+)$/.exec(auth);
  if (!t) throw new Error("no vapid header");
  const [h, p, s] = t[1].split(".");
  const pub = fromB64u(t[2]);
  const vkey = await crypto.subtle.importKey(
    "jwk", { kty: "EC", crv: "P-256", x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)) },
    { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]
  );
  const okSig = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, vkey, fromB64u(s), Buffer.from(h + "." + p));
  const claims = JSON.parse(Buffer.from(p, "base64url").toString("utf8"));
  return { text, okSig, claims, encoding: headers.get("content-encoding"), ttl: headers.get("ttl") };
}

/* ---------- تشغيل السيناريوهات ---------- */
const env = { WATCH_KV: fakeKV(), VAPID_PRIVATE: vapid.priv, VAPID_PUBLIC: vapid.pub, VAPID_SUB: "mailto:test@example.com", CRON_KEY: "k" };
const pending = [];
const ctx = { waitUntil(p) { pending.push(p); return p; } };
const flush = async () => { await Promise.all(pending.splice(0)); };
const call = (path, body, method = "POST") =>
  worker.fetch(new Request("https://alerts.test" + path, {
    method,
    headers: { "content-type": "application/json", origin: "https://el-rebel.github.io" },
    body: body ? JSON.stringify(body) : undefined
  }), env, ctx);

const sub = { endpoint: ENDPOINT, keys: { p256dh: b64u(uaPub), auth: b64u(authSecret) } };
let failures = 0;
const check = (label, cond, extra) => {
  console.log((cond ? "PASS  " : "FAIL  ") + label + (extra ? "  " + extra : ""));
  if (!cond) failures++;
};

// 1) صحة الخدمة
let r = await call("/health", null, "GET");
let j = await r.json();
check("health ok", j.ok === true && j.kv === true, JSON.stringify({ devices: j.devices }));

// 2) متابعة عطر
r = await call("/subscribe", { subscription: sub, perfume: { id: "le-male-elixir", name: "Le Male Elixir", price: 1 } });
j = await r.json();
check("subscribe ok", j.ok === true && j.watching === 1, JSON.stringify(j));

// 3) القايمة
r = await call("/list?endpoint=" + encodeURIComponent(ENDPOINT), null, "GET");
j = await r.json();
check("list shows watch", j.ok && j.watches.length === 1 && j.watches[0].id === "le-male-elixir", JSON.stringify(j.watches));

// 4) إشعار تجربة
received.length = 0;
r = await call("/test", { endpoint: ENDPOINT });
j = await r.json();
check("test push accepted", j.ok === true, JSON.stringify(j));
check("test push decrypted", received.length === 1 && received[0].plain.okSig && JSON.parse(received[0].plain.text).title.includes("قارورة"),
  received[0] ? received[0].plain.text + " sig=" + received[0].plain.okSig + " enc=" + received[0].plain.encoding : "none");

// 5) الفحص الدوري: السعر المخزّن 1 والسعر الحقيقي من data.js
received.length = 0;
await worker.scheduled({ cron: "test" }, env, ctx);
await flush();
const sent = received.length;
const body = sent ? JSON.parse(received[0].plain.text) : null;
check("cron sent a price push", sent === 1, JSON.stringify(JSON.parse(await env.WATCH_KV.get("meta:lastrun")||"{}")));
check("push body names the change", body && /Le Male Elixir: (طلع|نزل) من 1 لـ 8,547 ج\.م/.test(body.body || ""), body ? body.body : "");
check("push deep links to the perfume", body && /#p=le-male-elixir$/.test(body.url || ""), body ? body.url : "");
check("baseline updated after send", JSON.parse(await env.WATCH_KV.get([...env.WATCH_KV._m.keys()][0])).watches["le-male-elixir"].price !== 1);

// 6) تشغيل تاني: مفيش تغيير ⇒ مفيش إشعار
received.length = 0;
await worker.scheduled({ cron: "test" }, env, ctx);
await flush();
check("second run sends nothing", received.length === 0);

// 7) إلغاء المتابعة
r = await call("/unsubscribe", { endpoint: ENDPOINT, id: "le-male-elixir" });
j = await r.json();
const devKey = [...env.WATCH_KV._m.keys()].find((k) => k.startsWith("s:"));
const devRec = devKey ? JSON.parse(await env.WATCH_KV.get(devKey)) : null;
check("unsubscribe clears the watch but keeps the device on", j.ok === true && j.watching === 0 && !!devRec && Object.keys(devRec.watches).length === 0 && devRec.on === true, JSON.stringify({ j, keys: [...env.WATCH_KV._m.keys()] }));

// 8) اشتراك غلط
r = await call("/subscribe", { subscription: { endpoint: "http://nope", keys: {} }, perfume: { id: "x" } });
check("bad subscription rejected", r.status === 400);

// 9) endpoint مش متابع
r = await call("/test", { endpoint: "https://push.example.test/unknown" });
check("unknown device test rejected", r.status === 404);


// 10) جهاز بيتفعّل لوحده من غير متابعة عطر
r = await call("/device", { subscription: sub });
j = await r.json();
check("device can be switched on alone", j.ok === true && j.on === true && j.watching === 0, JSON.stringify(j));
r = await call("/list?endpoint=" + encodeURIComponent(ENDPOINT), null, "GET");
j = await r.json();
check("device on with nothing followed still exists on the server", j.ok && j.watches.length === 0 && [...env.WATCH_KV._m.keys()].some((k) => k.startsWith("s:")));

// 11) تسجيل محاولة فاشلة
r = await call("/subscribe-fail", { reason: "no_permission", id: "le-male-elixir", ua: "test-ua" });
check("failed subscribe is recorded", r.status === 200 && /no_permission/.test((await env.WATCH_KV.get("meta:attempts")) || ""));

// 12) إطفاء الجهاز بيشيله خالص
r = await call("/device/off", { endpoint: ENDPOINT });
j = await r.json();
check("device off removes the record", j.ok === true && ![...env.WATCH_KV._m.keys()].some((k) => k.startsWith("s:")));

console.log(failures ? "\n" + failures + " FAILED" : "\nALL PASS");
process.exit(failures ? 1 : 0);
