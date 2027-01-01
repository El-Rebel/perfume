/*!
 * سجل السعر — خط بسيط من الأرقام اللي اتسجلت فعلاً.
 *
 * كل نقطة جاية من فحص أسعار المتاجر (tools/price-refresh.py)، نقطة واحدة في اليوم.
 * مفيش نقطة مكتوبة بإيد ومفيش تقدير: لو السجل لسه نقطة واحدة، بنقولها صريحة.
 */
(function () {
  "use strict";

  var HISTORY = window.QAROURA_PRICE_HISTORY || { series: {}, updated: "" };

  var AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو",
    "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
  var AR_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

  var CSS = [
    ".ph-block{border:1px solid var(--border);border-radius:14px;padding:14px;background:var(--surface);display:flex;flex-direction:column;gap:8px;margin-top:14px}",
    ".ph-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap}",
    ".ph-title{margin:0;font-size:13.5px;font-weight:700;color:var(--espresso)}",
    ".ph-sub{font-size:11px;color:var(--muted-light)}",
    ".ph-chart{width:100%;height:auto;display:block}",
    ".ph-axis{font-size:9px;fill:var(--muted-light)}",
    ".ph-line{fill:none;stroke:var(--gold);stroke-width:2;stroke-linejoin:round;stroke-linecap:round}",
    ".ph-area{fill:var(--gold-bg)}",
    ".ph-dot{fill:#fff;stroke:var(--gold);stroke-width:2}",
    ".ph-dot.is-last{fill:var(--gold)}",
    ".ph-note{margin:0;font-size:11px;line-height:1.8;color:var(--muted-light)}",
    ".ph-now{font-size:13px;font-weight:800;color:var(--espresso)}"
  ].join("\n");

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function fmt(n) {
    return Number(n || 0).toLocaleString("en-US");
  }

  function arNum(n) {
    return String(n).replace(/[0-9]/g, function (d) { return AR_DIGITS[+d]; });
  }

  function arDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    if (!m) return String(iso || "");
    var mon = parseInt(m[2], 10) - 1;
    if (!AR_MONTHS[mon]) return String(iso || "");
    return arNum(parseInt(m[3], 10)) + " " + AR_MONTHS[mon];
  }

  function injectCss() {
    if (document.getElementById("phStyles")) return;
    var st = document.createElement("style");
    st.id = "phStyles";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function detailBody() {
    var dlg = document.getElementById("detailDialog");
    if (!dlg || !dlg.open) return null;
    var content = document.getElementById("detailContent");
    return content ? content.querySelector(".detail-body") : null;
  }

  function currentId() {
    var title = document.getElementById("detailTitle");
    if (!title) return null;
    var name = title.textContent.trim();
    var all = window.PERFUMES || [];
    for (var i = 0; i < all.length; i++) if (String(all[i].name).trim() === name) return all[i].id;
    return null;
  }

  function chart(points) {
    var W = 300, H = 96, padL = 8, padR = 8, padT = 14, padB = 22;
    var prices = points.map(function (x) { return x.p; });
    var min = Math.min.apply(null, prices);
    var max = Math.max.apply(null, prices);
    var span = max - min || Math.max(1, Math.round(max * 0.05));
    var innerW = W - padL - padR, innerH = H - padT - padB;
    var step = points.length > 1 ? innerW / (points.length - 1) : 0;
    var coords = points.map(function (pt, i) {
      var x = padL + step * i;
      var y = padT + innerH - ((pt.p - min) / span) * innerH;
      return { x: x, y: y, pt: pt };
    });
    var line = coords.map(function (c, i) { return (i ? "L" : "M") + c.x.toFixed(1) + " " + c.y.toFixed(1); }).join(" ");
    var area = line + " L" + coords[coords.length - 1].x.toFixed(1) + " " + (padT + innerH) + " L" + coords[0].x.toFixed(1) + " " + (padT + innerH) + " Z";
    var dots = coords.map(function (c, i) {
      return '<circle class="ph-dot' + (i === coords.length - 1 ? " is-last" : "") + '" cx="' + c.x.toFixed(1) + '" cy="' + c.y.toFixed(1) + '" r="2.6"></circle>';
    }).join("");
    var firstLabel = '<text class="ph-axis" x="' + padL + '" y="' + (H - 6) + '">' + esc(arDate(points[0].d)) + "</text>";
    var lastLabel = '<text class="ph-axis" x="' + (W - padR) + '" y="' + (H - 6) + '" text-anchor="end">' + esc(arDate(points[points.length - 1].d)) + "</text>";
    var maxLabel = '<text class="ph-axis" x="' + (W - padR) + '" y="' + (padT - 4) + '" text-anchor="end">' + fmt(max) + "</text>";
    var minLabel = '<text class="ph-axis" x="' + (W - padR) + '" y="' + (padT + innerH + 9) + '" text-anchor="end">' + fmt(min) + "</text>";
    return (
      '<svg class="ph-chart" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="سجل السعر">' +
      '<path class="ph-area" d="' + area + '"></path>' +
      '<path class="ph-line" d="' + line + '"></path>' +
      dots + firstLabel + lastLabel + maxLabel + minLabel +
      "</svg>"
    );
  }

  function build(id) {
    var points = ((HISTORY.series || {})[id] || []).slice().sort(function (a, b) {
      return a.d < b.d ? -1 : a.d > b.d ? 1 : 0;
    });
    if (!points.length) return "";

    var last = points[points.length - 1];
    var html = '<div class="ph-block" data-ph-for="' + esc(id) + '">';
    html += '<div class="ph-head"><p class="ph-title">سجل السعر</p><span class="ph-sub">أرخص سعر متحقق في كل يوم</span></div>';

    if (points.length === 1) {
      html += '<p class="ph-now">' + fmt(last.p) + " ج.م · " + esc(arDate(last.d)) + "</p>";
      html += '<p class="ph-note">السجل بدأ من ' + esc(arDate(last.d)) +
        " — دي أول نقطة. كل يوم بيتسجل سعر جديد من المتاجر، والخط بيترسم لوحده بعد كده. مفيش أرقام قبل كده لأننا مش بنخترع سعر قديم.</p>";
    } else {
      html += chart(points);
      var first = points[0];
      var diff = last.p - first.p;
      var change = diff === 0
        ? "السعر ثابت من " + esc(arDate(first.d))
        : (diff < 0 ? "نزل " + fmt(Math.abs(diff)) + " ج.م" : "زاد " + fmt(diff) + " ج.م") + " من " + esc(arDate(first.d));
      html += '<p class="ph-note"><strong>' + fmt(last.p) + " ج.م</strong> دلوقتي · " + change +
        " · السجل " + arNum(points.length) + " نقطة.</p>";
    }
    html += "</div>";
    return html;
  }

  function inject() {
    var host = detailBody();
    if (!host) return;
    var id = currentId();
    if (!id) return;
    var old = host.querySelector(".ph-block");
    if (old) {
      if (old.getAttribute("data-ph-for") === id) return;
      old.parentNode.removeChild(old);
    }
    var html = build(id);
    if (!html) return;
    var wrap = document.createElement("div");
    wrap.innerHTML = html;
    var block = wrap.firstChild;
    var store = host.querySelector(".qsp-block");
    if (store && store.parentNode) store.parentNode.insertBefore(block, store.nextSibling);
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
