/*!
 * رفوفي وملاحظاتي — طبقة شخصية فوق كتالوج العطور
 * بتضيف جوه نافذة العطر: عندي / جربته / عايزه، تقييم بالنجوم، ملاحظة، ولينك مشاركة.
 * الملف مش بيلمس app.js — بيحقن الواجهة في النافذة بعد ما app.js يرسمها.
 */
(function () {
  "use strict";

  var SHELF_LABELS = { have: "عندي", tried: "جربته", want: "عايزه" };
  var SHELF_KEYS = ["have", "tried", "want"];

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
    ".pf-guest-actions{display:flex;gap:10px;flex-wrap:wrap;align-items:center}"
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
      '<div class="pf-share">' + shareBtn + "</div>" +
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

  function start() {
    injectCss();
    watchDetail();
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
