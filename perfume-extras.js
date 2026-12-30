/*!
 * رفوفي وملاحظاتي — طبقة شخصية فوق كتالوج العطور
 * بتضيف جوه نافذة العطر: عندي / جربته / عايزه، تقييم بالنجوم، ملاحظة، ولينك مشاركة.
 * الملف مش بيلمس app.js — بيحقن الواجهة في النافذة بعد ما app.js يرسمها.
 */
(function () {
  "use strict";

  var SHELF_LABELS = { have: "عندي", tried: "جربته", want: "عايزه" };
  var SHELF_KEYS = ["have", "tried", "want"];
  var EXTRAS_KEY = "perfume_catalog_extras_v1";
  var EXTRAS_RELOAD_KEY = "perfume_catalog_extras_reloads";
  var ADMIN_EMAIL = "ahmedragaey889@gmail.com";
  var SEASONS = ["شتوي", "صيفي", "خريفي", "ربيعي", "طول السنة"];
  var FAMILIES = ["عنبر وفانيلا", "عود وتبغ", "منعش وأزرق", "أخضر وحمضيات", "زهور وأنثوي"];
  var CONCS = ["EDP", "EDT", "Parfum", "Elixir", "Cologne"];
  var CATS = [["men", "رجالي"], ["unisex", "للجنسين"], ["women", "حريمي"]];

  var PLACEHOLDER =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 320"><rect width="240" height="320" fill="#f5f3f0"/><rect x="96" y="52" width="48" height="24" rx="6" fill="#c9bfb5"/><rect x="82" y="86" width="76" height="168" rx="16" fill="#e5dfd9"/><rect x="104" y="120" width="32" height="60" rx="6" fill="#fdfaf1" stroke="#c9bfb5"/></svg>'
    );

  var bootAt = Date.now();
  var formImage = "";
  var formEditingId = null;

  var lastCardId = null;
  var drafts = {};        // مسودة الملاحظة لكل عطر عشان ما تضيعش لو النافذة اتعادت
  var currentId = null;

  /* ------------------------------------------------------------------ *
   * ستايل
   * ------------------------------------------------------------------ */
  var CSS = [
    ".pf-block{margin-top:18px;padding-top:16px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:14px}",
    ".pf-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}",
    ".pf-label{font-size:12.5px;color:var(--muted);min-width:52px}",
    ".pf-chips{display:flex;gap:8px;flex-wrap:wrap}",
    ".pf-chip{height:32px;padding:0 14px;border-radius:999px;border:1px solid var(--border);background:#fff;color:var(--muted);font-family:inherit;font-size:12.5px;cursor:pointer;transition:background var(--transition),border-color var(--transition),color var(--transition)}",
    ".pf-chip[aria-pressed=true]{background:var(--espresso);border-color:var(--espresso);color:#fff}",
    ".pf-stars{display:flex;gap:2px}",
    ".pf-star{background:none;border:none;padding:0 1px;font-size:20px;line-height:1;color:#d9d1c9;cursor:pointer;transition:color var(--transition)}",
    ".pf-star.is-on{color:var(--gold)}",
    ".pf-rating-text{font-size:12px;color:var(--muted-light)}",
    ".pf-note{display:flex;flex-direction:column;gap:6px}",
    ".pf-note textarea{width:100%;min-height:58px;padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:#fff;color:var(--espresso);font-family:inherit;font-size:13px;line-height:1.6;resize:vertical}",
    ".pf-note textarea:focus{outline:none;border-color:var(--espresso)}",
    ".pf-note-foot{display:flex;align-items:center;justify-content:space-between;gap:10px}",
    ".pf-saved{font-size:11.5px;color:var(--sage-ink);opacity:0;transition:opacity var(--transition)}",
    ".pf-saved.is-on{opacity:1}",
    ".pf-save{height:32px;padding:0 18px;border-radius:999px;border:1px solid var(--espresso);background:var(--espresso);color:#fff;font-family:inherit;font-size:12.5px;cursor:pointer}",
    ".pf-share{display:flex;gap:10px;flex-wrap:wrap;align-items:center}",
    ".pf-link{height:32px;padding:0 14px;border-radius:999px;border:1px solid var(--border);background:#fff;color:var(--muted);font-family:inherit;font-size:12.5px;cursor:pointer}",
    ".pf-link:hover{border-color:var(--border-strong);color:var(--espresso)}",
    ".pf-admin{display:flex;gap:10px}",
    ".pf-danger{color:#a9482f!important;border-color:#e3c6bd!important}",
    ".pf-guest p{margin:0 0 10px;font-size:13px;color:var(--muted);line-height:1.7}",
    ".pf-guest-actions{display:flex;gap:10px;flex-wrap:wrap;align-items:center}",
    ".pf-form{display:flex;flex-direction:column;gap:12px}",
    ".pf-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}",
    ".pf-f{display:flex;flex-direction:column;gap:5px;font-size:12.5px;color:var(--muted)}",
    ".pf-f input,.pf-f select,.pf-f textarea{width:100%;height:38px;padding:0 10px;border-radius:10px;border:1px solid var(--border);background:#fff;color:var(--espresso);font-family:inherit;font-size:13px}",
    ".pf-f textarea{height:auto;min-height:64px;padding:9px 10px;line-height:1.6;resize:vertical}",
    ".pf-f input:focus,.pf-f select:focus,.pf-f textarea:focus{outline:none;border-color:var(--espresso)}",
    ".pf-f-wide{grid-column:1 / -1}",
    ".pf-checks{display:flex;flex-wrap:wrap;gap:8px}",
    ".pf-check{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:var(--muted);border:1px solid var(--border);border-radius:999px;padding:6px 12px;cursor:pointer;background:#fff}",
    ".pf-check input{width:auto;height:auto;margin:0}",
    ".pf-check:has(input:checked){border-color:var(--espresso);color:var(--espresso)}",
    ".pf-photo{display:flex;gap:12px;align-items:flex-start}",
    ".pf-photo img{width:76px;height:96px;object-fit:cover;border-radius:10px;border:1px solid var(--border);background:var(--surface)}",
    ".pf-photo input[type=file]{font-size:12px;color:var(--muted)}",
    ".pf-form-msg{margin:0;font-size:12.5px;line-height:1.6;color:#a9482f}",
    ".pf-form-msg.is-ok{color:var(--sage-ink)}",
    ".pf-form-actions{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:6px}",
    ".pf-form-actions .pill{font-family:inherit;font-size:13px;height:38px}",
    ".pf-note-small{margin:0;font-size:11.5px;color:var(--muted-light);line-height:1.6}",
    "@media (max-width:560px){.pf-grid{grid-template-columns:1fr}.pf-photo img{width:64px;height:82px}}",
    ""
  ].join("\n");

  function injectCss() {
    if (document.getElementById("pfStyles")) return;
    var st = document.createElement("style");
    st.id = "pfStyles";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function acct() {
    return window.PerfumeAccount || null;
  }

  function signedIn() {
    var a = acct();
    return !!(a && a.ready());
  }

  function perfumeById(id) {
    var list = window.PERFUMES || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  /* ------------------------------------------------------------------ *
   * فتح عطر من بره (لينك مشاركة، رفوف الحساب)
   * ------------------------------------------------------------------ */
  function openPerfume(id) {
    if (!id) return;
    var card = document.querySelector('#catalogRoot .perfume-card[data-id="' + id.replace(/"/g, '\\"') + '"]');
    if (card) {
      lastCardId = id;
      card.click();
      return true;
    }
    return false;
  }

  document.addEventListener("perfume-open", function (e) {
    var id = e.detail && e.detail.id;
    if (id && !openPerfume(id)) {
      setTimeout(function () {
        openPerfume(id);
      }, 700);
    }
  });

  function hashId() {
    var h = location.hash || "";
    var m = /^#(?:p|perfume)=(.+)$/.exec(h);
    return m ? decodeURIComponent(m[1]) : null;
  }

  function openFromHash() {
    var id = hashId();
    if (id) openPerfume(id);
  }

  window.addEventListener("hashchange", openFromHash);

  /* ------------------------------------------------------------------ *
   * حقن الواجهة في نافذة العطر
   * ------------------------------------------------------------------ */
  function detailBody() {
    var dlg = document.getElementById("detailDialog");
    if (!dlg || !dlg.open) return null;
    var content = document.getElementById("detailContent");
    if (!content) return null;
    return content.querySelector(".detail-body");
  }

  function starRow(rating) {
    var out = "";
    for (var i = 1; i <= 5; i++) {
      out += '<button type="button" class="pf-star' + (i <= rating ? " is-on" : "") + '" data-pf-star="' + i + '" aria-label="' + i + ' من 5">★</button>';
    }
    return out;
  }

  function ratingText(r) {
    if (!r) return "لسه مقيّمتهوش";
    var words = ["", "ضعيف", "مقبول", "حلو", "حلو أوي", "تحفة"];
    return words[r] || "";
  }

  function adminBtns(id) {
    if (!isAdmin() || !isExtra(id)) return "";
    return (
      '<button type="button" class="pf-link" data-pf-edit="1">تعديل العطر</button>' +
      '<button type="button" class="pf-link pf-danger" data-pf-del="1">حذف</button>'
    );
  }

  function buildBlock(id) {
    var a = acct();
    var isIn = signedIn();
    var note = isIn && a ? a.getNote(id) : null;
    var draft = drafts[id];
    var text = draft !== undefined ? draft : note ? note.text : "";
    var rating = note ? note.rating : 0;

    var shelves = "";
    SHELF_KEYS.forEach(function (k) {
      var on = isIn && a && a.shelfOf(id).indexOf(k) !== -1;
      shelves += '<button type="button" class="pf-chip" data-pf-shelf="' + k + '" aria-pressed="' + (on ? "true" : "false") + '">' + SHELF_LABELS[k] + "</button>";
    });

    var shareBtn = '<button type="button" class="pf-link" data-pf-share="1">مشاركة العطر بلينك</button>';

    if (!isIn) {
      return (
        '<div class="pf-block pf-guest">' +
        "<p>سجّل دخولك عشان تحفظ العطور اللي عندك واللي جربتها واللي عايزها، وتكتب ملاحظاتك وتقييمك — كله بيتزامن على حسابك.</p>" +
        '<div class="pf-guest-actions">' +
        '<button type="button" class="pill pill-cta" data-pf-login="1">تسجيل الدخول</button>' +
        shareBtn +
        "</div>" +
        "</div>"
      );
    }

    return (
      '<div class="pf-block" data-pf-block="1">' +
      '<div class="pf-row"><span class="pf-label">رفوفي</span><div class="pf-chips">' + shelves + "</div></div>" +
      '<div class="pf-row"><span class="pf-label">تقييمك</span><div class="pf-stars">' + starRow(rating) + '</div><span class="pf-rating-text">' + ratingText(rating) + "</span></div>" +
      '<div class="pf-note"><textarea rows="2" placeholder="اكتب ملاحظتك على العطر... (اختياري)">' + esc(text) + "</textarea>" +
      '<div class="pf-note-foot"><span class="pf-saved">اتحفظ</span><button type="button" class="pf-save" data-pf-save="1">حفظ الملاحظة</button></div></div>' +
      '<div class="pf-share">' + shareBtn + adminBtns(id) + "</div>" +
      "</div>"
    );
  }

  function inject() {
    var host = detailBody();
    if (!host || !lastCardId) return;
    if (host.querySelector(".pf-block")) return;
    var actions = host.querySelector(".detail-actions");
    var wrap = document.createElement("div");
    wrap.innerHTML = buildBlock(lastCardId);
    var block = wrap.firstChild;
    if (actions && actions.parentNode === host) host.insertBefore(block, actions.nextSibling);
    else host.appendChild(block);
    bind(block, lastCardId);
  }

  function bind(block, id) {
    var a = acct();

    var login = block.querySelector("[data-pf-login]");
    if (login) login.addEventListener("click", function () { if (a) a.open(); });

    var share = block.querySelector("[data-pf-share]");
    if (share) share.addEventListener("click", function () { sharePerfume(id); });

    var editBtn = block.querySelector("[data-pf-edit]");
    if (editBtn) editBtn.addEventListener("click", function () {
      var p = perfumeById(id);
      if (p) openForm(p);
    });

    var delBtn = block.querySelector("[data-pf-del]");
    if (delBtn) delBtn.addEventListener("click", function () { deletePerfume(id); });

    block.querySelectorAll("[data-pf-shelf]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!a || !signedIn()) { if (a) a.open(); return; }
        var key = btn.getAttribute("data-pf-shelf");
        var on = btn.getAttribute("aria-pressed") === "true";
        a.setShelf(id, key, !on);
        btn.setAttribute("aria-pressed", on ? "false" : "true");
        showSaved(block);
      });
    });

    block.querySelectorAll("[data-pf-star]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (!a || !signedIn()) { if (a) a.open(); return; }
        var value = parseInt(btn.getAttribute("data-pf-star"), 10);
        var note = a.getNote(id);
        var current = note ? note.rating : 0;
        var next = current === value ? 0 : value;
        var ta = block.querySelector("textarea");
        a.setNote(id, ta ? ta.value : note ? note.text : "", next);
        block.querySelectorAll("[data-pf-star]").forEach(function (b) {
          b.classList.toggle("is-on", parseInt(b.getAttribute("data-pf-star"), 10) <= next);
        });
        var label = block.querySelector(".pf-rating-text");
        if (label) label.textContent = ratingText(next);
        showSaved(block);
      });
    });

    var ta = block.querySelector("textarea");
    if (ta) {
      ta.addEventListener("input", function () {
        drafts[id] = ta.value;
      });
      ta.addEventListener("blur", function () {
        if (!a || !signedIn()) return;
        var note = a.getNote(id);
        if ((note ? note.text : "") !== ta.value.trim()) saveNote(block, id);
      });
    }

    var saveBtn = block.querySelector("[data-pf-save]");
    if (saveBtn) saveBtn.addEventListener("click", function () { saveNote(block, id); });
  }

  function saveNote(block, id) {
    var a = acct();
    if (!a || !signedIn()) return;
    var ta = block.querySelector("textarea");
    var note = a.getNote(id);
    a.setNote(id, ta ? ta.value : "", note ? note.rating : 0);
    delete drafts[id];
    showSaved(block);
  }

  function showSaved(block) {
    var el = block.querySelector(".pf-saved");
    if (!el) return;
    el.textContent = signedIn() ? "اتحفظ" : "";
    el.classList.add("is-on");
    setTimeout(function () { el.classList.remove("is-on"); }, 1800);
  }

  function sharePerfume(id) {
    var p = perfumeById(id);
    var url = location.origin + location.pathname + "#p=" + encodeURIComponent(id);
    var title = p ? p.name + (p.brand ? " — " + p.brand : "") : "عطر";
    if (navigator.share) {
      navigator.share({ title: title, url: url }).catch(function () {});
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(url)
        .then(function () { toast("اتنسخ لينك العطر — ابعته لأي حد"); })
        .catch(function () { toast(url); });
      return;
    }
    toast(url);
  }

  function toast(msg) {
    var t = document.getElementById("pfToast");
    if (!t) {
      t = document.createElement("div");
      t.id = "pfToast";
      t.className = "toast";
      t.style.top = "160px";
      t.setAttribute("role", "status");
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(t._timer);
    t._timer = setTimeout(function () { t.hidden = true; }, 3200);
  }

  /* ------------------------------------------------------------------ *
   * عطور الموقع: إضافة وتعديل وحذف (Firestore)
   * ------------------------------------------------------------------ */
  function readExtras() {
    try {
      var l = JSON.parse(localStorage.getItem(EXTRAS_KEY) || "[]");
      return Array.isArray(l) ? l : [];
    } catch (e) {
      return [];
    }
  }

  function writeExtras(list) {
    try {
      localStorage.setItem(EXTRAS_KEY, JSON.stringify(list));
      return true;
    } catch (e) {
      return false;
    }
  }

  function sortExtras(list) {
    return list.slice().sort(function (a, b) {
      var ca = a.createdAt || 0;
      var cb = b.createdAt || 0;
      if (ca !== cb) return ca - cb;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
  }

  function isExtra(id) {
    return readExtras().some(function (p) {
      return p.id === id;
    });
  }

  function adminEmail() {
    return ADMIN_EMAIL;
  }

  function isAdmin() {
    var a = acct();
    return !!(a && a.ready() && a.email() === adminEmail());
  }

  function waitForFirebase(cb) {
    var tries = 0;
    (function poll() {
      if (window.firebase && firebase.apps && firebase.apps.length && firebase.firestore) return cb();
      if (++tries > 80) return;
      setTimeout(poll, 200);
    })();
  }

  function extrasReloadOnce() {
    var n = 0;
    try {
      n = parseInt(sessionStorage.getItem(EXTRAS_RELOAD_KEY) || "0", 10) || 0;
    } catch (e) {
      n = 0;
    }
    if (n >= 1) return false;
    try {
      sessionStorage.setItem(EXTRAS_RELOAD_KEY, "1");
    } catch (e) {
      /* ignore */
    }
    return true;
  }

  function refreshExtras() {
    waitForFirebase(function () {
      firebase
        .firestore()
        .collection("perfumes")
        .get()
        .then(function (snap) {
          var list = [];
          snap.forEach(function (doc) {
            var d = doc.data() || {};
            d.id = doc.id;
            list.push(d);
          });
          list = sortExtras(list);
          var before = JSON.stringify(sortExtras(readExtras()));
          var after = JSON.stringify(list);
          if (before === after) return;
          if (!writeExtras(list)) {
            toast("مساحة المتصفح مليانة — مش قادر أحفظ العطور الجديدة");
            return;
          }
          var early = Date.now() - bootAt < 9000 && window.scrollY < 60;
          if (early && extrasReloadOnce()) {
            location.reload();
            return;
          }
          toast("في عطور جديدة على الموقع — اعمل تحديث للصفحة");
        })
        .catch(function () {
          /* الصلاحيات لسه مش متفعلة، أو مفيش نت — الكتالوج بيفضل شغال عادي */
        });
    });
  }

  function upsertCache(obj) {
    var list = readExtras().filter(function (p) {
      return p.id !== obj.id;
    });
    list.push(obj);
    writeExtras(sortExtras(list));
  }

  function removeFromCache(id) {
    writeExtras(
      readExtras().filter(function (p) {
        return p.id !== id;
      })
    );
  }

  /* ---------------- مدخل الإضافة (من كارت الحساب) ---------------- */
  document.addEventListener("perfume-add", function () {
    if (!isAdmin()) return;
    openForm(null);
  });

  /* ---------------- نموذج الإضافة/التعديل ---------------- */
  function field(id, label, value, opts) {
    opts = opts || {};
    var type = opts.type || "text";
    var extra = opts.wide ? " pf-f-wide" : "";
    var step = opts.step ? ' step="' + opts.step + '"' : "";
    var min = opts.min !== undefined ? ' min="' + opts.min + '"' : "";
    var inputmode = opts.inputmode ? ' inputmode="' + opts.inputmode + '"' : "";
    return (
      '<label class="pf-f' + extra + '"><span>' + label + "</span>" +
      '<input id="' + id + '" type="' + type + '"' + step + min + inputmode +
      ' value="' + esc(value === undefined || value === null ? "" : value) + '"' +
      (opts.placeholder ? ' placeholder="' + esc(opts.placeholder) + '"' : "") + " /></label>"
    );
  }

  function selectField(id, label, options, value, wide) {
    var opts = options
      .map(function (o) {
        var v = Array.isArray(o) ? o[0] : o;
        var t = Array.isArray(o) ? o[1] : o;
        return '<option value="' + esc(v) + '"' + (String(v) === String(value) ? " selected" : "") + ">" + esc(t) + "</option>";
      })
      .join("");
    return '<label class="pf-f' + (wide ? " pf-f-wide" : "") + '"><span>' + label + '</span><select id="' + id + '">' + opts + "</select></label>";
  }

  function checksRow(idPrefix, values, selected) {
    return values
      .map(function (v, i) {
        var on = (selected || []).indexOf(v) !== -1 ? " checked" : "";
        return '<label class="pf-check"><input type="checkbox" id="' + idPrefix + i + '" value="' + esc(v) + '"' + on + " /><span>" + esc(v) + "</span></label>";
      })
      .join("");
  }

  function buildForm(p) {
    var isEdit = !!p;
    var py = (p && p.pyramid) || {};
    var img = (p && p.image) || "";
    formImage = img && img.indexOf("data:image/svg") !== 0 ? img : "";

    var cats = CATS.map(function (c) {
      return [c[0], c[1]];
    });

    return (
      '<div class="modal-head"><div>' +
      '<h2 class="modal-title">' + (isEdit ? "تعديل عطر" : "إضافة عطر جديد") + "</h2>" +
      '<p class="modal-subtitle">' + (isEdit ? "عدّل البيانات واحفظ." : "املا البيانات، والعطر هيظهر في الكتالوج على طول.") + "</p>" +
      "</div>" +
      '<button type="button" class="modal-close" data-pf-form-close aria-label="إغلاق">×</button></div>' +
      '<div class="pf-form">' +
      '<div class="pf-grid">' +
      field("pfName", "اسم العطر *", p ? p.name : "", { placeholder: "مثال: Khamrah" }) +
      field("pfBrand", "البراند *", p ? p.brand : "", { placeholder: "مثال: لطافة" }) +
      selectField("pfCat", "الفئة *", cats, p ? p.category : "men") +
      selectField("pfConc", "التركيز *", CONCS, p ? p.concentration : "EDP") +
      field("pfPrice", "السعر بالجنيه *", p && p.price ? p.price : "", { type: "number", min: 0, inputmode: "numeric" }) +
      field("pfSize", "الحجم (مل)", p && p.sizeMl ? p.sizeMl : "", { type: "number", min: 0, inputmode: "numeric" }) +
      field("pfYear", "سنة الإصدار", p && p.year ? p.year : "", { type: "number", min: 1900, inputmode: "numeric" }) +
      selectField("pfFamily", "العائلة العطرية", FAMILIES, p ? p.family : FAMILIES[0]) +
      '<div class="pf-f pf-f-wide"><span>المواسم</span><div class="pf-checks">' +
      checksRow("pfSeason", SEASONS, p ? p.seasons : ["طول السنة"]) +
      "</div></div>" +
      '<div class="pf-f pf-f-wide"><span>النوتات (افصل بينها بفاصلة)</span><div class="pf-checks" style="display:grid;grid-template-columns:1fr;gap:8px">' +
      '<input id="pfTop" placeholder="الافتتاحية: برجموت، فلفل" value="' + esc((py.top || []).join("، ")) + '" style="height:38px;padding:0 10px;border-radius:10px;border:1px solid var(--border);font-family:inherit;font-size:13px" />' +
      '<input id="pfHeart" placeholder="القلب: قرفة، تمر" value="' + esc((py.heart || []).join("، ")) + '" style="height:38px;padding:0 10px;border-radius:10px;border:1px solid var(--border);font-family:inherit;font-size:13px" />' +
      '<input id="pfBase" placeholder="القاعدة: فانيلا، عود" value="' + esc((py.base || []).join("، ")) + '" style="height:38px;padding:0 10px;border-radius:10px;border:1px solid var(--border);font-family:inherit;font-size:13px" />' +
      "</div></div>" +
      '<label class="pf-f pf-f-wide"><span>الوصف</span><textarea id="pfDesc" rows="3" placeholder="سطرين عن العطر...">' + esc(p ? p.description : "") + "</textarea></label>" +
      '<div class="pf-f pf-f-wide"><span>الصورة</span><div class="pf-photo">' +
      '<img id="pfPreview" alt="" src="' + esc(formImage || PLACEHOLDER) + '" />' +
      '<div style="display:flex;flex-direction:column;gap:6px;flex:1">' +
      '<input id="pfFile" type="file" accept="image/*" />' +
      '<p class="pf-note-small">بتتصغّر تلقائي قبل الرفع، فمش محتاج تعدّلها.</p>' +
      "</div></div></div>" +
      '<div class="pf-f pf-f-wide"><span>معلومات إضافية</span><div class="pf-checks">' +
      '<label class="pf-check"><input type="checkbox" id="pfInEgypt"' + (p && p.inEgypt ? " checked" : "") + " /><span>موجود في مصر</span></label>" +
      '<label class="pf-check"><input type="checkbox" id="pfEgyptian"' + (p && p.isEgyptian ? " checked" : "") + " /><span>براند مصري</span></label>" +
      "</div></div>" +
      "</div>" +
      '<p class="pf-form-msg" id="pfFormMsg" hidden></p>' +
      '<div class="pf-form-actions">' +
      '<button type="button" class="pill pill-cta" id="pfSave">' + (isEdit ? "حفظ التعديل" : "إضافة العطر") + "</button>" +
      '<button type="button" class="text-btn" data-pf-form-close>إلغاء</button>' +
      "</div>" +
      "</div>"
    );
  }

  function ensureFormDialog() {
    var d = document.getElementById("pfFormDialog");
    if (d) return d;
    d = document.createElement("dialog");
    d.id = "pfFormDialog";
    d.className = "modal";
    d.innerHTML = '<div class="modal-card" id="pfFormCard"></div>';
    document.body.appendChild(d);
    d.addEventListener("click", function (e) {
      if (e.target === d) d.close();
    });
    return d;
  }

  function openForm(p) {
    var d = ensureFormDialog();
    var card = document.getElementById("pfFormCard");
    formEditingId = p ? p.id : null;
    card.innerHTML = buildForm(p);
    card.querySelectorAll("[data-pf-form-close]").forEach(function (b) {
      b.addEventListener("click", function () {
        d.close();
      });
    });

    var file = document.getElementById("pfFile");
    file.addEventListener("change", function () {
      var f = file.files && file.files[0];
      if (!f) return;
      compressImage(f, function (dataUrl, err) {
        if (err) {
          formMsg(err);
          return;
        }
        formImage = dataUrl;
        document.getElementById("pfPreview").src = dataUrl;
        formMsg("");
      });
    });

    document.getElementById("pfSave").addEventListener("click", function () {
      submitForm(p);
    });

    if (typeof d.showModal === "function") d.showModal();
    else d.setAttribute("open", "");
    document.dispatchEvent(new CustomEvent("perfume-form-open", { detail: { edit: !!p, id: p ? p.id : "" } }));
  }

  function formMsg(text, ok) {
    var m = document.getElementById("pfFormMsg");
    if (!m) return;
    m.textContent = text || "";
    m.hidden = !text;
    m.className = "pf-form-msg" + (ok ? " is-ok" : "");
  }

  function compressImage(file, cb) {
    if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|gif|bmp)$/i.test(file.name)) {
      cb(null, "الملف ده مش صورة. اختار صورة JPG أو PNG.");
      return;
    }
    var reader = new FileReader();
    reader.onerror = function () {
      cb(null, "مش قادر أقرا الصورة دي.");
    };
    reader.onload = function () {
      var img = new Image();
      img.onerror = function () {
        cb(null, "الصورة دي مش مدعومة في المتصفح (لو من الآيفون جرّب تصورها من الكاميرا أو تحولها JPG).");
      };
      img.onload = function () {
        var max = 520;
        var scale = Math.min(1, max / Math.max(img.width, img.height));
        var w = Math.max(1, Math.round(img.width * scale));
        var h = Math.max(1, Math.round(img.height * scale));
        var c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        var ctx = c.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        var out = c.toDataURL("image/jpeg", 0.62);
        if (out.length > 700000) out = c.toDataURL("image/jpeg", 0.45);
        cb(out, null);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function splitNotes(v) {
    return String(v || "")
      .split(/[،,\/]/)
      .map(function (x) {
        return x.trim();
      })
      .filter(function (x) {
        return x.length > 0;
      })
      .slice(0, 20);
  }

  function newId() {
    return "u" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function submitForm(existing) {
    var name = document.getElementById("pfName").value.trim();
    var brand = document.getElementById("pfBrand").value.trim();
    var price = parseInt(document.getElementById("pfPrice").value, 10);
    var size = parseInt(document.getElementById("pfSize").value, 10);
    var year = parseInt(document.getElementById("pfYear").value, 10);
    var top = splitNotes(document.getElementById("pfTop").value);
    var heart = splitNotes(document.getElementById("pfHeart").value);
    var base = splitNotes(document.getElementById("pfBase").value);
    var seasons = [];
    SEASONS.forEach(function (v, i) {
      var cb = document.getElementById("pfSeason" + i);
      if (cb && cb.checked) seasons.push(v);
    });

    if (!name) return formMsg("اكتب اسم العطر.");
    if (!brand) return formMsg("اكتب اسم البراند.");
    if (!isFinite(price) || price <= 0) return formMsg("اكتب سعر صحيح بالجنيه.");

    var previewEl = document.getElementById("pfPreview");
    var previewSrc = previewEl ? previewEl.src : "";
    var chosenImage = previewSrc && previewSrc.indexOf("data:image/svg") !== 0 ? previewSrc : "";

    var notes = [];
    [top, heart, base].forEach(function (arr) {
      arr.forEach(function (n) {
        if (notes.indexOf(n) === -1) notes.push(n);
      });
    });

    var obj = {
      id: existing ? existing.id : newId(),
      name: name,
      brand: brand,
      brandEn: (existing && existing.brandEn) || "",
      category: document.getElementById("pfCat").value,
      family: document.getElementById("pfFamily").value,
      concentration: document.getElementById("pfConc").value,
      image: chosenImage || formImage || PLACEHOLDER,
      price: price,
      sizeMl: isFinite(size) && size > 0 ? size : 0,
      priceVerified: false,
      inEgypt: document.getElementById("pfInEgypt").checked,
      isEgyptian: document.getElementById("pfEgyptian").checked,
      year: isFinite(year) && year > 1900 ? year : "",
      seasons: seasons.length ? seasons : ["طول السنة"],
      notes: notes,
      pyramid: { top: top, heart: heart, base: base },
      longevity: (existing && existing.longevity) || 70,
      projection: (existing && existing.projection) || 70,
      perfumer: (existing && existing.perfumer) || "",
      description: document.getElementById("pfDesc").value.trim()
    };

    if (!isAdmin()) {
      formMsg("الإضافة متاحة لإيميل الأدمن بس (" + adminEmail() + "). انت داخل بـ " + (acct().email() || "مفيش حساب") + ".");
      return;
    }
    if (JSON.stringify(obj).length > 900000) {
      formMsg("الصورة كبيرة أوي — جرّب صورة أصغر.");
      return;
    }

    var btn = document.getElementById("pfSave");
    btn.disabled = true;
    btn.textContent = "بيتم الحفظ…";

    waitForFirebase(function () {
      var ref = firebase.firestore().collection("perfumes").doc(obj.id);
      ref
        .set(
          Object.assign({}, obj, {
            createdAt: (existing && existing.createdAt) || Date.now(),
            createdBy: acct().email()
          })
        )
        .then(function () {
          upsertCache(obj);
          formMsg("تم الحفظ — بيتم تحديث الكتالوج…", true);
          setTimeout(function () {
            location.reload();
          }, 600);
        })
        .catch(function (err) {
          btn.disabled = false;
          btn.textContent = existing ? "حفظ التعديل" : "إضافة العطر";
          formMsg(writeErrorText(err));
        });
    });
  }

  function writeErrorText(err) {
    var code = (err && err.code) || "";
    if (code === "permission-denied") {
      return "مش مسموح بالكتابة. اتأكد إن قواعد Firestore الجديدة اتحطت، وإنك داخل بإيميل الأدمن (" + adminEmail() + ").";
    }
    if (code === "unavailable" || code === "deadline-exceeded") return "في مشكلة في النت — جرّب تاني.";
    if (code === "invalid-argument") return "البيانات فيها حاجة غلط أو الصورة كبيرة أوي.";
    return "حصلت مشكلة وأنا بحفظ: " + ((err && err.message) || "جرّب تاني");
  }

  function deletePerfume(id) {
    var p = perfumeById(id);
    if (!isAdmin()) {
      toast("الحذف متاح للأدمن بس");
      return;
    }
    if (!window.confirm("تحذف " + (p ? p.name : "العطر") + " نهائي من الموقع؟")) return;
    waitForFirebase(function () {
      firebase
        .firestore()
        .collection("perfumes")
        .doc(id)
        .delete()
        .then(function () {
          removeFromCache(id);
          location.reload();
        })
        .catch(function (err) {
          toast(writeErrorText(err));
        });
    });
  }

  /* ------------------------------------------------------------------ *
   * متابعة إعادة رسم النافذة من app.js
   * ------------------------------------------------------------------ */
  function watchDetail() {
    var content = document.getElementById("detailContent");
    if (!content) return;
    var obs = new MutationObserver(function () {
      if (detailBody()) inject();
    });
    obs.observe(content, { childList: true, subtree: false });
  }

  // بنسجل العطر اللي اتفتح قبل ما app.js يمسك الكليك
  document.addEventListener(
    "click",
    function (e) {
      var card = e.target && e.target.closest ? e.target.closest(".perfume-card") : null;
      if (card && card.dataset && card.dataset.id) lastCardId = card.dataset.id;
    },
    true
  );

  // لو الحساب اتغير (دخول/خروج) بنعيد بناء البلوك
  function refreshBlock() {
    var host = detailBody();
    if (!host || !lastCardId) return;
    var old = host.querySelector(".pf-block");
    var ta = old ? old.querySelector("textarea") : null;
    if (ta) drafts[lastCardId] = ta.value;
    if (old) old.parentNode.removeChild(old);
    inject();
  }

  function registerSw() {
    if (!("serviceWorker" in navigator)) return;
    var ok = location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1";
    if (!ok) return;
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    });
  }

  function start() {
    injectCss();
    watchDetail();
    registerSw();
    refreshExtras();
    var a = acct();
    if (a && a.onChange) {
      a.onChange(function () {
        if (detailBody()) refreshBlock();
      });
    }
    // لينك مشاركة
    setTimeout(openFromHash, 400);
    setTimeout(openFromHash, 1600);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
