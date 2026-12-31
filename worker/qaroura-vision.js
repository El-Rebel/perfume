/**
 * قارورة Qaroura — قراءة صورة عطر على السيرفر
 * Cloudflare Worker · single file · no imports · no build step.
 *
 * Paste this whole file into the Cloudflare dashboard Worker editor
 * (Workers & Pages → your Worker → Edit code), then add the Workers AI
 * binding named AI. Setup steps: ../WORKER-SETUP.md
 *
 * What it does
 *   POST /match   { image: "data:image/jpeg;base64,..." }
 *     → vision model reads the label text off the bottle
 *     → text is matched against the site's own catalogue (fetched from data.js)
 *     → { ok, text, matches: [{ id, name, brand, score }] }
 *   GET  /health  → { ok, model, catalog, catalogUpdated }
 *   GET  /        → tiny page that says whether it is set up
 *
 * Nothing is stored: the photo is passed to the model and dropped.
 * The model (moondream 3.1) is listed by Cloudflare as zero data retention.
 */

const VERSION = "1.3.0";
const MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";
const CATALOG_URL = "https://el-rebel.github.io/perfume/data.js";
const CATALOG_TTL_SECONDS = 1800;

const ALLOWED_ORIGINS = [
  "https://el-rebel.github.io",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
  "http://localhost:8080",
  "http://127.0.0.1:8080",
  "http://localhost:3000"
];

const RATE = {
  windowMs: 5 * 60 * 1000, // 5 minutes
  perWindow: 10,           // photo reads per visitor per window
  perDay: 40,              // photo reads per visitor per day
  globalPerDay: 400,       // whole-site guard, keeps the free AI tier safe
  maxImageBytes: 1400000   // ~1.4 MB of JPEG before base64
};

const PROMPT =
  "Read the text printed on this perfume bottle or its box. " +
  "Output only the words you can actually see, one line per line, exactly as printed. " +
  "Do not guess, do not translate, do not describe the photo, do not add anything.";

