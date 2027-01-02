#!/usr/bin/env node
/*!
 * صفحات القوايم — قوايم بتتبني من بيانات الكتالوج نفسه.
 * كل قايمة بتقول على أي أساس اترتبت، ومفيش رقم أو ترتيب من بره البيانات.
 *
 * التشغيل: node tools/collections-build.js
 */
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SITE = "https://el-rebel.github.io/perfume";
const TODAY = new Date().toISOString().slice(0, 10);

global.window = {};
require(path.join(ROOT, "data.js"));
const P = global.window.PERFUMES || [];
try { require(path.join(ROOT, "store-prices-data.js")); } catch (e) {}
const STORE = global.window.QAROURA_STORE_PRICES || {};

const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmt = (n) => Number(n || 0).toLocaleString("en-US");
const has = (p, s) => (p.seasons || []).indexOf(s) >= 0;

function cheapest(p) {
  const rows = (STORE[p.id] || []).slice();
  if (!rows.length) return null;
  const same = p.sizeMl ? rows.filter((r) => r.m === p.sizeMl) : [];
  return (same.length ? same : rows).sort((a, b) => a.p - b.p)[0];
}
function priceOf(p) {
  const o = cheapest(p);
  if (o) return o.p;
  return p.price && p.priceVerified ? p.price : null;
}

const LISTS = [
  {
    slug: "longest-lasting",
    title: "أطول العطور ثباتاً",
    basis: "مرتّبة على مقياس الثبات التقديري في الكتالوج (مش قياس معملي).",
    pick: () => P.filter((p) => p.longevity >= 80).sort((a, b) => (b.longevity || 0) - (a.longevity || 0)),
    line: (p) => "ثبات تقديري " + (p.longevity || "?") + "%",
    limit: 40
  },
  {
    slug: "winter",
    title: "أحسن عطور للشتا",
    basis: "العطور اللي الكتالوج مسجّلها كشتوي أو خريفي، مرتّبة على الثبات التقديري.",
    pick: () => P.filter((p) => (has(p, "شتوي") || has(p, "خريفي")) && p.longevity).sort((a, b) => (b.longevity || 0) - (a.longevity || 0)),
    line: (p) => (p.family || "") + " · " + (p.seasons || []).join(" · "),
    limit: 40
  },
  {
    slug: "summer",
    title: "أحسن عطور للصيف",
    basis: "العطور المسجّلة صيفي أو طول السنة، مرتّبة على الثبات التقديري.",
    pick: () => P.filter((p) => (has(p, "صيفي") || has(p, "طول السنة")) && p.longevity).sort((a, b) => (b.longevity || 0) - (a.longevity || 0)),
    line: (p) => (p.family || "") + " · " + (p.seasons || []).join(" · "),
    limit: 40
  },
  {
    slug: "office",
    title: "عطور هادية للشغل",
    basis: "العطور اللي فوحانها التقديري 75% أو أقل — يعني أقرب للجلد ومش هتزعج حد في مكتب.",
    pick: () => P.filter((p) => p.projection && p.projection <= 75).sort((a, b) => (a.projection || 0) - (b.projection || 0)),
    line: (p) => "فوحان تقديري " + (p.projection || "?") + "% · " + (p.family || ""),
    limit: 40
  },
  {
    slug: "mirrors",
    title: "بدائل وميرورات أرخص",
    basis: "العطور اللي الكتالوج مسجّل إنها ميرور لعطر تاني، مرتّبة من الأرخص للأغلى بسعر الكتالوج.",
    pick: () => P.filter((p) => /^ميرور لـ/.test(p.familyLine || "") && p.price).sort((a, b) => a.price - b.price),
    line: (p) => (p.familyLine || "") + " · " + fmt(p.price) + " ج.م",
    limit: 60
  },
  {
    slug: "cheap-good",
    title: "أرخص عطور كويسة",
    basis: "السعر في الكتالوج ٢٥٠٠ ج.م أو أقل، والثبات التقديري ٧٥% أو أعلى — مرتّبة من الأرخص للأغلى. السعر تقديري والسعر النهائي عند المتجر.",
    pick: () =>
      P.filter((p) => priceOf(p) && priceOf(p) <= 2500 && (p.longevity || 0) >= 75)
        .sort((a, b) => priceOf(a) - priceOf(b)),
    line: (p) => fmt(priceOf(p)) + " ج.م · ثبات تقديري " + (p.longevity || "?") + "%",
    limit: 40
  },
  {
    slug: "popular-notes",
    title: "عطور بنوتات مشهورة",
    basis: "العطور اللي فيها أكتر من غيرها من النوتات العشرة الأكتر انتشاراً في الكتالوج، مرتّبة بعدد النوتات المشهورة اللي فيها.",
    pick: () => {
      const freq = new Map();
      P.forEach((p) => {
        const set = new Set([].concat(p.notes || [], (p.pyramid && p.pyramid.top) || [], (p.pyramid && p.pyramid.heart) || [], (p.pyramid && p.pyramid.base) || []));
        set.forEach((n) => freq.set(n, (freq.get(n) || 0) + 1));
      });
      const top = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map((x) => x[0]);
      const countOf = (p) => {
        const set = new Set([].concat(p.notes || [], (p.pyramid && p.pyramid.top) || [], (p.pyramid && p.pyramid.heart) || [], (p.pyramid && p.pyramid.base) || []));
        return top.filter((n) => set.has(n)).length;
      };
      return P.filter((p) => countOf(p) >= 5).sort((a, b) => countOf(b) - countOf(a));
    },
    line: (p) => {
      const freq = new Map();
      P.forEach((q) => {
        const set = new Set([].concat(q.notes || [], (q.pyramid && q.pyramid.top) || [], (q.pyramid && q.pyramid.heart) || [], (q.pyramid && q.pyramid.base) || []));
        set.forEach((n) => freq.set(n, (freq.get(n) || 0) + 1));
      });
      const top = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map((x) => x[0]);
      const set = new Set([].concat(p.notes || [], (p.pyramid && p.pyramid.top) || [], (p.pyramid && p.pyramid.heart) || [], (p.pyramid && p.pyramid.base) || []));
      return top.filter((n) => set.has(n)).slice(0, 3).join(" · ");
    },
    limit: 40
  },
  {
    slug: "under-2000",
    title: "عطور بأقل من ٢٠٠٠ ج.م",
    basis: "مرتّبة على السعر في الكتالوج. السعر تقديري، والسعر الحقيقي هو اللي المتجر بيقوله.",
    pick: () => P.filter((p) => p.price && p.price <= 2000).sort((a, b) => a.price - b.price),
    line: (p) => fmt(p.price) + " ج.م · " + (p.brand || ""),
    limit: 60
  }
];

