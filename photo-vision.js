/*!
 * قارورة Qaroura — «دوّر بصورة» بالسيرفر.
 *
 * الصورة بتتبعت للـ Cloudflare Worker (worker/qaroura-vision.js)، الموديل بيقرا
 * الاسم من الليبل، والنتيجة بترجع مطابقة على كتالوج الموقع.
 *
 * لو الإعدادات فاضية (vision-config.js) أو السيرفر مش متاح، بنرجع تلقائي
 * للقراية على الجهاز اللي في perfume-ocr.js — نفس الشكل ونفس النتيجة.
 */
(function () {
  "use strict";

  var cfg = window.QAROURA_VISION || {};
  var ENDPOINT = String(cfg.endpoint || "").trim().replace(/\/+$/, "");
  var TIMEOUT_MS = 25000;
  var MAX_SIDE = 1100;

  function available() {
    return !!ENDPOINT;
  }

  function toDataUrl(source) {
    var w = source.width || source.naturalWidth || 0;
    var h = source.height || source.naturalHeight || 0;
    if (!w || !h) return "";
    var scale = Math.min(1, MAX_SIDE / Math.max(w, h));
    var c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * scale));
    c.height = Math.max(1, Math.round(h * scale));
    var ctx = c.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.82);
  }

  function byId() {
    var map = {};
    var all = window.PERFUMES || [];
    for (var i = 0; i < all.length; i++) map[String(all[i].id)] = all[i];
    return map;
  }

  function toMatches(list) {
    var map = byId();
    var out = [];
    for (var i = 0; i < (list || []).length; i++) {
      var p = map[String(list[i].id)];
      if (p) out.push({ p: p, score: Number(list[i].score) || 0 });
    }
    return out;
  }

  /* الموديل ساعات بيحط خروم بعد النص الحقيقي (وسوم زي <OCR/> وحروف من لغات
     تانية). بنسيب العربي واللاتيني والأرقام بس، ونقصّر السطر. */
  function cleanRead(t) {
    return String(t || "")
      .replace(/<[^>]{0,24}>/g, " ")
      .replace(/[^A-Za-z0-9\u0600-\u06FF\s.,'&\-]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 110);
  }

  function normName(v) {
    return String(v || "")
      .toLowerCase()
      .replace(/[^a-z0-9\u0600-\u06ff]+/g, " ")
      .trim();
  }

  /* لو أفضل مطابقة اسمها جزء من اسم عطر تاني (Le Male مقابل Le Male Elixir)
     ومطابقة التاني قريبة منها، منفتحش صفحة على طول — نعرض الاختيارات.
     السبب: لو الموديل مقراش كلمة «Elixir» من الليبل، أحسن نعرض الاتنين
     بدل ما نفتح النسخة الغلط. */
  function demoteSiblings(matches) {
    if (!matches || matches.length < 2) return matches;
    var top = matches[0];
    var topN = normName(top.p.name);
    if (!topN) return matches;
    for (var i = 1; i < matches.length; i++) {
      var otherN = normName(matches[i].p.name);
      if (otherN.indexOf(topN + " ") === 0 && matches[i].score >= top.score - 0.25) {
        top.score = Math.min(top.score, 0.79);
        break;
      }
    }
    return matches;
  }

  /* لو أفضل مطابقة اسمها جزء من اسم عطر تاني في الكتالوج (Le Male مقابل
     Le Male Elixir)، منفتحش الصفحة على طول: بنعرض الاتنين ونخليه يختار.
     السبب: الموديل ساعات بيقرا «Le Male» من زجاجة إليزير (الكلمة مطبوعة
     صغيرة)، وفتح النسخة الغلط أسوأ من اختيار واحد زيادة. */
  function withCatalogueSiblings(matches) {
    if (!matches || !matches.length) return matches;
    var top = matches[0];
    var topN = normName(top.p.name);
    if (!topN) return matches;
    var seen = {};
    for (var i = 0; i < matches.length; i++) seen[String(matches[i].p.id)] = 1;
    var all = window.PERFUMES || [];
    var siblings = [];
    for (var j = 0; j < all.length; j++) {
      var p = all[j];
      if (!p || seen[String(p.id)]) continue;
      var n = normName(p.name);
      if (n.length > topN.length && n.indexOf(topN + " ") === 0) siblings.push(p);
    }
    if (!siblings.length) return matches;
    siblings.sort(function (a, b) { return normName(a.name).length - normName(b.name).length; });
    top.score = Math.min(top.score, 0.79);
    for (var k = 0; k < siblings.length && matches.length < 4; k++) {
      matches.push({ p: siblings[k], score: 0.7 });
    }
    return matches;
  }

  function read(opts) {
    if (opts.render) opts.render("");
    if (opts.status) opts.status("بنقرا الصورة على السيرفر…", 0.3);

    var dataUrl = "";
    try {
      dataUrl = toDataUrl(opts.usedCrop ? opts.source : opts.img);
    } catch (e) {
      dataUrl = "";
    }
    if (!dataUrl) {
      if (opts.status) opts.status("");
      opts.local();
      return;
    }

    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = setTimeout(function () {
      if (ctrl) ctrl.abort();
    }, TIMEOUT_MS);

    function fallback(msg) {
      clearTimeout(timer);
      if (opts.status) opts.status(msg);
      setTimeout(function () {
        opts.local();
      }, 900);
    }

    fetch(ENDPOINT + "/match", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Qaroura": "1" },
      body: JSON.stringify({ image: dataUrl }),
      signal: ctrl ? ctrl.signal : undefined
    })
      .then(function (res) {
        return res
          .json()
          .catch(function () {
            return null;
          })
          .then(function (body) {
            return { status: res.status, body: body };
          });
      })
      .then(function (res) {
        clearTimeout(timer);
        var body = res.body || {};
        if (res.status === 200 && body.ok) {
          if (opts.status) opts.status("");
          if (opts.finish) {
            opts.finish(
              { raw: cleanRead(body.text), matches: withCatalogueSiblings(demoteSiblings(toMatches(body.matches))), conf: 100 },
              opts.usedCrop,
              opts.side
            );
          }
          return;
        }
        if (res.status === 429) {
          fallback("الخدمة مشغولة دلوقتي — بقراها على جهازك.");
          return;
        }
        if (res.status === 502 || res.status === 504) {
          fallback("السيرفر مش قادر يقرا الصورة دلوقتي — بقراها على جهازك.");
          return;
        }
        if (res.status === 503) {
          fallback("الكتالوج مش متاح للسيرفر — بقراها على جهازك.");
          return;
        }
        fallback("مقدرناش نستخدم السيرفر — بقراها على جهازك.");
      })
      .catch(function () {
        fallback("مفيش اتصال بالسيرفر — بقراها على جهازك.");
      });
  }

  /* ---- شفافية: نقول إن الصورة بتتبعت، ونغيّر النص بس لما الخدمة متظبطة ---- */
  function patchNote() {
    var d = document.getElementById("photoSearchDialog");
    if (!d) return;
    var note = d.querySelector(".psr-note");
    if (!note || note.getAttribute("data-vision") === "1") return;
    note.setAttribute("data-vision", "1");
    note.textContent =
      "الصورة بتبعت لخدمة قراية على السيرفر تقرا اسم العطر من الليبل، ومش بتتخزن هناك. " +
      "لو الخدمة مش متاحة، القراية بتحصل على جهازك زي الأول.";
  }

  function wire() {
    if (!available()) return;
    document.addEventListener(
      "click",
      function (e) {
        var t = e.target;
        if (t && t.closest && t.closest("#photoSearchBtn")) {
          setTimeout(patchNote, 40);
        }
      },
      true
    );
    setTimeout(patchNote, 1200);
  }

  window.QarouraVision = {
    available: available,
    read: read,
    endpoint: function () {
      return ENDPOINT;
    }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire);
  else wire();
})();