/* صورة اختبار صغيرة (420x140) مكتوب عليها «LE MALE ELIXIR» — بتستخدمها /debug */
const DEBUG_IMAGE_B64 =
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAkGBwgHBgkIBwgKCgkLDRYPDQwMDRsUFRAWIB0iIiAdHx8kKDQsJCYxJx8fLT0tMTU3Ojo6Iys/RD84QzQ5Ojf/wAALCACMAaQBAREA/8QAGwABAAMBAQEBAAAAAAAAAAAAAAUGBwQDAgH/xABNEAABBAECAwQCCwoLCQAAAAABAAIDBAUGERIhMQcTFEEiUQgVFzI2YXF0gbHTFiM3QlWElLPCwyYzOFJWV2J1kZKhJCVDcoKistHh/9oACAEBAAA/ANxRERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERFnB1PmfdqGnfGf7p8L3nh+6Z77u+Lfi24uvxrR1Ru2HP5PTekPH4W14a14qOPvO7a/0SHbjZwI8goDH4vtav0K1yLV+MayxEyVrXVWbgOAI3+8/GrNo3Ga6pZSWTVmfpZCiYC1kUELWOEnE3Z24jby2Dh181clRu2HP5PTekPH4W14a14qOPvO7a/0SHbjZwI8guTsf1Zk9QU8lR1FMJcrRmBc7gaziiePROzQB1B57dCFMdp+pZdLaPtXqjwy9I5sFQ8Id98d57HkdgHH6FW+xfU2os/b1DV1Nc8RLj3wxtb3MbOBxMgcPQaN/ejr6louWyEGJxdvI2jtBVhdK/5Gjfb5VjfZp2jakv6tp1dT2OKhlopDSBhYxrXBxA2LQCRuxzefnstvWcaL1Pmcn2manw9653uPpcXh4e6Y3g2eB1A3PI+ZK0dZr20amzmnYMMNP3hUktzvjkcYmPB5N29807dfJePtD2uf0xxX6Kz7FWjRNDV1Hxv3YZmrkuPg8N4eJrO724uLfZjd992+vorQs17aNTZzTsGGGn7wqSW53xyOMTHg8m7e+aduvkvH2h7XP6Y4r9FZ9irRomhq6j437sMzVyXHweG8PE1nd7cXFvsxu++7fX0UBovU+ZyfaZqfD3rne4+lxeHh7pjeDZ4HUDc8j5krR1nHbFqfM6bGC9pbnhvFWnRzfemP4mjh5ekDt1PRXHVNfLWcFaZp674PJhvFBIWMeHOH4pDgRsem/kq92Wayk1Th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jmPM0bmCV7mgjcnhI5789gFJDFwDB+0/HJ4fwvheLccfBw8O++22+3xLg0dpajpDEHF4yWzLAZXS8VhzXO3O2/QAbcvUuvUeEpajwtnE5JrjWsN2cWEBzSDuHNJB2IIB6L50zhIdOYWviatmzYgrgiN9lzXPDSd9twByG/LkpREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREREReNwltSdzSQRG4gjy5LHNI3sVd0/j5stntaOvyxjvjDNdcwu3PQtBG3yFXvXMlu9Pi9NYu7Yp2chI6SazXeWyQwRDdxBHMbuLG/SVF387dtdkWRumeWvlqdaSvZfE8tfHPGeBxBHMEkb/IVOaptWIOzrJWoJ5Y7LMW97ZmPIe13d78QI5g7+al8BI+XA42SV7nyPqROc9x3LiWDck+tUvG4yXP6u1U23mc1DHTtRRwR1chJExgMTSdmg7dfiXZg7+SxufzGmMjflvNgpNu0bcoAl7sktLXkAAkOHI9VTdI3sVd0/j5stntaOvyxjvjDNdcwu3PQtBG3yFbSOQ2WJsytH2pz9u/rPJ1c1Bettq1mZN5PovPdtEJJBBOw226epW3K3MxmMNpnBmzYx2XysLZ701cmOSCONgc88ubSXljfpIX1NnLlvsnydx80kGVp054LL43lr47EQLXEEcwdxxfSFXq2Tgrz6adpjVOQymTs2YGXKL77rbDE4ffXOBJ4OH18tlMdot1sOrsBWuZHMVaEtay6VuMkma97hwcO4j5nbc+S8ctajp6Rgs4LKZ1zZMxWjdJfmnEuxe0OaO82dwkHp0PNWDtQt2aOkZZ6ViavMLVZokheWO2MzARuPWCQq5qfL5LF9pQuMvWRiqNWs65V713dd3LI+N0hbvtu0ljt/UCmrsvkp9d4ltC9Zgx1HKVaM8cMrmssSyh0jw4A7ODWtjGx/nFaeqDkKlvFdpGnSzNZWeHJSXXS1ZrH3lobHxNa1gAGw35b7nkOasubwLsxYje/MZSnDGzbuaNjuQ47++c4DiPyb7KpYe5mLektYV6V65kWVDYgxN4HeeUiPoHN2Li1/IOHUry0lYr0czja+Yfq6nkJoy2JuWuPkrWJOD0gBxuG/UgHby81o1ubw9Wafh4u7jc/h3232G+yosXaLaGDpaguabngwk/AJbIste+IuPDuI+HdzeI7b8ieuymKOp7xz1PF5jBvxwvskfTlNlspeWDic17QPQdw8+pHI814aL+EOsf7zZ+ojVuREREREREREREREREXlaY6SrMxg3c5jgB6zsqDo+zqnT+mcfiZtGW5pKsXA6RmQrAO5k8t3/Guv7lLGe1RlMvnfHUmMbHVx7at0xOMIHE9xMbujnnof5o5LmZoqzA7UmCrGc4bMUxJHann710Vrm1wPEeJ24DHb/FtuvzIR6xyumHaalwENaWeAVZskbrHQhm3C57WD0ySN9gQOvVXylWZTpwVYySyGNsbSeuzRsPqVIps1Fg9Uajs1tNTZCtkbEUsMzLkEY2bGGncOduOfxLuwWDysmUy2oc6yCK/drNrV6kEnG2vC3c8JeQOJxcdz5KL0fZ1Tp/TOPxM2jLc0lWLgdIzIVgHcyeW7/jWhNJLQXN4SRzHqVW0Hg58VTyHtlTjisS5OzPG48LiY3P3adxvtuPLquJ2k5s7qrK5bNm9UjYGVcd4W66JzoWjic4mN3Rzz0PP0RyUdc0jk8dV1XicPBPax+Vx5lgfPaDnC2QWOaS9254hwniPLl1UpmtM2TpzG2sNVih1Di2RSQFvC0yOaAHxOd0LXDccztvsV13cbkLettPZcVHMrV6dhtjikZvE94Zs0gHn0PMbjkurXGEsZ/T0tSjJHHcjljsV3Se87yNwcA7byO230qCzMGpdWwVcVewDcVU8TFNcsSXY5eJrHB3DGG8ySQOZ22XdZ05NkNYZqW7X3xV/Dx0+84m+k7ifxDbfcbBwO+y4LWjLGPxmnaWNdLefVz0d+7Zmc1r3jZ/E87kb7btGw57AK+rP9R/dJY1lhsjT0rYnq4l9kcYu129+JGcILQX7jpvzXRrh2qMjDRo4zDWTQsRh+SNe3DHMB5wtc5wA+Nw35dFKYizk6+Cliq6VOPfUY1lSjJbi4ZR5gOYXBv0+airdXUWqcthvbHCtw+Pxt1t175bbJpJXsBDWtDNwB6XMk/8A245CN81CzFGN3vic1o36kg7Kk3NO5WTslpYJlTfJRQ1Gvg7xnIsljc70t+HkGk9fJTeexly3qvS96vDx1qMtl1h/EBwB8Lmt5E7nckDluv3TGMuUczqSxah7uK7ebLXdxA8bBExu/I8uYPVWJERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERERF//2Q==";

