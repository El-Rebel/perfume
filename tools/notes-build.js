#!/usr/bin/env node
/*!
 * صفحات النوتات — صفحة لكل نوتة موجودة في الكتالوج.
 *
 * كل الأرقام هنا محسوبة من data.js نفسه: كام عطر فيه النوتة، ونسبة وجودها
 * في المقدمة والقلب والقاعدة، وأكتر نوتات بتيجي معاها، وتوزيع المواسم.
 * مفيش نسبة مخترعة ومفيش معلومة من بره الكتالوج.
 *
 * التشغيل: node tools/notes-build.js
 */
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SITE = "https://el-rebel.github.io/perfume";
const TODAY = new Date().toISOString().slice(0, 10);
const MIN_COUNT = 2;

global.window = {};
require(path.join(ROOT, "data.js"));
const PERFUMES = global.window.PERFUMES || [];

const esc = (s) =>
  String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmt = (n) => Number(n || 0).toLocaleString("en-US");

/* سلَج لاتيني بسيط + رقم قصير عشان مفيش تصادم */
const AR2LAT = {
  ا: "a", أ: "a", إ: "a", آ: "a", ب: "b", ت: "t", ث: "th", ج: "j", ح: "h", خ: "kh", د: "d", ذ: "dh",
  ر: "r", ز: "z", س: "s", ش: "sh", ص: "s", ض: "d", ط: "t", ظ: "z", ع: "a", غ: "gh", ف: "f", ق: "q",
  ك: "k", ل: "l", م: "m", ن: "n", ه: "h", و: "w", ي: "y", ى: "a", ة: "a", ء: "", ئ: "e", ؤ: "o", "ـ": ""
};

function slugOf(note) {
  let out = "";
  for (const ch of String(note)) {
    if (AR2LAT[ch] !== undefined) out += AR2LAT[ch];
    else if (/[a-zA-Z0-9]/.test(ch)) out += ch.toLowerCase();
    else out += "-";
  }
  out = out.replace(/-+/g, "-").replace(/^-|-$/g, "");
  let h = 0;
  for (let i = 0; i < note.length; i++) h = (h * 31 + note.charCodeAt(i)) % 9973;
  return (out || "note") + "-" + h;
}

function notesOf(p) {
  const s = new Set(p.notes || []);
  const py = p.pyramid || {};
  ["top", "heart", "base"].forEach((k) => (py[k] || []).forEach((n) => s.add(n)));
  return s;
}

