/*!
 * حسابي — تسجيل دخول ومزامنة المفضلة
 * ملف مستقل: بيضيف زر الحساب في الهيدر ونافذة الدخول/التسجيل،
 * وبيزامن المفضلة مع حساب المستخدم على Firebase.
 * index.html بيحمّله بس (سكربت واحد) — styles.css و app.js زي ما هما.
 */
(function () {
  "use strict";

  var SDK_BASE = "https://www.gstatic.com/firebasejs/10.12.2/";

  var FIREBASE_CONFIG = {
    apiKey: "AIzaSyD422vDqaqH-_7koxj3wE7Ry8g_v5w1Ntk",
    authDomain: "perfume-46fd5.firebaseapp.com",
    projectId: "perfume-46fd5",
    storageBucket: "perfume-46fd5.firebasestorage.app",
    messagingSenderId: "603877209438",
    appId: "1:603877209438:web:26f3d6838e9f34dbeb8bcf"
  };

  var FAV_KEY = "perfume_catalog_favorites_v1";
  var SAVED_KEY = "perfume_catalog_favorites_saved_v1";
  var LINK_KEY = "perfume_catalog_account_link_v1";
  var RELOAD_KEY = "perfume_catalog_account_reloads";
  var PROFILE_KEY = "perfume_catalog_profile_v1";
  var ADMIN_EMAIL = "ahmedragaey889@gmail.com";

  /* ------------------------------------------------------------------ *
   * localStorage: بنقرا ونكتب من غير ما نلمس سلوك app.js
   * ------------------------------------------------------------------ */
  var ls = null;
  var realSetItem = null;
  var realGetItem = null;

  try {
    ls = window.localStorage;
  } catch (e) {
    ls = null;
  }

  function rawGet(key) {
    if (!ls) return null;
    try {
      return (realGetItem || ls.getItem).call(ls, key);
    } catch (e) {
      return null;
    }
  }

  function rawSet(key, value) {
    if (!ls) return;
    try {
      (realSetItem || ls.setItem).call(ls, key, value);
    } catch (e) {
      /* المتصفح في وضع خاص أو الذاكرة مليانة */
    }
  }

  function cleanIds(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var v = list[i];
      if (typeof v === "string" && out.indexOf(v) === -1) out.push(v);
    }
    return out;
  }

  function readFavs() {
    try {
      return cleanIds(JSON.parse(rawGet(FAV_KEY) || "[]"));
    } catch (e) {
      return [];
    }
  }

  function writeFavs(ids, savedAt) {
    rawSet(FAV_KEY, JSON.stringify(cleanIds(ids)));
    rawSet(SAVED_KEY, String(savedAt || Date.now()));
  }

  function readSavedAt() {
    var n = parseInt(rawGet(SAVED_KEY) || "0", 10);
    return isFinite(n) ? n : 0;
  }

  function readLink() {
    try {
      var o = JSON.parse(rawGet(LINK_KEY) || "{}");
      return o && typeof o === "object" ? o : {};
    } catch (e) {
      return {};
    }
  }

  function writeLink(uid) {
    rawSet(LINK_KEY, JSON.stringify({ uid: uid, at: Date.now() }));
  }

  function emptyProfile() {
    return { shelves: { have: [], tried: [], want: [] }, notes: [], targets: [] };
  }

  function normalizeProfile(raw) {
    var p = emptyProfile();
    if (!raw || typeof raw !== "object") return p;
    var sh = raw.shelves || {};
    p.shelves.have = cleanIds(sh.have);
    p.shelves.tried = cleanIds(sh.tried);
    p.shelves.want = cleanIds(sh.want);
    if (Array.isArray(raw.targets)) {
      for (var t = 0; t < raw.targets.length; t++) {
        var tg = raw.targets[t];
        if (!tg || typeof tg.id !== "string") continue;
        var price = parseInt(tg.price, 10);
        if (!isFinite(price) || price <= 0) continue;
        p.targets.push({ id: tg.id, price: price, at: parseInt(tg.at, 10) || Date.now() });
      }
    }
    if (Array.isArray(raw.notes)) {
      for (var i = 0; i < raw.notes.length; i++) {
        var n = raw.notes[i];
        if (!n || typeof n.id !== "string") continue;
        p.notes.push({
          id: n.id,
          text: typeof n.text === "string" ? n.text.slice(0, 600) : "",
          rating: Math.max(0, Math.min(5, parseInt(n.rating, 10) || 0)),
          at: parseInt(n.at, 10) || Date.now()
        });
      }
    }
    return p;
  }

  function readProfileCache() {
    try {
      return normalizeProfile(JSON.parse(rawGet(PROFILE_KEY) || "null"));
    } catch (e) {
      return emptyProfile();
    }
  }

  function writeProfileCache() {
    try {
      rawSet(PROFILE_KEY, JSON.stringify(profile));
    } catch (e) {
      /* ignore */
    }
  }

  function profileKey(p) {
    var parts = [
      p.shelves.have.slice().sort().join(","),
      p.shelves.tried.slice().sort().join(","),
      p.shelves.want.slice().sort().join(",")
    ];
    var notes = p.notes
      .slice()
      .sort(function (a, b) {
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      })
      .map(function (n) {
        return n.id + ":" + n.rating + ":" + n.text;
      });
    var targets = p.targets
      .slice()
      .sort(function (a, b) {
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      })
      .map(function (t) {
        return t.id + ":" + t.price;
      });
    return parts.join("|") + "|" + notes.join("~") + "|" + targets.join("~");
  }

  function sameProfile(a, b) {
    return profileKey(a) === profileKey(b);
  }

  function sameSet(a, b) {
    var A = cleanIds(a);
    var B = cleanIds(b);
    if (A.length !== B.length) return false;
    for (var i = 0; i < A.length; i++) {
      if (B.indexOf(A[i]) === -1) return false;
    }
    return true;
  }

  function union(a, b) {
    var out = cleanIds(a);
    var B = cleanIds(b);
    for (var i = 0; i < B.length; i++) {
      if (out.indexOf(B[i]) === -1) out.push(B[i]);
    }
    return out;
  }

  /* بنشوف أي كتابة في المفضلة جاية من app.js */
  try {
    var proto = Object.getPrototypeOf(ls) || window.Storage.prototype;
    realSetItem = proto.setItem;
    realGetItem = proto.getItem;
    proto.setItem = function (key, value) {
      var result = realSetItem.call(this, key, value);
      if (key === FAV_KEY && this === ls) {
        try {
          mirror = cleanIds(JSON.parse(value));
        } catch (e) {
          mirror = readFavs();
        }
        rawSet(SAVED_KEY, String(Date.now()));
        schedulePush();
      }
      return result;
    };
  } catch (e) {
    /* لو المتصفح منع التعديل، الموقع بيفضل شغال بالمفضللة المحلية */
  }

  /* ------------------------------------------------------------------ *
   * الحالة
   * ------------------------------------------------------------------ */
  var mirror = readFavs();
  var profile = readProfileCache();
  var listeners = [];
  var mode = "signin";
  var busy = false;
  var sdkFailed = false;

  var firebaseApp = null;
  var auth = null;
  var db = null;

  var currentUser = null;
  var docRef = null;
  var unsubDoc = null;
  var docReady = false;
  var pushTimer = null;
  var pushPending = false;
  var reloading = false;
  var toastTimer = null;
  var statusState = "idle";
  var statusNote = "";

  /* ------------------------------------------------------------------ *
   * واجهة: CSS محقون
   * ------------------------------------------------------------------ */
  var CSS = [
    "#acctTopbarBtn{cursor:pointer}",
    ".acct-mini-dot{width:7px;height:7px;border-radius:50%;background:var(--sage);display:inline-block}",
    ".acct-card{width:min(430px,calc(100vw - 28px))}",
    ".acct-tabs{display:flex;gap:4px;background:var(--surface);padding:4px;border-radius:999px;margin-bottom:18px}",
    ".acct-tab{flex:1;height:34px;border:none;background:none;border-radius:999px;font-family:inherit;font-size:13.5px;color:var(--muted);cursor:pointer;transition:background var(--transition),color var(--transition)}",
    ".acct-tab.is-active{background:#fff;color:var(--espresso);font-weight:500;box-shadow:var(--shadow-sm)}",
    ".acct-form{display:flex;flex-direction:column;gap:14px}",
    ".acct-field{display:flex;flex-direction:column;gap:6px;font-size:13px;color:var(--muted)}",
    ".acct-field input{height:42px;padding:0 12px;border-radius:10px;border:1px solid var(--border);background:#fff;color:var(--espresso);font-size:14px;font-family:inherit;text-align:left;direction:ltr}",
    ".acct-field input:focus{outline:none;border-color:var(--espresso)}",
    ".acct-submit{width:100%;height:40px;font-size:14px;font-family:inherit}",
    ".acct-submit[disabled]{opacity:.6;cursor:default}",
    ".acct-msg{margin:0;font-size:12.5px;line-height:1.6;color:#a9482f}",
    ".acct-msg.is-ok{color:var(--sage-ink)}",
    ".acct-forgot{align-self:flex-start;padding:0;font-family:inherit}",
    ".acct-hint{margin:16px 0 0;font-size:12px;line-height:1.7;color:var(--muted-light)}",
    ".acct-signed{display:flex;align-items:center;gap:12px}",
    ".acct-avatar{flex-shrink:0;width:42px;height:42px;border-radius:50%;background:var(--espresso);color:#fff;display:inline-flex;align-items:center;justify-content:center;font-family:var(--font-en);font-size:17px;font-weight:600;text-transform:uppercase}",
    ".acct-who{flex:1;min-width:0}",
    ".acct-email{margin:0;font-size:13.5px;color:var(--espresso);direction:ltr;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:260px}",
    ".acct-status{display:flex;align-items:center;gap:6px;margin:4px 0 0;font-size:12px;color:var(--muted)}",
    ".acct-status .acct-dot{width:7px;height:7px;border-radius:50%;background:var(--muted-light);flex-shrink:0}",
    ".acct-status.is-ok .acct-dot{background:var(--sage)}",
    ".acct-status.is-busy .acct-dot{background:var(--gold)}",
    ".acct-status.is-error .acct-dot{background:#a9482f}",
    ".acct-note{margin:14px 0 0;padding:10px 12px;border-radius:10px;background:var(--gold-bg);border:1px solid #efe2c4;color:var(--gold-ink);font-size:12px;line-height:1.7}",
    ".acct-shelves{margin-top:18px;border-top:1px solid var(--border);padding-top:14px}",
    ".acct-shelves-title{margin:0 0 8px;font-size:12.5px;color:var(--muted)}",
    ".acct-shelf{border-radius:10px}",
    ".acct-shelf + .acct-shelf{margin-top:4px}",
    ".acct-shelf-btn{width:100%;display:flex;align-items:center;justify-content:space-between;gap:10px;background:none;border:none;padding:8px 2px;font-family:inherit;font-size:13.5px;color:var(--espresso);cursor:pointer}",
    ".acct-shelf-btn[aria-expanded=true]{color:var(--espresso-deep);font-weight:500}",
    ".acct-shelf-count{font-family:var(--font-en);font-size:12px;color:var(--muted);background:var(--surface);border-radius:999px;padding:2px 9px}",
    ".acct-shelf-list{display:flex;flex-direction:column;gap:2px;padding:2px 10px 8px}",
    ".acct-shelf-item{background:none;border:none;text-align:right;padding:5px 0;font-family:inherit;font-size:12.5px;color:var(--muted);cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%}",
    ".acct-hit{color:var(--sage-ink);font-size:11px}",
    ".acct-over{color:#a9482f;font-size:11px}",
    ".acct-num{color:var(--muted-light);font-size:11px;font-family:var(--font-en)}",
    ".acct-shelf-item:hover{color:var(--espresso)}",
    ".acct-stars{color:var(--gold);letter-spacing:1px}",
    ".acct-shelf-empty{font-size:12px;color:var(--muted-light);padding:2px 0 6px}",
    ".acct-verify{margin-top:16px;padding:10px 12px;border-radius:10px;background:var(--gold-bg);border:1px solid #efe2c4;color:var(--gold-ink);font-size:12px;line-height:1.7}",
    ".acct-verify p{margin:0 0 8px}",
    ".acct-verify-actions{display:flex;gap:10px;align-items:center}",
    ".acct-verify-actions button{background:none;border:none;padding:0;font-family:inherit;font-size:12px;font-weight:600;color:var(--gold-ink);text-decoration:underline;text-underline-offset:3px;cursor:pointer}",
    ".acct-retry{margin-top:6px;display:inline-block;background:none;border:none;padding:0;font-family:inherit;font-size:12px;font-weight:600;color:var(--gold-ink);text-decoration:underline;text-underline-offset:3px;cursor:pointer}",
    ".acct-admin{margin-top:18px}",
    ".acct-admin .pill{width:100%;height:38px;font-family:inherit;font-size:13.5px}",
    ".acct-actions{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:22px}",
    ".acct-actions .pill{font-family:inherit;font-size:13px;height:36px}",
    ".acct-toast{top:120px;z-index:70}",
    "@media (max-width:520px){#acctTopbarSep{display:none}}"
  ].join("\n");

  function injectCss() {
    if (document.getElementById("acctStyles")) return;
    var style = document.createElement("style");
    style.id = "acctStyles";
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  function showToast(message) {
    var t = document.getElementById("acctToast");
    if (!t) {
      t = document.createElement("div");
      t.id = "acctToast";
      t.className = "toast acct-toast";
      t.setAttribute("role", "status");
      t.setAttribute("aria-live", "polite");
      document.body.appendChild(t);
    }
    t.textContent = message;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      t.hidden = true;
    }, 3400);
  }

  /* ------------------------------------------------------------------ *
   * واجهة: زر الهيدر
   * ------------------------------------------------------------------ */
  var topBtn = null;
  var topLabel = null;

  function buildTopbar() {
    var actions = document.querySelector(".topbar-actions");
    if (!actions || document.getElementById("acctTopbarBtn")) return;

    topBtn = document.createElement("button");
    topBtn.type = "button";
    topBtn.id = "acctTopbarBtn";
    topBtn.className = "topbar-link";
    topBtn.innerHTML = '<span id="acctTopbarLabel">دخول</span>';
    topBtn.addEventListener("click", openDialog);

    var sep = document.createElement("span");
    sep.id = "acctTopbarSep";
    sep.className = "topbar-sep";
    sep.setAttribute("aria-hidden", "true");
    sep.textContent = "•";

    actions.insertBefore(sep, actions.firstChild);
    actions.insertBefore(topBtn, actions.firstChild);
    topLabel = document.getElementById("acctTopbarLabel");
  }

  function refreshTopbar() {
    if (!topBtn || !topLabel) return;
    if (currentUser) {
      topLabel.textContent = "حسابي";
      if (!document.getElementById("acctTopbarDot")) {
        var dot = document.createElement("span");
        dot.id = "acctTopbarDot";
        dot.className = "acct-mini-dot";
        dot.setAttribute("aria-hidden", "true");
        topLabel.parentNode.appendChild(dot);
      }
      topBtn.setAttribute("aria-label", "حسابك — مفضلتك متزامنة");
      topBtn.title = currentUser.email || "حسابي";
    } else {
      topLabel.textContent = "دخول";
      var d = document.getElementById("acctTopbarDot");
      if (d) d.parentNode.removeChild(d);
      topBtn.setAttribute("aria-label", "تسجيل الدخول");
      topBtn.removeAttribute("title");
    }
  }

  /* ------------------------------------------------------------------ *
   * واجهة: النافذة
   * ------------------------------------------------------------------ */
  var dlg = null;
  var body = null;

  function buildDialog() {
    if (document.getElementById("acctDialog")) {
      dlg = document.getElementById("acctDialog");
      body = document.getElementById("acctBody");
      return;
    }
    dlg = document.createElement("dialog");
    dlg.id = "acctDialog";
    dlg.className = "modal";
    dlg.setAttribute("aria-labelledby", "acctTitle");
    dlg.innerHTML =
      '<div class="modal-card acct-card">' +
      '<div class="modal-head">' +
      '<div>' +
      '<h2 id="acctTitle" class="modal-title">حسابي</h2>' +
      '<p id="acctSubtitle" class="modal-subtitle">سجّل دخولك عشان مفضلتك تفضل معاك على كل أجهزتك</p>' +
      "</div>" +
      '<button type="button" class="modal-close" data-acct-close aria-label="إغلاق">×</button>' +
      "</div>" +
      '<div id="acctBody"></div>' +
      "</div>";
    document.body.appendChild(dlg);
    body = document.getElementById("acctBody");

    dlg.addEventListener("click", function (e) {
      if (e.target === dlg) closeDialog();
    });
    dlg.querySelector("[data-acct-close]").addEventListener("click", closeDialog);
  }

  function openDialog() {
    buildDialog();
    renderBody();
    if (typeof dlg.showModal === "function") dlg.showModal();
    else dlg.setAttribute("open", "");
  }

  function closeDialog() {
    if (!dlg) return;
    if (typeof dlg.close === "function") dlg.close();
    else dlg.removeAttribute("open");
  }

  function statusText() {
    if (sdkFailed) return "مفيش اتصال بالسيرفر — جرّب تحدّث الصفحة";
    if (statusState === "synced") return "مفضلتك متزامنة مع حسابك";
    if (statusState === "saving") return "بيتم الحفظ…";
    if (statusState === "connecting") return "بيتم الاتصال بحسابك…";
    if (statusState === "error") return "المزامنة متوقفة";
    return "المفضلة محفوظة على الجهاز ده";
  }

  function statusClass() {
    if (statusState === "synced") return "acct-status is-ok";
    if (statusState === "saving" || statusState === "connecting") return "acct-status is-busy";
    if (statusState === "error") return "acct-status is-error";
    return "acct-status";
  }

  function setStatus(state, note) {
    statusState = state;
    if (note !== undefined) statusNote = note;
    var box = document.getElementById("acctStatus");
    if (!box) return;
    box.className = statusClass();
    var text = box.querySelector("[data-status-text]");
    if (text) text.textContent = statusText();
  }

  function renderBody() {
    if (!body) return;
    if (currentUser) renderSignedIn();
    else renderSignedOut();
  }

  function renderSignedOut() {
    var sub = document.getElementById("acctSubtitle");
    if (sub) sub.textContent = "سجّل دخولك عشان مفضلتك تفضل معاك على كل أجهزتك";
    body.innerHTML =
      '<div class="acct-tabs" role="tablist">' +
      '<button type="button" class="acct-tab' +
      (mode === "signin" ? " is-active" : "") +
      '" data-acct-mode="signin" role="tab" aria-selected="' +
      (mode === "signin") +
      '">دخول</button>' +
      '<button type="button" class="acct-tab' +
      (mode === "signup" ? " is-active" : "") +
      '" data-acct-mode="signup" role="tab" aria-selected="' +
      (mode === "signup") +
      '">حساب جديد</button>' +
      "</div>" +
      '<form class="acct-form" id="acctForm" novalidate>' +
      '<label class="acct-field"><span>البريد الإلكتروني</span>' +
      '<input id="acctEmail" type="email" inputmode="email" autocomplete="email" placeholder="name@example.com" required /></label>' +
      '<label class="acct-field"><span>كلمة السر</span>' +
      '<input id="acctPassword" type="password" autocomplete="' +
      (mode === "signup" ? "new-password" : "current-password") +
      '" placeholder="••••••" required /></label>' +
      '<p class="acct-msg" id="acctError" role="alert" hidden></p>' +
      '<button type="submit" class="pill pill-cta acct-submit" id="acctSubmit">' +
      (mode === "signup" ? "إنشاء الحساب" : "دخول") +
      "</button>" +
      "</form>" +
      (mode === "signin"
        ? '<button type="button" class="text-btn acct-forgot" id="acctForgot">نسيت كلمة السر؟</button>'
        : "") +
      '<p class="acct-hint">مفضلتك دلوقتي محفوظة على المتصفح ده بس. لو عملت حساب، هتتزامن على كل جهاز تدخل منه، واللي انت محفوظه هنا هيتضاف لحسابك أول مرة.</p>';

    var tabs = body.querySelectorAll("[data-acct-mode]");
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener("click", function (e) {
        var next = e.currentTarget.getAttribute("data-acct-mode");
        if (next === mode) return;
        mode = next;
        renderBody();
        var email = document.getElementById("acctEmail");
        if (email) email.focus();
      });
    }

    var form = document.getElementById("acctForm");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      submitForm();
    });

    var forgot = document.getElementById("acctForgot");
    if (forgot) forgot.addEventListener("click", sendReset);
  }

  function fmtNum(n) {
    return Number(n || 0).toLocaleString("en-US");
  }

  function shelfRow(key, label) {
    var ids = (profile.shelves[key] || []).slice();
    /* «جربته» بيشمل كمان أي عطر قيّمته ولو مش على الرف، عشان القايمة
       تطابق اللي بيعرضه زرار «جربته» في الفلاتر */
    if (key === "tried") {
      (profile.notes || []).forEach(function (n) {
        if (n && n.rating && ids.indexOf(n.id) === -1) ids.push(n.id);
      });
    }
    var items = [];
    ids.forEach(function (id) {
      var p = (window.PERFUMES || []).filter(function (x) {
        return x.id === id;
      })[0];
      if (!p) return;
      var extra = "";
      if (key === "want") {
        var tg = getTarget(id);
        var price = Number(p.price) || 0;
        if (tg) {
          var diff = price - tg.price;
          extra = diff <= 0
            ? '<span class="acct-hit">دلوقتي ' + fmtNum(price) + ' — تحت هدفك ✓</span>'
            : '<span class="acct-over">' + fmtNum(price) + ' — فوق هدفك بـ ' + fmtNum(diff) + "</span>";
        } else {
          extra = '<span class="acct-num">' + fmtNum(price) + " ج.م</span>";
        }
      }
      if (key === "tried") {
        var note = getNote(id);
        if (note && note.rating) {
          var stars = "";
          for (var st = 1; st <= 5; st++) stars += st <= note.rating ? "★" : "☆";
          extra = '<span class="acct-num acct-stars" title="تقييمك: ' + note.rating + ' من 5">' + stars + "</span>";
        }
      }
      items.push('<button type="button" class="acct-shelf-item" data-open-perfume="' + escapeHtml(id) + '"><span>' + escapeHtml(p.name) + "</span>" + extra + "</button>");
    });
    var listHtml = items.length ? items.join("") : '<span class="acct-shelf-empty">لسه فاضي</span>';
    return (
      '<div class="acct-shelf">' +
      '<button type="button" class="acct-shelf-btn" data-shelf-open="' + key + '" aria-expanded="false">' +
      "<span>" + label + "</span>" +
      '<span class="acct-shelf-count">' + ids.length + "</span>" +
      "</button>" +
      '<div class="acct-shelf-list" hidden>' + listHtml + "</div>" +
      "</div>"
    );
  }

  function verifyBlock() {
    if (!currentUser) return "";
    if (currentUser.email === ADMIN_EMAIL && !currentUser.emailVerified) {
      return (
        '<div class="acct-verify">' +
        "<p>الإيميل ده لسه مش متأكد. التأكيد بيحمي حسابك أكتر.</p>" +
        '<div class="acct-verify-actions">' +
        '<button type="button" id="acctSendVerify">ابعت لينك التأكيد</button>' +
        '<button type="button" id="acctCheckVerify">تحققت</button>' +
        "</div>" +
        "</div>"
      );
    }
    return "";
  }

  function sendVerification() {
    if (!currentUser) return;
    currentUser
      .sendEmailVerification()
      .then(function () {
        showToast("بعتنا لينك على " + currentUser.email + " — افتحه وبعدها دوس تحققت");
      })
      .catch(function (err) {
        showToast(authErrorText(err));
      });
  }

  function checkVerification() {
    if (!currentUser) return;
    currentUser
      .reload()
      .then(function () {
        return currentUser.getIdToken(true);
      })
      .then(function () {
        if (currentUser.emailVerified) {
          renderBody();
          refreshTopbar();
          showToast("تم تأكيد الإيميل");
        } else {
          showToast("لسه مش متأكد — افتح اللينك اللي في الجيميل الأول");
        }
      })
      .catch(function (err) {
        showToast(authErrorText(err));
      });
  }

  function renderSignedIn() {
    var sub = document.getElementById("acctSubtitle");
    if (sub) sub.textContent = "مفضلتك محفوظة على حسابك وبتتزامن على أي جهاز";
    var email = currentUser.email || "";
    var letter = (email.charAt(0) || "?").toUpperCase();
    body.innerHTML =
      '<div class="acct-signed">' +
      '<span class="acct-avatar">' +
      letter +
      "</span>" +
      '<div class="acct-who">' +
      '<p class="acct-email">' +
      escapeHtml(email) +
      "</p>" +
      '<p class="' +
      statusClass() +
      '" id="acctStatus"><span class="acct-dot"></span><span data-status-text>' +
      escapeHtml(statusText()) +
      "</span></p>" +
      "</div>" +
      "</div>" +
      (statusState === "error" && statusNote
        ? '<div class="acct-note">' +
          escapeHtml(statusNote) +
          ' <button type="button" class="acct-retry" id="acctRetry">جرّب تاني</button></div>'
        : "") +
      '<div class="acct-shelves">' +
      '<p class="acct-shelves-title">رفوفي</p>' +
      shelfRow("have", "عندي") +
      shelfRow("tried", "جربته") +
      shelfRow("want", "عايزه") +
      "</div>" +
      verifyBlock() +
      (isAdminUser()
        ? '<div class="acct-admin"><button type="button" class="pill pill-cta" id="acctAddPerfume">＋ إضافة عطر جديد</button></div>'
        : "") +
      '<div class="acct-actions">' +
      '<button type="button" class="pill" id="acctSignOut">تسجيل الخروج</button>' +
      '<button type="button" class="text-btn" id="acctChangePw">تغيير كلمة السر</button>' +
      "</div>";

    var retry = document.getElementById("acctRetry");
    if (retry) retry.addEventListener("click", retrySync);
    body.querySelectorAll("[data-shelf-open]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var row = btn.parentNode;
        var list = row.querySelector(".acct-shelf-list");
        var open = btn.getAttribute("aria-expanded") === "true";
        btn.setAttribute("aria-expanded", open ? "false" : "true");
        if (list) list.hidden = open;
      });
    });
    body.querySelectorAll("[data-open-perfume]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-open-perfume");
        closeDialog();
        document.dispatchEvent(new CustomEvent("perfume-open", { detail: { id: id } }));
      });
    });
    var addPerfume = document.getElementById("acctAddPerfume");
    if (addPerfume) addPerfume.addEventListener("click", function () {
      closeDialog();
      document.dispatchEvent(new CustomEvent("perfume-add"));
    });
    var sendVerify = document.getElementById("acctSendVerify");
    if (sendVerify) sendVerify.addEventListener("click", sendVerification);
    var checkVerify = document.getElementById("acctCheckVerify");
    if (checkVerify) checkVerify.addEventListener("click", checkVerification);
    document.getElementById("acctSignOut").addEventListener("click", signOut);
    document.getElementById("acctChangePw").addEventListener("click", function () {
      sendResetFor(currentUser.email, true);
    });
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showError(message) {
    var box = document.getElementById("acctError");
    if (!box) return;
    box.textContent = message;
    box.hidden = false;
    box.classList.remove("is-ok");
  }

  function clearError() {
    var box = document.getElementById("acctError");
    if (!box) return;
    box.hidden = true;
    box.textContent = "";
  }

  function setBusy(on) {
    busy = on;
    var btn = document.getElementById("acctSubmit");
    if (btn) {
      btn.disabled = on;
      btn.textContent = on
        ? "لحظة…"
        : mode === "signup"
        ? "إنشاء الحساب"
        : "دخول";
    }
  }

  /* ------------------------------------------------------------------ *
   * رسايل الأخطاء بالعربي
   * ------------------------------------------------------------------ */
  function authErrorText(err) {
    var code = (err && err.code) || "";
    var map = {
      "auth/invalid-email": "الإيميل مش مكتوب صح.",
      "auth/missing-email": "اكتب الإيميل الأول.",
      "auth/missing-password": "اكتب كلمة السر.",
      "auth/weak-password": "كلمة السر قصيرة — 6 حروف أو أرقام على الأقل.",
      "auth/email-already-in-use": "الإيميل ده متسجل قبل كده — جرّب تدخل بيه.",
      "auth/wrong-password": "الإيميل أو كلمة السر مش صح.",
      "auth/user-not-found": "الإيميل أو كلمة السر مش صح.",
      "auth/invalid-credential": "الإيميل أو كلمة السر مش صح.",
      "auth/invalid-login-credentials": "الإيميل أو كلمة السر مش صح.",
      "auth/too-many-requests": "محاولات كتير — استنى دقيقة وجرّب تاني.",
      "auth/network-request-failed": "في مشكلة في النت، جرّب تاني.",
      "auth/operation-not-allowed": "تسجيل الإيميل مش متفعّل في المشروع.",
      "auth/user-disabled": "الحساب ده متوقف.",
      "auth/unauthorized-domain": "الدومين ده مش مسموح في إعدادات Firebase.",
      "auth/internal-error": "حصلت مشكلة من السيرفر، جرّب تاني."
    };
    return map[code] || "حصلت مشكلة، جرّب تاني.";
  }

  /* ------------------------------------------------------------------ *
   * الدخول والتسجيل
   * ------------------------------------------------------------------ */
  function submitForm() {
    if (busy) return;
    if (!auth) {
      showError(sdkFailed ? "مفيش اتصال بالسيرفر — اتأكد من النت وحدّث الصفحة." : "لحظة واحدة…");
      return;
    }
    var emailEl = document.getElementById("acctEmail");
    var passEl = document.getElementById("acctPassword");
    var email = (emailEl && emailEl.value ? emailEl.value : "").trim();
    var password = passEl && passEl.value ? passEl.value : "";

    clearError();
    if (!email) {
      showError("اكتب الإيميل الأول.");
      if (emailEl) emailEl.focus();
      return;
    }
    if (password.length < 6) {
      showError("كلمة السر لازم 6 حروف أو أرقام على الأقل.");
      if (passEl) passEl.focus();
      return;
    }

    setBusy(true);
    var action =
      mode === "signup"
        ? auth.createUserWithEmailAndPassword(email, password)
        : auth.signInWithEmailAndPassword(email, password);

    action
      .then(function () {
        setBusy(false);
      })
      .catch(function (err) {
        setBusy(false);
        showError(authErrorText(err));
      });
  }

  function sendReset() {
    var emailEl = document.getElementById("acctEmail");
    var email = (emailEl && emailEl.value ? emailEl.value : "").trim();
    if (!email) {
      showError("اكتب الإيميل الأول عشان نبعتلك لينك تغيير كلمة السر.");
      if (emailEl) emailEl.focus();
      return;
    }
    sendResetFor(email, false);
  }

  function sendResetFor(email, fromAccount) {
    if (!auth || !email) return;
    if (!fromAccount) clearError();
    auth
      .sendPasswordResetEmail(email)
      .then(function () {
        if (fromAccount) showToast("بعتنا لينك تغيير كلمة السر على الإيميل");
        else {
          var box = document.getElementById("acctError");
          if (box) {
            box.textContent = "بعتنا لينك على " + email + " تغيّر منه كلمة السر.";
            box.hidden = false;
            box.classList.add("is-ok");
          }
        }
      })
      .catch(function (err) {
        if (fromAccount) showToast(authErrorText(err));
        else showError(authErrorText(err));
      });
  }

  function emitProfile() {
    for (var i = 0; i < listeners.length; i++) {
      try {
        listeners[i](profile);
      } catch (e) {
        /* ignore */
      }
    }
  }

  function touchProfile() {
    writeProfileCache();
    emitProfile();
    schedulePush();
    if (currentUser) renderBody();
  }

  function setShelf(id, key, on) {
    if (!id || !profile.shelves[key]) return;
    var list = profile.shelves[key];
    var at = list.indexOf(id);
    if (on && at === -1) list.push(id);
    if (!on && at !== -1) list.splice(at, 1);
    touchProfile();
  }

  function shelfOf(id) {
    var out = [];
    ["have", "tried", "want"].forEach(function (k) {
      if (profile.shelves[k].indexOf(id) !== -1) out.push(k);
    });
    return out;
  }

  function getNote(id) {
    for (var i = 0; i < profile.notes.length; i++) {
      if (profile.notes[i].id === id) return profile.notes[i];
    }
    return null;
  }

  function setNote(id, text, rating) {
    var clean = (text || "").trim().slice(0, 600);
    var rate = Math.max(0, Math.min(5, parseInt(rating, 10) || 0));
    var note = getNote(id);
    if (!clean && !rate) {
      if (note) profile.notes = profile.notes.filter(function (n) { return n.id !== id; });
    } else if (note) {
      note.text = clean;
      note.rating = rate;
      note.at = Date.now();
    } else {
      profile.notes.push({ id: id, text: clean, rating: rate, at: Date.now() });
    }
    touchProfile();
  }

  function getTarget(id) {
    for (var i = 0; i < profile.targets.length; i++) {
      if (profile.targets[i].id === id) return profile.targets[i];
    }
    return null;
  }

  function setTarget(id, price) {
    var clean = parseInt(price, 10);
    var existing = getTarget(id);
    if (!isFinite(clean) || clean <= 0) {
      if (existing) profile.targets = profile.targets.filter(function (t) { return t.id !== id; });
    } else if (existing) {
      existing.price = clean;
      existing.at = Date.now();
    } else {
      profile.targets.push({ id: id, price: clean, at: Date.now() });
    }
    touchProfile();
  }

  function isAdminUser() {
    return !!(currentUser && currentUser.email === ADMIN_EMAIL);
  }

  function retrySync() {
    if (!currentUser) return;
    if (!db) {
      setStatus("error", "المزامنة محتاجة قاعدة البيانات تتفعّل في إعدادات Firebase.");
      return;
    }
    docRef = db.collection("users").doc(currentUser.uid);
    statusState = "connecting";
    renderBody();
    syncOnSignIn(currentUser);
  }

  function signOut() {
    if (!auth) return;
    stopWatch();
    auth.signOut().then(function () {
      showToast("خرجت من الحساب — مفضلتك لسه على الجهاز ده");
    });
  }

  /* ------------------------------------------------------------------ *
   * تحميل Firebase
   * ------------------------------------------------------------------ */
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src;
      s.async = false;
      s.onload = resolve;
      s.onerror = function () {
        reject(new Error("failed: " + src));
      };
      document.head.appendChild(s);
    });
  }

  function bootFirebase() {
    loadScript(SDK_BASE + "firebase-app-compat.js")
      .then(function () {
        return Promise.all([
          loadScript(SDK_BASE + "firebase-auth-compat.js"),
          loadScript(SDK_BASE + "firebase-firestore-compat.js")
        ]);
      })
      .then(function () {
        firebaseApp = firebase.initializeApp(FIREBASE_CONFIG);
        auth = firebase.auth();
        try {
          db = firebase.firestore();
        } catch (e) {
          db = null;
        }
        auth.onAuthStateChanged(function (user) {
          if (user) onSignedIn(user);
          else onSignedOut();
        });
      })
      .catch(function () {
        sdkFailed = true;
        setStatus("error", "مفيش اتصال بالسيرفر — اتأكد من النت وحدّث الصفحة.");
        renderBody();
      });
  }

  /* ------------------------------------------------------------------ *
   * المزامنة
   * ------------------------------------------------------------------ */
  function onSignedOut() {
    currentUser = null;
    docRef = null;
    docReady = false;
    mode = "signin";
    stopWatch();
    refreshTopbar();
    statusState = "idle";
    statusNote = "";
    renderBody();
    emitProfile();
  }

  function onSignedIn(user) {
    currentUser = user;
    docReady = false;
    refreshTopbar();
    statusState = "connecting";
    renderBody();
    emitProfile();
    if (!db) {
      setStatus("error", "المزامنة محتاجة قاعدة البيانات تتفعّل في إعدادات Firebase.");
      return;
    }
    docRef = db.collection("users").doc(user.uid);
    syncOnSignIn(user);
  }

  function serverMillis(snap) {
    var d = snap && snap.data ? snap.data() : null;
    var ts = d && d.updatedAt;
    if (!ts) return 0;
    try {
      if (typeof ts.toMillis === "function") return ts.toMillis();
      if (typeof ts.seconds === "number") return ts.seconds * 1000;
    } catch (e) {
      /* ignore */
    }
    return 0;
  }

  function syncOnSignIn(user) {
    var linked = readLink();
    var firstLink = linked.uid !== user.uid;

    docRef
      .get()
      .then(function (snap) {
        var data = snap.exists ? snap.data() || {} : {};
        var remote = cleanIds(data.favorites);
        var remoteProfile = normalizeProfile(data);
        var remoteAt = serverMillis(snap);
        var local = readFavs();
        var localAt = readSavedAt();
        var target;

        if (!snap.exists) {
          target = local;
        } else if (firstLink) {
          /* أول مرة الجهاز ده يدخل الحساب: بنضم اللي محفوظ هنا على اللي في الحساب */
          target = union(local, remote);
        } else if (remoteAt > localAt + 2000) {
          target = remote;
        } else if (localAt > remoteAt + 2000) {
          target = local;
        } else {
          target = union(local, remote);
        }

        docReady = true;
        if (snap.exists && !sameProfile(profile, remoteProfile)) {
          profile = remoteProfile;
          writeProfileCache();
          emitProfile();
        }
        var writeNeeded = !snap.exists || !sameSet(remote, target);
        var step = writeNeeded
          ? docRef.set(
              {
                favorites: target,
                shelves: profile.shelves,
                notes: profile.notes,
                targets: profile.targets,
                email: user.email || "",
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
              },
              { merge: true }
            )
          : Promise.resolve();

        return step.then(function () {
          writeLink(user.uid);
          if (!sameSet(local, target)) {
            writeFavs(target, remoteAt > localAt ? remoteAt : Date.now());
            mirror = target;
            setStatus("synced");
            renderBody();
            softReload("مفضلتك اتزامنت مع حسابك");
            return;
          }
          mirror = target;
          setStatus("synced");
          renderBody();
          startWatch();
        });
      })
      .catch(function (err) {
        docReady = false;
        handleSyncError(err);
      });
  }

  function handleSyncError(err) {
    var code = (err && err.code) || "";
    var note = "المزامنة متوقفة دلوقتي — مفضلتك محفوظة على الجهاز ده، وهترجع تتزامن أول ما الاتصال يرجع.";
    if (code === "permission-denied") {
      note = "المزامنة متوقفة دلوقتي — محتاجة تفعيل صلاحيات قاعدة البيانات في إعدادات Firebase";
    } else if (code === "unavailable" || code === "deadline-exceeded") {
      note = "في مشكلة في النت — مفضلتك محفوظة على الجهاز ده وهتتزامن لما الاتصال يرجع.";
    } else if (code === "not-found" || code === "failed-precondition") {
      note = "قاعدة البيانات لسه مش متظبطة في Firebase.";
    }
    setStatus("error", note);
    renderBody();
  }

  function startWatch() {
    stopWatch();
    if (!docRef) return;
    unsubDoc = docRef.onSnapshot(
      function (snap) {
        if (!snap.exists || pushPending) return;
        if (snap.metadata && snap.metadata.hasPendingWrites) return;
        var data = snap.data() || {};
        var remoteProfile = normalizeProfile(data);
        if (!sameProfile(profile, remoteProfile)) {
          profile = remoteProfile;
          writeProfileCache();
          emitProfile();
        }
        var remote = cleanIds(data.favorites);
        if (sameSet(readFavs(), remote)) {
          setStatus("synced");
          return;
        }
        writeFavs(remote, serverMillis(snap) || Date.now());
        mirror = remote;
        setStatus("synced");
        softReload("مفضلتك اتحدّثت من جهاز تاني");
      },
      function (err) {
        handleSyncError(err);
      }
    );
  }

  function stopWatch() {
    if (unsubDoc) {
      try {
        unsubDoc();
      } catch (e) {
        /* ignore */
      }
      unsubDoc = null;
    }
  }

  function schedulePush() {
    if (!currentUser || !docRef || !docReady) return;
    pushPending = true;
    setStatus("saving");
    clearTimeout(pushTimer);
    pushTimer = setTimeout(pushNow, 700);
  }

  function pushNow() {
    clearTimeout(pushTimer);
    pushTimer = null;
    if (!currentUser || !docRef) {
      pushPending = false;
      return;
    }
    var ids = readFavs();
    docRef
      .set(
        {
          favorites: ids,
          shelves: profile.shelves,
          notes: profile.notes,
          targets: profile.targets,
          email: currentUser.email || "",
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        },
        { merge: true }
      )
      .then(function () {
        pushPending = false;
        writeLink(currentUser.uid);
        setStatus("synced");
      })
      .catch(function (err) {
        pushPending = false;
        handleSyncError(err);
      });
  }

  /* بعد ما المفضلة بتتغير من جهاز تاني، app.js بيكون قاري القيمة القديمة،
     فبنحدّث الصفحة مرة واحدة عشان الكروت تعرض الصح */
  function softReload(message) {
    if (reloading) return;
    var count = 0;
    try {
      count = parseInt(sessionStorage.getItem(RELOAD_KEY) || "0", 10) || 0;
    } catch (e) {
      count = 0;
    }
    if (count >= 2) {
      showToast(message);
      return;
    }
    reloading = true;
    try {
      sessionStorage.setItem(RELOAD_KEY, String(count + 1));
    } catch (e) {
      /* ignore */
    }
    showToast(message);
    setTimeout(function () {
      window.location.reload();
    }, 700);
  }

  /* بنحفظ أي تعديل لسه مستني قبل ما الصفحة تتقفل */
  function flush() {
    if (pushPending && pushTimer) {
      clearTimeout(pushTimer);
      pushNow();
    }
  }

  /* ------------------------------------------------------------------ *
   * التشغيل
   * ------------------------------------------------------------------ */
  function start() {
    injectCss();
    buildTopbar();
    buildDialog();
    refreshTopbar();
    bootFirebase();
    setTimeout(function () {
      try {
        sessionStorage.setItem(RELOAD_KEY, "0");
      } catch (e) {
        /* ignore */
      }
    }, 8000);
  }

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") flush();
  });
  window.addEventListener("pagehide", flush);

  window.PerfumeAccount = {
    ready: function () {
      return !!currentUser;
    },
    email: function () {
      return currentUser ? currentUser.email : "";
    },
    uid: function () {
      return currentUser ? currentUser.uid : "";
    },
    isAdmin: isAdminUser,
    profile: function () {
      return profile;
    },
    onChange: function (cb) {
      if (typeof cb !== "function") return function () {};
      listeners.push(cb);
      return function () {
        listeners = listeners.filter(function (f) {
          return f !== cb;
        });
      };
    },
    shelfOf: shelfOf,
    setShelf: setShelf,
    getNote: getNote,
    setNote: setNote,
    getTarget: getTarget,
    setTarget: setTarget,
    open: openDialog,
    openPerfume: function (id) {
      document.dispatchEvent(new CustomEvent("perfume-open", { detail: { id: id } }));
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