/* ------------------------------------------------------------------ *
 * نص: تطبيع عربي/لاتيني
 * ------------------------------------------------------------------ */

const AR_MAP = {
  "أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ٲ": "ا", "ٳ": "ا",
  "ى": "ي", "ئ": "ي", "ؤ": "و", "ة": "ه", "ہ": "ه",
  "ک": "ك", "گ": "ك", "ژ": "ز", "ڤ": "ف", "پ": "ب", "چ": "ج", "ڨ": "ق"
};

function normalize(value) {
  let t = String(value == null ? "" : value);
  t = t.replace(/[\u064B-\u0652\u0670\u0640]/g, "");        // تشكيل + تطويل
  t = t.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)); // ٠-٩
  t = t.replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0)); // ۰-۹
  t = t.toLowerCase();
  if (t.normalize) t = t.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  let out = "";
  for (const ch of t) out += AR_MAP[ch] || ch;
  return out.replace(/[^a-z0-9\u0600-\u06ff]+/g, " ").replace(/\s+/g, " ").trim();
}

// كلمات مش بتفرق بين عطر وعطر
const STOP = new Set([
  "eau", "de", "du", "des", "la", "le", "les", "pour", "spray", "vaporisateur",
  "for", "the", "and", "by", "ml", "oz", "of", "with", "edp", "edt", "edc",
  "parfums", "perfume", "perfumes", "fragrance", "scent", "natural",
  "عطر", "برفان", "بارفان", "من", "او"
]);

const CONC_PHRASES = [
  { key: "edp", re: /\b(eau de parfum|edp|e d p)\b/g },
  { key: "edt", re: /\b(eau de toilette|edt|e d t)\b/g },
  { key: "edc", re: /\b(eau de cologne|edc)\b/g },
  { key: "extrait", re: /\b(extrait de parfum|extrait)\b/g },
  { key: "elixir", re: /\belixir\b/g },
  { key: "parfum", re: /\b(pure parfum|parfum concentre)\b/g },
  { key: "cologne", re: /\bcologne\b/g }
];

// كلمات التركيز بتتشال من النص قبل مطابقة الأسماء، عشان "Eau de Parfum"
// ما تتقراش كأنها جزء من اسم زي "Le Male Le Parfum".
const CONC_STRIP = /\b(eau de parfum|eau de toilette|eau de cologne|extrait de parfum|e d p|e d t|edp|edt|edc)\b/g;

function tokens(value) {
  return normalize(value)
    .split(" ")
    .filter((t) => t.length > 1 && !STOP.has(t));
}

function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 2) return 3;
  let prev = new Array(n + 1), cur = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    const t = prev; prev = cur; cur = t;
  }
  return prev[n];
}

function closeEnough(a, b) {
  if (a === b) return true;
  const allow = a.length >= 8 || b.length >= 8 ? 2 : a.length >= 5 && b.length >= 5 ? 1 : 0;
  if (!allow) return false;
  return lev(a, b) <= allow;
}

function concSet(textNorm) {
  const found = new Set();
  for (const c of CONC_PHRASES) {
    c.re.lastIndex = 0;
    if (c.re.test(textNorm)) found.add(c.key);
  }
  return found;
}

function entryConc(perfume) {
  const raw = normalize(perfume.concentration || "");
  if (!raw) return "";
  if (/edp|eau de parfum/.test(raw)) return "edp";
  if (/edt|eau de toilette/.test(raw)) return "edt";
  if (/extrait/.test(raw)) return "extrait";
  if (/elixir/.test(raw)) return "elixir";
  if (/cologne/.test(raw)) return "cologne";
  if (/parfum/.test(raw)) return "parfum";
  return raw;
}

/* ------------------------------------------------------------------ *
 * الكتالوج: بناء فهرس من PERFUMES
 * ------------------------------------------------------------------ */

