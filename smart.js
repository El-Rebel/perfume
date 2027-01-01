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
      .replace(/\b(ml|مل|لتر|l|liter|grams?|جم|جرام|oz)\b/g, " ")
      .replace(/\b\d{1,4}\b/g, " ")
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

  /* توحيد الحروف اللي بتتكتب بأكتر من شكل: v/f و g/j و p/b و q/k */
  function fold(s) {
    return String(s || "")
      .replace(/v/g, "f")
      .replace(/g/g, "j")
      .replace(/p/g, "b")
      .replace(/q/g, "k")
      .replace(/c(?!h)/g, "k");
  }

  function similar(a, b) {
    if (!a || !b) return 0;
    a = fold(a);
    b = fold(b);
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

  function isMirrorEntry(p) {
    var fl = String(p.familyLine || "");
    return /ميرور|mirror|تقل[يى]د|clone/i.test(fl);
  }

  function nameKeys(p) {
    var keys = [];
    if (p.name) keys.push(String(p.name));
    if (p.brandEn) keys.push(String(p.brandEn));
    if (p.brand) keys.push(String(p.brand));
    if (p.familyLine && !isMirrorEntry(p)) keys.push(String(p.familyLine));
    return keys;
  }

  /* مطابقة بالكلمات: كل كلمة في اللي كتبه لازم تكون موجودة في اسم العطر
     أو البراند، والدرجة بتقل لو فيه كلمات من غير مقابل. */
  function scoresOf(words, key) {
    var kt = key.split(" ").filter(Boolean);
    var out = [];
    for (var i = 0; i < words.length; i++) {
      var best = 0;
      for (var j = 0; j < kt.length; j++) {
        var s = similar(words[i], kt[j]);
        if (s > best) best = s;
      }
      out.push(best);
    }
    return out;
  }

  function tokenScore(words, key) {
    var kt = key.split(" ").filter(Boolean);
    if (!kt.length || !words.length) return 0;
    var sum = 0, covered = 0;
    for (var i = 0; i < words.length; i++) {
      var best = 0;
      for (var j = 0; j < kt.length; j++) {
        var s = similar(words[i], kt[j]);
        if (s > best) best = s;
      }
      sum += best;
      if (best >= 0.6) covered++;
    }
    var avg = sum / words.length;
    var coverage = covered / words.length;
    return avg * (0.6 + 0.4 * coverage);
  }

  function scorePerfume(p, words) {
    var keys = nameKeys(p).map(skeleton).filter(Boolean);
    var best = 0;
    for (var k = 0; k < keys.length; k++) {
      var s = tokenScore(words, keys[k]);
      if (s > best) best = s;
    }
    return best;
  }

  /* الميرور: عطر اسمه بالعربي وبيطابق اسم عطر عالمي مكتوب باللاتيني.
     بنحسبها مرة واحدة ونحتفظ بالخريطة. */
  var mirrorIds = null;

  function buildMirrors() {
    if (mirrorIds) return mirrorIds;
    mirrorIds = {};
    var all = catalogue();
    var latin = [];
    for (var i = 0; i < all.length; i++) {
      var nm = String(all[i].name || "");
      if (/[A-Za-z]/.test(nm) && !/[\u0600-\u06FF]/.test(nm)) {
        latin.push({ p: all[i], sk: skeleton(nm) });
      }
    }
    for (var j = 0; j < all.length; j++) {
      var p = all[j];
      if (isMirrorEntry(p)) { mirrorIds[String(p.id)] = "familyLine"; continue; }
      var nmAr = String(p.name || "");
      if (!/[\u0600-\u06FF]/.test(nmAr)) continue;
      var skAr = skeleton(nmAr);
      if (!skAr) continue;
      var arWords = skAr.split(" ").filter(Boolean);
      for (var k = 0; k < latin.length; k++) {
        var L = latin[k];
        if (!L.sk) continue;
        var lw = L.sk.split(" ").filter(Boolean);
        var sc = lw.length ? similar(arWords[0], lw[0]) : 0;
        if (sc >= 0.72) {
          mirrorIds[String(p.id)] = String(L.p.id);
          break;
        }
      }
    }
    return mirrorIds;
  }

  function originalBonus(p) {
    var b = 0;
    var brandEn = String(p.brandEn || "");
    if (/[A-Za-z]/.test(brandEn)) b += 0.3;
    if (p.familyLine && !isMirrorEntry(p)) b += 0.04;
    var mirrors = buildMirrors();
    if (mirrors[String(p.id)] || isMirrorEntry(p)) b -= 0.6;
    if (p.isEgyptian && !/[A-Za-z]/.test(brandEn)) b -= 0.05;
    return b;
  }

  function latinBrand(p) {
    return /[A-Za-z]/.test(String(p.brandEn || "")) ? 1 : 0;
  }

  function rank(hits) {
    hits.forEach(function (h) { h.base = h.score; });
    var bestOriginal = 0;
    hits.forEach(function (h) {
      if (!isMirrorEntry(h.p) && h.score > bestOriginal) bestOriginal = h.score;
    });
    if (bestOriginal >= 0.55) {
      hits.forEach(function (h) {
        if (isMirrorEntry(h.p) && h.score > bestOriginal - 0.01) h.score = bestOriginal - 0.01;
      });
    }
    hits.sort(function (a, b) {
      if (Math.abs(b.score - a.score) > 0.02) return b.score - a.score;
      var am = isMirrorEntry(a.p) ? 1 : 0, bm = isMirrorEntry(b.p) ? 1 : 0;
      if (am !== bm) return am - bm;                      // الأصل قبل الميرور
      if (latinBrand(a.p) !== latinBrand(b.p)) return latinBrand(b.p) - latinBrand(a.p);
      var ac = /eau de parfum|\bedp\b/i.test(String(a.p.concentration || "") + " " + String(a.p.name)) ? 1 : 0;
      var bc = /eau de parfum|\bedp\b/i.test(String(b.p.concentration || "") + " " + String(b.p.name)) ? 1 : 0;
      if (ac !== bc) return bc - ac;                       // EDP هو اللي الناس تقصده
      var ap = a.p.price ? 1 : 0, bp = b.p.price ? 1 : 0;
      if (ap !== bp) return bp - ap;                       // اللي ليه سعر متحقق الأول
      return String(a.p.name).length - String(b.p.name).length;
    });
    return hits;
  }

  function matchPerfumes(text, limit) {
    var words = skeleton(text).split(" ").filter(Boolean);
    if (!words.length) return [];
    if (!words.some(function (w) { return w.length >= 2; })) return [];
    words = words.slice(0, 6);
    var out = [];
    catalogue().forEach(function (p) {
      var s = scorePerfume(p, words);
      if (s >= 0.55) out.push({ p: p, score: s });
    });
    rank(out);
    return out.filter(function (h) { return h.score >= 0.62; }).slice(0, limit || 5);
  }

  /* من نص طويل (تاج سعر مثلاً) بنجرّب كل سطر وكل شقين ورا بعض،
     وناخد أحسن مطابقة — لأن النص فيه كلام كتير مش اسم عطر. */
  function bestFromText(text, limit) {
    var raw = String(text || "");
    var lines = raw.split(/[\n\r]+/).map(function (l) { return l.trim(); }).filter(Boolean);
    var chunks = lines.slice();
    var words = raw.replace(/[^\w\u0600-\u06FF ]+/g, " ").split(/\s+/).filter(Boolean);
    for (var i = 0; i < words.length - 1; i++) chunks.push(words[i] + " " + words[i + 1]);
    for (var j = 0; j < words.length - 2; j++) chunks.push(words[j] + " " + words[j + 1] + " " + words[j + 2]);
    var best = [];
    for (var k = 0; k < chunks.length; k++) {
      var hits = matchPerfumes(chunks[k], 2);
      if (hits.length && (!best.length || hits[0].score > best[0].score)) best = hits;
    }
    return best.slice(0, limit || 3);
  }

  function rankMatches(list) {
    var hits = (list || []).map(function (m) { return { p: m.p, score: Number(m.score) || 0 }; });
    return rank(hits);
  }

  function isAmbiguous(hits) {
    if (!hits || hits.length < 2) return false;
    var a = hits[0], b = hits[1];
    if (a.p.brand === b.p.brand) return false;
    if (isMirrorEntry(a.p) !== isMirrorEntry(b.p)) return false;
    return Math.abs(a.score - b.score) <= 0.02;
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

  function askWhich(info) {
    var bar = understoodBar([], null);
    if (!bar) return;
    bar.hidden = false;
    bar.innerHTML = "";
    var label = document.createElement("span");
    label.className = "smart-chips-label";
    label.textContent = "أي «" + info.part + "»؟";
    bar.appendChild(label);
    info.hits.forEach(function (h) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "smart-chip";
      b.style.cursor = "pointer";
      b.textContent = h.p.name + " — " + h.p.brand + (h.p.price ? " · " + h.p.price + " ج.م" : "");
      b.addEventListener("click", function () {
        var next = info.parts.slice();
        next[info.index] = h.p.name;
        var input = document.getElementById("searchInput");
        if (input) input.value = "قارن " + next.join(" مع ");
        understoodBar([], null);
        setTimeout(function () { tryCompare("قارن " + next.join(" مع ")); }, 60);
      });
      bar.appendChild(b);
    });
    var cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "smart-chips-clear";
    cancel.textContent = "بلاش";
    cancel.addEventListener("click", function () { clearSmart(); });
    bar.appendChild(cancel);
  }

  function tryCompare(text) {
    if (!/^(قارن|قارني|قارنلي|مقارنه|اعمل مقارنه)/.test(normAr(text))) return false;
    var parts = splitCompare(text);
    if (parts.length < 2) return false;
    var picked = [];
    var ask = null;
    for (var i = 0; i < parts.length && picked.length < 2; i++) {
      var hits = matchPerfumes(parts[i], 3);
      if (!hits.length) continue;
      if (isAmbiguous(hits)) { ask = { part: parts[i], hits: hits.slice(0, 3), parts: parts, index: i }; break; }
      picked.push(hits[0].p.id);
    }
    if (ask) { askWhich(ask); return true; }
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
    rankMatches: rankMatches,
    bestFromText: bestFromText,
    noteWords: NOTE_WORDS,
    isAmbiguous: isAmbiguous,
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
