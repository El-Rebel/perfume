/*!
 * أسعار المتاجر المصرية — بلوك جوه صفحة العطر.
 *
 * كل الأسعار هنا مقروءة من كتالوجات المتاجر نفسها (مش تقديرات ومش مكتوبة بإيد)،
 * ومحفوظة في store-prices-data.js مع لينك المنتج وتاريخ القراءة.
 * لو العطر مش له سعر متحقق، بنقولها صريحة بدل ما نحط رقم.
 */
(function () {
  "use strict";

  var PRICES = window.QAROURA_STORE_PRICES || {};
  var META = window.QAROURA_STORE_META || { stores: {}, checked: "" };

  var CSS = [
    ".qsp-block{border:1px solid var(--border);border-radius:14px;padding:14px;background:var(--surface);display:flex;flex-direction:column;gap:10px;margin-top:14px}",
    ".qsp-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap}",
    ".qsp-title{margin:0;font-size:13.5px;font-weight:700;color:var(--espresso)}",
    ".qsp-sub{font-size:11px;color:var(--muted-light)}",
    ".qsp-list{display:flex;flex-direction:column;gap:12px}",
    ".qsp-group{display:flex;flex-direction:column;gap:6px}",
    ".qsp-ghead{display:flex;gap:6px;align-items:center}",
    ".qsp-row{display:flex;align-items:center;gap:10px;border:1px solid var(--border);border-radius:12px;padding:9px 11px;text-decoration:none;color:inherit;background:#fff}",
    ".qsp-main{display:flex;flex-direction:column;gap:2px;flex:1;min-width:0}",
    ".qsp-store{font-size:12.5px;font-weight:700;color:var(--espresso);display:flex;align-items:center;gap:6px;flex-wrap:wrap}",
    ".qsp-tag{font-size:10px;font-weight:700;padding:2px 7px;border-radius:999px;background:#f3efe6;color:#7a5c22}",
    ".qsp-tag.is-cheap{background:#e8f2e4;color:#2f6b32}",
    ".qsp-tag.is-nobox{background:#f6ecec;color:#8a3a3a}",
    ".qsp-note{font-size:10.5px;line-height:1.6;color:var(--muted-light);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word}",
    ".qsp-price{font-size:13px;font-weight:800;color:var(--espresso);white-space:nowrap}",
    ".qsp-empty{margin:0;font-size:11.5px;line-height:1.8;color:var(--muted-light)}",
    ".qsp-foot{margin:0;font-size:10.5px;line-height:1.8;color:var(--muted-light)}"
  ].join("\n");

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function fmt(n) {
    return Number(n || 0).toLocaleString("en-US");
  }

  var AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو",
    "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
  var AR_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

  function arNum(n) {
    return String(n).replace(/[0-9]/g, function (d) { return AR_DIGITS[+d]; });
  }

  /* 2027-01-01 ← «١ يناير ٢٠٢٧» */
  function arDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    if (!m) return String(iso || "");
    var day = parseInt(m[3], 10), mon = parseInt(m[2], 10) - 1;
    if (!AR_MONTHS[mon]) return String(iso || "");
    return arNum(day) + " " + AR_MONTHS[mon] + " " + arNum(m[1]);
  }

  function injectCss() {
    if (document.getElementById("qspStyles")) return;
    var st = document.createElement("style");
    st.id = "qspStyles";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function storeName(key) {
    var s = META.stores && META.stores[key];
    return (s && s.name) || key;
  }

  function detailBody() {
    var dlg = document.getElementById("detailDialog");
    if (!dlg || !dlg.open) return null;
    var content = document.getElementById("detailContent");
    return content ? content.querySelector(".detail-body") : null;
  }

  function currentPerfume() {
    var title = document.getElementById("detailTitle");
    if (!title) return null;
    var name = title.textContent.trim();
    var all = window.PERFUMES || [];
    for (var i = 0; i < all.length; i++) if (String(all[i].name).trim() === name) return all[i];
    return null;
  }

  function groupKey(row) {
    return (row.m || "?") + "|" + (row.c || "b");
  }

  /* بنعرض كل حجم لوحده. «الأرخص» بيتحدد جوّه نفس الحجم ونفس الحالة بس،
     عشان منقارنش 30 مل بـ 90 مل، ولا نسخة بدون علبة بنسخة بعلبة. */
  function grouped(rows, catSize) {
    var groups = {};
    var order = [];
    rows.forEach(function (r) {
      var k = groupKey(r);
      if (!groups[k]) { groups[k] = { key: k, size: r.m, cond: r.c, rows: [] }; order.push(k); }
      groups[k].rows.push(r);
    });
    order.sort(function (a, b) {
      var ga = groups[a], gb = groups[b];
      var sa = ga.size == null ? 99999 : ga.size;
      var sb = gb.size == null ? 99999 : gb.size;
      if (catSize) {
        if (ga.size === catSize && gb.size !== catSize) return -1;
        if (gb.size === catSize && ga.size !== catSize) return 1;
      }
      if (sa !== sb) return sa - sb;
      return (ga.cond === "w" ? 1 : 0) - (gb.cond === "w" ? 1 : 0);
    });
    order.forEach(function (k) {
      groups[k].rows.sort(function (a, b) { return a.p - b.p; });
      groups[k].cheap = groups[k].rows.length > 1 ? groups[k].rows[0].p : null;
    });
    return order.map(function (k) { return groups[k]; });
  }

  function build(id) {
    var rows = (PRICES[id] || []).slice();
    var html = '<div class="qsp-block" data-qsp-for="' + esc(id) + '">';
    html += '<div class="qsp-head"><p class="qsp-title">الأسعار في متاجر مصر</p>' +
      '<span class="qsp-sub">من المتاجر نفسها · آخر قراءة ' + esc(arDate(META.checked)) + "</span></div>";

    if (!rows.length) {
      html += '<p class="qsp-empty">مفيش سعر متحقق من متجر مصري للعطر ده لحد الآن — مش بنحط رقم من عندنا. ' +
        "تحت في «فين أشتريه» تلاقي لينكات تبحث بيها بنفسك.</p>";
    } else {
      var p = currentPerfume();
      var catSize = p && p.sizeMl ? Number(p.sizeMl) : null;
      var groups = grouped(rows, catSize);
      html += '<div class="qsp-list">';
      groups.forEach(function (g) {
        html += '<div class="qsp-group">';
        html += '<div class="qsp-ghead"><span class="qsp-tag">' +
          (g.size ? fmt(g.size) + " مل" : "الحجم مش مذكور") + "</span>" +
          (g.cond === "w" ? '<span class="qsp-tag is-nobox">بدون علبة</span>' : "") + "</div>";
        g.rows.forEach(function (r) {
          var isCheap = g.cheap != null && r.p === g.cheap;
          html += '<a class="qsp-row" href="' + esc(r.u) + '" target="_blank" rel="noopener noreferrer">' +
            '<span class="qsp-main">' +
            '<span class="qsp-store">' + esc(storeName(r.s)) +
            (isCheap ? '<span class="qsp-tag is-cheap">الأرخص</span>' : "") + "</span>" +
            (r.t ? '<span class="qsp-note">' + esc(r.t) + "</span>" : "") +
            "</span>" +
            '<span class="qsp-price">' + fmt(r.p) + " ج.م</span>" +
            "</a>";
        });
        html += "</div>";
      });
      html += "</div>";
      html += '<p class="qsp-foot">الأسعار دي من صفحات المتاجر بتاريخ ' + esc(arDate(META.checked)) +
        "، وممكن تتغير في أي وقت. السعر النهائي هو اللي المتجر بيقوله وقت الشراء، و«بدون علبة» معناها تستر أو من غير الكرتونة.</p>";
    }
    html += "</div>";
    return html;
  }

  function inject() {
    var host = detailBody();
    if (!host) return;
    var p = currentPerfume();
    if (!p) return;
    var old = host.querySelector(".qsp-block");
    if (old) {
      if (old.getAttribute("data-qsp-for") === p.id) return;
      old.parentNode.removeChild(old);
    }
    var wrap = document.createElement("div");
    wrap.innerHTML = build(p.id);
    var block = wrap.firstChild;
    if (!block) return;
    var buy = host.querySelector(".buy-block");
    if (buy && buy.parentNode) buy.parentNode.insertBefore(block, buy);
    else host.appendChild(block);
  }

  function start() {
    injectCss();
    var content = document.getElementById("detailContent");
    if (content) {
      new MutationObserver(function () {
        if (detailBody()) inject();
      }).observe(content, { childList: true, subtree: false });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