function buildIndex(perfumes, updated) {
  const items = [];
  for (const p of perfumes || []) {
    if (!p || !p.id || !p.name) continue;
    const nameNorm = normalize(p.name);
    if (!nameNorm) continue;
    const nameToks = tokens(p.name);
    const brandToks = [];
    for (const bt of tokens(p.brandEn || "").concat(tokens(p.brand || ""))) {
      if (brandToks.indexOf(bt) === -1) brandToks.push(bt);
    }
    items.push({
      id: String(p.id),
      name: p.name,
      brand: p.brand || "",
      brandEn: p.brandEn || "",
      nameNorm,
      nameCompact: nameNorm.replace(/ /g, ""),
      nameToks,
      brandToks,
      conc: entryConc(p),
      year: p.year || null,
      hasLongerSibling: false
    });
  }
  // «Le Male» عنده أخ أطول «Le Male Elixir»: لو الليبل مكتوب عليه الأقصر بس،
  // منفتحش صفحة على طول — نعرض الاختيارات.
  for (const a of items) {
    for (const b of items) {
      if (a === b) continue;
      if (b.nameNorm.indexOf(a.nameNorm + " ") === 0) { a.hasLongerSibling = true; break; }
    }
  }
  return { items, updated: updated || null, builtAt: Date.now() };
}

function tokenHit(tk, ctx) {
  if (ctx.set.has(tk)) return true;
  if (ctx.compact.length > 3 && tk.length >= 5 && ctx.compact.indexOf(tk) !== -1) return true;
  for (const t of ctx.list) {
    if (closeEnough(tk, t)) return true;
  }
  return false;
}

// كلمات التركيز: لو الليبل مكتوب عليه كلمة من دول بس، مش دليل على عطر معين.
const CONC_WORDS = new Set(["parfum", "elixir", "extrait", "cologne", "intense", "intensee", "absolu", "absolue", "concentre", "toilette"]);

function phraseIn(nameNorm, ctx) {
  const t = ctx.textNorm;
  if (t === nameNorm) return true;
  if (t.startsWith(nameNorm + " ")) return true;
  if (t.endsWith(" " + nameNorm)) return true;
  return t.indexOf(" " + nameNorm + " ") !== -1;
}

function scoreItem(it, ctx) {
  // 1) الاسم كله موجود في النص كلمة كلمة؟ (أقوى إشارة)
  //    لازم حدود كلمة: «lion» جوه «million» مش مطابقة.
  let phrase = false;
  if (it.nameNorm.length > 2) {
    if (phraseIn(it.nameNorm, ctx)) phrase = true;
    else if (it.nameCompact.length >= 6 && ctx.textCompact.indexOf(it.nameCompact) !== -1) phrase = true;
  }

  // 2) كلمة كلمة
  let matchedW = 0, unmatchedW = 0, realMatched = 0;
  for (const tk of it.nameToks) {
    const w = tk.length >= 6 ? 1.5 : 1;
    if (tokenHit(tk, ctx)) {
      matchedW += w;
      if (!CONC_WORDS.has(tk) && !/^\d+$/.test(tk)) realMatched++;
    } else unmatchedW += w;
  }
  const totalW = matchedW + unmatchedW;
  let nameScore = totalW ? Math.max(0, Math.min(1, (matchedW - 0.55 * unmatchedW) / totalW)) : 0;
  // نص مفيهوش غير «PARFUM» أو «100 ML» مش دليل على عطر
  if (!realMatched) nameScore = 0;

  // 3) البراند
  let brandW = 0, brandTotal = 0;
  for (const bt of it.brandToks) {
    const w = bt.length >= 6 ? 1.5 : 1;
    brandTotal += w;
    if (tokenHit(bt, ctx)) brandW += w;
  }
  const brandScore = brandTotal ? brandW / brandTotal : 0;

  // 4) التركيز (EDP / Elixir / Extrait …)
  let concScore = null;
  if (ctx.conc.size) {
    if (it.conc) concScore = ctx.conc.has(it.conc) ? 1 : 0;
    else concScore = 0.5;
  }

  let raw;
  if (phrase) {
    // الاسم كله متقرا: البراند بيفرق، والاسم الأطول بياخد أفضلية بسيطة
    // (لو الليبل مكتوب عليه «Le Male Le Parfum» مش هنرجّع «Le Male»).
    raw = 0.80 + 0.18 * brandScore + Math.min(0.03, it.nameToks.length * 0.01);
  } else {
    if (concScore == null) raw = (0.62 * nameScore + 0.24 * brandScore) / 0.86;
    else raw = 0.62 * nameScore + 0.24 * brandScore + 0.14 * concScore;
  }

  return { item: it, raw: Math.max(0, Math.min(1, raw)), phrase, nameScore, brandScore, concScore, realMatched };
}

