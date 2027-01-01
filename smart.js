/*!
 * قارورة Qaroura — بحث ذكي بالكلام العادي.
 *
 * «حاجة دخانية شتوية تحت ١٠٠٠» → فلتر نوتة + موسم + ميزانية.
 * «قارن سوفاج مع لو مال» → يفتح المقارنة بين العطرين.
 *
 * كله على الجهاز من غير أي سيرفر: بنقرا الكلام ونطبّقه على فلترات الصفحة
 * الموجودة أصلاً. أي كلمة مش مفهومة بتروح للبحث العادي، فمفيش صفحة فاضية.
 */
(function () {
  "use strict";

  /* ------------------------------------------------------------------ *
   * تطبيع العربي والأرقام
   * ------------------------------------------------------------------ */
  var AR_DIGITS = { "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9", "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9" };

  function toLatinDigits(s) {
    return String(s || "").replace(/[٠-٩۰-۹]/g, function (c) {
      return AR_DIGITS[c] || c;
    });
  }

  function normAr(s) {
    return toLatinDigits(s)
      .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
      .replace(/[أإآٱٲٳ]/g, "ا")
      .replace(/[ىئ]/g, "ي")
      .replace(/ؤ/g, "و")
      .replace(/ة/g, "ه")
      .replace(/[ک]/g, "ك")
      .replace(/[گ]/g, "ك")
      .replace(/[ڤ]/g, "ف")
      .replace(/[پ]/g, "ب")
      .replace(/[چ]/g, "ج")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  /* حروف عربية → لاتيني، وبعدها نشيل الحروف اللي بتتكتب ومابتتنطقش،
     عشان «سوفاج» تساوي «Sauvage» و«لو مال» تساوي «Le Male». */
  var TRANSLIT = {
    "ا": "a", "ب": "b", "ت": "t", "ث": "t", "ج": "j", "ح": "h", "خ": "k",
    "د": "d", "ذ": "z", "ر": "r", "ز": "z", "س": "s", "ش": "s", "ص": "s",
    "ض": "d", "ط": "t", "ظ": "z", "ع": "", "غ": "g", "ف": "f", "ق": "k",
    "ك": "k", "ل": "l", "م": "m", "ن": "n", "ه": "h", "و": "w", "ي": "y",
    "ء": "", " ": " "
  };

  function skeleton(s) {
    var t = normAr(s);
    var out = "";
    for (var i = 0; i < t.length; i++) {
      var c = t[i];
      if (TRANSLIT[c] !== undefined) out += TRANSLIT[c];
      else if (/[a-z0-9]/.test(c)) out += c;
      else out += " ";
    }
    return out
      .replace(/[aeiouwy]/g, "")
      .replace(/(.)\1+/g, "$1")
      .replace(/\s+/g, " ")
      .trim();
  }

  function lev(a, b) {
    if (a === b) return 0;
    var m = a.length, n = b.length;
    if (!m) return n;
    if (!n) return m;
    var prev = [], cur = [], i, j;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur[0] = i;
      for (j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      for (j = 0; j <= n; j++) prev[j] = cur[j];
    }
    return prev[n];
  }

  function similar(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.length >= 3 && b.length >= 3 && (a.indexOf(b) === 0 || b.indexOf(a) === 0)) return 0.92;
    var d = lev(a, b);
    return Math.max(0, 1 - d / Math.max(a.length, b.length));
  }

  /* ------------------------------------------------------------------ *
   * مفردات الفلترة
   * ------------------------------------------------------------------ */
  var SEASON_WORDS = {
    "شتوي": ["شتو", "شتا", "برد", "ديسمبر", "يناير", "فبراير"],
    "صيفي": ["صيف", "حر", "يوليو", "اغسطس", "يونيو"],
    "ربيعي": ["ربيع", "مارس", "ابريل", "مايو"],
    "خريفي": ["خريف", "سبتمبر", "اكتوبر", "نوفمبر"],
    "طول السنة": ["طول السنه", "طول السنه", "اي وقت", "كل وقت", "معتدل", "لاي وقت"]
  };

  var CATEGORY_WORDS = {
    men: ["رجالي", "رجال", "للرجال", "راجل", "ولادي"],
    women: ["حريمي", "نسائي", "للنساء", "بناتي", "ستات"],
    unisex: ["للجنسين", "يونيسكس", "مشترك", "الاتنين"]
  };

  /* عائلات ونوتات: الكلمة اللي بيكتبها → كلمات بتدور بيها في النوتات والعائلة */
  var NOTE_WORDS = {
    "دخان": ["دخان", "دخانية", "بخور", "تبغ", "مدخن", "دخنه"],
    "عود": ["عود", "عودي", "اود"],
    "مسك": ["مسك", "مسكي", "مusk"],
    "فانيلا": ["فانيلا", "فانيليا", "حلو", "حلوة", "سكري"],
    "عسل": ["عسل", "عسلي"],
    "ورد": ["ورد", "وردي", "زهري", "زهور", "فُل"],
    "ياسمين": ["ياسمين", "فل"],
    "حمضيات": ["حمضيات", "ليمون", "برتقال", "منعش", "فريش", "انتعاش", "سيتروس"],
    "نعناع": ["نعناع", "منعش", "بارد"],
    "خشب": ["خشب", "خشبي", "صندل", "ارز"],
    "جلد": ["جلد", "جلدي", "شمواه"],
    "توابل": ["توابل", "حار", "فلفل", "قرفه", "زنجبيل"],
    "عنبر": ["عنبر", "امبري"],
    "بحري": ["بحري", "اوايان", "مالح", "بحر"],
    "فواكه": ["فواكه", "فاكهي", "تفاح", "خوخ", "اناناس", "بطيخ"],
    "ق coffee": ["قهوة", "بن", "كوفي"]
  };

  function findSeason(text) {
    for (var k in SEASON_WORDS) {
      var list = SEASON_WORDS[k];
      for (var i = 0; i < list.length; i++) {
        if (text.indexOf(normAr(list[i])) !== -1) return k;
      }
    }
    return null;
  }

  function findCategory(text) {
    for (var k in CATEGORY_WORDS) {
      var list = CATEGORY_WORDS[k];
      for (var i = 0; i < list.length; i++) {
        if (text.indexOf(normAr(list[i])) !== -1) return k;
      }
    }
    return null;
  }

  function findNoteGroups(text) {
    var out = [];
    for (var k in NOTE_WORDS) {
      var list = NOTE_WORDS[k];
      for (var i = 0; i < list.length; i++) {
        if (text.indexOf(normAr(list[i])) !== -1) {
          out.push(k);
          break;
        }
      }
    }
    return out;
  }

  /* السعر: «تحت ١٠٠٠» / «أقل من 1500» / «في حدود ٨٠٠» / «بين ٥٠٠ و ٩٠٠» */
  function findPrice(text) {
    var t = normAr(text).replace(/(\d)[,\u066C\u060C](\d)/g, "$1$2");
    var res = { max: null, min: null };
    var num = "(\\d{2,6})";
    var maxPat = new RegExp("(تحت|اقل من|أقل من|لغايه|لحد|حدود|مش اكتر من|ميزانيه|بحد اقصي)\\s*(من\\s*)?" + num);
    var minPat = new RegExp("(فوق|اكتر من|أكتر من|بدايه من|من)\\s*" + num);
    var m = t.match(maxPat);
    if (m) res.max = parseInt(m[m.length - 1], 10);
    var m2 = t.match(minPat);
    if (m2 && res.max === null) res.min = parseInt(m2[m2.length - 1], 10);
    if (res.max === null && res.min === null) {
      var any = t.match(new RegExp(num + "\\s*(جنيه|ج\\.م|ج.م|egp|le)"));
      if (any) res.max = parseInt(any[1], 10);
    }
    if (res.max === null && res.min === null) {
      var pre = t.match(new RegExp("(sar|egp|usd|aed|kwf|جنيه|ج\\.م|سعر)\\s*" + num));
      if (pre) res.max = parseInt(pre[pre.length - 1], 10);
    }
    return res;
  }

  /* ------------------------------------------------------------------ *
   * مطابقة العطور بالاسم (للجملة بتاعة «قارن»)
   * ------------------------------------------------------------------ */
  function catalogue() {
    return window.PERFUMES || [];
  }

  function nameKeys(p) {
    var keys = [];
    if (p.name) keys.push(String(p.name));
    if (p.brandEn) keys.push(String(p.brandEn));
    if (p.brand) keys.push(String(p.brand));
    if (p.familyLine) keys.push(String(p.familyLine));
    return keys;
  }

  function scorePerfume(p, words) {
    var keys = nameKeys(p).map(skeleton).filter(Boolean);
    var best = 0;
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      if (!w) continue;
      for (var k = 0; k < keys.length; k++) {
        var key = keys[k];
        var s = similar(w, key);
        if (s < 0.62) {
          var parts = key.split(" ");
          for (var j = 0; j < parts.length; j++) {
            var s2 = similar(w, parts[j]);
            if (s2 > s) s = s2;
          }
        }
        if (s > best) best = s;
      }
    }
    return best;
  }

  function matchPerfumes(text, limit) {
    var words = skeleton(text).split(" ").filter(function (w) { return w.length >= 2; });
    if (!words.length) return [];
    var out = [];
    catalogue().forEach(function (p) {
      var s = scorePerfume(p, words);
      if (s >= 0.62) out.push({ p: p, score: s });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out.slice(0, limit || 5);
  }

  /* ------------------------------------------------------------------ *
   * فهم الجملة
   * ------------------------------------------------------------------ */
  function parse(text) {
    var raw = String(text || "").trim();
    var t = normAr(raw);
    var out = {
      raw: raw,
      season: findSeason(t),
      category: findCategory(t),
      noteGroups: findNoteGroups(t),
      price: findPrice(raw),
      understood: []
    };
    if (out.season) out.understood.push("الموسم: " + out.season);
    if (out.category) out.understood.push(out.category === "men" ? "رجالي" : out.category === "women" ? "حريمي" : "للجنسين");
    if (out.noteGroups.length) out.understood.push("النوتات: " + out.noteGroups.join(" · "));
    if (out.price.max) out.understood.push("لحد " + out.price.max + " ج.م");
    if (out.price.min) out.understood.push("من " + out.price.min + " ج.م");
    out.hasFilters = !!(out.season || out.category || out.noteGroups.length || out.price.max || out.price.min);
    return out;
  }

  /* كلمات البحث الباقية بعد ما شيلنا كلمات الفلاتر */
  function leftoverWords(raw) {
    var t = " " + normAr(raw) + " ";
    var drop = [];
    Object.keys(SEASON_WORDS).forEach(function (k) { drop = drop.concat(SEASON_WORDS[k]); });
    Object.keys(CATEGORY_WORDS).forEach(function (k) { drop = drop.concat(CATEGORY_WORDS[k]); });
    Object.keys(NOTE_WORDS).forEach(function (k) { drop = drop.concat(NOTE_WORDS[k]); });
    drop = drop.concat(["تحت", "اقل", "من", "لغايه", "لحد", "حدود", "مش", "اكتر", "فوق", "جنيه", "ج.م", "عايز", "عاوزه", "محتاج", "حاجه", "حاجة", "عطر", "ريحه", "ريحة", "شبه", "زي", "في", "و", "بين"]);
    drop.sort(function (a, b) { return b.length - a.length; });
    drop.forEach(function (w) {
      var n = normAr(w);
      if (n) t = t.split(" " + n + " ").join(" ");
    });
    t = t.replace(/\d+/g, " ");
    return t.replace(/\s+/g, " ").trim();
  }

  /* ------------------------------------------------------------------ *
   * التطبيق على فلترات الصفحة
   * ------------------------------------------------------------------ */
  function clickPill(selector) {
    var el = document.querySelector(selector);
    if (el && !el.classList.contains("active")) el.click();
    return !!el;
  }

  function clearSeasonPills() {
    document.querySelectorAll("[data-season].active").forEach(function (b) { b.click(); });
  }

  function setBudget(min, max) {
    var mn = document.getElementById("budgetMin");
    var mx = document.getElementById("budgetMax");
    if (mn) {
      mn.value = min == null ? "" : String(min);
      mn.dispatchEvent(new Event("input", { bubbles: true }));
    }
    if (mx) {
      mx.value = max == null ? "" : String(max);
      mx.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }

  function applyNoteFilter(group) {
    var words = NOTE_WORDS[group] || [];
    for (var i = 0; i < words.length; i++) {
      var btn = document.querySelector('.note-link[data-note="' + words[i] + '"]');
      if (btn) { btn.click(); return true; }
    }
    // مفيش زرار للنوتة دي على الشاشة — نستخدم مربع البحث بكلمة النوتة
    var input = document.getElementById("searchInput");
    if (input) {
      input.value = words[0];
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    }
    return false;
  }

  function chipsCss() {
    if (document.getElementById("smartChipsCss")) return;
    var s = document.createElement("style");
    s.id = "smartChipsCss";
    s.textContent = [
      ".smart-chips{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:10px 0 2px;font-size:12.5px;color:var(--muted)}",
      ".smart-chips-label{color:var(--espresso);font-weight:600}",
      ".smart-chip{background:var(--surface);border:1px solid var(--border);border-radius:999px;padding:3px 10px;color:var(--espresso)}",
      ".smart-chips-clear{background:none;border:none;padding:2px 6px;font:inherit;font-size:12px;color:var(--muted);text-decoration:underline;cursor:pointer}",
      ".smart-chips-clear:hover{color:var(--espresso)}"
    ].join("\n");
    document.head.appendChild(s);
  }

  function understoodBar(parts, onClear) {
    chipsCss();
    var bar = document.getElementById("smartChips");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "smartChips";
      bar.className = "smart-chips";
      var host = document.querySelector(".controls") || document.querySelector(".catalog-container");
      if (!host) return null;
      host.insertBefore(bar, host.firstChild);
    }
    bar.innerHTML = "";
    if (!parts || !parts.length) {
      bar.hidden = true;
      return bar;
    }
    bar.hidden = false;
    var label = document.createElement("span");
    label.className = "smart-chips-label";
    label.textContent = "فهمت:";
    bar.appendChild(label);
    parts.forEach(function (p) {
      var chip = document.createElement("span");
      chip.className = "smart-chip";
      chip.textContent = p;
      bar.appendChild(chip);
    });
    var clear = document.createElement("button");
    clear.type = "button";
    clear.className = "smart-chips-clear";
    clear.textContent = "امسح الفهم";
    clear.addEventListener("click", onClear);
    bar.appendChild(clear);
    return bar;
  }

  function clearSmart() {
    var input = document.getElementById("searchInput");
    if (input) {
      input.value = "";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    clearSeasonPills();
    setBudget(null, null);
    understoodBar([], null);
  }

  /* ------------------------------------------------------------------ *
   * «قارن سوفاج مع لو مال»
   * ------------------------------------------------------------------ */
  function splitCompare(text) {
    var t = normAr(text)
      .replace(/^(قارن|قارني|قارنلي|اعمل مقارنه|مقارنه)\s*/, "")
      .replace(/\s+(مع|و|بين|ضد)\s+/g, "|");
    var parts = t.split("|").map(function (s) { return s.trim(); }).filter(Boolean);
    return parts;
  }

  function openCompareFor(ids) {
    var tray = document.getElementById("trayOpenBtn");
    var want = ids.slice(0, 2);
    var added = 0;
    function step(i) {
      if (i >= want.length) {
        var tries = 0;
        (function openLoop() {
          var dlg = document.getElementById("compareDialog");
          if (dlg && dlg.open) return;
          var btn2 = document.getElementById("trayOpenBtn");
          if (btn2) btn2.click();
          if (++tries < 4) setTimeout(openLoop, 400);
        })();
        return;
      }
      var btn = document.querySelector('button[data-action="compare"][data-id="' + want[i] + '"]');
      if (btn && !btn.classList.contains("is-active")) { btn.click(); added++; }
      setTimeout(function () { step(i + 1); }, 260);
    }
    step(0);
    return added;
  }

  function tryCompare(text) {
    if (!/^(قارن|قارني|قارنلي|مقارنه|اعمل مقارنه)/.test(normAr(text))) return false;
    var parts = splitCompare(text);
    if (parts.length < 2) return false;
    var picked = [];
    for (var i = 0; i < parts.length && picked.length < 2; i++) {
      var hits = matchPerfumes(parts[i], 1);
      if (hits.length && hits[0].score >= 0.62) picked.push(hits[0].p.id);
    }
    if (picked.length < 2) return false;
    var input = document.getElementById("searchInput");
    if (input) {
      input.value = "";
    }
    var reset = document.getElementById("resetAllBtn");
    if (reset) reset.click();
    setTimeout(function () { openCompareFor(picked); }, 320);
    var input = document.getElementById("searchInput");
    if (input) {
      input.value = "";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    understoodBar(["المقارنة: " + picked.length + " عطر"], clearSmart);
    return true;
  }

  /* ------------------------------------------------------------------ *
   * ربط البحث
   * ------------------------------------------------------------------ */
  function handleQuery(text) {
    applying = true;
    try {
      handleQueryInner(text);
    } finally {
      setTimeout(function () { applying = false; }, 60);
    }
  }

  function handleQueryInner(text) {
    if (!text || !String(text).trim()) {
      understoodBar([], null);
      return;
    }
    if (tryCompare(text)) return;
    var q = parse(text);
    if (!q.hasFilters) {
      understoodBar([], null);
      return;
    }
    if (q.season) {
      clearSeasonPills();
      clickPill('[data-season="' + q.season + '"]');
    }
    if (q.category) clickPill('[data-category="' + q.category + '"]');
    setBudget(q.price.min, q.price.max);
    if (q.noteGroups.length) {
      var box = document.getElementById("searchInput");
      if (box && box.value) {
        box.value = "";
        box.dispatchEvent(new Event("input", { bubbles: true }));
      }
      applyNoteFilter(q.noteGroups[0]);
    } else {
      var left = leftoverWords(text);
      var input = document.getElementById("searchInput");
      if (input) {
        input.value = left;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
    understoodBar(q.understood, clearSmart);
  }

  var timer = null;
  var applying = false;
  function wire() {
    var input = document.getElementById("searchInput");
    if (!input || input.dataset.smartBound) return;
    input.dataset.smartBound = "1";
    input.addEventListener("input", function (e) {
      if (applying) return;
      var v = e.target.value;
      clearTimeout(timer);
      timer = setTimeout(function () { handleQuery(v); }, 420);
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        clearTimeout(timer);
        handleQuery(input.value);
      }
    });
  }

  window.QAROURA_SMART = {
    parse: parse,
    matchPerfumes: matchPerfumes,
    priceFromText: function (text) { return findPrice(text); },
    skeleton: skeleton,
    similar: similar,
    leftoverWords: leftoverWords,
    clear: clearSmart,
    handle: handleQuery
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire);
  else wire();
  setTimeout(wire, 900);
})();
