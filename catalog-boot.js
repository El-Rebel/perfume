/*!
 * عطور الموقع — بيضيف العطور اللي اتضافت من الموقع نفسه (Firestore) على الكتالوج
 * قبل ما app.js يشتغل، عشان البحث والفلاتر وقسم مصر يشتغلوا عليها كلها.
 * العطور دي بتتحفظ نسخة منها في المتصفح، فالتحميل بيفضل سريع ومفيش انتظار.
 */
(function () {
  "use strict";

  var KEY = "perfume_catalog_extras_v1";

  var PLACEHOLDER =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 320"><rect width="240" height="320" fill="#f5f3f0"/><rect x="96" y="52" width="48" height="24" rx="6" fill="#c9bfb5"/><rect x="82" y="86" width="76" height="168" rx="16" fill="#e5dfd9"/><rect x="104" y="120" width="32" height="60" rx="6" fill="#fdfaf1" stroke="#c9bfb5"/></svg>'
    );

  function normalize(p) {
    if (!p || typeof p !== "object" || !p.id) return null;
    if (!p.image) p.image = PLACEHOLDER;
    if (!Array.isArray(p.seasons)) p.seasons = [];
    if (!Array.isArray(p.notes)) p.notes = [];
    if (!p.pyramid || typeof p.pyramid !== "object") p.pyramid = { top: [], heart: [], base: [] };
    if (!Array.isArray(p.pyramid.top)) p.pyramid.top = [];
    if (!Array.isArray(p.pyramid.heart)) p.pyramid.heart = [];
    if (!Array.isArray(p.pyramid.base)) p.pyramid.base = [];
    if (typeof p.longevity !== "number") p.longevity = 70;
    if (typeof p.projection !== "number") p.projection = 70;
    if (!p.family) p.family = "عنبر وفانيلا";
    if (!p.concentration) p.concentration = "EDP";
    if (p.priceVerified !== true) p.priceVerified = false;
    if (typeof p.price !== "number") p.price = 0;
    if (typeof p.sizeMl !== "number") p.sizeMl = 0;
    if (p.year === undefined || p.year === null) p.year = "";
    if (typeof p.perfumer !== "string") p.perfumer = "";
    if (typeof p.description !== "string") p.description = "";
    if (typeof p.brand !== "string") p.brand = "";
    if (typeof p.name !== "string") p.name = "";
    p._extra = true;
    return p;
  }

  function boot() {
    var base = window.PERFUMES;
    if (!Array.isArray(base)) return;
    var list;
    try {
      list = JSON.parse(window.localStorage.getItem(KEY) || "[]");
    } catch (e) {
      list = [];
    }
    if (!Array.isArray(list) || !list.length) return;
    var seen = {};
    for (var i = 0; i < base.length; i++) seen[base[i].id] = 1;
    for (var j = 0; j < list.length; j++) {
      var p = normalize(list[j]);
      if (!p || seen[p.id]) continue;
      if (window.CATEGORY_META && !window.CATEGORY_META[p.category]) p.category = "unisex";
      base.push(p);
      seen[p.id] = 1;
    }
    window.PERFUMES = base;
  }

  boot();
})();
