#!/usr/bin/env node
/*!
 * مولد صفحات العطور لتحسين الظهور في جوجل.
 *
 * بيقرا data.js و store-prices-data.js ويكتب:
 *   p/<id>.html   صفحة حقيقية لكل عطر (عنوان ووصف وبيانات منظمة Product)
 *   all.html      فهرس كل العطور (لينكات داخلية تساعد الزحف)
 *   sitemap.xml   كل الصفحات
 *   robots.txt    السماح بالزحف + مكان السايت ماب
 *
 * التشغيل:  node tools/seo-build.js
 * (شغّله تاني بعد أي إضافة عطور في data.js)
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const SITE = "https://el-rebel.github.io/perfume";
const TODAY = new Date().toISOString().slice(0, 10);

global.window = {};
require(path.join(ROOT, "data.js"));
const PERFUMES = global.window.PERFUMES || [];
try {
  require(path.join(ROOT, "store-prices-data.js"));
} catch (e) {
  /* الملف مش موجود؟ بنكمل من غير أسعار المتاجر */
}
try {
  require(path.join(ROOT, "notes-data.js"));
} catch (e) {
  /* لسه مفيش صفحات نوتات؟ بنكمل باللينك المفلتر */
}
const NOTE_INDEX = global.window.QAROURA_NOTES || {};

/* لينك النوتة: صفحة النوتة لو موجودة، وإلا الكتالوج مفلتر عليها */
function noteHref(note) {
  const rec = NOTE_INDEX[note];
  if (rec && rec.slug) return "/perfume/n/" + rec.slug + ".html";
  return "/perfume/#note=" + encodeURIComponent(note);
}

const STORE_PRICES = global.window.QAROURA_STORE_PRICES || {};
const STORE_META = global.window.QAROURA_STORE_META || { stores: {} };

const esc = (s) =>
  String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const fmt = (n) => Number(n || 0).toLocaleString("en-US");

function allNotes(p) {
  const s = new Set(p.notes || []);
  const py = p.pyramid || {};
  ["top", "heart", "base"].forEach((k) => (py[k] || []).forEach((n) => s.add(n)));
  return [...s];
}

/* بدائل قريبة من النوتات — نفس منطق الموقع، عشان اللينكات الداخلية تبقى مفيدة */
function similar(p, n = 4) {
  const mine = new Set(allNotes(p));
  const scored = [];
  PERFUMES.forEach((o) => {
    if (o.id === p.id || o.category !== p.category) return;
    const other = new Set(allNotes(o));
    let shared = 0;
    other.forEach((x) => {
      if (mine.has(x)) shared++;
    });
    if (!shared) return;
    const j = shared / (mine.size + other.size - shared);
    scored.push({ p: o, score: j + (o.family === p.family ? 0.25 : 0) + shared * 0.04, shared });
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, n).map((x) => x.p);
}

function bestOffer(id) {
  const rows = (STORE_PRICES[id] || []).slice();
  if (!rows.length) return null;
  const withSize = rows.filter((r) => r.m);
  const pool = withSize.length ? withSize : rows;
  pool.sort((a, b) => a.p - b.p);
  return pool[0];
}

function offerBlock(p) {
  const offer = bestOffer(p.id);
  if (offer) {
    const store = (STORE_META.stores || {})[offer.s] || {};
    return {
      price: offer.p,
      currency: "EGP",
      url: offer.u,
      storeName: store.name || offer.s,
      size: offer.m,
      checked: STORE_META.checked || ""
    };
  }
  if (p.price && p.priceVerified) {
    return { price: p.price, currency: "EGP", url: SITE + "/#p=" + encodeURIComponent(p.id), storeName: "", size: p.sizeMl, checked: "" };
  }
  return null;
}

function productJsonLd(p) {
  const offer = offerBlock(p);
  const data = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    description: p.description || "",
    brand: { "@type": "Brand", name: p.brandEn || p.brand || "" },
    category: p.category === "women" ? "عطور نسائية" : p.category === "men" ? "عطور رجالية" : "عطور للجنسين",
    image: [SITE + "/" + String(p.image || "").replace(/^\/+/, "")],
    url: SITE + "/p/" + p.id + ".html",
    sku: p.id,
    additionalProperty: []
  };
  if (p.concentration) {
    data.additionalProperty.push({ "@type": "PropertyValue", name: "التركيز", value: p.concentration });
  }
  if (p.family) {
    data.additionalProperty.push({ "@type": "PropertyValue", name: "العائلة العطرية", value: p.family });
  }
  if (offer) {
    data.offers = {
      "@type": "Offer",
      price: String(offer.price),
      priceCurrency: offer.currency,
      availability: "https://schema.org/InStock",
      url: offer.url,
      priceValidUntil: ""
    };
    delete data.offers.priceValidUntil;
    if (offer.storeName) data.offers.seller = { "@type": "Organization", name: offer.storeName };
  }
  if (!data.description) delete data.description;
  if (!data.additionalProperty.length) delete data.additionalProperty;
  return data;
}

