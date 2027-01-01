/*!
 * «رفوفي» — مكان واحد للعطور اللي عندك واللي جربتها واللي عايزها.
 *
 * بيقرا من حسابـه (window.PerfumeAccount) وبيعرض نفس كروت الكتالوج.
 * التلاتة تابات، وكل تاب بيوري عدده، ولو فاضي بيقول إزاي تضيف.
 */
(function () {
  "use strict";

  var TABS = [
    { key: "have", label: "عندي", hint: "من صفحة أي عطر، اضغط «عندي» وهو هييجي هنا." },
    { key: "tried", label: "جربته", hint: "من صفحة أي عطر، اضغط «جربته» وحط تقييمك بالنجوم." },
    { key: "want", label: "عايزه", hint: "من صفحة أي عطر، اضغط «عايزه» وهو هييجي هنا." }
  ];

  var CSS = [
    ".shf-tabs{display:flex;gap:8px;flex-wrap:wrap;margin:0 0 14px}",
    ".shf-tab{border:1px solid var(--border);background:#fff;color:var(--muted);border-radius:999px;padding:7px 14px;font-family:inherit;font-size:12.5px;cursor:pointer}",
    ".shf-tab[aria-selected='true']{background:var(--espresso);border-color:var(--espresso);color:#fff}",
    ".shf-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px 14px}",
    "@media(min-width:720px){.shf-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:24px 18px}}",
    ".shf-empty{margin:0;font-size:13px;line-height:1.9;color:var(--muted)}",
    ".shf-empty strong{color:var(--espresso)}",
    ".shf-note{margin:0 0 12px;font-size:11.5px;color:var(--muted-light)}",
    ".shf-stars{font-size:12px;letter-spacing:1px;color:var(--gold)}"
  ].join("\n");

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function fmt(n) {
    return Number(n || 0).toLocaleString("en-US");
  }

  function acct() {
    return window.PerfumeAccount || null;
  }

  function signedIn() {
    var a = acct();
    return !!(a && a.ready && a.ready());
  }

  function byId(id) {
    var all = window.PERFUMES || [];
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  }

  function itemsFor(key) {
    var a = acct();
    if (!a || !a.profile) return [];
    var prof = a.profile() || {};
    var ids = ((prof.shelves || {})[key] || []).slice();
    if (key === "tried") {
      (prof.notes || []).forEach(function (n) {
        if (n && n.rating && ids.indexOf(n.id) === -1) ids.push(n.id);
      });
    }
    return ids.map(byId).filter(Boolean);
  }

  function ratingOf(id) {
    var a = acct();
    if (!a || !a.getNote) return 0;
    var note = a.getNote(id);
    return note && note.rating ? note.rating : 0;
  }

  function card(p) {
    var r = ratingOf(p.id);
    var stars = "";
    if (r) {
      var s = "";
      for (var i = 1; i <= 5; i++) s += i <= r ? "★" : "☆";
      stars = '<span class="shf-stars" title="تقييمك: ' + r + ' من 5">' + s + "</span>";
    }
    var price = p.price ? fmt(p.price) + " ج.م" : "السعر مش متحقق";
    return (
      '<article class="perfume-card" data-shf-open="' + esc(p.id) + '" tabindex="0" role="button" aria-label="' + esc(p.name) + '">' +
      '<div class="card-media"><img src="' + esc(p.image || "") + '" alt="' + esc(p.name) + '" loading="lazy" />' +
      '<span class="card-conc-badge">' + esc(p.concentration || "") + "</span></div>" +
      '<div class="card-body"><p class="card-brand">' + esc(p.brand || "") + "</p>" +
      '<h3 class="card-name">' + esc(p.name) + "</h3>" +
      '<div class="card-price-row"><span class="card-price">' + esc(price) + "</span></div>" +
      stars +
      "</div></article>"
    );
  }

  var active = "have";

  function ensureDialog() {
    var dlg = document.getElementById("shelfDialog");
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.id = "shelfDialog";
    dlg.className = "modal";
    dlg.innerHTML =
      '<div class="modal-card"><div class="modal-head"><h2 class="modal-title">رفوفي</h2>' +
      '<button type="button" class="modal-close" data-shf-close="1" aria-label="إغلاق">×</button></div>' +
      '<div class="modal-body" id="shelfBody"></div></div>';
    document.body.appendChild(dlg);
    dlg.addEventListener("click", function (e) {
      if (e.target === dlg) dlg.close();
    });
    dlg.querySelector("[data-shf-close]").addEventListener("click", function () { dlg.close(); });
    return dlg;
  }

  function render(dlg) {
    var body = dlg.querySelector("#shelfBody");
    if (!signedIn()) {
      body.innerHTML =
        '<p class="shf-empty"><strong>سجّل دخولك الأول.</strong><br>رفوفك بتتحفظ على حسابك، فتفتح على أي جهاز.</p>' +
        '<button type="button" class="pill pill-cta" data-shf-login="1">تسجيل الدخول</button>';
      var login = body.querySelector("[data-shf-login]");
      if (login) login.addEventListener("click", function () {
        dlg.close();
        var a = acct();
        if (a && a.open) a.open();
      });
      return;
    }
    var counts = {};
    TABS.forEach(function (t) { counts[t.key] = itemsFor(t.key).length; });

    var html = '<div class="shf-tabs" role="tablist">';
    TABS.forEach(function (t) {
      html += '<button type="button" class="shf-tab" role="tab" data-shf-tab="' + t.key + '" aria-selected="' +
        (t.key === active ? "true" : "false") + '">' + esc(t.label) + " (" + counts[t.key] + ")</button>";
    });
    html += "</div>";

    var tab = TABS.filter(function (t) { return t.key === active; })[0] || TABS[0];
    var items = itemsFor(active);
    if (!items.length) {
      html += '<p class="shf-empty"><strong>لسه مفيش عطور هنا.</strong><br>' + esc(tab.hint) + "</p>";
    } else {
      html += '<div class="shf-grid">' + items.map(card).join("") + "</div>";
    }
    body.innerHTML = html;

    body.querySelectorAll("[data-shf-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        active = btn.getAttribute("data-shf-tab");
        render(dlg);
      });
    });
    body.querySelectorAll("[data-shf-open]").forEach(function (el) {
      function openIt() {
        var id = el.getAttribute("data-shf-open");
        dlg.close();
        document.dispatchEvent(new CustomEvent("perfume-open", { detail: { id: id } }));
      }
      el.addEventListener("click", openIt);
      el.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); openIt(); }
      });
    });
  }

  function open() {
    if (!document.getElementById("shfStyles")) {
      var st = document.createElement("style");
      st.id = "shfStyles";
      st.textContent = CSS;
      document.head.appendChild(st);
    }
    var dlg = ensureDialog();
    render(dlg);
    if (!dlg.open) dlg.showModal();
  }

  window.QAROURA_SHELVES = { open: open, count: function (k) { return itemsFor(k).length; } };

  var a = acct();
  if (a && a.onChange) a.onChange(function () {
    var dlg = document.getElementById("shelfDialog");
    if (dlg && dlg.open) render(dlg);
  });
})();
