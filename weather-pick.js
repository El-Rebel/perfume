/*!
 * «جو النهاردة» — اقتراح عطور على حسب جو الزائر.
 *
 * بنسأل المتصفح عن موقع الزائر مرة واحدة في الجلسة (بعد ما الصفحة تبقى جاهزة)،
 * ولو وافق بنجيب الجو لنقطته من Open-Meteo واسم المكان من OpenStreetMap.
 * لو رفض أو حصل خطأ أو الشبكة قعدت، بنرجع للمنصورة زي الأول وبنكمل في صمت —
 * مفيش رسالة خطأ ولا طلب موقع تاني.
 * وبعدين بنختار ٣ عطور من الكتالوج تناسب الجو: حار / معتدل / بارد.
 */
(function () {
  "use strict";

  var CITY = "المنصورة";
  var LAT = 31.0409;
  var LON = 31.3785;
  var CACHE_KEY = "qaroura_weather_v2";
  var CACHE_MS = 30 * 60 * 1000;
  var GEO_KEY = "qaroura_geo_v1";      /* قرار الموقع لسهولة الجلسة: مرفوض / إحداثيات */
  var GEO_MS = 5 * 60 * 1000;          /* بنسأل مرة واحدة بس في الجلسة، مهما حصل */
  var GEO_WAIT = 4500;                 /* أقصى انتظار لرد المتصفح */
  var GEO_DELAY = 1200;                /* مش بنسأل قبل ما الصفحة تبقى قابلة للاستخدام */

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
    ".wx-loc-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:10px;overflow:hidden;transition:max-height var(--dur) var(--ease),opacity var(--dur) var(--ease),margin var(--dur) var(--ease);max-height:90px;opacity:1}",
    ".wx-loc-row.is-going{max-height:0;opacity:0;margin-top:0}",
    ".wx-loc{display:inline-flex;align-items:center;gap:7px;min-height:36px;padding:0 16px;border-radius:999px;border:1px solid var(--brand-accent);background:#fff;color:var(--brand-accent-deep);font-family:inherit;font-size:12.5px;font-weight:600;cursor:pointer;transition:background var(--dur) var(--ease),color var(--dur) var(--ease)}",
    ".wx-loc:hover{background:var(--brand-accent);color:var(--brand-ink)}",
    ".wx-loc:focus-visible{outline:2px solid var(--gold);outline-offset:3px}",
    ".wx-loc[disabled]{opacity:.6;cursor:default}",
    ".wx-loc svg{width:15px;height:15px;stroke:currentColor;fill:none;stroke-width:1.8;flex-shrink:0}",
    ".wx-loc-note{margin:0;font-size:11.5px;line-height:1.6;color:#a9482f;flex:1 1 100%}",
    "@media (prefers-reduced-motion: reduce){.wx-loc-row,.wx-loc{transition:none!important}}",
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

  function chipHtml() {
    return (
      '<div class="wx-loc-row" id="wxLocRow">' +
      '<button type="button" class="wx-loc" id="wxLocBtn">' +
      '<svg viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11Z"/><circle cx="12" cy="10" r="2.6"/></svg>' +
      "شغّل الجو على موقعك</button>" +
      '<p class="wx-loc-note" id="wxLocNote" hidden></p>' +
      "</div>"
    );
  }

  function wireChip() {
    var btn = document.getElementById("wxLocBtn");
    if (!btn || btn._wx) return;
    btn._wx = 1;
    btn.addEventListener("click", onChipTap);
  }

  function dropChip() {
    var row = document.getElementById("wxLocRow");
    if (!row) return;
    row.classList.add("is-going");
    setTimeout(function () {
      if (row.parentNode) row.parentNode.removeChild(row);
    }, 240);
  }

  function onChipTap() {
    var btn = document.getElementById("wxLocBtn");
    var note = document.getElementById("wxLocNote");
    if (note) {
      note.hidden = true;
      note.textContent = "";
    }
    if (btn) {
      btn.disabled = true;
      btn.textContent = "بنجيب موقعك…";
    }
    askPosition(function (pos) {
      if (!pos) {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML =
            '<svg viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
            '<path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11Z"/><circle cx="12" cy="10" r="2.6"/></svg>' +
            "شغّل الجو على موقعك";
        }
        if (note) {
          note.textContent = "المتصفح مانع الموقع — اسمح بيه من إعداداته.";
          note.hidden = false;
        }
        return;
      }
      saveGeo({ ok: true, lat: pos.lat, lon: pos.lon });
      startWithPlace(pos, true);
    });
  }

  function paint(sec, data, place, credit, fallback) {
    var t = Math.round(data.temperature);
    var rule = RULES[bucket(t)];
    var picks = pickFor(rule, t, data.humidity);
    if (!picks.length) return;

    sec.querySelector(".wx-head").innerHTML =
      "<strong>جو النهاردة في " + esc(place || CITY) + "</strong><span>" + esc(credit || "من Open-Meteo") + "</span>";
    sec.querySelector(".wx-now").innerHTML =
      '<span class="wx-temp">' + fmt(t) + "°</span><span>" + esc(weatherText(data.code)) +
      " · رطوبة " + fmt(data.humidity) + "% · جو " + esc(rule.label) + " — العطور دي تناسبه:</span>";
    sec.querySelector(".wx-list").innerHTML = picks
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
      .join("");

    /* الخانة بتظهر بس لما الكارت واقع على المنصورة، وبتنطبق بنفس ارتفاعها عشان مفيش قفزة */
    var row = document.getElementById("wxLocRow");
    if (fallback && !row) {
      sec.insertAdjacentHTML("beforeend", chipHtml());
      wireChip();
    } else if (!fallback && row) {
      dropChip();
    }
  }

  function render(data, place, credit, fallback) {
    var sec = document.getElementById("wxCard");
    if (sec) {
      paint(sec, data, place, credit, fallback);
      return;
    }
    var hero = document.querySelector(".catalog-container .hero");
    if (!hero) return;
    sec = document.createElement("section");
    sec.id = "wxCard";
    sec.className = "wx-card";
    sec.innerHTML =
      '<div class="wx-head"></div><p class="wx-now"></p><div class="wx-list"></div>';
    var daily = document.getElementById("psDaily");
    var anchor = daily || hero;
    anchor.parentNode.insertBefore(sec, anchor.nextSibling);
    /* مستمع واحد على القايمة بدل ما نربط كل صف لوحده مع كل تحديث */
    sec.addEventListener("click", function (e) {
      var btn = e.target && e.target.closest ? e.target.closest("[data-wx-open]") : null;
      if (!btn) return;
      document.dispatchEvent(new CustomEvent("perfume-open", { detail: { id: btn.getAttribute("data-wx-open") } }));
    });
    paint(sec, data, place, credit, fallback);
  }

  function fromCache(loc) {
    try {
      var raw = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null");
      if (raw && raw.loc === loc && Date.now() - raw.at < CACHE_MS) return raw;
    } catch (e) {}
    return null;
  }

  function saveCache(obj) {
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify(Object.assign({ at: Date.now() }, obj)));
    } catch (e) {}
  }

  /* قرار الموقع بيتحفظ للجلسة كلها: مفيش سؤال موقع تاني ولا تنقّل بين الصفحات */
  function readGeo() {
    try {
      var raw = JSON.parse(sessionStorage.getItem(GEO_KEY) || "null");
      if (raw && Date.now() - raw.at < 24 * 60 * 60 * 1000) return raw;
    } catch (e) {}
    return null;
  }

  function saveGeo(obj) {
    try {
      sessionStorage.setItem(GEO_KEY, JSON.stringify(Object.assign({ at: Date.now() }, obj)));
    } catch (e) {}
  }

  function askPosition(cb) {
    if (!navigator.geolocation) return cb(null);
    var done = false;
    function finish(v) {
      if (done) return;
      done = true;
      cb(v);
    }
    var timer = setTimeout(function () { finish(null); }, GEO_WAIT);
    try {
      navigator.geolocation.getCurrentPosition(
        function (pos) {
          clearTimeout(timer);
          finish({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        },
        function () {
          clearTimeout(timer);
          finish(null);
        },
        { enableHighAccuracy: false, timeout: GEO_WAIT, maximumAge: GEO_MS }
      );
    } catch (e) {
      clearTimeout(timer);
      finish(null);
    }
  }

  /* اسم المكان من OpenStreetMap (مجاني ومن غير مفتاح) — بيدور على أقرب مدينة */
  function placeName(lat, lon, cb) {
    var url =
      "https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=ar" +
      "&lat=" + encodeURIComponent(lat) + "&lon=" + encodeURIComponent(lon);
    fetch(url)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var a = (j && j.address) || {};
        var name = a.city || a.town || a.village || a.municipality || a.county || a.state || (j && j.name) || "";
        cb(String(name || "").trim());
      })
      .catch(function () { cb(""); });
  }

  function fetchWeather(lat, lon, loc, place, credit) {
    var fallback = loc === "mansoura";
    var cached = fromCache(loc);
    if (cached) {
      render(cached, place, credit, fallback);
      return;
    }
    var url =
      "https://api.open-meteo.com/v1/forecast?latitude=" + lat + "&longitude=" + lon +
      "&current=temperature_2m,relative_humidity_2m,weather_code&timezone=auto";
    fetch(url)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (!j || !j.current) {
          if (loc !== "mansoura") fetchWeather(LAT, LON, "mansoura", CITY, "من Open-Meteo");
          return;
        }
        var data = {
          temperature: j.current.temperature_2m,
          humidity: j.current.relative_humidity_2m,
          code: j.current.weather_code,
          loc: loc
        };
        saveCache(data);
        render(data, place, credit, fallback);
      })
      .catch(function () {
        /* من غير نت؟ مفيش كارت. مش هنخترع جو. */
        if (loc !== "mansoura") fetchWeather(LAT, LON, "mansoura", CITY, "من Open-Meteo");
      });
  }

  function startWithPlace(coords) {
    var loc = "geo:" + coords.lat.toFixed(2) + "," + coords.lon.toFixed(2);
    placeName(coords.lat, coords.lon, function (name) {
      if (name) fetchWeather(coords.lat, coords.lon, loc, name, "الجو من Open-Meteo · الاسم من OpenStreetMap");
      /* الاسم مش متاح؟ منخترعش مكان — بنقول «موقعك» والجو بتاعه هو */
      else fetchWeather(coords.lat, coords.lon, loc, "موقعك", "الجو من Open-Meteo");
    });
  }

  function load() {
    injectCss();
    var geo = readGeo();
    if (geo && geo.ok && geo.lat != null) return startWithPlace(geo);
    if (geo && !geo.ok) return fetchWeather(LAT, LON, "mansoura", CITY, "من Open-Meteo");

    /* أول مرة في الجلسة: بنسأل بعد ما الصفحة تبقى جاهزة، ومرة واحدة بس */
    setTimeout(function () {
      askPosition(function (pos) {
        if (!pos) {
          saveGeo({ ok: false });
          fetchWeather(LAT, LON, "mansoura", CITY, "من Open-Meteo");
          return;
        }
        saveGeo({ ok: true, lat: pos.lat, lon: pos.lon });
        startWithPlace(pos);
      });
    }, GEO_DELAY);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", load);
  else load();
})();
