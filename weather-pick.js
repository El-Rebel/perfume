/*!
 * «جو النهاردة» — اقتراح عطور على حسب جو المنصورة.
 *
 * بيجيب درجة الحرارة والرطوبة من Open-Meteo (مجاني ومفتوح، من غير مفتاح)،
 * وبعدين يختار ٣ عطور من الكتالوج تناسب الجو: حار / معتدل / بارد.
 * لو الشبكة قعدت، الكارت مش بيظهر خالص — مفيش أرقام مخترعة.
 */
(function () {
  "use strict";

  var CITY = "المنصورة";
  var LAT = 31.0409;
  var LON = 31.3785;
  var CACHE_KEY = "qaroura_weather_v1";
  var CACHE_MS = 30 * 60 * 1000;

  var CSS = [
    ".wx-card{margin:0 0 30px;padding:16px 18px;border:1px solid var(--border);border-radius:var(--radius-lg);background:linear-gradient(180deg,#f7f9fb,#fff)}",
    ".wx-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px}",
    ".wx-head strong{font-size:13px;letter-spacing:.02em;color:var(--slate-ink)}",
    ".wx-head span{font-size:11.5px;color:var(--muted-light)}",
    ".wx-now{display:flex;align-items:center;gap:10px;margin:0 0 12px;font-size:13.5px;color:var(--espresso)}",
    ".wx-temp{font-size:22px;font-weight:800;font-variant-numeric:tabular-nums}",
    ".wx-list{display:flex;flex-direction:column;gap:8px}",
    ".wx-item{display:flex;align-items:center;gap:10px;width:100%;padding:8px;border:1px solid var(--border);border-radius:12px;background:#fff;font-family:inherit;text-align:right;cursor:pointer;transition:transform var(--dur) var(--ease),box-shadow var(--dur) var(--ease),border-color var(--dur) var(--ease)}",
    ".wx-item:hover,.wx-item:focus-visible{transform:translateY(-3px);box-shadow:var(--shadow-md);border-color:rgba(59,45,38,.18)}",
    ".wx-item:focus-visible{outline:2px solid var(--gold);outline-offset:3px}",
    ".wx-item img{width:38px;height:48px;object-fit:cover;border-radius:8px;background:var(--surface);flex-shrink:0;transition:transform var(--dur) var(--ease)}",
    ".wx-item:hover img{transform:scale(1.05)}",
    ".wx-body{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:2px}",
    ".wx-name{font-size:13px;color:var(--espresso);font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".wx-meta{font-size:11.5px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".wx-why{font-size:10.5px;color:var(--slate-ink)}",
    "@media (prefers-reduced-motion: reduce){.wx-item,.wx-item:hover,.wx-item:focus-visible,.wx-item img{transform:none!important;transition:none!important}}"
  ].join("\n");

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function fmt(n) {
    return Number(n || 0).toLocaleString("en-US");
  }

  function injectCss() {
    if (document.getElementById("wxStyles")) return;
    var st = document.createElement("style");
    st.id = "wxStyles";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function weatherText(code) {
    if (code === 0) return "صافي";
    if (code >= 1 && code <= 3) return "غائم جزئي";
    if (code === 45 || code === 48) return "شبورة";
    if (code >= 51 && code <= 57) return "رذاذ";
    if (code >= 61 && code <= 67) return "مطر";
    if (code >= 71 && code <= 77) return "تلج";
    if (code >= 80 && code <= 82) return "زخات مطر";
    if (code >= 95) return "عواصف رعدية";
    return "جو عادي";
  }

  /* بنية الاختيار: درجة الحرارة تحدّد الموسم، والرطوبة تظبّط الاختيار */
  function bucket(t) {
    if (t >= 30) return "hot";
    if (t <= 18) return "cold";
    return "mild";
  }

  var RULES = {
    hot: { label: "حار", seasons: ["صيفي", "طول السنة"], families: ["منعش وأزرق", "أخضر وحمضيات"] },
    mild: { label: "معتدل", seasons: ["ربيعي", "خريفي", "طول السنة"], families: ["منعش وأزرق", "عنبر وفانيلا"] },
    cold: { label: "بارد", seasons: ["شتوي", "خريفي"], families: ["عنبر وفانيلا", "عود وتبغ"] }
  };

  function acct() {
    return window.PerfumeAccount || null;
  }

  function tasteInfo() {
    var a = acct();
    var out = { liked: new Set(), disliked: new Set(), rated: {} };
    if (!a || !a.ready || !a.ready() || !a.profile) return out;
    var prof = a.profile() || {};
    (prof.notes || []).forEach(function (n) {
      if (!n || !n.rating) return;
      out.rated[n.id] = n.rating;
      var p = (window.PERFUMES || []).filter(function (x) { return x.id === n.id; })[0];
      if (!p) return;
      var notes = (p.notes || []).concat((p.pyramid && (p.pyramid.top || []).concat(p.pyramid.heart || [], p.pyramid.base || [])) || []);
      notes.forEach(function (x) {
        if (n.rating >= 4) out.liked.add(x);
        else if (n.rating <= 2) out.disliked.add(x);
      });
    });
    return out;
  }

  function favorites() {
    try {
      var raw = localStorage.getItem("perfume_catalog_favorites_v1");
      var arr = JSON.parse(raw || "[]");
      return new Set(Array.isArray(arr) ? arr : []);
    } catch (e) {
      return new Set();
    }
  }

  function pickFor(rule, temp, humidity) {
    var taste = tasteInfo();
    var favs = favorites();
    var all = (window.PERFUMES || []).filter(function (p) {
      return p && p.category !== "women" && p.inEgypt !== false && p.price;
    });
    var scored = [];
    all.forEach(function (p) {
      var notes = (p.notes || []).concat((p.pyramid && (p.pyramid.top || []).concat(p.pyramid.heart || [], p.pyramid.base || [])) || []);
      var score = 0;
      var why = [];
      if (rule.families.indexOf(p.family) >= 0) { score += 2; why.push("عيلته " + p.family + " مناسبة للجو " + rule.label); }
      if ((p.seasons || []).indexOf(rule.seasons[0]) >= 0) { score += 2; why.push("موسمه " + rule.seasons[0] + " وده جو " + rule.label); }
      else if ((p.seasons || []).some(function (s) { return rule.seasons.indexOf(s) >= 0; })) { score += 1.2; why.push("من مواسم " + rule.label); }
      notes.forEach(function (n) {
        if (taste.liked.has(n)) score += 0.8;
        if (taste.disliked.has(n)) score -= 1.2;
      });
      if (favs.has(p.id)) score += 2;
      var r = taste.rated[p.id];
      if (r >= 4) score += 2;
      if (r && r <= 2) score -= 4;
      if (humidity >= 70 && (p.family === "منعش وأزرق" || p.family === "أخضر وحمضيات")) score += 0.8;
      if (humidity < 40 && (p.family === "عنبر وفانيلا" || p.family === "عود وتبغ")) score += 0.6;
      if (!why.length) why.push(p.family || "من الكتالوج");
      scored.push({ p: p, score: score, why: why });
    });
    scored.sort(function (a, b) { return b.score - a.score; });
    var out = [];
    var brands = {};
    var usedWhy = {};
    for (var i = 0; i < scored.length && out.length < 3; i++) {
      var s = scored[i];
      if (brands[s.p.brand]) continue;
      brands[s.p.brand] = 1;
      /* منكررش نفس السبب تلات مرات — بناخد أول سبب لسه ما اتقالش */
      var reason = s.why.filter(function (w) { return !usedWhy[w]; })[0] || s.why[0];
      usedWhy[reason] = 1;
      out.push({ p: s.p, score: s.score, why: reason });
    }
    return out;
  }

  function render(data) {
    if (document.getElementById("wxCard")) return;
    var hero = document.querySelector(".catalog-container .hero");
    if (!hero) return;
    var t = Math.round(data.temperature);
    var rule = RULES[bucket(t)];
    var picks = pickFor(rule, t, data.humidity);
    if (!picks.length) return;

    var sec = document.createElement("section");
    sec.id = "wxCard";
    sec.className = "wx-card";
    sec.innerHTML =
      '<div class="wx-head"><strong>جو النهاردة في ' + esc(CITY) + "</strong><span>من Open-Meteo</span></div>" +
      '<p class="wx-now"><span class="wx-temp">' + fmt(t) + "°</span><span>" + esc(weatherText(data.code)) +
      " · رطوبة " + fmt(data.humidity) + "% · جو " + esc(rule.label) + " — العطور دي تناسبه:</span></p>" +
      '<div class="wx-list">' +
      picks
        .map(function (s) {
          var p = s.p;
          return (
            '<button type="button" class="wx-item" data-wx-open="' + esc(p.id) + '">' +
            '<img src="' + esc(p.image || "") + '" alt="" loading="lazy" />' +
            '<span class="wx-body">' +
            '<span class="wx-name">' + esc(p.name) + "</span>" +
            '<span class="wx-meta">' + esc(p.brand) + (p.price ? " · " + fmt(p.price) + " ج.م" : "") + "</span>" +
            '<span class="wx-why">' + esc(s.why) + "</span>" +
            "</span></button>"
          );
        })
        .join("") +
      "</div>";

    var daily = document.getElementById("psDaily");
    var anchor = daily || hero;
    anchor.parentNode.insertBefore(sec, anchor.nextSibling);

    sec.querySelectorAll("[data-wx-open]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        document.dispatchEvent(new CustomEvent("perfume-open", { detail: { id: btn.getAttribute("data-wx-open") } }));
      });
    });
  }

  function fromCache() {
    try {
      var raw = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null");
      if (raw && Date.now() - raw.at < CACHE_MS) return raw;
    } catch (e) {}
    return null;
  }

  function saveCache(obj) {
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify(Object.assign({ at: Date.now() }, obj)));
    } catch (e) {}
  }

  function load() {
    injectCss();
    var cached = fromCache();
    if (cached) {
      render(cached);
      return;
    }
    var url =
      "https://api.open-meteo.com/v1/forecast?latitude=" + LAT + "&longitude=" + LON +
      "&current=temperature_2m,relative_humidity_2m,weather_code&timezone=Africa%2FCairo";
    fetch(url)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || !j.current) return;
        var data = {
          temperature: j.current.temperature_2m,
          humidity: j.current.relative_humidity_2m,
          code: j.current.weather_code
        };
        saveCache(data);
        render(data);
      })
      .catch(function () {
        /* من غير نت؟ مفيش كارت. مش هنخترع جو. */
      });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", load);
  else load();
})();