function matchText(text, index, opts) {
  const options = opts || {};
  const limit = options.limit || 5;
  const floor = options.floor == null ? 0.35 : options.floor;

  let textNorm = normalize(text);
  if (!textNorm) return [];
  const stripped = textNorm.replace(CONC_STRIP, " ").replace(/\s+/g, " ").trim();
  const ctx = {
    textNorm,
    textCompact: textNorm.replace(/ /g, ""),
    compact: textNorm.replace(/ /g, ""),
    list: Array.from(new Set(stripped.split(" ").filter((t) => t.length > 1))),
    set: new Set(stripped.split(" ").filter((t) => t.length > 1)),
    conc: concSet(textNorm)
  };

  const scored = [];
  for (const it of index.items) {
    const s = scoreItem(it, ctx);
    if (s.raw > floor) scored.push(s);
  }
  scored.sort((a, b) => b.raw - a.raw || b.item.nameToks.length - a.item.nameToks.length);

  const out = [];
  const top = scored[0];
  for (let i = 0; i < scored.length && out.length < limit; i++) {
    const s = scored[i];
    let score = s.raw;
    if (i === 0 && scored[1]) {
      const second = scored[1];
      const gap = s.raw - second.raw;
      const secondIsPrefix = s.item.nameNorm.indexOf(second.item.nameNorm + " ") === 0;
      // اسمين قريبين جداً من بعض ومفيش فرق واضح → منفتحش صفحة غلط، نعرض اختيارات
      if (gap < 0.05 && !secondIsPrefix) score = Math.min(score, 0.78);
    }
    // عطر اسمه جزء من اسم عطر تاني، والنص اللي اتقرا قصير (يعني الليبل
    // ممكن يكون فيه كلمة ناقصة) → نعرض اختيارات بدل ما نفتح صفحة غلط.
    // لو النص طويل ومقروء كويس، منقصرش الثقة.
    if (i === 0 && s.item.hasLongerSibling && s.phrase && ctx.list.length <= 4) {
      score = Math.min(score, 0.79);
    }
    out.push({
      id: s.item.id,
      name: s.item.name,
      brand: s.item.brand,
      brandEn: s.item.brandEn,
      score: Math.round(score * 1000) / 1000
    });
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * الكتالوج من الموقع (مع كاش)
 * ------------------------------------------------------------------ */

let indexCache = null;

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

async function getIndex(env) {
  if (indexCache && Date.now() - indexCache.builtAt < CATALOG_TTL_SECONDS * 1000) return indexCache;
  const cacheKey = new Request(CATALOG_URL, { method: "GET" });
  let js = null;
  try {
    const cache = typeof caches !== "undefined" ? caches.default : null;
    let res = cache ? await cache.match(cacheKey) : null;
    if (!res) {
      const fresh = await fetch(CATALOG_URL, { cf: { cacheTtl: CATALOG_TTL_SECONDS } });
      if (!fresh.ok) throw new Error("catalog " + fresh.status);
      js = await fresh.text();
      if (cache) {
        const put = new Response(js, {
          headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "max-age=" + CATALOG_TTL_SECONDS }
        });
        try { await cache.put(cacheKey, put); } catch (e) { /* ignore */ }
      }
    } else {
      js = await res.text();
    }
    const perfumes = extractPerfumes(js);
    const m = /window\.CATALOG_UPDATED\s*=\s*"([^"]+)"/.exec(js);
    indexCache = buildIndex(perfumes, m ? m[1] : null);
    return indexCache;
  } catch (err) {
    if (indexCache) return indexCache; // آخر نسخة شغالة أحسن من مفيش
    throw err;
  }
}

/* ------------------------------------------------------------------ *
 * حدود الاستخدام
 * ------------------------------------------------------------------ */

const mem = new Map();
let globalDay = { day: "", count: 0 };

function today() {
  return new Date().toISOString().slice(0, 10);
}

function bumpGlobal(limit) {
  const d = today();
  if (globalDay.day !== d) globalDay = { day: d, count: 0 };
  if (globalDay.count >= limit) return false;
  globalDay.count++;
  return true;
}

