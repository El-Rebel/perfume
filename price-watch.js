/* متابعة السعر: «آخر تحديث للكتالوج» + «بلّغني لو السعر اتغير».
   المتابعة بتتخزن على الجهاز ده (localStorage)، وبنقارن السعر المخزّن
   بالسعر الحالي كل مرة الصفحة تفتح — لو اتغير بنقول له. */
(function () {
  var KEY = "qaroura.priceWatch.v1";
  var MONTHS = [
    "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
    "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"
  ];

  var lastId = null;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function read() {
    try {
      return JSON.parse(localStorage.getItem(KEY) || "{}") || {};
    } catch (e) {
      return {};
    }
  }

  function write(obj) {
    try {
      localStorage.setItem(KEY, JSON.stringify(obj));
    } catch (e) {
      /* التخزين مقفول — بنكمل من غير متابعة */
    }
  }

  function fmtDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    if (!m) return "";
    var day = parseInt(m[3], 10);
    var month = MONTHS[parseInt(m[2], 10) - 1] || "";
    return day + " " + month + " " + m[1];
  }

  function fmtPrice(n) {
    return Number(n).toLocaleString("en-US");
  }

  function perfumeById(id) {
    var list = window.PERFUMES || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function detailBody() {
    var dlg = document.getElementById("detailDialog");
    if (!dlg || !dlg.open) return null;
    var content = document.getElementById("detailContent");
    if (!content) return null;
    return content.querySelector(".detail-body");
  }

  var CSS = [
    ".pw-block{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:10px;font-size:11.5px;color:var(--muted-light)}",
    ".pw-btn{border:1px solid var(--border);background:#fff;color:var(--espresso);font-family:inherit;font-size:11.5px;height:32px;padding:0 12px;border-radius:999px;cursor:pointer}",
    ".pw-btn.is-on{border-color:var(--brand-accent);background:var(--brand-accent-soft);color:var(--brand-accent-deep);font-weight:600}",
    ".pw-banner{position:fixed;top:10px;left:10px;right:10px;z-index:9999;background:var(--espresso);color:#fdf8ec;border-radius:12px;padding:12px 14px;font-family:inherit;font-size:12.5px;line-height:1.7;box-shadow:0 10px 30px rgba(0,0,0,.28);display:flex;gap:10px;align-items:flex-start}",
    ".pw-banner b{font-weight:700}",
    ".pw-banner button{margin-inline-start:auto;background:none;border:0;color:#fdf8ec;font-size:18px;line-height:1;cursor:pointer;padding:0 2px}"
  ].join("\n");

  function injectCss() {
    if (document.getElementById("pwStyles")) return;
    var st = document.createElement("style");
    st.id = "pwStyles";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function buildBlock(p) {
    var w = read()[p.id];
    var on = !!w;
    var updated = fmtDate(window.CATALOG_UPDATED);
    var label = updated ? "بيانات الكتالوج آخر تحديث: " + updated : "";
    return (
      '<div class="pw-block" data-pw-block="1">' +
      (label ? "<span>" + esc(label) + "</span>" : "") +
      '<button type="button" class="pw-btn' + (on ? " is-on" : "") + '" data-pw-toggle="1" aria-pressed="' + (on ? "true" : "false") + '">' +
      (on ? "متابع السعر ✓" : "بلّغني لو السعر اتغير") +
      "</button>" +
      "</div>"
    );
  }

  function inject() {
    var host = detailBody();
    if (!host || !lastId) return;
    if (host.querySelector("[data-pw-block]")) return;
    var p = perfumeById(lastId);
    if (!p) return;
    var wrap = document.createElement("div");
    wrap.innerHTML = buildBlock(p);
    var block = wrap.firstChild;
    var buy = host.querySelector("[data-buy-block]");
    if (buy && buy.parentNode === host) host.insertBefore(block, buy.nextSibling);
    else host.appendChild(block);
    bind(block, p);
  }

  function bind(block, p) {
    var btn = block.querySelector("[data-pw-toggle]");
    if (!btn) return;
    btn.addEventListener("click", function () {
      var all = read();
      if (all[p.id]) delete all[p.id];
      else all[p.id] = { price: p.price || 0, at: Date.now(), name: p.name };
      write(all);
      var on = !!all[p.id];
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.textContent = on ? "متابع السعر ✓" : "بلّغني لو السعر اتغير";
    });
  }

  function banner(html) {
    var old = document.querySelector(".pw-banner");
    if (old) old.parentNode.removeChild(old);
    var el = document.createElement("div");
    el.className = "pw-banner";
    el.innerHTML = html + '<button type="button" aria-label="إغلاق">×</button>';
    el.querySelector("button").addEventListener("click", function () {
      el.parentNode.removeChild(el);
    });
    document.body.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 14000);
  }

  /* كل مرة الصفحة تفتح: نقارن الأسعار المتابَعة بالأسعار الحالية */
  function checkChanges() {
    var all = read();
    var changes = [];
    Object.keys(all).forEach(function (id) {
      var p = perfumeById(id);
      if (!p || !p.price) return;
      var was = all[id].price;
      if (was && was !== p.price) changes.push({ p: p, was: was, now: p.price });
    });
    if (!changes.length) return;
    var lines = changes.slice(0, 3).map(function (c) {
      return (
        "<div><b>" + esc(c.p.name) + "</b>: كان " + fmtPrice(c.was) + " ج.م، بقى " +
        fmtPrice(c.now) + " ج.م</div>"
      );
    }).join("");
    var more = changes.length > 3 ? "<div>و" + (changes.length - 3) + " كمان</div>" : "";
    banner("<div><b>في أسعار اتغيرت</b></div>" + lines + more);
    /* بنحدّث السعر المخزّن بعد ما بلّغناه */
    changes.forEach(function (c) {
      all[c.p.id].price = c.now;
    });
    write(all);
  }

  function watch() {
    var content = document.getElementById("detailContent");
    if (!content) return;
    new MutationObserver(function () {
      inject();
    }).observe(content, { childList: true, subtree: false });
  }

  document.addEventListener(
    "click",
    function (e) {
      var card = e.target && e.target.closest ? e.target.closest(".perfume-card") : null;
      if (card && card.dataset && card.dataset.id) lastId = card.dataset.id;
    },
    true
  );

  document.addEventListener("perfume-open", function (e) {
    if (e.detail && e.detail.id) lastId = e.detail.id;
  });

  function start() {
    injectCss();
    watch();
    checkChanges();
    var dlg = document.getElementById("detailDialog");
    if (dlg && dlg.open) inject();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