function page(list, items) {
  const rows = items.map((p) => {
    const pr = priceOf(p);
    return '<li><a href="/perfume/p/' + encodeURIComponent(p.id) + '.html">' + esc(p.name) +
      "<span>" + esc(list.line(p)) + (pr && !list.line(p).includes("ج.م") ? " · " + fmt(pr) + " ج.م" : "") + "</span></a></li>";
  }).join("");
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head>
<meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(list.title)} — قارورة</title>
<meta name="description" content="${esc(list.title)} في كتالوج قارورة: ${items.length} عطر. ${esc(list.basis)}" />
<link rel="canonical" href="${SITE}/c/${list.slug}.html" />
<meta property="og:type" content="website" /><meta property="og:title" content="${esc(list.title)} — قارورة" />
<meta property="og:url" content="${SITE}/c/${list.slug}.html" /><meta property="og:locale" content="ar_EG" />
<link rel="icon" type="image/png" sizes="48x48" href="/perfume/icons/icon-48.png" />
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@300;400;500;600;700&display=swap" rel="stylesheet" />
<link rel="stylesheet" href="/perfume/p/seo.css" />
<script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org", "@type": "CollectionPage", name: list.title,
    url: SITE + "/c/" + list.slug + ".html", inLanguage: "ar",
    isPartOf: { "@type": "WebSite", name: "قارورة Qaroura", url: SITE + "/" },
    mainEntity: { "@type": "ItemList", numberOfItems: items.length,
      itemListElement: items.slice(0, 30).map((p, i) => ({ "@type": "ListItem", position: i + 1, name: p.name, url: SITE + "/p/" + p.id + ".html" })) }
  })}</script>
</head><body><div class="wrap">
<div class="top"><a href="/perfume/">قارورة Qaroura</a><span class="crumb"><a href="/perfume/all.html">كل العطور</a></span></div>
<h1>${esc(list.title)}</h1>
<p class="desc">${esc(list.basis)}</p>
<p class="note">${fmt(items.length)} عطر · بيانات الكتالوج آخر تحديث ${TODAY}</p>
<ul class="links">${rows}</ul>
<a class="cta" href="/perfume/">افتح الكتالوج كامل</a>
<footer>قارورة — القوايم دي بتتبني من بيانات الكتالوج، والثبات والفوحان تقديرات مش قياسات.</footer>
</div></body></html>
`;
}

const dir = path.join(ROOT, "c");
fs.mkdirSync(dir, { recursive: true });
const index = [];
LISTS.forEach((l) => {
  const items = l.pick().slice(0, l.limit || 40);
  if (items.length < 3) return;
  fs.writeFileSync(path.join(dir, l.slug + ".html"), page(l, items), "utf8");
  index.push({ slug: l.slug, title: l.title, count: items.length, basis: l.basis });
  console.log(l.slug, items.length);
});
fs.writeFileSync(path.join(ROOT, "collections-data.js"), "window.QAROURA_COLLECTIONS = " + JSON.stringify(index, null, 0) + ";\n", "utf8");
console.log("collections:", index.length);