const CSS = `
:root{--bg:#fff;--surface:#f5f3f0;--espresso:#3b2d26;--muted:#70665e;--muted-light:#968c84;--border:#e5dfd9;--gold:#b89448;--gold-bg:#fdfaf1;--gold-ink:#826526;--font-ar:"IBM Plex Sans Arabic",system-ui,sans-serif;--font-en:"Inter",system-ui,sans-serif}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--espresso);font-family:var(--font-ar);line-height:1.8}
a{color:inherit}
.wrap{max-width:760px;margin:0 auto;padding:20px 18px 48px}
.top{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-bottom:1px solid var(--border);margin-bottom:22px}
.top a{text-decoration:none;font-weight:700}
.crumb{font-size:12.5px;color:var(--muted-light)}
.hero{display:flex;gap:18px;align-items:flex-start;flex-wrap:wrap}
.hero img{width:150px;height:auto;border-radius:14px;border:1px solid var(--border);background:var(--surface)}
h1{font-size:24px;margin:0 0 6px}
.brand{color:var(--muted);font-size:14px;margin:0 0 12px}
.price{display:inline-block;background:var(--gold-bg);color:var(--gold-ink);border:1px solid #efe2c4;border-radius:999px;padding:5px 12px;font-weight:700;font-size:14px}
.note{font-size:12px;color:var(--muted-light);margin:6px 0 0}
h2{font-size:16px;margin:26px 0 8px}
p.desc{font-size:14.5px;color:var(--espresso)}
.tags{display:flex;flex-wrap:wrap;gap:8px;margin:0;padding:0;list-style:none}
.tags li{background:var(--surface);border:1px solid var(--border);border-radius:999px;padding:4px 11px;font-size:12.5px;color:var(--muted)}
.tags li a{color:inherit;text-decoration:none}
.tags li:hover{border-color:var(--ink,#3b2d26)}
.note-link{color:inherit;text-decoration:underline;text-decoration-color:rgba(59,45,38,.3);text-underline-offset:3px}
.note-link:hover{text-decoration-color:currentColor}
.cta{display:inline-block;margin-top:22px;background:var(--espresso);color:#fff;text-decoration:none;border-radius:999px;padding:12px 22px;font-weight:700;font-size:14px}
.links{list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:8px}
.links a{display:flex;justify-content:space-between;gap:10px;text-decoration:none;border:1px solid var(--border);border-radius:12px;padding:10px 12px;font-size:13.5px}
.links span{color:var(--muted-light);font-size:12px}
footer{margin-top:36px;padding-top:14px;border-top:1px solid var(--border);font-size:12px;color:var(--muted-light)}
`;

