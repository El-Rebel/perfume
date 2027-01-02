(() => {
  "use strict";

  const STORAGE_FAVS = "perfume_catalog_favorites_v1";
  const PERFUMES = window.PERFUMES || [];
  const CATEGORY_META = window.CATEGORY_META || {
    men: { label: "رجالي", order: 1 },
    unisex: { label: "للجنسين", order: 2 },
    women: { label: "حريمي", order: 3 }
  };

  // Notes used for "زي اللي عندي" when user has no favorites yet
  const DEFAULT_TASTE_NOTES = ["عود", "تبغ", "بخور", "دخان", "عنبر", "فانيلا"];

  const state = {
    search: "",
    category: "all",
    inEgyptOnly: false,
    favoritesOnly: false,
    likeMine: false,
    ratedOnly: false,
    egyptianBrandsOnly: false,
    season: null,
    noteFilter: null,
    concentration: "all",
    brand: "all",
    verified: "all",
    family: "all",
    sort: "default",
    budgetMin: null,
    budgetMax: null,
    favorites: loadFavorites(),
    compareIds: [],
    recNotes: new Set()
  };

  // DOM refs
  const el = {
    totalCount: document.getElementById("totalCount"),
    visibleCount: document.getElementById("visibleCount"),
    searchInput: document.getElementById("searchInput"),
    clearSearchBtn: document.getElementById("clearSearchBtn"),
    toggleEgyptBtn: document.getElementById("toggleEgyptBtn"),
    toggleFavBtn: document.getElementById("toggleFavBtn"),
    toggleLikeMineBtn: document.getElementById("toggleLikeMineBtn"),
    toggleRatedBtn: document.getElementById("toggleRatedBtn"),
    shelfBtn: document.getElementById("shelfBtn"),
    toggleEgyptianBtn: document.getElementById("toggleEgyptianBtn"),
    toggleAdvFiltersBtn: document.getElementById("toggleAdvFiltersBtn"),
    advFiltersPanel: document.getElementById("advFiltersPanel"),
    concentrationSelect: document.getElementById("concentrationSelect"),
    brandSelect: document.getElementById("brandSelect"),
    verifiedSelect: document.getElementById("verifiedSelect"),
    familySelect: document.getElementById("familySelect"),
    resetAllBtn: document.getElementById("resetAllBtn"),
    emptyResetBtn: document.getElementById("emptyResetBtn"),
    activeChipsBar: document.getElementById("activeChipsBar"),
    budgetMin: document.getElementById("budgetMin"),
    budgetMax: document.getElementById("budgetMax"),
    catalogRoot: document.getElementById("catalogRoot"),
    emptyState: document.getElementById("emptyState"),
    openCompareBtn: document.getElementById("openCompareBtn"),
    comparePillBadge: document.getElementById("comparePillBadge"),
    topbarCompareBtn: document.getElementById("topbarCompareBtn"),
    topbarCompareCount: document.getElementById("topbarCompareCount"),
    topbarFavBtn: document.getElementById("topbarFavBtn"),
    topbarFavCount: document.getElementById("topbarFavCount"),
    aboutModalBtn: document.getElementById("aboutModalBtn"),
    compareTray: document.getElementById("compareTray"),
    compareTrayNames: document.getElementById("compareTrayNames"),
    trayClearBtn: document.getElementById("trayClearBtn"),
    trayOpenBtn: document.getElementById("trayOpenBtn"),
    openRecommenderBtn: document.getElementById("openRecommenderBtn"),
    detailDialog: document.getElementById("detailDialog"),
    detailContent: document.getElementById("detailContent"),
    compareDialog: document.getElementById("compareDialog"),
    compareContent: document.getElementById("compareContent"),
    recommenderDialog: document.getElementById("recommenderDialog"),
    recommenderForm: document.getElementById("recommenderForm"),
    recBudget: document.getElementById("recBudget"),
    recBudgetLabel: document.getElementById("recBudgetLabel"),
    recommenderResults: document.getElementById("recommenderResults"),
    recNotesToggle: document.getElementById("recNotesToggle"),
    recNotesToggleText: document.getElementById("recNotesToggleText"),
    recNotesBadge: document.getElementById("recNotesBadge"),
    recNotesPanel: document.getElementById("recNotesPanel"),
    recNotesSearch: document.getElementById("recNotesSearch"),
    recNotesChips: document.getElementById("recNotesChips"),
    recNotesClear: document.getElementById("recNotesClear"),
    recNotesEmpty: document.getElementById("recNotesEmpty"),
    aboutDialog: document.getElementById("aboutDialog"),
    toast: document.getElementById("toast")
  };

  let toastTimer = null;

  function loadFavorites() {
    try {
      const raw = localStorage.getItem(STORAGE_FAVS);
      const arr = JSON.parse(raw || "[]");
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  }

  function saveFavorites() {
    try {
      localStorage.setItem(STORAGE_FAVS, JSON.stringify([...state.favorites]));
    } catch {
      // Ignore storage quota / privacy mode issues
    }
  }

  function formatEGP(num) {
    return Number(num).toLocaleString("en-US");
  }

  function getPricePerMl(p) {
    if (!p.sizeMl || !p.price) return null;
    return p.price / p.sizeMl;
  }

  function getAllNotes(p) {
    const set = new Set(p.notes || []);
    if (p.pyramid) {
      ["top", "heart", "base"].forEach((k) => {
        (p.pyramid[k] || []).forEach((n) => set.add(n));
      });
    }
    return [...set];
  }

  /* ذوقه من حسابـه: المفضلة + اللي قيّمه ٤ أو ٥ نجوم، ناقص اللي قيّمه نجمتين أو أقل */
  function accountTaste() {
    const a = window.PerfumeAccount;
    if (!a || !a.ready || !a.ready() || !a.profile) return { liked: new Set(), disliked: new Set(), rated: new Map() };
    const prof = a.profile() || {};
    const liked = new Set();
    const disliked = new Set();
    const rated = new Map();
    (prof.notes || []).forEach((n) => {
      if (!n || !n.rating) return;
      const p = PERFUMES.find((x) => x.id === n.id);
      if (!p) return;
      rated.set(p.id, n.rating);
      if (n.rating >= 4) getAllNotes(p).forEach((x) => liked.add(x));
      else if (n.rating <= 2) getAllNotes(p).forEach((x) => disliked.add(x));
    });
    return { liked, disliked, rated };
  }

  function getUserTasteNotes() {
    const taste = accountTaste();
    const liked = new Set(taste.liked);
    const disliked = new Set(taste.disliked);
    PERFUMES.filter((p) => state.favorites.has(p.id)).forEach((p) => {
      getAllNotes(p).forEach((n) => liked.add(n));
    });
    const freq = new Map();
    liked.forEach((n) => {
      if (disliked.has(n)) return;
      freq.set(n, (freq.get(n) || 0) + 1);
    });
    if (!freq.size) {
      return state.favorites.size === 0 && !taste.rated.size ? DEFAULT_TASTE_NOTES : [];
    }
    return [...freq.keys()].slice(0, 8);
  }

  function getTasteMatchScore(p, tasteNotes) {
    const notes = getAllNotes(p);
    const disliked = accountTaste().disliked;
    let score = 0;
    tasteNotes.forEach((tn) => {
      if (notes.some((n) => n.includes(tn) || tn.includes(n))) score += 1;
    });
    notes.forEach((n) => {
      if (disliked.has(n)) score -= 0.6;
    });
    return score;
  }

  function shelfIds(key) {
    const a = window.PerfumeAccount;
    if (!a || !a.ready || !a.ready() || !a.profile) return [];
    const prof = a.profile() || {};
    const shelves = prof.shelves || {};
    const ids = Array.isArray(shelves[key]) ? shelves[key] : [];
    /* بنعدّ اللي موجود في الكتالوج بس، عشان الرقم على الزرار يطابق اللي بيتعرض */
    return ids.filter((id) => PERFUMES.some((p) => p.id === id));
  }

  function myRating(id) {
    const a = window.PerfumeAccount;
    if (!a || !a.ready || !a.ready() || !a.getNote) return 0;
    const note = a.getNote(id);
    return note && note.rating ? note.rating : 0;
  }

  function myStarsHtml(id) {
    const r = myRating(id);
    if (!r) return "";
    let stars = "";
    for (let i = 1; i <= 5; i++) stars += i <= r ? "★" : "☆";
    return `<span class="card-my-rating" title="تقييمك: ${r} من 5">${stars}</span>`;
  }

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 2200);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function populateBrands() {
    const brands = [...new Set(PERFUMES.map((p) => p.brand))].sort((a, b) =>
      a.localeCompare(b, "ar")
    );
    brands.forEach((brand) => {
      const opt = document.createElement("option");
      opt.value = brand;
      opt.textContent = brand;
      el.brandSelect.appendChild(opt);
    });
  }

  /* بحث متسامح: بنقارن "هيكل" الكلمة (الحروف الساكنة) بدل الحروف بالظبط،
     وبنحوّل العربي لاتيني — عشان «خمرة» توصل لـ Khamrah و"savadge" توصل لـ Sauvage. */
  const AR2LAT = {
    "ا": "a", "أ": "a", "إ": "a", "آ": "a", "ب": "b", "ت": "t", "ث": "th", "ج": "j",
    "ح": "h", "خ": "kh", "د": "d", "ذ": "dh", "ر": "r", "ز": "z", "س": "s", "ش": "sh",
    "ص": "s", "ض": "d", "ط": "t", "ظ": "z", "ع": "a", "غ": "gh", "ف": "f", "ق": "k",
    "ك": "k", "ل": "l", "م": "m", "ن": "n", "ه": "h", "و": "w", "ي": "y", "ى": "a",
    "ة": "h", "ء": "", "ئ": "y", "ؤ": "w", "پ": "p", "چ": "j", "گ": "g", "ڤ": "v"
  };

  function translitArabic(str) {
    let out = "";
    for (const ch of String(str || "")) {
      if (AR2LAT[ch] !== undefined) out += AR2LAT[ch];
      else out += ch;
    }
    return out;
  }

  /* تطبيع عربي: همزات وألف مقصورة وتاء مربوطة وحركات — عشان «اساف» تلاقي «أساف»
     و«عساف» تلاقي نفس البراند مهما اتكتبت الهمزة */
  function normAr(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/[\u064b-\u0652\u0640\u0670]/g, "")
      .replace(/[\u0623\u0625\u0622\u0671]/g, "\u0627")
      .replace(/\u0649/g, "\u064a")
      .replace(/\u0624/g, "\u0648")
      .replace(/\u0626/g, "\u064a")
      .replace(/\u0629/g, "\u0647")
      .replace(/\u0621/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  /* بدائل اسم البراند: العربي والإنجليزي والتهجئة اللاتينية، عشان البحث يوصل
     للبراند مهما كتبه المستخدم (عساف / أساف / اساف / Assaf) */
  function brandAliases(p) {
    const out = [];
    const ar = p.brand || "";
    const en = p.brandEn || "";
    if (ar) {
      out.push(ar, normAr(ar), normAr(ar).replace(/^\u0627\u0644/, ""), translitArabic(ar));
    }
    if (en) out.push(en, en.replace(/[^a-z]/gi, ""));
    return out.filter(Boolean);
  }

  /* هيكل الكلمة: من غير حروف علة، والبدائل المتعارف عليها (v→f, c→k, ph→f) */
  function skeleton(str) {
    let s = translitArabic(str)
      .toLowerCase()
      .replace(/[\u064b-\u0652\u0640]/g, "")
      .replace(/ph/g, "f")
      .replace(/ch/g, "sh")
      .replace(/[cq]/g, "k")
      .replace(/v/g, "f")
      .replace(/x/g, "ks")
      .replace(/[^a-z\u0600-\u06ff]/g, "");
    s = s.replace(/[aeiouy]/g, "").replace(/(.)\1+/g, "$1");
    return s;
  }

  /* هل حروف كلمة موجودة جوه التانية بنفس الترتيب؟ (s f g ⊂ s f d g)
     دي أهدى بكتير من مسافة التعديل على كلمات قصيرة */
  function subseq(short, long) {
    let i = 0;
    for (let j = 0; j < long.length && i < short.length; j++) {
      if (long[j] === short[i]) i++;
    }
    return i === short.length;
  }

  function fuzzySearchHit(q, p) {
    const qs = skeleton(q);
    if (qs.length < 2) return false;
    const skel = (v) =>
      String(v || "")
        .split(/[^\p{L}\p{N}]+/u)
        .map(skeleton)
        .filter((w) => w.length >= 2);
    /* اسم البراند وبدائله: بنقبل عليه مطابقة قصيرة (عساف/أساف/Assaf كلها "sf") */
    const brandWords = skel([p.brand, p.brandEn, ...brandAliases(p)].filter(Boolean).join(" "));
    if (qs.length >= 2 && brandWords.indexOf(qs) >= 0) return true;
    /* اسم العطر: مطابقة أطول عشان البحث ميرجعش نتايج ملهاش علاقة */
    const nameWords = skel([p.name, ...(p.aliases || [])].filter(Boolean).join(" "));
    return nameWords.some((w) => {
      if (qs === w) return true;
      if (qs.length >= 3 && w[0] === qs[0] && (w.indexOf(qs) >= 0 || qs.indexOf(w) >= 0)) return true;
      if (qs.length >= 3 && w[0] === qs[0] && subseq(qs, w)) return true;
      return false;
    });
  }

  function getFilteredPerfumes() {
    const q = state.search.trim().toLowerCase();
    const tasteNotes = state.likeMine ? getUserTasteNotes() : [];

    let list = PERFUMES.filter((p) => {
      if (state.category !== "all" && p.category !== state.category) return false;
      if (state.inEgyptOnly && !p.inEgypt) return false;
      if (state.favoritesOnly && !state.favorites.has(p.id)) return false;
      if (state.egyptianBrandsOnly && !p.isEgyptian) return false;
      if (state.season && !(p.seasons || []).includes(state.season)) return false;
      if (state.concentration !== "all" && p.concentration !== state.concentration) return false;
      if (state.brand !== "all" && p.brand !== state.brand) return false;
      if (state.verified === "verified" && !p.priceVerified) return false;
      if (state.verified === "estimate" && p.priceVerified) return false;
      if (state.family !== "all" && p.family !== state.family) return false;

      if (state.noteFilter) {
        const allNotes = getAllNotes(p);
        if (!allNotes.some((n) => n === state.noteFilter || n.includes(state.noteFilter))) {
          return false;
        }
      }

      if (state.budgetMin !== null && p.price < state.budgetMin) return false;
      if (state.budgetMax !== null && p.price > state.budgetMax) return false;

      if (state.likeMine) {
        if (getTasteMatchScore(p, tasteNotes) < 1) return false;
      }

      if (state.ratedOnly && !myRating(p.id)) return false;

      if (q) {
        const haystack = [
          p.name,
          p.brand,
          p.brandEn,
          p.familyLine,
          p.family,
          p.concentration,
          p.perfumer,
          ...(p.seasons || []),
          ...(p.aliases || []),
          ...getAllNotes(p)
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!normAr(haystack).includes(normAr(q)) && !fuzzySearchHit(q, p)) return false;
      }

      return true;
    });

    if (state.sort === "price-asc") {
      list = [...list].sort((a, b) => a.price - b.price);
    } else if (state.sort === "price-desc") {
      list = [...list].sort((a, b) => b.price - a.price);
    } else if (state.sort === "ml-asc") {
      list = [...list].sort((a, b) => {
        const am = getPricePerMl(a) ?? Infinity;
        const bm = getPricePerMl(b) ?? Infinity;
        return am - bm;
      });
    } else if (state.likeMine) {
      list = [...list].sort(
        (a, b) => getTasteMatchScore(b, tasteNotes) - getTasteMatchScore(a, tasteNotes)
      );
    }

    return list;
  }

  /* الهرم لو موجود ومتقسّم. لو النوتات موجودة بس من غير تقسيم، بنعرضها كلها
     تحت عنوان "النوتات" بدل ما نعرض تلات سطور فاضية. ولو مفيش نوتات خالص، بنقول كده. */
  function renderPyramid(p, renderTagBtns) {
    const pyr = p.pyramid || {};
    const top = pyr.top || [], heart = pyr.heart || [], base = pyr.base || [];
    if (top.length || heart.length || base.length) {
      return `
          <div class="pyramid-box">
            <div class="pyramid-row">
              <span class="pyramid-label">الافتتاحية</span>
              <div class="pyramid-tags">${renderTagBtns(top)}</div>
            </div>
            <div class="pyramid-row">
              <span class="pyramid-label">القلب</span>
              <div class="pyramid-tags">${renderTagBtns(heart)}</div>
            </div>
            <div class="pyramid-row">
              <span class="pyramid-label">القاعدة</span>
              <div class="pyramid-tags">${renderTagBtns(base)}</div>
            </div>
          </div>`;
    }
    const flat = getAllNotes(p);
    if (flat.length) {
      return `
          <div class="pyramid-box">
            <div class="pyramid-row">
              <span class="pyramid-label">النوتات</span>
              <div class="pyramid-tags">${renderTagBtns(flat)}</div>
            </div>
          </div>`;
    }
    /* لو عرفنا إن البراند مش ناشر النوتات (أو لسه ماوصلناهاش)، بنقولها صريحة
       بدل ما نسيب الخانة غامضة. الحالة متسجّلة في notesStatus في data.js. */
    const notesStatusMsg = {
      'not-published': 'البراند نفسه مش ناشر نوتات العطر ده.',
      unreached: 'لسه محتاجين نأكد نوتاته من مصدر البراند.',
      'needs-js': 'نوتاته موجودة على موقع البراند بس محتاجة قراية من الصفحة نفسها.',
    }[p.notesStatus];
    return `<p class="detail-desc">${notesStatusMsg || 'النوتات مش مسجّلة للعطر ده لسه.'}</p>`;
  }

  function renderCard(p) {
    const isFav = state.favorites.has(p.id);
    const isCmp = state.compareIds.includes(p.id);
    const ppm = getPricePerMl(p);
    const priceText = p.priceRange
      ? escapeHtml(p.priceRange)
      : p.price == null
      ? `السعر مش معروف${p.sizeMl ? ` · ${p.sizeMl} مل` : ""}`
      : `${formatEGP(p.price)} ج.م${p.sizeMl ? ` · ${p.sizeMl} مل` : ""}`;
    const badgeClass = p.priceVerified ? "verified" : "estimate";
    const badgeLabel = p.priceVerified ? "متأكد" : "تقدير";
    const notesHtml = (p.notes || [])
      .slice(0, 4)
      .map(
        (n) =>
          `<button type="button" class="note-link" data-note="${escapeHtml(n)}">${escapeHtml(n)}</button>`
      )
      .join('<span class="note-sep" aria-hidden="true">·</span>');

    const catLabel = CATEGORY_META[p.category]?.label || "";
    const seasonExtra = (p.seasons || []).includes("طول السنة") ? " · كل سنة" : "";

    return `
      <article class="perfume-card" data-id="${escapeHtml(p.id)}" tabindex="0" role="button" aria-label="${escapeHtml(p.name)} من ${escapeHtml(p.brand)}">
        <div class="card-media">
          <img src="${escapeHtml(p.image)}" alt="زجاجة عطر ${escapeHtml(p.name)}" />
          <button
            type="button"
            class="card-icon-btn btn-fav ${isFav ? "is-active" : ""}"
            data-action="fav"
            data-id="${escapeHtml(p.id)}"
            aria-label="${isFav ? "شيل من المفضلة" : "ضيف للمفضلة"}"
            aria-pressed="${isFav}"
            title="المفضلة"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9">
              <path d="M12 20.5s-7.5-4.7-9.5-9.2C1.1 7.9 3.2 4.5 6.8 4.5c2 0 3.6 1 5.2 2.9 1.6-1.9 3.2-2.9 5.2-2.9 3.6 0 5.7 3.4 4.3 6.8-2 4.5-9.5 9.2-9.5 9.2z"/>
            </svg>
          </button>
          <button
            type="button"
            class="card-icon-btn btn-compare ${isCmp ? "is-active" : ""}"
            data-action="compare"
            data-id="${escapeHtml(p.id)}"
            aria-label="${isCmp ? "شيل من المقارنة" : "ضيف للمقارنة"}"
            aria-pressed="${isCmp}"
            title="أضف للمقارنة"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
              <path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>
            </svg>
          </button>
          ${p.inEgypt ? '<span class="card-egypt-star" title="موجود في مصر">★</span>' : ""}
          <span class="card-conc-badge">${escapeHtml(p.concentration)}</span>
        </div>
        <div class="card-body">
          <p class="card-brand">${escapeHtml(p.brand)}</p>
          <h3 class="card-name">${escapeHtml(p.name)}</h3>
          ${p.familyLine ? `<p class="card-family">${escapeHtml(p.familyLine)}</p>` : ""}
          <div class="card-notes">${notesHtml}</div>
          <div class="card-price-row">
            <span class="card-price">${priceText}</span>
            <span class="price-badge ${badgeClass}">${badgeLabel}</span>
          </div>
          <p class="card-per-ml">${ppm ? `${Math.round(ppm)} ج.م/مل` : "مش معروف"}</p>
          <div class="card-footer">
            <span>${catLabel}${seasonExtra}</span>
            ${myStarsHtml(p.id) || (p.year ? `<span class="card-year">${p.year}</span>` : "")}
          </div>
        </div>
      </article>
    `;
  }

  function renderActiveChips() {
    const chips = [];
    if (state.noteFilter) {
      chips.push({ label: `نوتة: ${state.noteFilter}`, key: "noteFilter" });
    }
    if (state.likeMine) {
      const taste = getUserTasteNotes().slice(0, 4).join("، ");
      chips.push({
        label: `زي اللي عندي (${state.favorites.size ? "حسب مفضلتك" : taste})`,
        key: "likeMine"
      });
    }
    if (state.concentration !== "all") {
      chips.push({ label: `التركيز: ${state.concentration}`, key: "concentration" });
    }
    if (state.brand !== "all") {
      chips.push({ label: `البراند: ${state.brand}`, key: "brand" });
    }
    if (state.verified !== "all") {
      chips.push({
        label: state.verified === "verified" ? "متأكد فقط" : "تقدير فقط",
        key: "verified"
      });
    }
    if (state.family !== "all") {
      chips.push({ label: `العائلة: ${state.family}`, key: "family" });
    }

    if (!chips.length) {
      el.activeChipsBar.hidden = true;
      el.activeChipsBar.innerHTML = "";
      return;
    }

    el.activeChipsBar.hidden = false;
    el.activeChipsBar.innerHTML = chips
      .map(
        (c) =>
          `<span class="active-chip">${escapeHtml(c.label)}<button type="button" data-clear-chip="${c.key}" aria-label="حذف الفلتر">×</button></span>`
      )
      .join("") + `<button type="button" class="text-btn" id="inlineClearAllBtn">مسح الكل</button>`;

    const inlineClear = document.getElementById("inlineClearAllBtn");
    if (inlineClear) inlineClear.addEventListener("click", resetAllFilters);
  }

  function updateCountersAndTray() {
    const favCount = state.favorites.size;
    const cmpCount = state.compareIds.length;

    el.topbarFavCount.textContent = favCount;
    el.topbarFavCount.hidden = favCount === 0;

    el.topbarCompareCount.textContent = cmpCount;
    el.topbarCompareCount.hidden = cmpCount === 0;
    el.comparePillBadge.textContent = cmpCount;
    el.comparePillBadge.hidden = cmpCount === 0;

    if (cmpCount === 0) {
      el.compareTray.hidden = true;
    } else {
      el.compareTray.hidden = false;
      const names = state.compareIds
        .map((id) => PERFUMES.find((p) => p.id === id)?.name)
        .filter(Boolean)
        .join("  ×  ");
      el.compareTrayNames.textContent = names;
      el.trayOpenBtn.textContent = cmpCount >= 2 ? `قارن الآن (${cmpCount})` : "أضف عطر آخر";
    }
  }

  function syncControlStates() {
    document.querySelectorAll("[data-category]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.category === state.category);
    });
    document.querySelectorAll("[data-season]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.season === state.season);
    });
    document.querySelectorAll("[data-sort]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.sort === state.sort);
    });
    el.toggleEgyptBtn.setAttribute("aria-pressed", String(state.inEgyptOnly));
    el.toggleFavBtn.setAttribute("aria-pressed", String(state.favoritesOnly));
    el.toggleLikeMineBtn.setAttribute("aria-pressed", String(state.likeMine));
    if (el.toggleRatedBtn) {
      const ratedCount = accountTaste().rated.size;
      el.toggleRatedBtn.setAttribute("aria-pressed", String(state.ratedOnly));
      el.toggleRatedBtn.textContent = ratedCount ? `جربته (${ratedCount})` : "جربته";
      el.toggleRatedBtn.hidden = !ratedCount;
    }
    if (el.shelfBtn) {
      const shelfCount = new Set([
        ...shelfIds("have"),
        ...shelfIds("want"),
        ...shelfIds("tried"),
        ...Object.keys(accountTaste().rated)
      ]).size;
      const on = !!(window.PerfumeAccount && window.PerfumeAccount.ready && window.PerfumeAccount.ready());
      el.shelfBtn.textContent = shelfCount ? `رفوفي (${shelfCount})` : "رفوفي";
      el.shelfBtn.hidden = !on;
    }
    el.toggleEgyptianBtn.setAttribute("aria-pressed", String(state.egyptianBrandsOnly));
    el.clearSearchBtn.hidden = !state.search.trim();
  }

  function render() {
    el.totalCount.textContent = PERFUMES.length;
    const filtered = getFilteredPerfumes();
    el.visibleCount.textContent = filtered.length;

    syncControlStates();
    renderActiveChips();
    updateCountersAndTray();

    if (!filtered.length) {
      el.catalogRoot.innerHTML = "";
      el.emptyState.hidden = false;
      return;
    }
    el.emptyState.hidden = true;

    // When sorted by price or price/ml, show unified sorted grid so ranking reads clearly
    if (state.sort !== "default" || state.likeMine) {
      const heading =
        state.sort === "price-asc"
          ? "مرتّب من الأرخص للأغلى"
          : state.sort === "price-desc"
            ? "مرتّب من الأغلى للأرخص"
            : state.sort === "ml-asc"
              ? "أفضل قيمة لكل مل"
              : "الأقرب لذوقك";
      el.catalogRoot.innerHTML = `
        <section class="category-section">
          <div class="section-header">
            <p class="section-count">${filtered.length} عطر</p>
            <h2 class="section-title">${heading}</h2>
          </div>
          <div class="perfume-grid">
            ${filtered.map(renderCard).join("")}
          </div>
        </section>
      `;
      return;
    }

    // Default grouped editorial sections: رجالي / للجنسين / حريمي
    const order = ["men", "unisex", "women"];
    const sections = order
      .map((cat) => {
        const items = filtered.filter((p) => p.category === cat);
        if (!items.length) return "";
        return `
          <section class="category-section" id="sec-${cat}">
            <div class="section-header">
              <p class="section-count">${items.length} عطر</p>
              <h2 class="section-title">${CATEGORY_META[cat].label}</h2>
            </div>
            <div class="perfume-grid">
              ${items.map(renderCard).join("")}
            </div>
          </section>
        `;
      })
      .join("");

    el.catalogRoot.innerHTML = sections;
  }

  function resetAllFilters() {
    state.search = "";
    state.category = "all";
    state.inEgyptOnly = false;
    state.favoritesOnly = false;
    state.likeMine = false;
    state.egyptianBrandsOnly = false;
    state.season = null;
    state.noteFilter = null;
    state.concentration = "all";
    state.brand = "all";
    state.verified = "all";
    state.family = "all";
    state.sort = "default";
    state.budgetMin = null;
    state.budgetMax = null;

    el.searchInput.value = "";
    el.budgetMin.value = "";
    el.budgetMax.value = "";
    el.concentrationSelect.value = "all";
    el.brandSelect.value = "all";
    el.verifiedSelect.value = "all";
    el.familySelect.value = "all";

    render();
  }

  function toggleFavorite(id) {
    if (state.favorites.has(id)) {
      state.favorites.delete(id);
      showToast("اتشال من المفضلة");
    } else {
      state.favorites.add(id);
      showToast("اتضاف للمفضلة ♥");
    }
    saveFavorites();
    render();
  }

  function toggleCompare(id) {
    const idx = state.compareIds.indexOf(id);
    if (idx !== -1) {
      state.compareIds.splice(idx, 1);
      showToast("اتشال من المقارنة");
    } else {
      if (state.compareIds.length >= 3) {
        state.compareIds.shift();
        showToast("المقارنة بحد أقصى 3 عطور — اتبدّل الأقدم");
      } else {
        showToast("اتضاف للمقارنة");
      }
      state.compareIds.push(id);
    }
    render();
  }

  function openDetail(id) {
    const p = PERFUMES.find((x) => x.id === id);
    if (!p) return;
    const isFav = state.favorites.has(p.id);
    const isCmp = state.compareIds.includes(p.id);
    const ppm = getPricePerMl(p);
    const priceText = p.priceRange
      ? escapeHtml(p.priceRange)
      : p.price == null
      ? `السعر مش معروف${p.sizeMl ? ` · ${p.sizeMl} مل` : ""}`
      : `${formatEGP(p.price)} ج.م${p.sizeMl ? ` · ${p.sizeMl} مل` : ""}`;

    const NOTES = window.QAROURA_NOTES || {};
    const noteHref = (n) => {
      const info = NOTES[n];
      return info && info.slug ? `/perfume/n/${info.slug}.html` : "";
    };
    const renderTagBtns = (arr) =>
      (arr || [])
        .map((n) => {
          const href = noteHref(n);
          /* لينك حقيقي لصفحة النوتة (بيتشيّر وبيتفهرس)، والضغط العادي بيفلتر الكتالوج زي الأول */
          return href
            ? `<a class="tag-btn" href="${href}" data-detail-note="${escapeHtml(n)}" title="صفحة نوتة ${escapeHtml(n)}">${escapeHtml(n)}</a>`
            : `<button type="button" class="tag-btn" data-detail-note="${escapeHtml(n)}">${escapeHtml(n)}</button>`;
        })
        .join("");

    el.detailContent.innerHTML = `
      <div class="detail-grid">
        <div class="detail-photo">
          <img src="${escapeHtml(p.image)}" alt="عطر ${escapeHtml(p.name)}" />
        </div>
        <div class="detail-body">
          <div>
            <div class="detail-meta-row">
              <span class="price-badge ${p.priceVerified ? "verified" : "estimate"}">${p.priceVerified ? "متأكد" : "تقدير"}</span>
              <span class="card-conc-badge" style="position:static">${escapeHtml(p.concentration)}</span>
              ${p.inEgypt ? '<span class="shared-note" style="margin:0">★ موجود في مصر</span>' : ""}
              ${p.isEgyptian ? '<span class="unique-note" style="margin:0">براند مصري</span>' : ""}
            </div>
            <h2 id="detailTitle" class="detail-title">${escapeHtml(p.name)}</h2>
            <p class="detail-brand">${(() => {
              const B = window.QAROURA_BRANDS || [];
              const hit = B.find((x) => x.brand === (p.brandEn || p.brand));
              return hit ? `<a href="/perfume/b/${hit.slug}.html">${escapeHtml(p.brand)}</a>` : escapeHtml(p.brand);
            })()} · ${CATEGORY_META[p.category].label}${p.year ? " · " + p.year : ""}</p>
          </div>

          <div class="detail-price-box">
            <div>
              <div class="detail-price-main">${priceText}</div>
              <div class="detail-price-sub">${ppm ? `${Math.round(ppm)} ج.م لكل مل` : "سعر الملي غير محدد"}</div>
            </div>
            ${(p.seasons || []).length ? `<div class="detail-price-sub">الموسم: ${p.seasons.join(" · ")}</div>` : ""}
          </div>

          <p class="detail-desc">${escapeHtml(p.description)}</p>

          ${renderPyramid(p, renderTagBtns)}

          <div class="meters">
            ${p.longevity == null && p.projection == null ? "" : `
            <div>
              <div class="meter-label"><span>الثبات (تقديري)</span><strong>${p.longevity == null ? "غير معروف" : p.longevity + "%"}</strong></div>
              <div class="meter-track"><div class="meter-fill" style="width:${p.longevity || 0}%"></div></div>
            </div>
            <div>
              <div class="meter-label"><span>الفوحان (تقديري)</span><strong>${p.projection == null ? "غير معروف" : p.projection + "%"}</strong></div>
              <div class="meter-track"><div class="meter-fill" style="width:${p.projection || 0}%"></div></div>
            </div>`}
          </div>

          ${(p.perfumer || p.family) ? `<div class="detail-price-sub">${[p.perfumer ? `العطّار: <strong>${escapeHtml(p.perfumer)}</strong>` : "", p.family ? `العائلة: <strong>${escapeHtml(p.family)}</strong>` : ""].filter(Boolean).join(" · ")}</div>` : ""}

          <div class="detail-actions">
            <button type="button" class="pill ${isFav ? "active" : ""}" id="detailFavBtn">
              ${isFav ? "♥ في المفضلة" : "♡ أضف للمفضلة"}
            </button>
            <button type="button" class="pill ${isCmp ? "active" : ""}" id="detailCmpBtn">
              ${isCmp ? "✓ في المقارنة" : "أضف للمقارنة"}
            </button>
            <button type="button" class="pill" id="detailShareBtn">نسخ الاسم والمكونات</button>
          </div>
        </div>
      </div>
    `;

    el.detailContent.querySelector("#detailFavBtn").addEventListener("click", () => {
      toggleFavorite(p.id);
      openDetail(p.id);
    });
    el.detailContent.querySelector("#detailCmpBtn").addEventListener("click", () => {
      toggleCompare(p.id);
      openDetail(p.id);
    });
    el.detailContent.querySelector("#detailShareBtn").addEventListener("click", () => {
      const txt = `${p.name} — ${p.brand} (${priceText}) | النوتات: ${p.notes.join(" · ")}`;
      if (navigator.clipboard) {
        navigator.clipboard.writeText(txt).catch(() => {});
      }
      showToast("اتنسخ ملخص العطر للحافظة");
    });
    el.detailContent.querySelectorAll("[data-detail-note]").forEach((btn) => {
      btn.addEventListener("click", (ev) => {
        /* ctrl/cmd/shift أو ضغطة وسط = افتح صفحة النوتة زي أي لينك */
        if (ev && (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.button === 1)) return;
        if (ev && ev.preventDefault) ev.preventDefault();
        state.noteFilter = btn.dataset.detailNote;
        el.detailDialog.close();
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    if (!el.detailDialog.open) el.detailDialog.showModal();
  }

  function openCompare() {
    const items = state.compareIds
      .map((id) => PERFUMES.find((p) => p.id === id))
      .filter(Boolean);

    if (items.length < 2) {
      el.compareContent.innerHTML = `
        <div class="empty-state" style="padding:36px 20px">
          <h3 style="margin:0 0 8px">اختر عطرين على الأقل للمقارنة</h3>
          <p style="margin:0">اضغط على أيقونة المقارنة أعلى يسار أي كارت عشان تضيفه هنا.</p>
        </div>
      `;
      el.compareDialog.showModal();
      return;
    }

    const noteCounts = new Map();
    items.forEach((p) => {
      getAllNotes(p).forEach((n) => noteCounts.set(n, (noteCounts.get(n) || 0) + 1));
    });

    const cols = items
      .map(
        (p) => `
          <td>
            <div class="compare-col-head">
              <img class="compare-thumb" src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" />
              <div>
                <div style="font-size:12.5px;color:var(--muted)">${escapeHtml(p.brand)}</div>
                <strong style="font-family:var(--font-en);font-size:16px">${escapeHtml(p.name)}</strong>
              </div>
              <button type="button" class="text-btn" style="align-self:flex-start;padding:0" data-rm-compare="${escapeHtml(p.id)}">إزالة</button>
            </div>
          </td>
        `
      )
      .join("");

    const row = (label, fn) => `<tr><th>${label}</th>${items.map((p) => `<td>${fn(p)}</td>`).join("")}</tr>`;

    el.compareContent.innerHTML = `
      <div class="compare-table-wrap">
        <table class="compare-table">
          <thead>
            <tr><th>العطر</th>${cols}</tr>
          </thead>
          <tbody>
            ${row("السعر", (p) => `<strong>${p.priceRange ? escapeHtml(p.priceRange) : p.price == null ? "مش معروف" : `${formatEGP(p.price)} ج.م`}</strong>`)}
            ${row("الحجم / للملي", (p) => {
              const ppm = getPricePerMl(p);
              return `${p.sizeMl ? `${p.sizeMl} مل` : "—"} · ${ppm ? `${Math.round(ppm)} ج.م/مل` : "مش معروف"}`;
            })}
            ${row("التركيز", (p) => escapeHtml(p.concentration))}
            ${row("الفئة / السنة", (p) => `${CATEGORY_META[p.category].label}${p.year ? " · " + p.year : ""}`)}
            ${row("موجود في مصر", (p) => (p.inEgypt ? "★ متوفر" : "غير مؤكد"))}
            ${row("الموسم", (p) => (p.seasons || []).join(" · "))}
            ${row("الثبات / الفوحان", (p) =>
              p.longevity == null && p.projection == null
                ? "غير معروف"
                : `<div class="mini-meter"><span>ثبات ${p.longevity == null ? "غير معروف" : p.longevity + "%"}</span><div class="meter-track"><div class="meter-fill" style="width:${p.longevity || 0}%"></div></div></div>
                   <div class="mini-meter"><span>فوحان ${p.projection == null ? "غير معروف" : p.projection + "%"}</span><div class="meter-track"><div class="meter-fill" style="width:${p.projection || 0}%"></div></div></div>`
            )}
            ${row("النوتات (الذهبي مشترك)", (p) =>
              getAllNotes(p)
                .map((n) =>
                  noteCounts.get(n) >= 2
                    ? `<span class="shared-note">${escapeHtml(n)}</span>`
                    : `<span class="unique-note">${escapeHtml(n)}</span>`
                )
                .join("")
            )}
          </tbody>
        </table>
      </div>
    `;

    el.compareContent.querySelectorAll("[data-rm-compare]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.compareIds = state.compareIds.filter((id) => id !== btn.dataset.rmCompare);
        render();
        openCompare();
      });
    });

    if (!el.compareDialog.open) el.compareDialog.showModal();
  }

  // ---------- Recommender: notes multi-select ----------
  // نفس النوتة مكتوبة بأكتر من شكل في الكتالوج (فانيلا/فانيليا، تشكيل، تطويل…)
  // المفاتيح هنا مكتوبة بالشكل المطبَّع (الهمزات ألف عادية، من غير تشكيل).
  const REC_NOTE_ALIASES = {
    "فانيليا": "فانيلا",
    "فانيليا مدغشقر": "فانيلا مدغشقر",
    "فلفل سيشوان": "فلفل سيتشوان",
    "بيتيجرين": "بيتيغرين",
    "بيتيتجرين": "بيتيغرين",
    "خشب الجاياك": "خشب الغاياك",
    "خشب الجواياك": "خشب الغاياك",
    "انجيليكا": "انجليكا",
    "جاردينيا": "غاردينيا",
    "طحالب": "طحلب",
    "نوتات فواكهية": "نوتات فاكهية",
    "ليكيور الكرز": "ليكور الكرز",
    "دافان": "دافانا",
    "اوزوني": "اوزونية",
    "سيبرول": "سيبريول",
    "بانا كوتا": "باناكوتا",
    "ماهونيال": "ماهونيا",
    "عسلة": "عسل",
    "مسكي": "مسك",
    "امبرت": "امبريت",
    "برتقان": "برتقال",
    "شاي بالياسمين": "شاي الياسمين"
  };

  const recNoteIndex = { chips: [], byPerfume: new Map(), labels: new Map(), nodes: new Map() };

  function recNoteKey(raw) {
    return String(raw == null ? "" : raw)
      .replace(/[\u0610-\u061A\u064B-\u0652\u0640\u0670\u06D6-\u06ED]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  /* صفحة النوتة لو موجودة، وإلا الكتالوج مفلتر عليها */
  function recNoteHref(note) {
    const idx = window.QAROURA_NOTES || {};
    const info = idx[note];
    return info && info.slug ? "/perfume/n/" + info.slug + ".html" : "/perfume/#note=" + encodeURIComponent(note);
  }

  function recNoteCanon(raw) {
    const k = recNoteKey(raw);
    return REC_NOTE_ALIASES[k] || k;
  }

  /* فهرس النوتات بيتبني من الكتالوج نفسه: كل نوتة في notes أو في الهرم،
     بأكتر شكل اتكتب بيه، ومرتبة بالشيوع. */
  function buildRecNoteIndex() {
    const spellings = new Map();
    PERFUMES.forEach((p) => {
      const keys = new Set();
      getAllNotes(p).forEach((n) => {
        const k = recNoteCanon(n);
        if (!k) return;
        keys.add(k);
        if (!spellings.has(k)) spellings.set(k, new Map());
        const m = spellings.get(k);
        m.set(n, (m.get(n) || 0) + 1);
      });
      recNoteIndex.byPerfume.set(p.id, keys);
    });
    const chips = [];
    spellings.forEach((labels, key) => {
      let label = key;
      let best = -1;
      let count = 0;
      labels.forEach((c, spelled) => {
        count += c;
        if (c > best) {
          best = c;
          label = spelled;
        }
      });
      chips.push({ key, label, count });
    });
    chips.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "ar"));
    recNoteIndex.chips = chips;
    recNoteIndex.labels.clear();
    chips.forEach((c) => recNoteIndex.labels.set(c.key, c.label));
  }

  function buildRecNoteChips() {
    const frag = document.createDocumentFragment();
    recNoteIndex.nodes.clear();
    recNoteIndex.chips.forEach((c) => {
      const btn = document.createElement("div");
      btn.className = "rec-note-chip";
      btn.setAttribute("role", "button");
      btn.tabIndex = 0;
      btn.dataset.noteKey = c.key;
      btn.setAttribute("aria-pressed", state.recNotes.has(c.key) ? "true" : "false");
      const label = document.createElement("span");
      label.textContent = c.label;
      btn.appendChild(label);
      const link = document.createElement("a");
      link.className = "rec-note-page";
      link.href = recNoteHref(c.label);
      link.setAttribute("aria-label", "صفحة نوتة " + c.label);
      link.textContent = "↗";
      btn.appendChild(link);
      recNoteIndex.nodes.set(c.key, btn);
      frag.appendChild(btn);
    });
    el.recNotesChips.textContent = "";
    el.recNotesChips.appendChild(frag);
  }

  function filterRecNoteChips() {
    const q = recNoteKey(el.recNotesSearch.value);
    let shown = 0;
    recNoteIndex.chips.forEach((c) => {
      const node = recNoteIndex.nodes.get(c.key);
      if (!node) return;
      const hit = !q || c.key.indexOf(q) !== -1;
      node.hidden = !hit;
      if (hit) shown++;
    });
    el.recNotesEmpty.hidden = shown > 0;
  }

  /* الخانات بتدخل واحدة ورا التانية — أول 24 ظاهرة بس، الباقي بيظهر فورًا */
  function staggerRecNoteChips() {
    const chips = [...el.recNotesChips.querySelectorAll(".rec-note-chip")].filter((c) => !c.hidden);
    el.recNotesChips.classList.remove("chips-in");
    chips.forEach((c, i) => {
      c.style.animationDelay = i < 24 ? i * 18 + "ms" : "0ms";
    });
    // إعادة تشغيل الأنيميشن
    void el.recNotesChips.offsetWidth;
    el.recNotesChips.classList.add("chips-in");
    setTimeout(() => {
      el.recNotesChips.classList.remove("chips-in");
      chips.forEach((c) => (c.style.animationDelay = ""));
    }, 900);
  }

  function syncRecNotesUi() {
    const n = state.recNotes.size;
    el.recNotesBadge.hidden = n === 0;
    el.recNotesBadge.textContent = String(n);
    el.recNotesClear.hidden = n === 0;
    el.recNotesToggleText.textContent = el.recNotesPanel.hidden
      ? (n ? "النوتات المختارة" : "افتح النوتات")
      : "اقفل النوتات";
  }

  function toggleRecNote(key) {
    if (!key) return;
    if (state.recNotes.has(key)) state.recNotes.delete(key);
    else state.recNotes.add(key);
    const btn = recNoteIndex.nodes.get(key);
    if (btn) btn.setAttribute("aria-pressed", state.recNotes.has(key) ? "true" : "false");
    syncRecNotesUi();
    if (!el.recommenderResults.hidden) runRecommender();
  }

  function clearRecNotes() {
    state.recNotes.clear();
    recNoteIndex.nodes.forEach((btn) => btn.setAttribute("aria-pressed", "false"));
    syncRecNotesUi();
    if (!el.recommenderResults.hidden) runRecommender();
  }

  function runRecommender(e) {
    if (e && e.preventDefault) e.preventDefault();
    const form = new FormData(el.recommenderForm);
    const cat = form.get("recCat");
    const season = form.get("recSeason");
    const vibe = form.get("recVibe");
    const maxBudget = Number(el.recBudget.value);
    const picked = [...state.recNotes];

    const scored = PERFUMES.map((p) => {
      let matched = [];
      if (picked.length) {
        const keys = recNoteIndex.byPerfume.get(p.id);
        if (keys) matched = picked.filter((k) => keys.has(k));
        if (!matched.length) return null;
      }
      let score = 50;
      if (cat === "all" || p.category === cat) score += 18;
      else score -= 35;

      if (season === "all" || (p.seasons || []).includes(season) || (p.seasons || []).includes("طول السنة")) {
        score += 14;
      } else {
        score -= 10;
      }

      if (vibe === "all" || p.family === vibe) score += 18;
      else score -= 12;

      if (p.price <= maxBudget) score += 12;
      else score -= Math.min(40, Math.round((p.price - maxBudget) / 400));

      if (p.inEgypt) score += 4;
      if (picked.length) score += Math.min(36, matched.length * 12);
      return { p, pct: Math.max(25, Math.min(99, score)), raw: score, matched };
    })
      .filter(Boolean)
      .sort((a, b) => {
        if (picked.length) {
          // جوه الميزانية الأول، وبعدها اللي فيه نوتات أكتر
          const ain = a.p.price != null && a.p.price <= maxBudget ? 1 : 0;
          const bin = b.p.price != null && b.p.price <= maxBudget ? 1 : 0;
          if (ain !== bin) return bin - ain;
          if (b.matched.length !== a.matched.length) return b.matched.length - a.matched.length;
        }
        return b.raw - a.raw;
      })
      .slice(0, 4);

    const heading = picked.length
      ? `أقرب ${scored.length} عطور فيها ${picked.length === 1 ? "النوتة اللي اخترتها" : "النوتات اللي اخترتها"}:`
      : `أقرب ${scored.length} ترشيحات ليك:`;

    el.recommenderResults.hidden = false;
    el.recommenderResults.innerHTML =
      `<strong style="font-size:14.5px">${heading}</strong>` +
      scored
        .map(
          ({ p, pct, matched }) => `
            <div class="rec-item" data-rec-open="${escapeHtml(p.id)}">
              <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" />
              <div>
                <div style="font-size:12.5px;color:var(--muted)">${escapeHtml(p.brand)} · ${CATEGORY_META[p.category].label}</div>
                <strong style="font-family:var(--font-en);font-size:16px">${escapeHtml(p.name)}</strong>
                <div style="font-size:12.5px;color:var(--muted)">${p.price == null ? "السعر مش معروف" : `${formatEGP(p.price)} ج.م`} · ${(p.notes || []).slice(0, 3).join(" · ")}</div>
                ${
                  picked.length
                    ? `<div class="rec-item-match">فيه ${matched.length} من ${picked.length}: ${matched
                        .map((k) => escapeHtml(recNoteIndex.labels.get(k) || k))
                        .join(" · ")}</div>`
                    : ""
                }
              </div>
              <span class="rec-score">توافق ${pct}%</span>
            </div>
          `
        )
        .join("");

    el.recommenderResults.querySelectorAll("[data-rec-open]").forEach((row) => {
      row.addEventListener("click", () => {
        el.recommenderDialog.close();
        openDetail(row.dataset.recOpen);
      });
    });
  }

  // Event Wiring
  function watchAccount() {
    const a = window.PerfumeAccount;
    if (!a || !a.onChange) return;
    a.onChange(() => {
      render();
    });
  }

  function bindEvents() {
    el.searchInput.addEventListener("input", (e) => {
      state.search = e.target.value;
      render();
    });

    el.clearSearchBtn.addEventListener("click", () => {
      state.search = "";
      el.searchInput.value = "";
      el.searchInput.focus();
      render();
    });

    document.querySelectorAll("[data-category]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.category = btn.dataset.category;
        render();
      });
    });

    document.querySelectorAll("[data-season]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const s = btn.dataset.season;
        state.season = state.season === s ? null : s;
        render();
      });
    });

    document.querySelectorAll("[data-sort]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.sort = btn.dataset.sort;
        render();
      });
    });

    el.toggleEgyptBtn.addEventListener("click", () => {
      state.inEgyptOnly = !state.inEgyptOnly;
      render();
    });

    el.toggleFavBtn.addEventListener("click", () => {
      state.favoritesOnly = !state.favoritesOnly;
      render();
    });

    if (el.toggleRatedBtn) {
      el.toggleRatedBtn.addEventListener("click", () => {
        state.ratedOnly = !state.ratedOnly;
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }
    if (el.shelfBtn) {
      el.shelfBtn.addEventListener("click", () => {
        if (window.QAROURA_SHELVES) window.QAROURA_SHELVES.open();
      });
    }

    el.toggleLikeMineBtn.addEventListener("click", () => {
      state.likeMine = !state.likeMine;
      render();
    });

    el.toggleEgyptianBtn.addEventListener("click", () => {
      state.egyptianBrandsOnly = !state.egyptianBrandsOnly;
      render();
    });

    el.toggleAdvFiltersBtn.addEventListener("click", () => {
      const open = el.advFiltersPanel.hidden;
      el.advFiltersPanel.hidden = !open;
      el.toggleAdvFiltersBtn.setAttribute("aria-expanded", String(open));
    });

    el.concentrationSelect.addEventListener("change", (e) => {
      state.concentration = e.target.value;
      render();
    });
    el.brandSelect.addEventListener("change", (e) => {
      state.brand = e.target.value;
      render();
    });
    el.verifiedSelect.addEventListener("change", (e) => {
      state.verified = e.target.value;
      render();
    });
    el.familySelect.addEventListener("change", (e) => {
      state.family = e.target.value;
      render();
    });

    el.budgetMin.addEventListener("input", (e) => {
      state.budgetMin = e.target.value === "" ? null : Math.max(0, Number(e.target.value));
      render();
    });
    el.budgetMax.addEventListener("input", (e) => {
      state.budgetMax = e.target.value === "" ? null : Math.max(0, Number(e.target.value));
      render();
    });

    el.resetAllBtn.addEventListener("click", resetAllFilters);
    el.emptyResetBtn.addEventListener("click", resetAllFilters);

    el.activeChipsBar.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-clear-chip]");
      if (!btn) return;
      const key = btn.dataset.clearChip;
      if (key === "noteFilter") state.noteFilter = null;
      if (key === "likeMine") state.likeMine = false;
      if (key === "concentration") {
        state.concentration = "all";
        el.concentrationSelect.value = "all";
      }
      if (key === "brand") {
        state.brand = "all";
        el.brandSelect.value = "all";
      }
      if (key === "verified") {
        state.verified = "all";
        el.verifiedSelect.value = "all";
      }
      if (key === "family") {
        state.family = "all";
        el.familySelect.value = "all";
      }
      render();
    });

    // Delegated card clicks
    el.catalogRoot.addEventListener("click", (e) => {
      const noteBtn = e.target.closest("[data-note]");
      if (noteBtn) {
        e.stopPropagation();
        state.noteFilter = noteBtn.dataset.note;
        render();
        return;
      }

      const actionBtn = e.target.closest("[data-action]");
      if (actionBtn) {
        e.stopPropagation();
        const id = actionBtn.dataset.id;
        if (actionBtn.dataset.action === "fav") toggleFavorite(id);
        if (actionBtn.dataset.action === "compare") toggleCompare(id);
        return;
      }

      const card = e.target.closest(".perfume-card");
      if (card) {
        openDetail(card.dataset.id);
      }
    });

    el.catalogRoot.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        const card = e.target.closest(".perfume-card");
        if (card && e.target === card) {
          e.preventDefault();
          openDetail(card.dataset.id);
        }
      }
    });

    // Compare & Topbar actions
    el.openCompareBtn.addEventListener("click", openCompare);
    el.topbarCompareBtn.addEventListener("click", openCompare);
    el.trayOpenBtn.addEventListener("click", openCompare);
    el.trayClearBtn.addEventListener("click", () => {
      state.compareIds = [];
      render();
    });

    el.topbarFavBtn.addEventListener("click", () => {
      state.favoritesOnly = !state.favoritesOnly;
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    el.aboutModalBtn.addEventListener("click", () => el.aboutDialog.showModal());

    // Recommender
    el.openRecommenderBtn.addEventListener("click", () => {
      el.recommenderDialog.showModal();
    });
    el.recBudget.addEventListener("input", (e) => {
      el.recBudgetLabel.textContent = `${formatEGP(e.target.value)} ج.م`;
    });
    el.recommenderForm.addEventListener("submit", runRecommender);

    // النوتات في الرشّحلي
    el.recNotesToggle.addEventListener("click", () => {
      const willOpen = el.recNotesPanel.hidden;
      el.recNotesPanel.hidden = !willOpen;
      el.recNotesToggle.setAttribute("aria-expanded", String(willOpen));
      el.recNotesToggle.classList.toggle("is-open", willOpen);
      if (willOpen) {
        filterRecNoteChips();
        staggerRecNoteChips();
      }
      syncRecNotesUi();
    });
    el.recNotesChips.addEventListener("click", (e) => {
      if (e.target.closest("a")) return; // لينك صفحة النوتة بيفتح الصفحة مش بيختار
      const btn = e.target.closest(".rec-note-chip");
      if (btn) toggleRecNote(btn.dataset.noteKey);
    });
    el.recNotesChips.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      const btn = e.target.closest(".rec-note-chip");
      if (!btn) return;
      e.preventDefault();
      toggleRecNote(btn.dataset.noteKey);
    });
    el.recNotesSearch.addEventListener("input", filterRecNoteChips);
    el.recNotesSearch.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      const first = recNoteIndex.chips.find((c) => {
        const node = recNoteIndex.nodes.get(c.key);
        return node && !node.hidden;
      });
      if (first) toggleRecNote(first.key);
    });
    el.recNotesClear.addEventListener("click", clearRecNotes);

    // Close dialogs
    document.querySelectorAll("[data-close-dialog]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.getElementById(btn.dataset.closeDialog)?.close();
      });
    });

    [el.detailDialog, el.compareDialog, el.recommenderDialog, el.aboutDialog].forEach((dlg) => {
      dlg.addEventListener("click", (e) => {
        if (e.target === dlg) dlg.close();
      });
    });
  }

  function applyHashFilter() {
    const m = /^#note=(.+)$/.exec(decodeURIComponent(location.hash || ""));
    if (!m) return false;
    state.noteFilter = m[1];
    return true;
  }

  populateBrands();
  buildRecNoteIndex();
  buildRecNoteChips();
  syncRecNotesUi();
  bindEvents();
  if (applyHashFilter()) {
    render();
    const input = el.searchInput;
    if (input) input.value = state.search || "";
    showToast("الكتالوج مفلتر على نوتة " + state.noteFilter);
  } else {
    render();
  }
  watchAccount();
})();