function main() {
  const carriers = new Map(); // note -> [perfume]
  PERFUMES.forEach((p) => {
    notesOf(p).forEach((n) => {
      if (!n) return;
      if (!carriers.has(n)) carriers.set(n, []);
      carriers.get(n).push(p);
    });
  });

  const data = {};
  const dir = path.join(ROOT, "n");
  fs.mkdirSync(dir, { recursive: true });
  let made = 0;

  carriers.forEach((list, note) => {
    if (list.length < MIN_COUNT) return;
    const pos = { top: 0, heart: 0, base: 0 };
    const seasonCount = {};
    const pairCount = {};
    list.forEach((p) => {
      const py = p.pyramid || {};
      if ((py.top || []).includes(note)) pos.top++;
      if ((py.heart || []).includes(note)) pos.heart++;
      if ((py.base || []).includes(note)) pos.base++;
      (p.seasons || []).forEach((s) => (seasonCount[s] = (seasonCount[s] || 0) + 1));
      notesOf(p).forEach((o) => {
        if (o !== note) pairCount[o] = (pairCount[o] || 0) + 1;
      });
    });
    const pairs = Object.entries(pairCount).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const slug = slugOf(note);
    const share = list.length / PERFUMES.length;

    // الفئة ومتوسط الثبات ومدى الأسعار — كلها محسوبة من العطور اللي فيها النوتة
    const gender = { men: 0, unisex: 0, women: 0 };
    const longs = [];
    const prices = [];
    list.forEach((p) => {
      if (gender[p.category] !== undefined) gender[p.category]++;
      if (typeof p.longevity === "number") longs.push(p.longevity);
      if (typeof p.price === "number" && p.price > 0) prices.push(p.price);
    });
    const avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
    const longevityAvg = avg(longs);
    const priceAvg = avg(prices);
    const priceMin = prices.length ? Math.min(...prices) : null;
    const priceMax = prices.length ? Math.max(...prices) : null;

    data[note] = {
      slug,
      count: list.length,
      share: Math.round(share * 1000) / 1000,
      pos,
      pairs,
      seasons: seasonCount,
      gender,
      longevityAvg,
      priceAvg,
      priceMin,
      priceMax,
      ids: list.slice(0, 60).map((p) => p.id)
    };

    const top3 = list.slice(0, 40);
    const GENDER_LABEL = { men: "رجالي", unisex: "للجنسين", women: "حريمي" };
    const genderLine = ["men", "unisex", "women"]
      .filter((k) => gender[k])
      .map((k) => GENDER_LABEL[k] + " " + fmt(gender[k]))
      .join(" · ");
    const longLine = longevityAvg != null ? "متوسط الثبات التقديري فيهم: " + fmt(longevityAvg) + "%" : "";
    const priceLine =
      priceMin != null
        ? "أسعارهم في الكتالوج من " + fmt(priceMin) + " لـ " + fmt(priceMax) + " ج.م" +
          (priceAvg != null ? " (متوسط " + fmt(priceAvg) + " ج.م)" : "")
        : "";
    const posLine = [
      pos.top ? "في المقدمة: " + fmt(pos.top) : "",
      pos.heart ? "في القلب: " + fmt(pos.heart) : "",
      pos.base ? "في القاعدة: " + fmt(pos.base) : ""
    ].filter(Boolean).join(" · ");
    const seasonLine = Object.entries(seasonCount).sort((a, b) => b[1] - a[1])
      .map(([s, c]) => s + " " + fmt(c)).join(" · ");

    const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>نوتة ${esc(note)} — في ${fmt(list.length)} عطر | قارورة</title>
<meta name="description" content="نوتة ${esc(note)} في كتالوج قارورة: ${fmt(list.length)} عطر فيها، ${esc(posLine)}. شوف العطور اللي فيها النوتة وأكتر النوتات اللي بتيجي معاها." />
<link rel="canonical" href="${SITE}/n/${slug}.html" />
<meta property="og:type" content="article" />
<meta property="og:title" content="نوتة ${esc(note)} — قارورة" />
<meta property="og:description" content="${fmt(list.length)} عطر في الكتالوج فيهم ${esc(note)}." />
<meta property="og:url" content="${SITE}/n/${slug}.html" />
<meta property="og:locale" content="ar_EG" />
<link rel="icon" type="image/png" sizes="48x48" href="/perfume/icons/icon-48.png" />
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&display=swap" rel="stylesheet" />
<link rel="stylesheet" href="/perfume/p/seo.css" />
<script type="application/ld+json">${JSON.stringify({
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: "نوتة " + note,
      url: SITE + "/n/" + slug + ".html",
      inLanguage: "ar",
      isPartOf: { "@type": "WebSite", name: "قارورة Qaroura", url: SITE + "/" },
      mainEntity: {
        "@type": "ItemList",
        numberOfItems: list.length,
        itemListElement: top3.map((p, i) => ({ "@type": "ListItem", position: i + 1, name: p.name, url: SITE + "/p/" + p.id + ".html" }))
      }
    })}</script>
</head>
<body>
<div class="wrap">
  <div class="top"><a href="/perfume/">قارورة Qaroura</a><span class="crumb"><a href="/perfume/all.html">كل العطور</a></span></div>
  <h1>نوتة ${esc(note)}</h1>
  <p class="brand">${fmt(list.length)} عطر في الكتالوج فيهم النوتة دي — ${(share * 100).toFixed(0)}% من ${fmt(PERFUMES.length)} عطر.</p>
  <p class="desc">${esc(posLine)}</p>
  ${seasonLine ? '<p class="desc">المواسم: ' + esc(seasonLine) + "</p>" : ""}
  ${genderLine ? '<p class="desc">الفئة: ' + esc(genderLine) + "</p>" : ""}
  ${longLine ? '<p class="desc">' + esc(longLine) + "</p>" : ""}
  ${priceLine ? '<p class="desc">' + esc(priceLine) + " — السعر النهائي عند المتجر.</p>" : ""}
  ${pairs.length ? '<h2>بتيجي معاها</h2><ul class="tags">' + pairs.map(([n, c]) => "<li>" + esc(n) + " · " + fmt(c) + "</li>").join("") + "</ul>" : ""}
  <h2>عطور فيها ${esc(note)}</h2>
  <ul class="links">
    ${top3.map((p) => '<li><a href="/perfume/p/' + encodeURIComponent(p.id) + '.html">' + esc(p.name) + "<span>" + esc(p.brand || "") + "</span></a></li>").join("")}
  </ul>
  <a class="cta" href="/perfume/#note=${encodeURIComponent(note)}">افتح الكتالوج مفلتر على النوتة دي</a>
  <footer>قارورة — كل الأرقام هنا محسوبة من كتالوج الموقع نفسه. الثبات والفوحان تقديريين من بيانات الكتالوج، والأسعار بتتأكد من المتجر.</footer>
</div>
</body>
</html>
`;
    fs.writeFileSync(path.join(dir, slug + ".html"), html, "utf8");
    made++;
  });

  const out = "/* صفحات النوتات — بتتولد من tools/notes-build.js من data.js. */\n" +
    "window.QAROURA_NOTES = " + JSON.stringify(data, null, 0) + ";\n";
  fs.writeFileSync(path.join(ROOT, "notes-data.js"), out, "utf8");
  console.log("note pages:", made, "notes with >=%d perfumes, date %s", MIN_COUNT, TODAY);
}

main();