function pageHtml(p) {
  const offer = offerBlock(p);
  const notes = (p.notes || []).slice(0, 8);
  const title = p.name + " — " + (p.brand || p.brandEn || "") + " | قارورة";
  const desc =
    (p.name + " من " + (p.brand || p.brandEn || "") + " — " + (p.family ? p.family + " · " : "") +
      (notes.length ? "نوتات: " + notes.join("، ") + ". " : "") +
      (p.description || "")).slice(0, 300);
  const canonical = SITE + "/p/" + p.id + ".html";
  const img = SITE + "/" + String(p.image || "").replace(/^\/+/, "");
  const priceHtml = offer
    ? '<span class="price">' + fmt(offer.price) + " ج.م" + (offer.size ? " · " + fmt(offer.size) + " مل" : "") + "</span>"
    : '<span class="price">السعر مش متحقق</span>';
  const priceNote = offer
    ? '<p class="note">' +
      (offer.storeName ? "أرخص سعر متحقق عند " + esc(offer.storeName) + " · " : "") +
      (offer.checked ? "اتقرا " + esc(offer.checked) + " · " : "") +
      "السعر النهائي عند المتجر</p>"
    : "";

  const pyramid = p.pyramid || {};
  const pyHtml = ["top", "heart", "base"]
    .map((k) => {
      const arr = pyramid[k] || [];
      if (!arr.length) return "";
      const label = k === "top" ? "الافتتاحية" : k === "heart" ? "القلب" : "القاعدة";
      const linked = arr
        .map((n) => '<a class="note-link" href="' + esc(noteHref(n)) + '">' + esc(n) + "</a>")
        .join(" · ");
      return "<p class=\"desc\"><strong>" + label + ":</strong> " + linked + "</p>";
    })
    .join("");

  const sim = similar(p, 5)
    .map((o) => '<li><a href="/perfume/p/' + encodeURIComponent(o.id) + '.html">' + esc(o.name) + "<span>" + esc(o.brand) + "</span></a></li>")
    .join("");

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}" />
<link rel="canonical" href="${esc(canonical)}" />
<meta property="og:type" content="product" />
<meta property="og:site_name" content="قارورة Qaroura" />
<meta property="og:title" content="${esc(p.name + " — " + (p.brand || ""))}" />
<meta property="og:description" content="${esc(desc)}" />
<meta property="og:url" content="${esc(canonical)}" />
<meta property="og:image" content="${esc(img)}" />
<meta property="og:locale" content="ar_EG" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(p.name + " — " + (p.brand || ""))}" />
<meta name="twitter:description" content="${esc(desc)}" />
<meta name="twitter:image" content="${esc(img)}" />
<link rel="icon" type="image/png" sizes="48x48" href="/perfume/icons/icon-48.png" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&display=swap" rel="stylesheet" />
<link rel="stylesheet" href="/perfume/p/seo.css" />
<script type="application/ld+json">${JSON.stringify(productJsonLd(p))}</script>
</head>
<body>
<div class="wrap">
  <div class="top">
    <a href="/perfume/">قارورة Qaroura</a>
    <span class="crumb"><a href="/perfume/all.html">كل العطور</a></span>
  </div>
  <div class="hero">
    <img src="/perfume/${esc(String(p.image || "").replace(/^\/+/, ""))}" alt="زجاجة ${esc(p.name)}" width="150" height="150" />
    <div>
      <h1>${esc(p.name)}</h1>
      <p class="brand"><a href="/perfume/b/${brandSlug(p.brandEn || p.brand)}.html">${esc(p.brand || "")}${p.brandEn ? " · " + esc(p.brandEn) : ""}</a>${p.year ? " · " + p.year : ""}</p>
      ${priceHtml}
      ${priceNote}
    </div>
  </div>
  <h2>عن العطر</h2>
  <p class="desc">${esc(p.description || "")}</p>
  ${pyHtml}
  <h2>المكونات</h2>
  <ul class="tags">${notes.map((n) => '<li><a href="' + esc(noteHref(n)) + '">' + esc(n) + "</a></li>").join("")}</ul>
  <h2>التفاصيل</h2>
  <p class="desc">${esc(p.family || "")}${p.concentration ? " · " + esc(p.concentration) : ""}${p.sizeMl ? " · " + fmt(p.sizeMl) + " مل" : ""}${(p.seasons || []).length ? " · " + esc((p.seasons || []).join(" · ")) : ""}</p>
  <a class="cta" href="/perfume/#p=${encodeURIComponent(p.id)}">افتح العطر في الكتالوج — المقارنة والأسعار والمتابعة</a>
  ${sim ? '<h2>عطور شبهه</h2><ul class="links">' + sim + "</ul>" : ""}
  <footer>قارورة — كتالوج عطور عربي. الصفحة دي نسخة ثابتة من صفحة العطر جوه الكتالوج التفاعلي.</footer>
