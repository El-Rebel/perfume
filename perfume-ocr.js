/*!
 * من صورة الزجاجة — قراءة اسم العطر من صورة وملء فورم الإضافة
 * كله بيحصل على المتصفح: Tesseract (مفتوح المصدر، من CDN، من غير أي مفتاح API)
 * + مطابقة مع كتالوج الموقع نفسه. مفيش سيرفر ولا خدمة مدفوعة.
 */
(function () {
  "use strict";

  var TESSERACT_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
  var busy = false;

  /* ------------------------------------------------------------------ *
   * أدوات
   * ------------------------------------------------------------------ */
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function toast(msg) {
    var t = document.getElementById("ocrToast");
    if (!t) {
      t = document.createElement("div");
      t.id = "ocrToast";
      t.className = "toast";
      t.style.top = "240px";
      t.setAttribute("role", "status");
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(t._timer);
    t._timer = setTimeout(function () {
      t.hidden = true;
    }, 3600);
  }

  function normText(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[’'`´]/g, "")
      .replace(/[^a-z0-9\u0600-\u06FF\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function toks(s) {
    return normText(s)
      .split(" ")
      .filter(function (t) {
        return t.length > 1;
      });
  }

  function lev(a, b) {
    if (a === b) return 0;
    var m = a.length;
    var n = b.length;
    if (!m) return n;
    if (!n) return m;
    var prev = new Array(n + 1);
    var cur = new Array(n + 1);
    for (var j = 0; j <= n; j++) prev[j] = j;
    for (var i = 1; i <= m; i++) {
      cur[0] = i;
      for (var k = 1; k <= n; k++) {
        cur[k] = Math.min(prev[k] + 1, cur[k - 1] + 1, prev[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1));
      }
      var tmp = prev;
      prev = cur;
      cur = tmp;
    }
    return prev[n];
  }

  function fuzzyHas(tokenSet, word) {
    if (tokenSet.has(word)) return true;
    if (word.length < 5) return false;
    var allow = word.length >= 8 ? 2 : 1;
    var found = false;
    tokenSet.forEach(function (t) {
      if (found) return;
      if (Math.abs(t.length - word.length) <= allow && lev(t, word) <= allow) found = true;
    });
    return found;
  }

  /* ------------------------------------------------------------------ *
   * المطابقة مع الكتالوج
   * ------------------------------------------------------------------ */
  function matchCatalog(text) {
    var lines = String(text || "")
      .split(/[\n\r]+/)
      .map(normText)
      .filter(function (l) {
        return l.length >= 3;
      });
    var wordSet = new Set();
    toks(text).forEach(function (t) {
      wordSet.add(t);
    });
    var all = window.PERFUMES || [];
    var results = [];

    for (var i = 0; i < all.length; i++) {
      var p = all[i];
      var nameT = toks(p.name);
      if (!nameT.length) continue;
      var brandT = toks(p.brandEn || "");
      var nameHit = 0;
      for (var a = 0; a < nameT.length; a++) if (fuzzyHas(wordSet, nameT[a])) nameHit++;
      var brandHit = 0;
      for (var b = 0; b < brandT.length; b++) if (fuzzyHas(wordSet, brandT[b])) brandHit++;

      var tokenScore = 0.75 * (nameHit / nameT.length) + (brandT.length ? 0.25 * (brandHit / brandT.length) : 0);
      if (nameHit === 0) tokenScore = 0;

      /* الاسم كامل في سطر: إما كلمات متتالية، أو السطر كله هو الاسم بالظبط.
         (مش substring، عشان "Lion" ميتطابقش جوه "Million") */
      var lineScore = 0;
      var compact = normText(p.name).replace(/\s+/g, "");
      for (var l = 0; l < lines.length; l++) {
        var line = lines[l];
        if (!line) continue;
        var lt = toks(line);
        if (nameT.length && lt.length >= nameT.length) {
          for (var st = 0; st + nameT.length <= lt.length; st++) {
            var same = true;
            for (var q = 0; q < nameT.length; q++) {
              if (lt[st + q] !== nameT[q]) {
                same = false;
                break;
              }
            }
            if (same) {
              lineScore = 0.85;
              break;
            }
          }
        }
        if (!lineScore && compact.length >= 5 && line.replace(/[^a-z0-9\u0600-\u06FF]+/gi, "") === compact) {
          lineScore = 0.85;
        }
        if (lineScore) break;
      }

      if (nameHit === 0 && lineScore === 0) continue;
      var score = Math.max(tokenScore, lineScore);
      if (score >= 0.6) results.push({ p: p, score: score });
    }

    results.sort(function (x, y) {
      return y.score - x.score;
    });
    return results.slice(0, 4);
  }

  function brandGuess(text) {
    var wordSet = new Set(toks(text));
    var counts = {};
    var best = { name: "", hits: 0 };
    var all = window.PERFUMES || [];
    for (var i = 0; i < all.length; i++) {
      var be = (all[i].brandEn || "").trim();
      if (!be) continue;
      var bt = toks(be);
      if (!bt.length) continue;
      var hit = 0;
      for (var j = 0; j < bt.length; j++) if (fuzzyHas(wordSet, bt[j])) hit++;
      if (hit === bt.length && bt.length > best.hits) {
        best = { name: be, hits: bt.length, ar: all[i].brand || "" };
      }
      counts[be] = counts[be] || 0;
    }
    return best.name ? best : null;
  }

  /* كلمات أسماء العطور في الكتالوج (من غير أسماء الماركات) — بنستخدمها
     عشان نفضّل اسم العطر على اسم البيت في اقتراح البحث بالاسم */
  var _nameToks = null;
  var STOP = { pour: 1, homme: 1, parfum: 1, parfums: 1, eau: 1, de: 1, edp: 1, edt: 1, for: 1, the: 1, spray: 1, ml: 1, collection: 1 };

  function catalogueNameTokens() {
    if (_nameToks) return _nameToks;
    _nameToks = new Set();
    var all = window.PERFUMES || [];
    var brandToks = new Set();
    var i, j;
    for (i = 0; i < all.length; i++) {
      var bt = toks(all[i].brandEn || "");
      for (j = 0; j < bt.length; j++) brandToks.add(bt[j]);
    }
    for (i = 0; i < all.length; i++) {
      var nt = toks(all[i].name || "");
      for (j = 0; j < nt.length; j++) {
        if (nt[j].length >= 4 && !brandToks.has(nt[j]) && !STOP[nt[j]]) _nameToks.add(nt[j]);
      }
    }
    return _nameToks;
  }

  /* بنختار السطر اللي شبه اسم عطر: كلمة موجودة في أسماء الكتالوج الأول،
     وبعدها السطر اللي مش أول سطر (البيت بيتكتب فوق والاسم تحته) */
  function nameGuess(text) {
    var lines = String(text || "")
      .split(/[\n\r]+/)
      .map(function (l) {
        return l.replace(/\s+/g, " ").trim();
      })
      .filter(function (l) {
        return /[a-z\u0600-\u06FF]{3,}/i.test(l) && l.length >= 3;
      });
    if (!lines.length) return "";

    var names = catalogueNameTokens();
    var best = "";
    var bestScore = -1;
    for (var i = 0; i < lines.length; i++) {
      var lt = toks(lines[i]);
      var hit = 0;
      for (var j = 0; j < lt.length; j++) if (names.has(lt[j])) hit++;
      var score = hit * 3 + (i > 0 ? 2 : 0) + Math.min(1, lines[i].length / 24);
      if (score > bestScore) {
        bestScore = score;
        best = lines[i];
      }
    }
    return best.slice(0, 60);
  }

  /* ------------------------------------------------------------------ *
   * الصورة
   * ------------------------------------------------------------------ */
  function prepCanvas(img, maxSide, contrast, minSide, maxUp) {
    var longest = Math.max(img.width, img.height);
    var scale = Math.min(1, maxSide / longest);
    /* الصور الصغيرة (زي صور المنتجات من النت) بنكبّرها شوية عشان الحروف تبقى واضحة للقراءة */
    if (minSide && longest * scale < minSide) scale = Math.min(maxUp || 3, minSide / longest);
    var w = Math.max(1, Math.round(img.width * scale));
    var h = Math.max(1, Math.round(img.height * scale));
    var c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    var ctx = c.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, w, h);
    if (contrast) {
      try {
        var d = ctx.getImageData(0, 0, w, h);
        var px = d.data;
        for (var i = 0; i < px.length; i += 4) {
          var g = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
          g = (g - 128) * 1.35 + 128;
          g = g < 0 ? 0 : g > 255 ? 255 : g;
          px[i] = px[i + 1] = px[i + 2] = g;
        }
        ctx.putImageData(d, 0, 0);
      } catch (e) {
        /* ignore */
      }
    }
    return c;
  }

  /* قص المنطقة الوسطى وتكبيرها: بيغطي صور المنتجات اللي الليبل فيها صغير */
  function prepCanvasCrop(img, frac, maxSide) {
    var cw = Math.round(img.width * frac);
    var ch = Math.round(img.height * frac);
    var sx = Math.round((img.width - cw) / 2);
    var sy = Math.round((img.height - ch) / 2);
    var scale = Math.min(3, maxSide / Math.max(cw, ch));
    var w = Math.max(1, Math.round(cw * scale));
    var h = Math.max(1, Math.round(ch * scale));
    var c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    var ctx = c.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, cw, ch, 0, 0, w, h);
    try {
      var d = ctx.getImageData(0, 0, w, h);
      var px = d.data;
      for (var i = 0; i < px.length; i += 4) {
        var g = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
        g = (g - 128) * 1.45 + 128;
        g = g < 0 ? 0 : g > 255 ? 255 : g;
        px[i] = px[i + 1] = px[i + 2] = g;
      }
      ctx.putImageData(d, 0, 0);
    } catch (e) {
      /* ignore */
    }
    return c;
  }

  /* منطقة محددة من الصورة، بتكبير وتباين أو عكس ألوان */
  function regionCanvas(img, fx, fy, fw, fh, maxSide, contrast, invert) {
    var cw = Math.max(8, Math.round(img.width * fw));
    var ch = Math.max(8, Math.round(img.height * fh));
    var sx = Math.max(0, Math.round(img.width * fx));
    var sy = Math.max(0, Math.round(img.height * fy));
    if (sx + cw > img.width) cw = Math.max(8, img.width - sx);
    if (sy + ch > img.height) ch = Math.max(8, img.height - sy);
    var scale = Math.min(10, maxSide / Math.max(cw, ch));
    var w = Math.max(1, Math.round(cw * scale));
    var h = Math.max(1, Math.round(ch * scale));
    var c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    var ctx = c.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, cw, ch, 0, 0, w, h);
    if (contrast || invert) {
      try {
        var d = ctx.getImageData(0, 0, w, h);
        var px = d.data;
        for (var i = 0; i < px.length; i += 4) {
          var g = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
          if (contrast) g = (g - 128) * 1.45 + 128;
          g = g < 0 ? 0 : g > 255 ? 255 : g;
          if (invert) g = 255 - g;
          px[i] = px[i + 1] = px[i + 2] = g;
        }
        ctx.putImageData(d, 0, 0);
      } catch (e) {
        /* ignore */
      }
    }
    return c;
  }

  /* كلمات الكتالوج نفسه: بنقرّب أي كلمة قريبة منها بدل ما نعتمد على المسافة لوحدها */
  var _vocab = null;
  function vocabSet() {
    if (_vocab) return _vocab;
    _vocab = new Set();
    var all = window.PERFUMES || [];
    for (var i = 0; i < all.length; i++) {
      var nt = toks(all[i].name || "");
      for (var j = 0; j < nt.length; j++) if (nt[j].length >= 4 && !STOP[nt[j]]) _vocab.add(nt[j]);
      var bt = toks(all[i].brandEn || "");
      for (var k = 0; k < bt.length; k++) if (bt[k].length >= 4) _vocab.add(bt[k]);
    }
    return _vocab;
  }

  function snapText(text) {
    var vocab = vocabSet();
    return String(text || "")
      .split(/(\s+)/)
      .map(function (chunk) {
        var raw = chunk.replace(/[^A-Za-z]/g, "");
        if (raw.length < 4) return chunk;
        var w = raw.toLowerCase();
        if (vocab.has(w)) return chunk;
        var limit = w.length <= 5 ? 1 : w.length <= 8 ? 2 : 3;
        var best = null;
        var bestD = 99;
        vocab.forEach(function (v) {
          if (Math.abs(v.length - w.length) > limit) return;
          var d = lev(w, v);
          if (d < bestD) {
            bestD = d;
            best = v;
          }
        });
        if (best && bestD <= limit) return chunk.replace(/[A-Za-z]+/, best);
        return chunk;
      })
      .join("");
  }

  /* بنجرّب كذا قراية (الصورة كلها، الوسط، النص التحتاني، وألوان معكوسة)
     وبناخد أعلى نتيجة مطابقة مع الكتالوج، وبنقف بدري لو النتيجة واثقة */
  /* قد إيه الكلام اللي قاريناه فعلاً بيدعم الاسم ده — عشان التقريب للكلمات
     ميعملش مطابقة وهمية من خربشة */
  function rawSupport(p, raw) {
    var rt = toks(raw);
    var nt = toks(p.name);
    if (!nt.length) return 0;
    var hit = 0;
    for (var i = 0; i < nt.length; i++) {
      if (nt[i].length < 3) {
        hit++;
        continue;
      }
      var tol = nt[i].length <= 5 ? 1 : 2;
      var best = 0;
      for (var j = 0; j < rt.length; j++) {
        if (rt[j] === nt[i]) {
          best = 1;
          break;
        }
        if (Math.abs(rt[j].length - nt[i].length) <= tol && lev(rt[j], nt[i]) <= tol) best = Math.max(best, 0.5);
      }
      hit += best;
    }
    return hit / nt.length;
  }

  /* لازم كلمة من اسم العطر تكون مقروءة بالحرف، مش بالتقريب */
  function exactHit(p, raw) {
    var rt = new Set(toks(raw));
    var nt = toks(p.name);
    var n = 0;
    for (var i = 0; i < nt.length; i++) if (nt[i].length >= 4 && rt.has(nt[i])) n++;
    return n;
  }

  function readBest(img, firstCanvas, progress) {
    var passes = [];
    if (firstCanvas) passes.push({ c: firstCanvas, tag: "crop" });
    passes.push({ c: regionCanvas(img, 0, 0, 1, 1, 1400, true, false), tag: "full" });
    passes.push({ c: regionCanvas(img, 0.19, 0.19, 0.62, 0.62, 1400, true, false), tag: "center" });
    passes.push({ c: regionCanvas(img, 0.1, 0.5, 0.8, 0.5, 1400, true, false), tag: "lower" });
    passes.push({ c: regionCanvas(img, 0, 0, 1, 1, 1400, false, true), tag: "invert" });

    /* الواثق بييجي من القراية الخام بس (مفيش تقريب)، والمقترحات ممكن تساعدها الكلمات */
    var bestConf = null;
    var bestCand = null;
    var bestRaw = "";
    var bestRawConf = 0;
    var i = 0;

    function next() {
      if (i >= passes.length) return Promise.resolve(bestConf || bestCand || { score: 0, p: null, raw: bestRaw, matches: [], conf: bestRawConf });
      var ps = passes[i];
      i++;
      if (progress) progress("بقرا الصورة… (" + i + "/" + passes.length + ")", 0.08 + 0.8 * (i / passes.length));
      return recognize(ps.c, "eng", null, 11).then(function (t) {
        var pconf = lastConf;
        var raw = String(t || "").replace(/\n{2,}/g, "\n").trim();
        /* بنحتفظ بقراية أعلى ثقة عشان نعرضها، مش أول قراية (اللي بتبقى خربشة ساعات) */
        if (raw && pconf > bestRawConf) {
          bestRaw = raw;
          bestRawConf = pconf;
        }
        if (!plausible(raw)) return next();

        var rawMs = matchCatalog(raw);
        var snapMs = matchCatalog(snapText(raw)).filter(function (m) {
          return exactHit(m.p, raw) >= 1 && rawSupport(m.p, raw) >= 0.6;
        });
        /* فتح الصفحة بثقة لازم اسم طويل كفاية (٤ حروف على الأقل)، عشان اسم زي "Si"
           ميتفتحش من خربشة قصيرة */
        var conf = rawMs[0] && rawMs[0].score >= 0.8 && normText(rawMs[0].p.name).replace(/\s+/g, "").length >= 4 ? rawMs[0] : null;
        if (window.__psrDebug)
          window.__psrDebug.push({ tag: ps.tag, conf: Math.round(pconf), raw: raw.slice(0, 90), hit: conf ? conf.p.name : "", cscore: conf ? conf.score : 0, cand: snapMs[0] ? snapMs[0].p.name : "", candScore: snapMs[0] ? snapMs[0].score : 0 });

        if (conf && (!bestConf || conf.score > bestConf.score)) {
          bestConf = { score: conf.score, p: conf.p, raw: raw, matches: rawMs, conf: pconf };
        }
        var candTop = snapMs[0] || (rawMs[0] && rawMs[0].score >= 0.6 ? rawMs[0] : null);
        if (candTop && (!bestCand || candTop.score > bestCand.score)) {
          bestCand = { score: candTop.score, p: candTop.p, raw: raw, matches: snapMs.length ? snapMs : rawMs, conf: pconf };
        }
        if (bestConf) return bestConf;
        return next();
      });
    }
    return next();
  }

  /* بنتأكد إن اللي قارينه كلام حقيقي مش خطوط وخربشة، عشان مانعرضش كلام فاضي */
  function plausible(t) {
    var t2 = String(t || "");
    var latin = t2.match(/[A-Za-z]{4,}/g) || [];
    for (var i = 0; i < latin.length; i++) if (/[aeiouy]/i.test(latin[i])) return true;
    return (t2.match(/[\u0600-\u06FF]{3,}/g) || []).length > 0;
  }

  /* هل في كلمة مقروءة فعلاً تستاهل تتعرض؟ (عشان مانعرضش خربشة كأنها قراية) */
  function hasReadableWord(t) {
    /* كلمة حقيقية = ٥ حروف على الأقل وفيها حرف علة، أو كلمة عربي، أو كلمة من الكتالوج.
       الخربشة بتبقى حروف ساكنة مقطّعة زي "Zz" و"cc" */
    var ws = String(t || "").match(/[A-Za-z]{5,}/g) || [];
    for (var w = 0; w < ws.length; w++) if (/[aeiouy]/i.test(ws[w])) return true;
    if ((String(t || "").match(/[\u0600-\u06FF]{3,}/g) || []).length) return true;
    var vocab = vocabSet();
    var all = toks(t);
    for (var i = 0; i < all.length; i++) if (all[i].length >= 4 && vocab.has(all[i])) return true;
    return false;
  }

  function latinCount(t) {
    return (String(t || "").match(/[a-z]/gi) || []).length;
  }

  /* سلسلة القراءة: الصورة كاملة → قص الوسط → عربي لو مفيش لاتيني */
  window.OCR_BUILD = "2026-12-31-conf";

  var MIN_SIDE = 450;

  /* مقاس الصورة بقى مجرد تلميح بعد ما القراية تفشل — مش منع من الأول */
  function smallHint(side) {
    if (!side || side >= MIN_SIDE) return "";
    return (
      "ملحوظة: الصورة صغيرة (" + side + " بكسل)، وده بيصعّب القراية. " +
      "صوّر الزجاجة من قريب بالكاميرا، أو استخدم صورة أكبر."
    );
  }

  function imgSide(img) {
    return Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height);
  }

  function readLabel(img, progress) {
    var full = prepCanvas(img, 1400, true, 1200, 10);
    var crop = prepCanvasCrop(img, 0.62, 1600);
    var out = "";

    function acc(t) {
      out = out ? out + "\n" + t : t;
      return out;
    }

    return loadTesseract()
      .then(function () {
        /* ١) الصورة كلها بوضع الكلام المتناثر — ده اللي بيلقط الاسم على الزجاجة */
        progress("بقرا الصورة…", 0.06);
        return recognize(full, "eng", function (pr) {
          progress("بقرا الصورة… " + Math.round(pr * 100) + "%", 0.06 + pr * 0.34);
        }, 11);
      })
      .then(function (t1) {
        acc(t1);
        if (latinCount(out) >= 4) return out;
        /* ٢) قص الوسط وتكبير — الليبل الصغير في نص الصورة */
        progress("بقرا الليبل عن قرب…", 0.42);
        return recognize(crop, "eng", function (pr) {
          progress("بقرا الليبل… " + Math.round(pr * 100) + "%", 0.42 + pr * 0.22);
        }, 11).then(function (t2) {
          acc(t2);
          if (latinCount(out) >= 4) return out;
          /* ٣) وضع السطور — أحسن في الليبلات الواضحة المصطفة */
          progress("بجرّب قراءة تانية…", 0.66);
          return recognize(full, "eng", function (pr) {
            progress("بقرا تاني… " + Math.round(pr * 100) + "%", 0.66 + pr * 0.18);
          }, 3).then(function (t3) {
            acc(t3);
            if (latinCount(out) >= 4) return out;
            /* ٤) عربي — للزجاجات اللي مكتوب عليها عربي بس */
            progress("بجرّب قراءة عربي…", 0.86);
            return recognize(full, "ara", function (pr) {
              progress("بقرا العربي… " + Math.round(pr * 100) + "%", 0.86 + pr * 0.14);
            }, 11).then(function (t4) {
              return acc(t4);
            });
          });
        });
      });
  }

  function readImage(file, cb) {
    if (!file || !/^image\//.test(file.type || "")) {
      cb(new Error("الملف ده مش صورة."));
      return;
    }
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      URL.revokeObjectURL(url);
      cb(null, img);
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      cb(new Error("مش قادر أفتح الصورة دي. جرّب صورة تانية."));
    };
    img.src = url;
  }

  /* ------------------------------------------------------------------ *
   * Tesseract
   * ------------------------------------------------------------------ */
  function loadTesseract() {
    return new Promise(function (resolve, reject) {
      if (window.Tesseract) return resolve();
      var s = document.createElement("script");
      s.src = TESSERACT_URL;
      s.async = true;
      s.onload = function () {
        window.Tesseract ? resolve() : reject(new Error("load"));
      };
      s.onerror = function () {
        reject(new Error("load"));
      };
      document.head.appendChild(s);
    });
  }

  var lastConf = 0;

  function recognize(canvas, lang, onProgress, psm) {
    var params = {
      logger: function (m) {
        if (m && m.status === "recognizing text" && onProgress) onProgress(m.progress || 0);
      }
    };
    /* 11 = كلام متناثر في الصورة (الوضع اللي بيشتغل مع صور الزجاجات الحقيقية)
       3 = كلام مرتب في سطور (الليبلات الواضحة) */
    if (psm) params.tessedit_pageseg_mode = String(psm);
    return window.Tesseract.recognize(canvas, lang, params).then(function (res) {
      /* ثقة القراية: بنستخدمها عشان نفرّق بين كلام حقيقي وخربشة */
      lastConf = res && res.data && typeof res.data.confidence === "number" ? res.data.confidence : 0;
      return (res && res.data && res.data.text) || "";
    });
  }

  /* ------------------------------------------------------------------ *
   * واجهة داخل الفورم
   * ------------------------------------------------------------------ */
  var CSS = [
    ".ocr-block{border:1px solid #efe2c4;background:var(--brand-accent-soft);border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:10px}",
    ".ocr-head{display:flex;flex-direction:column;gap:3px}",
    ".ocr-head strong{font-size:13.5px;color:var(--espresso)}",
    ".ocr-head span{font-size:11.5px;color:var(--muted)}",
    ".ocr-actions{display:flex;gap:10px;flex-wrap:wrap}",
    ".ocr-btn{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 16px;border-radius:999px;border:1px solid var(--brand-accent);background:#fff;color:var(--brand-accent-deep);font-family:inherit;font-size:12.5px;font-weight:600;cursor:pointer}",
    ".ocr-btn:hover{background:var(--brand-accent);color:var(--brand-ink)}",
    ".ocr-btn.is-off{opacity:.55;pointer-events:none}",
    ".ocr-note{margin:0;font-size:11px;line-height:1.7;color:var(--muted-light)}",
    ".ocr-status{margin:0;font-size:12.5px;color:var(--muted)}",
    ".ocr-bar{height:4px;border-radius:999px;background:#efe2c4;overflow:hidden;margin-top:6px}",
    ".ocr-bar i{display:block;height:100%;width:0;background:var(--brand-accent);transition:width .2s}",
    ".ocr-result{display:flex;flex-direction:column;gap:8px;border-top:1px solid #efe2c4;padding-top:10px}",
    ".ocr-read{margin:0;font-size:11.5px;color:var(--muted);line-height:1.7;word-break:break-word}",
    ".ocr-hit{margin:0;font-size:13px;color:var(--espresso)}",
    ".ocr-hit strong{font-weight:700}",
    ".ocr-opts{display:flex;flex-direction:column;gap:6px}",
    ".ocr-opt{text-align:right;font-family:inherit;font-size:12.5px;padding:8px 10px;border-radius:10px;border:1px solid var(--border);background:#fff;color:var(--espresso);cursor:pointer}",
    ".ocr-opt:hover{border-color:var(--brand-accent)}",
    ".ocr-acts{display:flex;gap:10px;flex-wrap:wrap}",
    ".ocr-acts button{background:none;border:none;padding:0;font-family:inherit;font-size:12px;font-weight:600;color:var(--brand-accent-deep);text-decoration:underline;text-underline-offset:3px;cursor:pointer}"
  ].join("\n");

  function injectCss() {
    if (document.getElementById("ocrStyles")) return;
    var st = document.createElement("style");
    st.id = "ocrStyles";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function blockHtml() {
    return (
      '<div class="ocr-head"><strong>من صورة الزجاجة</strong><span>صوّرها وهنقرا الاسم ونملا الفورم — أو نجيبلك العطر لو موجود عندنا</span></div>' +
      '<div class="ocr-actions">' +
      '<label class="ocr-btn" data-ocr-pick="camera">📷 صوّر الزجاجة<input type="file" accept="image/*" capture="environment" hidden /></label>' +
      '<label class="ocr-btn" data-ocr-pick="file">🖼️ اختار صورة<input type="file" accept="image/*" hidden /></label>' +
      "</div>" +
      '<p class="ocr-note">بيشتغل على الصور الواضحة اللي فيها اسم البراند واسم العطر. الصورة المهزوزة أو البراند الغريب ممكن متتعرّفش — وقتها بتكتب البيانات بإيدك عادي.</p>' +
      '<p class="ocr-status" hidden></p>' +
      '<div class="ocr-bar" hidden><i></i></div>' +
      '<div class="ocr-result" hidden></div>'
    );
  }

  function status(text, progress) {
    var s = document.querySelector("#ocrBlock .ocr-status");
    var bar = document.querySelector("#ocrBlock .ocr-bar");
    var fill = bar ? bar.querySelector("i") : null;
    if (!s) return;
    s.hidden = !text;
    s.textContent = text || "";
    if (bar) bar.hidden = progress === undefined;
    if (fill) fill.style.width = Math.round((progress || 0) * 100) + "%";
  }

  function setBusy(on) {
    busy = on;
    document.querySelectorAll("#ocrBlock .ocr-btn").forEach(function (b) {
      b.classList.toggle("is-off", on);
    });
  }

  function resultBox(html) {
    var box = document.querySelector("#ocrBlock .ocr-result");
    if (!box) return null;
    box.hidden = false;
    box.innerHTML = html;
    return box;
  }

  /* ------------------------------------------------------------------ *
   * ملء الفورم
   * ------------------------------------------------------------------ */
  function setVal(id, value) {
    var el = document.getElementById(id);
    if (!el || value === undefined || value === null || value === "") return;
    el.value = value;
  }

  function fillFromPerfume(p) {
    setVal("pfName", p.name);
    setVal("pfBrand", p.brand);
    var cat = document.getElementById("pfCat");
    if (cat && p.category) cat.value = p.category;
    var conc = document.getElementById("pfConc");
    if (conc && p.concentration) conc.value = p.concentration;
    setVal("pfPrice", p.price || "");
    setVal("pfSize", p.sizeMl || "");
    setVal("pfYear", p.year || "");
    var fam = document.getElementById("pfFamily");
    if (fam && p.family) {
      for (var i = 0; i < fam.options.length; i++) {
        if (fam.options[i].value === p.family) {
          fam.value = p.family;
          break;
        }
      }
    }
    var py = p.pyramid || {};
    setVal("pfTop", (py.top || []).join("، "));
    setVal("pfHeart", (py.heart || []).join("، "));
    setVal("pfBase", (py.base || []).join("، "));
    setVal("pfDesc", p.description || "");
    var seasons = p.seasons || [];
    document.querySelectorAll('#pfFormCard [id^="pfSeason"]').forEach(function (cb) {
      cb.checked = seasons.indexOf(cb.value) !== -1;
    });
    var inE = document.getElementById("pfInEgypt");
    if (inE) inE.checked = !!p.inEgypt;
    var eg = document.getElementById("pfEgyptian");
    if (eg) eg.checked = !!p.isEgyptian;
  }

  function fillGuess(name, brand) {
    setVal("pfName", name);
    setVal("pfBrand", brand);
  }

  /* ------------------------------------------------------------------ *
   * التشغيل
   * ------------------------------------------------------------------ */
  function handleFile(file) {
    if (busy) return;
    if (!file) return;
    setBusy(true);
    status("بجهز الصورة…", 0.02);

    readImage(file, function (err, img) {
      if (err) {
        status(err.message);
        setBusy(false);
        return;
      }

      var side = imgSide(img);

      var previewCanvas = prepCanvas(img, 520, false);
      var preview = previewCanvas.toDataURL("image/jpeg", 0.62);
      var previewEl = document.getElementById("pfPreview");
      if (previewEl) previewEl.src = preview;

      status("بحمّل أداة القراءة… (أول مرة بس، بعدها بتتحفظ)", 0.04);
      readLabel(img, status)
        .then(function (text) {
          var clean = String(text || "").replace(/\n{2,}/g, "\n").trim();
          if (clean.replace(/[^\p{L}\p{N}]/gu, "").length < 3 || !plausible(clean)) {
            status("");
            resultBox(
              '<p class="ocr-read">مقدرناش نقرا كلام واضح من الصورة. جرّب صورة أقرب وأوضح، والنور مش مسلّط على الزجاجة.</p>' +
                (smallHint(side) ? '<p class="ocr-note">' + smallHint(side) + "</p>" : "")
            );
            return;
          }
          var matches = matchCatalog(clean);
          var best = matches[0];
          var snippet = clean.split("\n").slice(0, 4).join(" · ").slice(0, 160);
          status("");

          if (best && best.score >= 0.8) {
            var p = best.p;
            resultBox(
              '<p class="ocr-read">قرينا: ' + esc(snippet) + "</p>" +
                '<p class="ocr-hit">يبدو إنه <strong>' + esc(p.name) + "</strong> — " + esc(p.brand) + "، وده موجود في الكتالوج بالفعل.</p>" +
                '<div class="ocr-acts">' +
                '<button type="button" data-ocr-open="' + esc(p.id) + '">افتح صفحته</button>' +
                '<button type="button" data-ocr-fill="' + esc(p.id) + '">املا الفورم ببياناته (نسخة جديدة)</button>' +
                "</div>"
            );
            return;
          }

          if (best && best.score >= 0.6) {
            var opts = matches
              .map(function (m) {
                return '<button type="button" class="ocr-opt" data-ocr-fill="' + esc(m.p.id) + '">' + esc(m.p.name) + " — " + esc(m.p.brand) + "</button>";
              })
              .join("");
            resultBox(
              '<p class="ocr-read">قرينا: ' + esc(snippet) + "</p>" +
                '<p class="ocr-hit">يمكن يكون واحد من دول؟</p><div class="ocr-opts">' + opts + "</div>"
            );
            return;
          }

          var bg = brandGuess(clean);
          var nm = nameGuess(clean);
          fillGuess(nm, bg ? bg.name : "");
          resultBox(
            '<p class="ocr-read">قرينا: ' + esc(snippet) + "</p>" +
              '<p class="ocr-hit">مش لاقيينه في الكتالوج. ملاينا الاسم والبراند من الصورة — كمّل السعر والنوتات واحفظ.</p>'
          );
          toast("ملاينا اللي قريناه — كمّل الباقي");
        })
        .catch(function () {
          status("");
          resultBox('<p class="ocr-read">مقدرتش أحمّل أداة القراءة. محتاجة نت أول مرة، وبعدها بتشتغل من غير تحميل.</p>');
        })
        .then(function () {
          setBusy(false);
        });
    });
  }

  function bindBlock(block) {
    block.querySelectorAll("[data-ocr-pick]").forEach(function (label) {
      var input = label.querySelector("input[type=file]");
      if (!input) return;
      input.addEventListener("change", function () {
        var f = input.files && input.files[0];
        input.value = "";
        handleFile(f);
      });
    });

    block.addEventListener("click", function (e) {
      var openBtn = e.target.closest ? e.target.closest("[data-ocr-open]") : null;
      if (openBtn) {
        var id = openBtn.getAttribute("data-ocr-open");
        document.getElementById("pfFormDialog").close();
        document.dispatchEvent(new CustomEvent("perfume-open", { detail: { id: id } }));
        return;
      }
      var fillBtn = e.target.closest ? e.target.closest("[data-ocr-fill]") : null;
      if (fillBtn) {
        var p = (window.PERFUMES || []).filter(function (x) {
          return x.id === fillBtn.getAttribute("data-ocr-fill");
        })[0];
        if (p) {
          fillFromPerfume(p);
          toast("الفورم اتملا من بيانات " + p.name);
        }
      }
    });
  }

  /* ================================================================== *
   * بحث بالصورة من الصفحة الرئيسية (لأي زائر، من غير حساب)
   * ================================================================== */
  function searchCss() {
    if (document.getElementById("psrStyles")) return;
    var st = document.createElement("style");
    st.id = "psrStyles";
    st.textContent = [
      ".search-wrap .search-input{padding-left:78px}",
      ".search-input::-webkit-search-cancel-button,.search-input::-webkit-search-decoration{-webkit-appearance:none;appearance:none;display:none}",
      ".search-wrap .search-clear{left:46px}",
      ".photo-btn{position:absolute;left:8px;top:50%;transform:translateY(-50%);width:34px;height:34px;border-radius:50%;border:1px solid var(--brand-accent);background:var(--brand-accent-soft);color:var(--brand-accent-deep);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0}",
      ".photo-btn svg{width:18px;height:18px}",
      ".photo-btn:hover{background:var(--brand-accent);color:var(--brand-ink)}",
      "#photoSearchDialog .modal-card{width:min(430px,calc(100vw - 28px))}",
      ".psr-actions{display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px}",
      ".psr-note{margin:0 0 12px;font-size:11.5px;line-height:1.7;color:var(--muted-light)}",
      ".psr-status{margin:0;font-size:12.5px;color:var(--muted)}",
      ".psr-result{display:flex;flex-direction:column;gap:10px}",
      ".psr-read{margin:0;font-size:11.5px;line-height:1.7;color:var(--muted);word-break:break-word}",
      ".psr-hit{margin:0;font-size:13.5px;color:var(--espresso)}",
      ".psr-opt{display:flex;align-items:center;gap:10px;width:100%;text-align:right;font-family:inherit;font-size:13px;padding:8px 10px;border-radius:12px;border:1px solid var(--border);background:#fff;color:var(--espresso);cursor:pointer}",
      ".psr-opt:hover{border-color:var(--brand-accent);background:var(--surface)}",
      ".psr-opt img{width:38px;height:48px;object-fit:cover;border-radius:8px;background:var(--surface);flex-shrink:0}",
      ".psr-opt span{display:flex;flex-direction:column;gap:2px;min-width:0}",
      ".psr-opt b{font-weight:600;font-size:13px}",
      ".psr-opt i{font-style:normal;font-size:11px;color:var(--muted)}",
      ".psr-cropwrap{position:relative;display:block;margin:0 auto;border-radius:12px;overflow:hidden;background:#111;touch-action:none;user-select:none}",
      ".psr-cropimg{display:block;width:100%;height:100%;object-fit:fill}",
      ".psr-box{position:absolute;border:2px solid var(--brand-accent);box-shadow:0 0 0 9999px rgba(0,0,0,.42);cursor:move;touch-action:none;box-sizing:border-box}",
      ".psr-handle{position:absolute;width:26px;height:26px;border-radius:50%;background:var(--brand-accent);border:2px solid #fff;box-sizing:border-box;touch-action:none}",
      ".psr-handle[data-h=nw]{left:-13px;top:-13px;cursor:nwse-resize}",
      ".psr-handle[data-h=ne]{right:-13px;top:-13px;cursor:nesw-resize}",
      ".psr-handle[data-h=sw]{left:-13px;bottom:-13px;cursor:nesw-resize}",
      ".psr-handle[data-h=se]{right:-13px;bottom:-13px;cursor:nwse-resize}",
      ".psr-hint{margin:0;font-size:11.5px;line-height:1.7;color:var(--muted)}",
      ".psr-cropbar{display:flex;gap:8px;flex-wrap:wrap}",
      ".psr-go{flex:1 1 auto;height:40px;padding:0 16px;border-radius:999px;border:1px solid var(--brand-accent);background:var(--brand-accent);color:var(--brand-ink);font-family:inherit;font-size:13px;font-weight:600;cursor:pointer}",
      ".psr-whole{flex:0 0 auto;height:40px;padding:0 14px;border-radius:999px;border:1px solid var(--border);background:#fff;color:var(--espresso);font-family:inherit;font-size:12.5px;cursor:pointer}",
      ".psr-actions button.psr-link{background:none;border:none;padding:0;font-family:inherit;font-size:12px;font-weight:600;color:var(--brand-accent-deep);text-decoration:underline;text-underline-offset:3px;cursor:pointer}"
    ].join("\n");
    document.head.appendChild(st);
  }

  function ensureSearchDialog() {
    var d = document.getElementById("photoSearchDialog");
    if (d) return d;
    d = document.createElement("dialog");
    d.id = "photoSearchDialog";
    d.className = "modal";
    d.innerHTML =
      '<div class="modal-card">' +
      '<div class="modal-head"><div>' +
      '<h2 class="modal-title">دوّر بصورة</h2>' +
      '<p class="modal-subtitle">صوّر زجاجة العطر وهنجيبلك صفحتها من الكتالوج</p>' +
      "</div>" +
      '<button type="button" class="modal-close" data-psr-close aria-label="إغلاق">×</button></div>' +
      '<div class="psr-actions">' +
      '<label class="ocr-btn">📷 صوّر الزجاجة<input type="file" accept="image/*" capture="environment" hidden /></label>' +
      '<label class="ocr-btn">🖼️ اختار صورة<input type="file" accept="image/*" hidden /></label>' +
      "</div>" +
      '<p class="psr-note">القراءة بتحصل على جهازك، والصورة مش بتتبعت لأي مكان. الصور المهزوزة أو البراندات الغريبة ممكن متتعرّفش — وقتها تقدر تدوّر بالاسم عادي.</p>' +
      '<p class="psr-status" hidden></p>' +
      '<div class="ocr-bar" hidden><i></i></div>' +
      '<div class="psr-result" hidden></div>' +
      "</div>";
    document.body.appendChild(d);
    d.addEventListener("click", function (e) {
      if (e.target === d) d.close();
    });
    d.querySelector("[data-psr-close]").addEventListener("click", function () {
      d.close();
    });
    d.querySelectorAll(".psr-actions label").forEach(function (label) {
      var input = label.querySelector("input[type=file]");
      input.addEventListener("change", function () {
        var f = input.files && input.files[0];
        input.value = "";
        if (f) startSearch(f);
      });
    });
    d.addEventListener("click", function (e) {
      var opt = e.target.closest ? e.target.closest("[data-psr-open]") : null;
      if (opt) {
        var id = opt.getAttribute("data-psr-open");
        d.close();
        document.dispatchEvent(new CustomEvent("perfume-open", { detail: { id: id } }));
        return;
      }
      var byName = e.target.closest ? e.target.closest("[data-psr-byname]") : null;
      if (byName) {
        var q = byName.getAttribute("data-psr-byname");
        d.close();
        var input = document.getElementById("searchInput");
        if (input) {
          input.value = q;
          input.dispatchEvent(new Event("input", { bubbles: true }));
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      }
    });
    return d;
  }

  function srStatus(text, progress) {
    var s = document.querySelector("#photoSearchDialog .psr-status");
    var bar = document.querySelector("#photoSearchDialog .ocr-bar");
    var fill = bar ? bar.querySelector("i") : null;
    if (!s) return;
    s.hidden = !text;
    s.textContent = text || "";
    if (bar) bar.hidden = progress === undefined;
    if (fill) fill.style.width = Math.round((progress || 0) * 100) + "%";
  }

  function srResult(html) {
    var box = document.querySelector("#photoSearchDialog .psr-result");
    if (!box) return;
    box.hidden = false;
    box.innerHTML = html;
  }

  /* ---- اختيار الجزء اللي فيه الليبل ---- */
  var crop = null;

  function boxToPx(b) {
    return {
      left: b.x * 100 + "%",
      top: b.y * 100 + "%",
      width: b.w * 100 + "%",
      height: b.h * 100 + "%"
    };
  }

  function paintBox() {
    var el = document.getElementById("psrBox");
    if (!el || !crop) return;
    var px = boxToPx(crop.box);
    el.style.left = px.left;
    el.style.top = px.top;
    el.style.width = px.width;
    el.style.height = px.height;
  }

  function clampBox(b) {
    var min = 0.07;
    b.w = Math.max(min, Math.min(1, b.w));
    b.h = Math.max(min, Math.min(1, b.h));
    b.x = Math.max(0, Math.min(1 - b.w, b.x));
    b.y = Math.max(0, Math.min(1 - b.h, b.y));
    return b;
  }

  function bindCropDrag(wrap, boxEl) {
    var mode = null;
    var start = null;
    var origin = null;

    function pt(e) {
      var r = wrap.getBoundingClientRect();
      return {
        x: (e.clientX - r.left) / r.width,
        y: (e.clientY - r.top) / r.height
      };
    }

    function down(e) {
      if (!crop) return;
      var h = e.target && e.target.getAttribute ? e.target.getAttribute("data-h") : null;
      var p = pt(e);
      mode = h ? h : "move";
      origin = { x: crop.box.x, y: crop.box.y, w: crop.box.w, h: crop.box.h };
      start = p;
      e.preventDefault();
      e.stopPropagation();
      try {
        (h ? e.target : boxEl).setPointerCapture(e.pointerId);
      } catch (err) {}
    }

    function move(e) {
      if (!mode || !crop || !start) return;
      var p = pt(e);
      var dx = p.x - start.x;
      var dy = p.y - start.y;
      var b = { x: origin.x, y: origin.y, w: origin.w, h: origin.h };

      if (mode === "move") {
        b.x = origin.x + dx;
        b.y = origin.y + dy;
      } else {
        var right = origin.x + origin.w;
        var bottom = origin.y + origin.h;
        if (mode === "se") {
          b.w = origin.w + dx;
          b.h = origin.h + dy;
        } else if (mode === "sw") {
          b.x = origin.x + dx;
          b.w = origin.w - dx;
          b.h = origin.h + dy;
        } else if (mode === "ne") {
          b.y = origin.y + dy;
          b.w = origin.w + dx;
          b.h = origin.h - dy;
        } else if (mode === "nw") {
          b.x = origin.x + dx;
          b.y = origin.y + dy;
          b.w = origin.w - dx;
          b.h = origin.h - dy;
        }
        if (b.w < 0.07) {
          b.w = 0.07;
          if (mode === "sw" || mode === "nw") b.x = right - 0.07;
        }
        if (b.h < 0.07) {
          b.h = 0.07;
          if (mode === "ne" || mode === "nw") b.y = bottom - 0.07;
        }
      }
      crop.box = clampBox(b);
      paintBox();
      e.preventDefault();
    }

    function up() {
      mode = null;
      start = null;
    }

    boxEl.addEventListener("pointerdown", down);
    boxEl.addEventListener("pointermove", move);
    boxEl.addEventListener("pointerup", up);
    boxEl.addEventListener("pointercancel", up);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function showCropper(img, side) {
    var src = prepCanvas(img, 900, false).toDataURL("image/jpeg", 0.82);
    srResult(
      '<div class="psr-cropwrap" id="psrCrop">' +
        '<img class="psr-cropimg" src="' + src + '" alt="" />' +
        '<div class="psr-box" id="psrBox">' +
        '<i class="psr-handle" data-h="nw"></i><i class="psr-handle" data-h="ne"></i>' +
        '<i class="psr-handle" data-h="sw"></i><i class="psr-handle" data-h="se"></i>' +
        "</div>" +
        "</div>" +
        '<p class="psr-hint">اسحب المربع على اسم العطر على الزجاجة. كل ما تقرّب على الكلام، القراية تبقى أدق.</p>' +
        '<div class="psr-actions psr-cropbar">' +
        '<button type="button" class="psr-go" data-psr-read>اقرأ الجزء ده</button>' +
        '<button type="button" class="psr-whole" data-psr-whole>اقرأ الصورة كلها</button>' +
        "</div>"
    );

    crop = { img: img, side: side || imgSide(img), box: { x: 0.2, y: 0.25, w: 0.6, h: 0.4 } };
    var wrap = document.getElementById("psrCrop");
    var boxEl = document.getElementById("psrBox");
    if (!wrap || !boxEl) return;

    /* مقاس العرض بحيث الصورة تبان كاملة من غير ما تتشوه */
    var card = wrap.parentNode;
    var maxW = Math.max(180, Math.min(card ? card.clientWidth : 320, window.innerWidth - 80));
    var maxH = Math.max(160, Math.round(window.innerHeight * 0.4));
    var k = Math.min(maxW / img.width, maxH / img.height, 1);
    wrap.style.width = Math.round(img.width * k) + "px";
    wrap.style.height = Math.round(img.height * k) + "px";

    paintBox();
    bindCropDrag(wrap, boxEl);

    var readBtn = document.querySelector("#photoSearchDialog [data-psr-read]");
    if (readBtn) readBtn.addEventListener("click", function () {
      var c = document.createElement("canvas");
      var b = crop.box;
      var sx = Math.round(b.x * img.width);
      var sy = Math.round(b.y * img.height);
      var sw = Math.max(16, Math.round(b.w * img.width));
      var sh = Math.max(16, Math.round(b.h * img.height));
      c.width = sw;
      c.height = sh;
      var cx = c.getContext("2d");
      cx.imageSmoothingEnabled = true;
      cx.imageSmoothingQuality = "high";
      cx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      runRead(c, true);
    });

    var wholeBtn = document.querySelector("#photoSearchDialog [data-psr-whole]");
    if (wholeBtn) wholeBtn.addEventListener("click", function () {
      runRead(img, false);
    });
  }

  function cleanText(t) {
    return String(t || "").replace(/\n{2,}/g, "\n").trim();
  }

  function runRead(source, usedCrop) {
    var side = crop && crop.side ? crop.side : 0;
    var img = crop ? crop.img : source;
    /* القراية بالسيرفر الأول لو متظبطة (vision-config.js)، وأي مشكلة → على الجهاز */
    var V = window.QarouraVision;
    if (V && typeof V.read === "function" && V.available && V.available()) {
      V.read({
        img: img,
        source: source,
        usedCrop: usedCrop,
        side: side,
        status: srStatus,
        render: srResult,
        finish: finish,
        local: function () {
          runReadLocal(source, usedCrop);
        }
      });
      return;
    }
    runReadLocal(source, usedCrop);
  }

  function runReadLocal(source, usedCrop) {
    var side = crop && crop.side ? crop.side : 0;
    var img = crop ? crop.img : source;
    var box = document.querySelector("#photoSearchDialog .psr-result");
    if (box) box.innerHTML = "";
    srStatus("بحمّل أداة القراءة… (أول مرة بس)", 0.04);
    loadTesseract()
      .then(function () {
        return readBest(img, usedCrop ? source : null, srStatus);
      })
      .then(function (res) {
        srStatus("");
        finish(res, usedCrop, side);
      })
      .catch(function (e) {
        if (window.console) console.error("psr:", e && e.message, e && e.stack);
        srStatus("");
        srResult('<p class="psr-read">مقدرتش أحمّل أداة القراءة. محتاجة نت أول مرة، وبعدها بتشتغل من غير تحميل.</p>');
      });
  }

  function finish(res, usedCrop, side) {
    var shown = String(res.raw || "").trim();
    var matches = res.matches || [];
    var letters = shown.replace(/[^\p{L}\p{N}]/gu, "").length;
    var again = usedCrop
      ? '<div class="psr-actions"><button type="button" class="psr-link" data-psr-whole>جرّب الصورة كلها</button></div>'
      : '<div class="psr-actions"><button type="button" class="psr-link" data-psr-recrop>اقرأ جزء تاني من الصورة</button></div>';

    if (letters < 3 || !plausible(shown)) {
      srResult(
        '<p class="psr-read">مقدرناش نقرا كلام واضح من الجزء ده. جرّب تقرّب المربع على الاسم، أو في نور كويس.</p>' +
          (smallHint(side) ? '<p class="psr-read">' + smallHint(side) + "</p>" : "") +
          again
      );
      wireAgain(usedCrop);
      return;
    }
    var snippet = shown.split("\n").slice(0, 3).join(" · ").slice(0, 140);
    var best = matches[0];
    /* ثقة القراية واطية = الصورة مش مقروءة فعلاً. منعرضش خربشة كأنها قراية،
       ومنفتحش صفحة غلط — بنقول له بصراحة إننا مقدرناش. */
    var conf = typeof res.conf === "number" ? res.conf : 0;
    if (!best && conf && conf < 55) {
      srResult(
        '<p class="psr-read">مقدرناش نقرا كلام واضح من الصورة. جرّب تقرّب المربع على اسم العطر، وفي نور كويس.</p>' +
          (smallHint(side) ? '<p class="psr-read">' + smallHint(side) + "</p>" : "") +
          again
      );
      wireAgain(usedCrop);
      return;
    }

    if (best && best.score >= 0.8) {
      var p = best.p;
      d().close();
      document.dispatchEvent(new CustomEvent("perfume-open", { detail: { id: p.id } }));
      toast("لقيناه: " + p.name);
      return;
    }

    if (best && best.score >= 0.6) {
      var opts = matches
        .slice(0, 4)
        .map(function (m) {
          return (
            '<button type="button" class="psr-opt" data-psr-open="' + esc(m.p.id) + '">' +
            '<img src="' + esc(m.p.image || "") + '" alt="" />' +
            "<span><b>" + esc(m.p.name) + "</b><i>" + esc(m.p.brand) + (m.p.price ? " · " + m.p.price.toLocaleString("en-US") + " ج.م" : "") + "</i></span>" +
            "</button>"
          );
        })
        .join("");
      srResult(
        '<p class="psr-read">قرينا: ' + esc(snippet) + "</p>" +
          '<p class="psr-hit">يمكن يكون واحد من دول؟</p>' + opts + again
      );
      wireAgain(usedCrop);
      return;
    }

    if (!hasReadableWord(shown)) {
      srResult(
        '<p class="psr-read">مقدرناش نقرا كلام واضح من الصورة. جرّب تقرّب المربع على اسم العطر، وفي نور كويس.</p>' +
          (smallHint(side) ? '<p class="psr-read">' + smallHint(side) + "</p>" : "") +
          again
      );
      wireAgain(usedCrop);
      return;
    }
    var guess = nameGuess(shown);
    srResult(
      '<p class="psr-read">قرينا: ' + esc(snippet) + "</p>" +
        '<p class="psr-hit">مفيش عطر في الكتالوج بالاسم ده. جرّب صورة أوضح، أو دوّر بالاسم:</p>' +
        (guess
          ? '<div class="psr-actions"><button type="button" class="psr-link" data-psr-byname="' + esc(guess) + '">دوّر بالاسم: ' + esc(guess) + "</button></div>"
          : "") +
        (smallHint(side) ? '<p class="psr-read">' + smallHint(side) + "</p>" : "") +
        again
    );
    wireAgain(usedCrop);
  }

  function wireAgain(usedCrop) {
    var whole = document.querySelector("#photoSearchDialog [data-psr-whole]");
    if (whole && crop) {
      whole.addEventListener("click", function () {
        runRead(crop.img, false);
      });
    }
    var recrop = document.querySelector("#photoSearchDialog [data-psr-recrop]");
    if (recrop && crop) {
      recrop.addEventListener("click", function () {
        showCropper(crop.img);
      });
    }
  }

  function d() {
    return ensureSearchDialog();
  }

  function startSearch(file) {
    ensureSearchDialog();
    var box = document.querySelector("#photoSearchDialog .psr-result");
    if (box) {
      box.hidden = true;
      box.innerHTML = "";
    }
    srStatus("بجهز الصورة…", 0.02);

    readImage(file, function (err, img) {
      if (err) {
        srStatus(err.message);
        return;
      }
      srStatus("");
      showCropper(img, imgSide(img));
    });
  }

  function addSearchButton() {
    var wrap = document.querySelector(".search-wrap");
    if (!wrap || document.getElementById("photoSearchBtn")) return;
    searchCss();
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "photoSearchBtn";
    btn.className = "photo-btn";
    btn.setAttribute("aria-label", "دوّر على عطر بصورة");
    btn.title = "دوّر بصورة";
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">' +
      '<path d="M4 8.5h3L8.5 6h7L17 8.5h3v10.5H4z" stroke-linejoin="round"/>' +
      '<circle cx="12" cy="13.4" r="3.2"/>' +
      "</svg>";
    btn.addEventListener("click", function () {
      var d = ensureSearchDialog();
      if (typeof d.showModal === "function") d.showModal();
      else d.setAttribute("open", "");
    });
    wrap.appendChild(btn);
  }

  document.addEventListener("DOMContentLoaded", addSearchButton);
  if (document.readyState !== "loading") addSearchButton();
  setTimeout(addSearchButton, 800);

  document.addEventListener("perfume-form-open", function () {
    injectCss();
    var form = document.querySelector("#pfFormCard .pf-form");
    if (!form || form.querySelector("#ocrBlock")) return;
    var block = document.createElement("div");
    block.id = "ocrBlock";
    block.className = "ocr-block";
    block.innerHTML = blockHtml();
    form.insertBefore(block, form.firstChild);
    bindBlock(block);
  });
})();