async function rateCheck(ip, env) {
  const now = Date.now();
  const day = today();
  const perWindow = Number(env && env.RATE_PER_WINDOW) || RATE.perWindow;
  const perDay = Number(env && env.RATE_PER_DAY) || RATE.perDay;
  const globalLimit = Number(env && env.GLOBAL_PER_DAY) || RATE.globalPerDay;

  // KV اختياري: لو اتعمل namespace وربطناه باسم RATE_KV يبقى العدد مشترك بين كل النسخ
  if (env && env.RATE_KV && typeof env.RATE_KV.get === "function") {
    try {
      const wKey = "w:" + ip;
      const dKey = "d:" + ip + ":" + day;
      const w = Number((await env.RATE_KV.get(wKey)) || 0);
      const d = Number((await env.RATE_KV.get(dKey)) || 0);
      if (w >= perWindow) return { ok: false, retryAfter: Math.ceil(RATE.windowMs / 1000), reason: "window" };
      if (d >= perDay) return { ok: false, retryAfter: 3600, reason: "day" };
      if (!bumpGlobal(globalLimit)) return { ok: false, retryAfter: 3600, reason: "site" };
      await env.RATE_KV.put(wKey, String(w + 1), { expirationTtl: Math.ceil(RATE.windowMs / 1000) });
      await env.RATE_KV.put(dKey, String(d + 1), { expirationTtl: 86400 });
      return { ok: true, remaining: perWindow - w - 1 };
    } catch (e) {
      // KV وقع؟ نكمل بالذاكرة
    }
  }

  if (mem.size > 5000) {
    for (const [k, v] of mem) if (now - v.start > RATE.windowMs && v.day !== day) mem.delete(k);
    if (mem.size > 5000) mem.clear();
  }
  let rec = mem.get(ip);
  if (!rec || now - rec.start > RATE.windowMs) rec = { start: now, count: 0, day, dayCount: rec && rec.day === day ? rec.dayCount : 0 };
  if (rec.day !== day) { rec.day = day; rec.dayCount = 0; }
  if (rec.count >= perWindow) return { ok: false, retryAfter: Math.ceil((rec.start + RATE.windowMs - now) / 1000), reason: "window" };
  if (rec.dayCount >= perDay) return { ok: false, retryAfter: 3600, reason: "day" };
  if (!bumpGlobal(globalLimit)) return { ok: false, retryAfter: 3600, reason: "site" };
  rec.count++;
  rec.dayCount++;
  mem.set(ip, rec);
  return { ok: true, remaining: perWindow - rec.count };
}

/* ------------------------------------------------------------------ *
 * الموديل
 * ------------------------------------------------------------------ */

function dataUriBytes(dataUri) {
  const comma = dataUri.indexOf(",");
  const b64 = dataUri.slice(comma + 1);
  const bin = atob(b64);
  const out = new Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function readAnswer(res) {
  if (!res) return "";
  if (typeof res === "string") return res;
  return String(res.answer || res.response || res.caption || res.description || res.text || "");
}

/* استخراج النص من أي شكل رد ممكن يرجعه الـ binding */
function pickText(value, depth) {
  const d = depth || 0;
  if (value == null || d > 3) return "";
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) {
    return value.map(function (v) { return pickText(v, d + 1); }).filter(Boolean).join("\n").trim();
  }
  if (typeof value === "object") {
    const fields = ["answer", "response", "caption", "description", "text", "result", "output", "content"];
    for (const f of fields) {
      if (value[f] != null) {
        const t = pickText(value[f], d + 1);
        if (t) return t;
      }
    }
    if (Array.isArray(value.choices) && value.choices[0]) return pickText(value.choices[0], d + 1);
  }
  return "";
}

function describeImage(v) {
  if (v == null) return { imageType: "null" };
  if (Array.isArray(v)) return { imageType: "array", imageLen: v.length, firstByte: v[0], lastByte: v[v.length - 1] };
  if (v instanceof ArrayBuffer) return { imageType: "arraybuffer", imageLen: v.byteLength, firstByte: new Uint8Array(v)[0] };
  if (v instanceof Uint8Array) return { imageType: "uint8array", imageLen: v.length, firstByte: v[0] };
  return { imageType: typeof v, imageLen: typeof v === "string" ? v.length : undefined };
}

/**
 * شكل إدخال الصورة مختلف من موديل لموديل. بنجرب بالترتيب:
 *   1) مصفوفة أرقام (Array.from على Uint8Array) — الشكل اللي بيشتغل في أمثلة
 *      كتير لموديلات الرؤية على Workers AI
 *   2) ArrayBuffer
 *   3) نص data URI — الشكل الموثّق لصفحة الموديل نفسه
 * وأول شكل يرجّع نص بنستخدمه بعد كده على طول. /debug بيقول كل محاولة عملت إيه.
 */
function shapeInputs(dataUri) {
  const q = PROMPT;
  const arr = function () { return Array.from(new Uint8Array(dataUriBytes(dataUri))); };
  return [
    { id: "array+prompt", make: function () { return { image: arr(), prompt: q, max_tokens: 256 }; } },
    { id: "uint8+prompt", make: function () { return { image: new Uint8Array(dataUriBytes(dataUri)), prompt: q, max_tokens: 256 }; } },
    { id: "datauri+prompt", make: function () { return { image: dataUri, prompt: q, max_tokens: 256 }; } },
    { id: "array+messages", make: function () { return { image: arr(), messages: [{ role: "user", content: q }], max_tokens: 256 }; } }
  ];
}

