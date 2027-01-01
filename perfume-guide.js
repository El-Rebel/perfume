/*!
 * دليل العطر — الموسم والمناسبة، عدد الرشات، وخط التطور من أول رشة للجفاف.
 *
 * كل حاجة هنا محسوبة من بيانات الكتالوج: المواسم المسجّلة، والفوحان والثبات
 * التقديريين، ونوتات المقدمة والقلب والقاعدة. عدد الرشات إرشاد عام بحسب
 * التركيز والعيلة العطرية — مش رقم مخترع لكل عطر.
 */
(function () {
  "use strict";

  var CSS = [
    ".pg-block{border:1px solid var(--border);border-radius:14px;padding:14px;background:var(--surface);display:flex;flex-direction:column;gap:12px;margin-top:14px}",
    ".pg-title{margin:0;font-size:13.5px;font-weight:700;color:var(--espresso)}",
    ".pg-sub{margin:0;font-size:11px;color:var(--muted-light);line-height:1.7}",
    ".pg-row{display:flex;gap:8px;flex-wrap:wrap}",
    ".pg-chip{font-size:11.5px;padding:4px 10px;border-radius:999px;background:#fff;border:1px solid var(--border);color:var(--muted)}",
    ".pg-chip.is-on{background:var(--espresso);border-color:var(--espresso);color:#fff}",
    ".pg-line{display:flex;align-items:baseline;justify-content:space-between;gap:10px;font-size:12.5px;color:var(--espresso)}",
    ".pg-line b{font-weight:700}",
    ".pg-hint{font-size:11px;color:var(--muted-light)}",
    ".pg-track{display:flex;gap:6px;margin-top:2px}",
    ".pg-phase{flex:1;border-radius:10px;border:1px solid var(--border);background:#fff;padding:8px 6px;text-align:center;font-size:11px;color:var(--muted);transition:background var(--transition),color var(--transition),border-color var(--transition)}",
    ".pg-phase.is-on{background:var(--gold-bg);border-color:var(--gold);color:var(--gold-ink);font-weight:700}",
    ".pg-phase small{display:block;font-size:9.5px;color:var(--muted-light);font-weight:400;margin-top:2px}",
    ".pg-notes{display:flex;gap:6px;flex-wrap:wrap;min-height:26px}",
    ".pg-note{font-size:11px;padding:3px 9px;border-radius:999px;background:#fff;border:1px solid var(--border);color:var(--espresso)}",
    ".pg-slider{width:100%;margin:6px 0 0;accent-color:var(--gold);height:28px}",
    ".pg-slider:focus{outline:none}",
    "@media (prefers-reduced-motion: reduce){.pg-phase{transition:none}}"
  ].join("\n");

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function injectCss() {
    if (document.getElementById("pgStyles")) return;
    var st = document.createElement("style");
    st.id = "pgStyles";
    st.textContent = CSS;
    document.head.appendChild(st);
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

  /* المناسبة من الفوحان التقديري — القاعدة مكتوبة للمستخدم عشان مفيش رقم مخفي */
  function occasionOf(p) {
    var pr = p.projection;
    if (pr == null) return { label: "مش معروف", why: "الكتالوج مش مسجّل فوحان للعطر ده." };
    if (pr >= 85) return { label: "سهرة وخروجات", why: "فوحانه التقديري عالي (" + pr + "%)، فبيبان في الأماكن المفتوحة." };
    if (pr >= 70) return { label: "كل يوم وخروجات", why: "فوحان متوسط (" + pr + "%)، مناسب للاستخدام اليومي." };
    return { label: "شغل ومكتب", why: "فوحانه هادي (" + pr + "%)، أقرب للجلد." };
  }

  /* الرشات: إرشاد عام بحسب التركيز والعيلة، مش رقم خاص بكل عطر */
  function spraysOf(p) {
    var conc = String(p.concentration || "").toLowerCase();
    var base;
    if (conc.indexOf("extrait") >= 0 || conc.indexOf("parfum") >= 0) base = [1, 2];
    else if (conc.indexOf("elixir") >= 0) base = [1, 2];
    else if (conc.indexOf("edt") >= 0 || conc.indexOf("cologne") >= 0) base = [3, 5];
    else base = [2, 3];
    var fam = p.family || "";
    var strong = fam.indexOf("عود") >= 0 || fam.indexOf("تبغ") >= 0 || fam.indexOf("عنبر") >= 0;
    var fresh = fam.indexOf("منعش") >= 0 || fam.indexOf("أخضر") >= 0 || fam.indexOf("حمضيات") >= 0;
    if (strong) base = [Math.max(1, base[0] - 1), Math.max(1, base[1] - 1)];
    if (fresh) base = [base[0], base[1] + 1];
    return { min: base[0], max: base[1], conc: p.concentration || "التركيز مش مسجّل", fam: fam || "العيلة مش مسجّلة", strong: strong, fresh: fresh };
  }

  function phasesOf(p) {
    var py = p.pyramid || {};
    var top = py.top || [], heart = py.heart || [], base = py.base || [];
    if (!top.length && !heart.length && !base.length) {
      var flat = (p.notes || []).slice();
      return [
        { name: "الافتتاحية", time: "أول ١٥ دقيقة", notes: flat.slice(0, Math.ceil(flat.length / 3)) },
        { name: "القلب", time: "١٥ دقيقة – ٢ ساعة", notes: flat.slice(Math.ceil(flat.length / 3), Math.ceil(flat.length * 2 / 3)) },
        { name: "القاعدة", time: "بعد كده", notes: flat.slice(Math.ceil(flat.length * 2 / 3)) }
      ];
    }
    return [
      { name: "الافتتاحية", time: "أول ١٥ دقيقة", notes: top },
      { name: "القلب", time: "١٥ دقيقة – ٢ ساعة", notes: heart },
      { name: "القاعدة", time: "بعد كده", notes: base }
    ];
  }

  function build(p) {
    var occ = occasionOf(p);
    var sp = spraysOf(p);
    var phases = phasesOf(p);
    var seasons = p.seasons || [];

    var html = '<div class="pg-block" data-pg-for="' + esc(p.id) + '">';

    /* الموسم والمناسبة */
    html += '<div><p class="pg-title">موسمه ومناسبته</p>';
    html += '<div class="pg-row">' + (seasons.length
      ? seasons.map(function (s) { return '<span class="pg-chip is-on">' + esc(s) + "</span>"; }).join("")
      : '<span class="pg-chip">الموسم مش مسجّل</span>') + "</div>";
    html += '<p class="pg-sub" style="margin-top:8px">المناسبة: <b>' + esc(occ.label) + "</b> — " + esc(occ.why) + "</p></div>";

    /* الرشات */
    var sprayText = sp.min === sp.max
      ? (sp.min === 1 ? "بخة واحدة" : sp.min === 2 ? "بختين" : sp.min + " بخات")
      : sp.min + "–" + sp.max + " بخات";
    html += '<div><div class="pg-line"><span>الرشات المقترحة</span><b>' + sprayText + "</b></div>" +
      '<p class="pg-hint">إرشاد عام بحسب التركيز (' + esc(sp.conc) + ") والعيلة (" + esc(sp.fam) + ")" +
      (sp.strong ? " — العيلة دي قوية فالأقل أحسن" : sp.fresh ? " — العيلة دي منعشة فبتحتاج رشة زيادة" : "") +
      ". مش رقم خاص بالعطر ده.</p></div>";

    /* خط التطور */
    html += '<div><p class="pg-title" style="margin-bottom:4px">من أول رشة للجفاف</p>' +
      '<div class="pg-track" data-pg-track>' +
      phases.map(function (ph, i) {
        return '<button type="button" class="pg-phase' + (i === 0 ? " is-on" : "") + '" data-pg-phase="' + i + '">' +
          esc(ph.name) + "<small>" + esc(ph.time) + "</small></button>";
      }).join("") +
      "</div>" +
      '<input class="pg-slider" type="range" min="0" max="100" step="1" value="6" aria-label="خط تطور العطر من أول رشة للجفاف" data-pg-range />' +
      '<div class="pg-notes" data-pg-notes></div>' +
      '<p class="pg-sub" data-pg-caption></p></div>';

    html += "</div>";
    return html;
  }

  function bind(block, p) {
    var phases = phasesOf(p);
    var range = block.querySelector("[data-pg-range]");
    var notesBox = block.querySelector("[data-pg-notes]");
    var caption = block.querySelector("[data-pg-caption]");
    var buttons = block.querySelectorAll("[data-pg-phase]");
    var current = 0;

    function paint(idx) {
      current = idx;
      buttons.forEach(function (b, i) {
        b.classList.toggle("is-on", i === idx);
        b.setAttribute("aria-pressed", i === idx ? "true" : "false");
      });
      var notes = phases[idx].notes || [];
      notesBox.innerHTML = notes.length
        ? notes.map(function (n) { return '<span class="pg-note">' + esc(n) + "</span>"; }).join("")
        : '<span class="pg-note">النوتات مش مسجّلة للمرحلة دي</span>';
      caption.textContent = phases[idx].name + " · " + phases[idx].time +
        (idx === 0 ? " — أول ما بترش، أخف مرحلة وأسرعها في الطلوع." : idx === 1 ? " — النوتات الوسطى، هنا العطر بيستقر." : " — النوتات الثقيلة، دي اللي بتفضل على الجلد والهدوم.");
      if (range) range.value = idx === 0 ? 6 : idx === 1 ? 50 : 92;
    }

    buttons.forEach(function (b, i) {
      b.addEventListener("click", function () { paint(i); });
    });
    if (range) {
      range.addEventListener("input", function () {
        var v = parseInt(range.value, 10) || 0;
        var idx = v < 33 ? 0 : v < 75 ? 1 : 2;
        if (idx !== current) paint(idx);
      });
    }
    paint(0);
  }

  function inject() {
    var host = detailBody();
    if (!host) return;
    var p = currentPerfume();
    if (!p) return;
    var old = host.querySelector(".pg-block");
    if (old) {
      if (old.getAttribute("data-pg-for") === p.id) return;
      old.parentNode.removeChild(old);
    }
    var wrap = document.createElement("div");
    wrap.innerHTML = build(p);
    var block = wrap.firstChild;
    if (!block) return;
    var anchor = host.querySelector(".qsp-block") || host.querySelector(".buy-block");
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(block, anchor.nextSibling);
    else host.appendChild(block);
    bind(block, p);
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