</div>
</body>
</html>
`;
}

function allJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "كل العطور — قارورة",
    url: SITE + "/all.html",
    inLanguage: "ar",
    isPartOf: { "@type": "WebSite", name: "قارورة Qaroura", url: SITE + "/" },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: PERFUMES.length,
      itemListElement: PERFUMES.map((p, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: p.name,
        url: SITE + "/p/" + p.id + ".html"
      }))
    }
  };
}

function allHtml() {
  const items = PERFUMES.map(
    (p) =>
      '<li><a href="/perfume/p/' + encodeURIComponent(p.id) + '.html">' + esc(p.name) + "<span>" + esc(p.brand || "") + "</span></a></li>"
  ).join("");
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>كل العطور — قارورة Qaroura</title>
<meta name="description" content="فهرس كل العطور في كتالوج قارورة: ${PERFUMES.length} عطر بالاسم والبراند والنوتات." />
<link rel="canonical" href="${SITE}/all.html" />
<meta property="og:title" content="كل العطور — قارورة" />
<meta property="og:type" content="website" />
<meta property="og:url" content="${SITE}/all.html" />
<link rel="icon" type="image/png" sizes="48x48" href="/perfume/icons/icon-48.png" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&display=swap" rel="stylesheet" />
<link rel="stylesheet" href="/perfume/p/seo.css" />
<script type="application/ld+json">${JSON.stringify(allJsonLd())}</script>
</head>
<body>
<div class="wrap">
  <div class="top"><a href="/perfume/">قارورة Qaroura</a><span class="crumb">${PERFUMES.length} عطر</span></div>
  <h1>كل العطور</h1>
  ${collectionsBlock()}
  <ul class="links">${items}</ul>
  <footer>قارورة — كتالوج عطور عربي.</footer>
</div>
</body>
</html>
`;
}

function noteUrls() {
  const out = [];
  const dir = path.join(ROOT, "n");
  if (fs.existsSync(dir)) {
    fs.readdirSync(dir).forEach((f) => {
      if (f.endsWith(".html")) out.push({ loc: SITE + "/n/" + f, priority: "0.5" });
    });
  }
  return out;
}

function collectionUrls() {
  const out = [];
  const dir = path.join(ROOT, "c");
  if (fs.existsSync(dir)) {
    fs.readdirSync(dir).forEach((f) => {
      if (f.endsWith(".html")) out.push({ loc: SITE + "/c/" + f, priority: "0.7" });
    });
  }
  return out;
}

function collectionsBlock() {
  let lists = [];
  try {
    const raw = fs.readFileSync(path.join(ROOT, "collections-data.js"), "utf8");
    const m = /window\.QAROURA_COLLECTIONS\s*=\s*(\[.*\]);/s.exec(raw);
    if (m) lists = JSON.parse(m[1]);
  } catch (e) { return ""; }
  if (!lists.length) return "";
  return '<h2>قوايم</h2><ul class="links">' + lists.map((l) =>
    '<li><a href="/perfume/c/' + l.slug + '.html">' + l.title + '<span>' + l.count + ' عطر</span></a></li>').join("") + "</ul>";
}