let workingShape = null;
let licenseDone = false;

function needsLicense(err) {
  const m = String((err && err.message) || err || "").toLowerCase();
  return m.indexOf("license") !== -1 || m.indexOf("terms of use") !== -1 || m.indexOf("acceptable use") !== -1;
}

/** موديل Llama Vision محتاج موافقة على ترخيص Meta مرة واحدة لكل حساب. */
async function acceptLicense(env) {
  const tries = [
    { prompt: "agree" },
    { messages: [{ role: "user", content: "agree" }] }
  ];
  for (const input of tries) {
    try {
      await env.AI.run(MODEL, input);
      licenseDone = true;
      return true;
    } catch (e) {
      /* نجرب الشكل التاني */
    }
  }
  return false;
}

async function runVision(env, dataUri) {
  let shapes = shapeInputs(dataUri);
  if (workingShape) {
    shapes = shapes.slice().sort(function (a, b) {
      return (a.id === workingShape ? 0 : 1) - (b.id === workingShape ? 0 : 1);
    });
  }
  const attempts = [];
  for (const s of shapes) {
    let input;
    try {
      input = s.make();
    } catch (e) {
      attempts.push({ shape: s.id, ok: false, error: "build: " + String((e && e.message) || e).slice(0, 100) });
      continue;
    }
    const meta = describeImage(input.image);
    try {
      let res = await env.AI.run(MODEL, input);
      if (res && typeof res === "object" && typeof res.text === "function" && typeof res.json === "function") {
        const body = await res.text();
        try { res = JSON.parse(body); } catch (e) { res = { text: body }; }
      }
      let text = pickText(res, 0);
      const keys = res && typeof res === "object" ? Object.keys(res).slice(0, 10) : [];
      let raw = "";
      try { raw = JSON.stringify(res).slice(0, 240); } catch (e) { raw = String(res).slice(0, 240); }
      attempts.push(Object.assign({ shape: s.id, ok: !!text, keys: keys, raw: raw, text: text.slice(0, 90) }, meta));
      if (text) {
        workingShape = s.id;
        return { text: text, shape: s.id, attempts: attempts };
      }
    } catch (err) {
      const msg = String((err && err.message) || err).slice(0, 180);
      attempts.push(Object.assign({ shape: s.id, ok: false, error: msg }, meta));
      // ترخيص Meta: نوافق ونعيد نفس المحاولة مرة واحدة
      if (!licenseDone && needsLicense(err)) {
        const ok = await acceptLicense(env);
        attempts.push({ shape: s.id + " (license)", ok: ok, error: ok ? null : "license handshake failed" });
        if (ok) {
          try {
            let res2 = await env.AI.run(MODEL, input);
            if (res2 && typeof res2 === "object" && typeof res2.text === "function" && typeof res2.json === "function") {
              const body = await res2.text();
              try { res2 = JSON.parse(body); } catch (e) { res2 = { text: body }; }
            }
            const text2 = pickText(res2, 0);
            attempts.push({ shape: s.id + " (retry)", ok: !!text2, text: text2.slice(0, 90), raw: (function () { try { return JSON.stringify(res2).slice(0, 240); } catch (e) { return ""; } })() });
            if (text2) {
              workingShape = s.id;
              return { text: text2, shape: s.id, attempts: attempts };
            }
          } catch (e2) {
            attempts.push({ shape: s.id + " (retry)", ok: false, error: String((e2 && e2.message) || e2).slice(0, 180) });
          }
        }
      }
    }
  }
  const err = new Error(attempts.map(function (a) { return a.shape + ": " + (a.error || "empty (" + (a.raw || "") + ")"); }).join(" | ").slice(0, 1200));
  err.attempts = attempts;
  throw err;
}

/* ------------------------------------------------------------------ *
 * HTTP
 * ------------------------------------------------------------------ */

function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "";
  const allow = ALLOWED_ORIGINS.indexOf(origin) !== -1 ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Qaroura",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin"
  };
}

function json(body, status, cors) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: Object.assign({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }, cors)
  });
}

