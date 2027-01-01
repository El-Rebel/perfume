#!/usr/bin/env node
/*!
 * صفحات البراندات — بيت لكل براند في الكتالوج.
 *
 * الصفحة بتقول: البيت، بصمته (أكتر عيلة عطرية وأكتر نوتات متكررة في عطوره)،
 * عطوره في الكتالوج، وأرخص سعر متحقق من متجر مصري من عطور البيت.
 * كل ده محسوب من data.js و store-prices-data.js — مفيش معلومة من بره.
 */
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SITE = "https://el-rebel.github.io/perfume";
const TODAY = new Date().toISOString().slice(0, 10);
const MIN_PERFUMES = 2;

global.window = {};
require(path.join(ROOT, "data.js"));
const P = global.window.PERFUMES || [];
try { require(path.join(ROOT, "store-prices-data.js")); } catch (e) {}
const STORE = global.window.QAROURA_STORE_PRICES || {};
const META = global.window.QAROURA_STORE_META || { stores: {} };

const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmt = (n) => Number(n || 0).toLocaleString("en-US");

function slugOf(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/[\u0600-\u06FF]/g, (ch) => "u" + ch.charCodeAt(0).toString(16)) || "brand";
}

function notesOf(p) {
  const s = new Set(p.notes || []);
  const py = p.pyramid || {};
  ["top", "heart", "base"].forEach((k) => (py[k] || []).forEach((n) => s.add(n)));
  return s;
}

function cheapestOffer(list) {
  let best = null;
  list.forEach((p) => {
    (STORE[p.id] || []).forEach((o) => {
      if (!best || o.p < best.price) best = { price: o.p, store: o.s, url: o.u, size: o.m, perfume: p, cond: o.c };
    });
  });
  return best;
}

const groups = new Map();
P.forEach((p) => {
  const key = (p.brandEn || p.brand || "").trim();
  if (!key) return;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(p);
});

const dir = path.join(ROOT, "b");
fs.mkdirSync(dir, { recursive: true });
const index = [];

groups.forEach((list, brand) => {
  if (list.length < MIN_PERFUMES) return;
  const arabicName = list.find((p) => p.brand) ? list[0].brand : "";
  const famCount = {};
  const noteCount = {};
  list.forEach((p) => {
    if (p.family) famCount[p.family] = (famCount[p.family] || 0) + 1;
    notesOf(p).forEach((n) => (noteCount[n] = (noteCount[n] || 0) + 1));
  });
  const topFams = Object.entries(famCount).sort((a, b) => b[1] - a[1]).slice(0, 2);
  const topNotes = Object.entries(noteCount).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const offer = cheapestOffer(list);
  const slug = slugOf(brand);
  const cheapestInCatalogue = list.filter((p) => p.price).sort((a, b) => a.price - b.price)[0];

  const signature = topFams.length
    ? "أكتر عيلة بتتكرر في عطوره: " + topFams.map(([f, c]) => f + " (" + fmt(c) + ")").join(" و ")
    : "";
  const notesLine = topNotes.length
    ? "أكتر نوتات بتتكرر: " + topNotes.map(([n, c]) => n + " (" + fmt(c) + ")").join(" · ")
    : "";

  const rows = list
    .slice()
    .sort((a, b) => (b.price || 0) - (a.price || 0))
    .map((p) => '<li><a href="/perfume/p/' + encodeURIComponent(p.id) + '.html">' + esc(p.name) +
      "<span>" + esc(p.family || "") + (p.price ? " · " + fmt(p.price) + " ج.م" : "") + "</span></a></li>")
    .join("");

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head>
<meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(brand)} — ${fmt(list.length)} عطر في كتالوج قارورة</title>
<meta name="description" content="${esc(brand)}${arabicName ? " (" + esc(arabicName) + ")" : ""}: ${fmt(list.length)} عطر في الكتالوج${offer ? "، وأرخص سعر متحقق من متجر مصري " + fmt(offer.price) + " ج.م" : ""}." />
<link rel="canonical" href="${SITE}/b/${slug}.html" />
<meta property="og:type" content="website" /><meta property="og:title" content="${esc(brand)} — قارورة" />
<meta property="og:url" content="${SITE}/b/${slug}.html" /><meta property="og:locale" content="ar_EG" />
<link rel="icon" type="image/png" sizes="48x48" href="/perfume/icons/icon-48.png" />
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&display=swap" rel="stylesheet" />
<link rel="stylesheet" href="/perfume/p/seo.css" />
<script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org", "@type": "Brand", name: brand,
    url: SITE + "/b/" + slug + ".html", description: signature + " " + notesLine
  })}</script>
</head><body><div class="wrap">
<div class="top"><a href="/perfume/">قارورة Qaroura</a><span class="crumb"><a href="/perfume/all.html">كل العطور</a></span></div>
<h1>${esc(brand)}</h1>
<p class="brand">${esc(arabicName || "")}${arabicName ? " · " : ""}${fmt(list.length)} عطر في الكتالوج</p>
${signature ? '<p class="desc">' + esc(signature) + "</p>" : ""}
${notesLine ? '<p class="desc">' + esc(notesLine) + "</p>" : ""}
${offer
      ? '<p class="desc"><strong>أرخص سعر متحقق من متجر مصري:</strong> ' + fmt(offer.price) + " ج.م" +
        (offer.size ? " · " + fmt(offer.size) + " مل" : "") + " — " + esc((META.stores[offer.store] || {}).name || offer.store) +
        ' · <a href="' + esc(offer.url) + '" rel="nofollow noopener">صفحة المنتج عند المتجر</a>' +
        (offer.cond === "w" ? " (بدون علبة)" : "") + "</p>"
      : '<p class="desc">مفيش سعر متحقق من متجر مصري لعطور البيت دي لحد الآن.</p>'}
${cheapestInCatalogue ? '<p class="note">أرخص سعر في الكتالوج: ' + fmt(cheapestInCatalogue.price) + " ج.م (" + esc(cheapestInCatalogue.name) + ") — سعر تقديري.</p>" : ""}
<h2>عطور ${esc(brand)} في الكتالوج</h2>
<ul class="links">${rows}</ul>
<a class="cta" href="/perfume/">افتح الكتالوج كامل</a>
<footer>قارورة — الصفحة دي محسوبة من كتالوج الموقع نفسه. الأسعار التقديرية مش أسعار متاجر.</footer>
</div></body></html>
`;
  fs.writeFileSync(path.join(dir, slug + ".html"), html, "utf8");
  index.push({ slug, brand, arabicName, count: list.length, offer: offer ? offer.price : null });
});

fs.writeFileSync(path.join(ROOT, "brands-data.js"), "window.QAROURA_BRANDS = " + JSON.stringify(index, null, 0) + ";\n", "utf8");
console.log("brand pages:", index.length, "of", groups.size, "brands, date", TODAY);