function brandUrls() {
  const out = [];
  const dir = path.join(ROOT, "b");
  if (fs.existsSync(dir)) {
    fs.readdirSync(dir).forEach((f) => {
      if (f.endsWith(".html")) out.push({ loc: SITE + "/b/" + f, priority: "0.6" });
    });
  }
  return out;
}

function brandSlug(brandEn) {
  return String(brandEn || "").toLowerCase().replace(/&/g, " and ")
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, "-").replace(/^-+|-+$/g, "")
    .replace(/[\u0600-\u06FF]/g, (ch) => "u" + ch.charCodeAt(0).toString(16)) || "brand";
}

/* خريطة الموقع بقت فهرس: ملف صغير لكل 250 رابط.
   جوجل سيرش كونسول كان بيرجّع "Sitemap could not be read" على ملف واحد فيه 1016 رابط. */
const SITEMAP_CHUNK = 250;

function sitemapUrls() {
  return [
    { loc: SITE + "/", priority: "1.0" },
    { loc: SITE + "/all.html", priority: "0.8" }
  ].concat(
    PERFUMES.map((p) => ({ loc: SITE + "/p/" + p.id + ".html", priority: "0.6" }))
  ).concat(noteUrls()).concat(collectionUrls()).concat(brandUrls());
}

/* lastmod حقيقي: تاريخ آخر كوميت لمس الملف نفسه.
   الصفحة اللي اتغيرت النهاردة (لسه متكومتش) بتاخد تاريخ النهاردة،
   والباقي بياخد تاريخ آخر تغيير حقيقي ليه. */
function gitLastModMap() {
  const map = new Map();
  try {
    const out = execSync("git log --no-merges --format=@%cs --name-only", {
      cwd: ROOT,
      encoding: "utf8",
      maxBuffer: 128 * 1024 * 1024
    });
    let cur = null;
    out.split("\n").forEach((line) => {
      const t = line.trim();
      if (!t) return;
      if (t.charAt(0) === "@") {
        cur = t.slice(1);
        return;
      }
      if (cur && !map.has(t)) map.set(t, cur);
    });
  } catch (e) {
    console.error("git log failed, lastmod falls back to today:", e.message);
  }
  return map;
}