const PAGE = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8">
<title>قارورة — قراءة صورة</title>
<style>body{font-family:system-ui,Segoe UI,Tahoma,sans-serif;background:#14100c;color:#f3e9dc;margin:0;display:grid;place-items:center;min-height:100vh;padding:24px}main{max-width:520px;line-height:1.9}h1{font-size:22px;margin:0 0 12px}code{background:#2a2118;padding:2px 6px;border-radius:6px;font-size:13px}.ok{color:#8fd694}</style>
<main><h1>قارورة — خدمة قراءة صورة العطر</h1>
<p>الخدمة شغالة. الموقع بيبعت الصورة هنا، والموديل بيقرا الاسم، والنتيجة بترجع من كتالوج الموقع.</p>
<p>جرّب <code>GET /health</code> للتأكد إن الموديل والكتالوج متظبطين.</p></main></html>`;

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request);
    const url = new URL(request.url);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    if (request.method === "GET") {
      if (url.pathname === "/health") {
        const hasAI = !!(env && env.AI && typeof env.AI.run === "function");
        let catalog = null, updated = null, catalogError = null;
        try {
          const idx = await getIndex(env);
          catalog = idx.items.length;
          updated = idx.updated;
        } catch (e) {
          catalogError = String((e && e.message) || e);
        }
        return json({
          ok: hasAI && !!catalog,
          version: VERSION,
          model: MODEL,
          ai_binding: hasAI,
          catalog,
          catalogUpdated: updated,
          catalogError
        }, 200, cors);
      }
      if (url.pathname === "/debug") {
        // اختبار سريع: صورة ثابتة مكتوب عليها «LE MALE ELIXIR»
        const started = Date.now();
        let vision = null, err = null;
        try {
          vision = await runVision(env, "data:image/jpeg;base64," + DEBUG_IMAGE_B64);
        } catch (e) {
          err = e;
        }
        let index = null;
        try { index = await getIndex(env); } catch (e) { /* ignore */ }
        const matches = vision && index ? matchText(vision.text, index, { limit: 3 }) : [];
        return json({
          ok: !!vision,
          version: VERSION,
          model: MODEL,
          shape: vision ? vision.shape : null,
          text: vision ? vision.text.slice(0, 200) : null,
          matches: matches,
          attempts: (vision ? vision.attempts : err && err.attempts) || [],
          error: err ? String(err.message).slice(0, 300) : null,
          ms: Date.now() - started
        }, vision ? 200 : 502, cors);
      }
      return new Response(PAGE, { status: 200, headers: Object.assign({ "content-type": "text/html; charset=utf-8" }, cors) });
    }

    if (request.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405, cors);
    if (url.pathname !== "/" && url.pathname !== "/match") return json({ ok: false, error: "not_found" }, 404, cors);
    if (!env || !env.AI || typeof env.AI.run !== "function") {
      return json({
        ok: false,
        error: "no_ai_binding",
        message: "أضف Workers AI binding باسم AI من Settings → Bindings، وبعدها Deploy."
      }, 500, cors);
    }

    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const gate = await rateCheck(ip, env);
    if (!gate.ok) {
      return new Response(JSON.stringify({
        ok: false,
        error: "rate_limited",
        reason: gate.reason,
        message: gate.reason === "window" ? "جرّب تاني بعد شوية" : "وصلنا للحد اليومي"
      }), {
        status: 429,
        headers: Object.assign({
          "content-type": "application/json; charset=utf-8",
          "retry-after": String(gate.retryAfter || 60)
        }, cors)
      });
    }

    let body;
    try {
      const raw = await request.text();
      if (raw.length > RATE.maxImageBytes * 1.45) return json({ ok: false, error: "too_large" }, 413, cors);
      body = JSON.parse(raw);
    } catch (e) {
      return json({ ok: false, error: "bad_json" }, 400, cors);
    }

    const image = body && typeof body.image === "string" ? body.image : "";
    if (!/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(image)) {
      return json({ ok: false, error: "bad_image", message: "الصورة لازم تكون data:image/jpeg;base64,…" }, 400, cors);
    }
    const b64len = image.length - image.indexOf(",") - 1;
    if (b64len * 0.75 > RATE.maxImageBytes) return json({ ok: false, error: "too_large" }, 413, cors);

    const started = Date.now();
    let vision;
    try {
      vision = await runVision(env, image);
    } catch (err) {
      return json({
        ok: false,
        error: "model_failed",
        message: String((err && err.message) || err).slice(0, 400),
        attempts: (err && err.attempts) || null
      }, 502, cors);
    }

    let index;
    try {
      index = await getIndex(env);
    } catch (err) {
      return json({
        ok: false,
        error: "catalog_unavailable",
        text: vision.text.slice(0, 400),
        message: String((err && err.message) || err).slice(0, 200)
      }, 503, cors);
    }

    const matches = matchText(vision.text, index, { limit: 5 });
    return json({
      ok: true,
      version: VERSION,
      model: MODEL,
      shape: vision.shape,
      text: vision.text.slice(0, 600),
      matches,
      catalog: index.items.length,
      ms: Date.now() - started,
      remaining: gate.remaining
    }, 200, cors);
  }
};

export { normalize, tokens, buildIndex, matchText, extractPerfumes, MODEL, VERSION };