/* الملفات اللي في الشغل دلوقتي (متعدلة أو جديدة) — دول اللي هيتكومتوا النهاردة */
function dirtyPaths() {
  const set = new Set();
  try {
    const out = execSync("git status --porcelain", { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    out.split("\n").forEach((line) => {
      if (!line.trim()) return;
      let p = line.slice(3).trim();
      if (p.indexOf(" -> ") !== -1) p = p.split(" -> ")[1].trim();
      if (p) set.add(p);
    });
  } catch (e) {
    console.error("git status failed, lastmod falls back to today:", e.message);
  }
  return set;
}

function fileOf(loc) {
  if (loc === SITE + "/") return "index.html";
  return loc.slice(SITE.length + 1);
}

function urlsetXml(urls) {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls
      .map(
        (u) =>
          "  <url><loc>" + esc(u.loc) + "</loc><lastmod>" + u.lastmod + "</lastmod><priority>" + u.priority + "</priority></url>"
      )
      .join("\n") +
    "\n</urlset>\n"
  );
}

function writeSitemaps() {
  const gitMod = gitLastModMap();
  const dirty = dirtyPaths();
  const urls = sitemapUrls().map((u) => {
    const f = fileOf(u.loc);
    const lastmod = dirty.has(f) ? TODAY : gitMod.get(f) || TODAY;
    return { loc: u.loc, priority: u.priority, lastmod };
  });

  const chunks = [];
  for (let i = 0; i < urls.length; i += SITEMAP_CHUNK) chunks.push(urls.slice(i, i + SITEMAP_CHUNK));

  // لو العدد قل، امسح ملفات sitemap-N القديمة اللي بقت بره الفهرس
  fs.readdirSync(ROOT).forEach((f) => {
    const m = /^sitemap-(\d+)\.xml$/.exec(f);
    if (m && Number(m[1]) > chunks.length) fs.unlinkSync(path.join(ROOT, f));
  });

  const entries = [];
  chunks.forEach((chunk, i) => {
    const name = "sitemap-" + (i + 1) + ".xml";
    fs.writeFileSync(path.join(ROOT, name), urlsetXml(chunk), "utf8");
    const newest = chunk.reduce((a, u) => (u.lastmod > a ? u.lastmod : a), chunk[0].lastmod);
    entries.push("  <sitemap><loc>" + SITE + "/" + name + "</loc><lastmod>" + newest + "</lastmod></sitemap>");
  });

  fs.writeFileSync(
    path.join(ROOT, "sitemap.xml"),
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      entries.join("\n") +
      "\n</sitemapindex>\n",
    "utf8"
  );

  const dates = {};
  urls.forEach((u) => (dates[u.lastmod] = (dates[u.lastmod] || 0) + 1));
  return { urls: urls.length, sizes: chunks.map((c) => c.length), dates };
}

const robots = `# قارورة Qaroura
User-agent: *
Allow: /

Sitemap: ${SITE}/sitemap.xml
`;

function homeJsonLd() {
  const picks = PERFUMES.filter((p) => p.price && p.priceVerified).slice(0, 24);
  return [
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "قارورة Qaroura",
      alternateName: "Qaroura",
      url: SITE + "/",
      inLanguage: "ar",
      description:
        "كتالوج عطور عربي: دوّر باسم العطر أو البراند أو النوتة، قارن بين العطور، واحفظ مفضلتك، وخد ترشيحات على حسب ذوقك وميزانيتك بالجنيه المصري."
    },
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: "قارورة Qaroura",
      url: SITE + "/",
      logo: SITE + "/icons/icon-512.png"
    },
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: "عطور مختارة من كتالوج قارورة",
      numberOfItems: picks.length,
      itemListElement: picks.map((p, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: p.name,
        url: SITE + "/p/" + p.id + ".html"
      }))
    }
  ];
}

function writeHomeJsonLd() {
  const file = path.join(ROOT, "index.html");
  let html = fs.readFileSync(file, "utf8");
  const start = "<!-- seo:jsonld:start -->";
  const end = "<!-- seo:jsonld:end -->";
  const i = html.indexOf(start);
  const j = html.indexOf(end);
  if (i === -1 || j === -1) {
    console.log("home: markers missing, skipped");
    return;
  }
  const block =
    start +
    '\n  <script type="application/ld+json">' +
    JSON.stringify(homeJsonLd()) +
    "</script>\n  " +
    end;
  html = html.slice(0, i) + block + html.slice(j + end.length);
  fs.writeFileSync(file, html, "utf8");
  console.log("home json-ld: written");
}

function main() {
  const dir = path.join(ROOT, "p");
  fs.mkdirSync(dir, { recursive: true });
  let count = 0;
  PERFUMES.forEach((p) => {
    if (!p || !p.id) return;
    fs.writeFileSync(path.join(dir, p.id + ".html"), pageHtml(p), "utf8");
    count++;
  });
  fs.writeFileSync(path.join(dir, "seo.css"), CSS.trim() + "\n", "utf8");
  fs.writeFileSync(path.join(ROOT, "all.html"), allHtml(), "utf8");
  const sm = writeSitemaps();
  fs.writeFileSync(path.join(ROOT, "robots.txt"), robots, "utf8");
  writeHomeJsonLd();
  console.log("pages:", count, "sitemap urls:", sm.urls, "files:", sm.sizes.join("+"), "date:", TODAY);
  console.log("lastmod spread:", JSON.stringify(sm.dates));
}

main();
