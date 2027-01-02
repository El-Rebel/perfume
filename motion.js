/*!
 * الحركة — قوس الهيرو، الهيدر الشفاف، وظهور الأقسام.
 * خفيف: مفيش مستمع سكرول تقيل (rAF واحد)، ومفيش أنيميشن على أي حاجة غير transform/opacity.
 * لو المتصفح طالب تقليل الحركة، بنسيب كل حاجة ساكنة زي ما هي.
 */
(function () {
  "use strict";

  var reduce = false;
  try {
    reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (e) {}

  /* ---------- قوس الهيرو ---------- */
  var ARC_COUNT = 7;
  var arcSection = null;

  function arcLayout(sec) {
    var inner = sec.querySelector(".hero-arc-inner");
    var items = inner.children;
    if (!items.length) return;
    var w = sec.clientWidth || 360;
    var narrow = window.innerWidth < 700;
    var iw = Math.round(narrow ? Math.max(44, Math.min(60, w / 6.6)) : Math.max(72, Math.min(96, w / 6.2)));
    var ih = Math.round(iw * 4 / 3);
    var rise = narrow ? 46 : 62;
    var spread = w / 2 - iw / 2 - 6;
    for (var i = 0; i < items.length; i++) {
      var t = items.length > 1 ? (i / (items.length - 1)) * 2 - 1 : 0;
      var x = Math.round(t * spread * 0.94);
      var up = Math.round((1 - t * t) * rise);
      var it = items[i];
      it.style.width = iw + "px";
      it.style.height = ih + "px";
      it.style.left = "calc(50% + " + x + "px - " + Math.round(iw / 2) + "px)";
      it.style.bottom = (up + 8) + "px";
      it.setAttribute("data-rot", String(Math.round(t * 12)));
      it.style.transform = "rotate(" + Math.round(t * 12) + "deg)";
      it._cx = x;
      it._cy = -(up + 8) - ih / 2;
    }
    sec.style.height = (ih + rise + 16) + "px";
  }

  function buildArc() {
    var hero = document.querySelector(".catalog-container .hero");
    if (!hero || document.getElementById("heroArc")) return;
    var all = window.PERFUMES || [];
    if (!all.length) return;

    /* بنختار عطور من براندات مختلفة، عشان القوس يبان متنوع */
    var picks = [];
    var seenBrand = {};
    for (var i = 0; i < all.length && picks.length < ARC_COUNT; i++) {
      var p = all[(i * 37) % all.length];
      if (!p || !p.image) continue;
      var b = p.brandEn || p.brand || "";
      if (seenBrand[b]) continue;
      seenBrand[b] = 1;
      picks.push(p);
    }
    if (!picks.length) return;

    var sec = document.createElement("div");
    sec.id = "heroArc";
    sec.className = "hero-arc";
    sec.setAttribute("aria-hidden", "true");
    var inner = document.createElement("div");
    inner.className = "hero-arc-inner";
    picks.forEach(function (p) {
      var item = document.createElement("div");
      item.className = "hero-arc-item";
      var img = document.createElement("img");
      img.src = p.image;
      img.alt = "";
      img.decoding = "async";
      img.loading = "lazy";
      item.appendChild(img);
      inner.appendChild(item);
    });
    sec.appendChild(inner);
    hero.insertBefore(sec, hero.firstChild);
    arcLayout(sec);
    arcSection = sec;

    var rt = null;
    window.addEventListener("resize", function () {
      clearTimeout(rt);
      rt = setTimeout(function () { arcLayout(sec); }, 180);
    });
  }

  /* ---------- الهيدر ---------- */
  var lastState = null;
  var ticking = false;

  function onScroll() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () {
      ticking = false;
      var scrolled = (window.pageYOffset || document.documentElement.scrollTop || 0) > 8;
      if (scrolled === lastState) return;
      lastState = scrolled;
      document.body.classList.toggle("is-scrolled", scrolled);
    });
  }

  /* ---------- تفاعل الماوس: القوس والكروت بتتحرك مع المؤشر ---------- */
  var hoverCapable = false;
  try {
    hoverCapable = !!(window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches);
  } catch (e) {}

  var arcHover = null;
  var cardHover = null;
  var rafId = 0;

  function kick() {
    if (!rafId) rafId = requestAnimationFrame(tickPointer);
  }

  function initArcHover(sec) {
    var els = sec.querySelectorAll(".hero-arc-item");
    var items = [];
    for (var i = 0; i < els.length; i++) {
      var t = els.length > 1 ? (i / (els.length - 1)) * 2 - 1 : 0;
      items.push({
        el: els[i],
        rot: parseFloat(els[i].getAttribute("data-rot") || "0"),
        depth: 1 - Math.abs(t) * 0.35,
        x: 0, y: 0, r: 0, vx: 0, vy: 0, vr: 0
      });
    }
    arcHover = { items: items, sec: sec, px: 0, py: 0, inside: false };
    var hero = sec.parentNode;
    if (!hero) return;
    hero.addEventListener("pointermove", function (e) {
      if (!arcHover) return;
      arcHover.px = e.clientX;
      arcHover.py = e.clientY;
      arcHover.inside = true;
      kick();
    }, { passive: true });
    hero.addEventListener("pointerleave", function () {
      if (!arcHover) return;
      arcHover.inside = false;
      kick();
    }, { passive: true });
  }

  function finishCard() {
    if (!cardHover) return;
    var el = cardHover.el;
    if (el) {
      el.classList.remove("is-tilting");
      el.style.removeProperty("--card-x");
      el.style.removeProperty("--card-y");
      el.style.removeProperty("--card-rx");
      el.style.removeProperty("--card-ry");
      el.style.removeProperty("--mx");
      el.style.removeProperty("--my");
    }
    cardHover = null;
  }

  function resetCard() {
    if (!cardHover) return;
    cardHover.tx = 0;
    cardHover.ty = 0;
    cardHover.trx = 0;
    cardHover.try_ = 0;
    cardHover.leaving = true;
    kick();
  }

  function initCardHover() {
    var root = document.getElementById("catalogRoot");
    if (!root) return;
    root.addEventListener("pointerover", function (e) {
      var t = e.target;
      var card = t && t.closest ? t.closest(".perfume-card") : null;
      if (!card) return;
      if (cardHover && cardHover.el === card) return;
      if (cardHover) finishCard();
      cardHover = {
        el: card, rect: card.getBoundingClientRect(),
        x: 0, y: 0, rx: 0, ry: 0, vx: 0, vy: 0, vrx: 0, vry: 0,
        tx: 0, ty: 0, trx: 0, try_: 0, mx: 50, my: 50, leaving: false
      };
      card.classList.add("is-tilting");
      kick();
    }, { passive: true });
    root.addEventListener("pointermove", function (e) {
      if (!cardHover) return;
      var r = cardHover.rect;
      if (!r.width || !r.height) return;
      var px = (e.clientX - r.left) / r.width;
      var py = (e.clientY - r.top) / r.height;
      if (px < -0.08 || px > 1.08 || py < -0.08 || py > 1.08) { resetCard(); return; }
      px = Math.max(0, Math.min(1, px));
      py = Math.max(0, Math.min(1, py));
      cardHover.tx = (px - 0.5) * 10;
      cardHover.ty = (py - 0.5) * 7;
      cardHover.trx = (0.5 - py) * 8;
      cardHover.try_ = (px - 0.5) * 8;
      cardHover.mx = px * 100;
      cardHover.my = py * 100;
      cardHover.leaving = false;
      kick();
    }, { passive: true });
    root.addEventListener("pointerout", function (e) {
      if (cardHover && !cardHover.el.contains(e.relatedTarget)) resetCard();
    }, { passive: true });
  }

  function tickPointer() {
    rafId = 0;
    var busy = false;
    if (arcHover) {
      var its = arcHover.items;
      var box = arcHover.sec.getBoundingClientRect();
      var radius = box.width < 700 ? 132 : 168;
      for (var i = 0; i < its.length; i++) {
        var it = its[i];
        var tx = 0, ty = 0, tr = 0;
        if (arcHover.inside && box.width) {
          var cx = box.left + box.width / 2 + (it.el._cx || 0);
          var cy = box.top + box.height + (it.el._cy || 0);
          var dx = arcHover.px - cx;
          var dy = arcHover.py - cy;
          var dist = Math.sqrt(dx * dx + dy * dy);
          var f = 0;
          if (dist < radius) {
            f = 1 - dist / radius;
            f = f * f * (3 - 2 * f);
          }
          /* كل القوس بيتفاعل مع المؤشر، مش اللي جنبه بس:
             اللي بعيد بياخد حركة أهدى بدل ما يفضل ساكن خالص */
          var span = Math.max(1, box.width * 0.62);
          var t = Math.min(1, Math.abs(dx) / span);
          var far = Math.pow(1 - t, 1.6) * 0.42;
          if (far > f) f = far;
          if (f > 0) {
            f *= it.depth;
            ty = -9 * f;
            tx = (dx / radius) * 6 * f;
            tr = (dx / radius) * 5 * f;
          }
        }
        it.vx = it.vx * 0.72 + (tx - it.x) * 0.2;
        it.x += it.vx;
        it.vy = it.vy * 0.72 + (ty - it.y) * 0.2;
        it.y += it.vy;
        it.vr = it.vr * 0.72 + (tr - it.r) * 0.2;
        it.r += it.vr;
        if (Math.abs(it.x - tx) > 0.04 || Math.abs(it.y - ty) > 0.04 || Math.abs(it.r - tr) > 0.04) busy = true;
        it.el.style.transform =
          "translate3d(" + it.x.toFixed(2) + "px," + it.y.toFixed(2) + "px,0) rotate(" +
          (it.rot + it.r).toFixed(2) + "deg)";
      }
    }
    if (cardHover) {
      var c = cardHover;
      if (!c.el.isConnected) { cardHover = null; return; }
      c.vx = c.vx * 0.72 + (c.tx - c.x) * 0.2;
      c.x += c.vx;
      c.vy = c.vy * 0.72 + (c.ty - c.y) * 0.2;
      c.y += c.vy;
      c.vrx = c.vrx * 0.72 + (c.trx - c.rx) * 0.2;
      c.rx += c.vrx;
      c.vry = c.vry * 0.72 + (c.try_ - c.ry) * 0.2;
      c.ry += c.vry;
      c.el.style.setProperty("--card-x", c.x.toFixed(2) + "px");
      c.el.style.setProperty("--card-y", c.y.toFixed(2) + "px");
      c.el.style.setProperty("--card-rx", c.rx.toFixed(2) + "deg");
      c.el.style.setProperty("--card-ry", c.ry.toFixed(2) + "deg");
      c.el.style.setProperty("--mx", c.mx.toFixed(1) + "%");
      c.el.style.setProperty("--my", c.my.toFixed(1) + "%");
      var settled =
        Math.abs(c.tx - c.x) < 0.06 && Math.abs(c.ty - c.y) < 0.06 &&
        Math.abs(c.trx - c.rx) < 0.03 && Math.abs(c.try_ - c.ry) < 0.03;
      if (!settled) busy = true;
      else if (c.leaving) finishCard();
    }
    if (busy) kick();
  }

  /* ---------- كشف الكروت واحد ورا التاني ---------- */
  var cardIO = null;

  function observeCards() {
    if (!("IntersectionObserver" in window)) return;
    if (!cardIO) {
      cardIO = new IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          var en = entries[i];
          if (!en.isIntersecting) continue;
          var el = en.target;
          cardIO.unobserve(el);
          if (el.classList.contains("card-in")) continue;
          el.classList.add("card-in");
          (function (node) {
            setTimeout(function () {
              node.classList.remove("card-in");
            }, 700);
          })(el);
        }
      }, { rootMargin: "0px 0px 260px 0px", threshold: 0 });
    }
    var cards = document.querySelectorAll(".catalog-root .perfume-card:not(.card-in)");
    for (var k = 0; k < cards.length; k++) {
      cards[k].style.setProperty("--i", String(k % 4));
      cardIO.observe(cards[k]);
    }
  }

  /* ---------- نافذة التفاصيل: ميل القزازة + النوتات ورا بعض ---------- */
  var detailBound = false;

  function bindDetailTilt() {
    var dlg = document.getElementById("detailDialog");
    if (!dlg || detailBound) return;
    detailBound = true;
    dlg.addEventListener("pointermove", function (e) {
      var photo = dlg.querySelector(".detail-photo");
      if (!photo) return;
      var r = photo.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var px = (e.clientX - r.left) / r.width;
      var py = (e.clientY - r.top) / r.height;
      if (px < -0.35 || px > 1.35 || py < -0.35 || py > 1.35) {
        photo.style.setProperty("--ph-rx", "0deg");
        photo.style.setProperty("--ph-ry", "0deg");
        return;
      }
      px = Math.max(0, Math.min(1, px));
      py = Math.max(0, Math.min(1, py));
      photo.style.setProperty("--ph-ry", ((px - 0.5) * 16).toFixed(2) + "deg");
      photo.style.setProperty("--ph-rx", ((0.5 - py) * 12).toFixed(2) + "deg");
    }, { passive: true });
    dlg.addEventListener("pointerleave", function () {
      var photo = dlg.querySelector(".detail-photo");
      if (!photo) return;
      photo.style.setProperty("--ph-rx", "0deg");
      photo.style.setProperty("--ph-ry", "0deg");
    }, { passive: true });
  }

  function cascadeNotes(root) {
    if (!root) return;
    var rows = root.querySelectorAll(".pyramid-box .pyramid-row");
    var d = 60;
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var tags = row.querySelectorAll(".tag-btn");
      row.classList.add("note-row-in");
      row.style.animationDelay = d + "ms";
      for (var k = 0; k < tags.length; k++) {
        tags[k].classList.add("note-in");
        tags[k].style.animationDelay = (d + 40 + k * 45) + "ms";
      }
      d += 40 + tags.length * 45 + 110;
      if (d > 1100) d = 1100;
    }
    var fills = root.querySelectorAll(".meter-fill");
    for (var m = 0; m < fills.length; m++) {
      fills[m].classList.add("meter-anim");
      fills[m].style.animationDelay = (200 + m * 90) + "ms";
    }
  }

  function cascadeRows(root) {
    if (!root) return;
    var rows = root.querySelectorAll(".compare-table tbody tr");
    for (var i = 0; i < rows.length; i++) {
      rows[i].classList.add("row-in");
      rows[i].style.animationDelay = 40 + i * 40 + "ms";
    }
    var fills = root.querySelectorAll(".meter-fill");
    for (var m = 0; m < fills.length; m++) {
      fills[m].classList.add("meter-anim");
      fills[m].style.animationDelay = 180 + m * 60 + "ms";
    }
  }

  function watchDialogs() {
    if (!("MutationObserver" in window)) return;
    var dc = document.getElementById("detailContent");
    var cc = document.getElementById("compareContent");
    if (dc) {
      new MutationObserver(function () { cascadeNotes(dc); }).observe(dc, { childList: true });
    }
    if (cc) {
      new MutationObserver(function () { cascadeRows(cc); }).observe(cc, { childList: true });
    }
  }

  /* ---------- مقدمة أول تحميل، مرة واحدة في الجلسة ---------- */
  function runIntro() {
    if (reduce) return;
    try {
      if (sessionStorage.getItem("qarouraIntro") === "1") return;
      sessionStorage.setItem("qarouraIntro", "1");
    } catch (e) {}
    document.body.classList.add("intro-run");
    setTimeout(function () {
      document.body.classList.remove("intro-run");
    }, 1700);
  }

  /* ---------- عطر عشوائي ---------- */
  function openPerfume(id) {
    var sel = '.catalog-root .perfume-card[data-id="' + String(id).replace(/"/g, "") + '"]';
    var card = document.querySelector(sel);
    if (!card) {
      var reset = document.getElementById("resetAllBtn");
      if (reset) reset.click();
      card = document.querySelector(sel);
    }
    if (card) card.click();
  }

  function initRandom() {
    var btn = document.getElementById("randomPerfumeBtn");
    if (!btn) return;
    btn.addEventListener("click", function () {
      var all = window.PERFUMES || [];
      if (!all.length) return;
      var pick = all[Math.floor(Math.random() * all.length)];
      if (reduce) { openPerfume(pick.id); return; }
      var stage = document.createElement("div");
      stage.className = "flip-stage";
      stage.setAttribute("aria-hidden", "true");
      var card = document.createElement("div");
      card.className = "flip-card";
      var img = document.createElement("img");
      img.alt = "";
      card.appendChild(img);
      stage.appendChild(card);
      document.body.appendChild(stage);
      var i = 0;
      var timer = setInterval(function () {
        var r = all[Math.floor(Math.random() * all.length)];
        img.src = r.image || "";
        card.classList.remove("flipping");
        void card.offsetWidth;
        card.classList.add("flipping");
        i++;
        if (i >= 6) {
          clearInterval(timer);
          img.src = pick.image || "";
          setTimeout(function () {
            if (stage.parentNode) stage.parentNode.removeChild(stage);
            openPerfume(pick.id);
          }, 240);
        }
      }, 90);
    });
  }

  /* ---------- ظهور الأقسام مرة واحدة ---------- */
  var io = null;

  /* ---------- هالة الماوس: عنصر واحد بيتحرك بـ transform ورا المحتوى ---------- */
  function initCursorHalo() {
    if (!window.matchMedia) return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var halo = document.createElement("div");
    halo.id = "cursorHalo";
    halo.setAttribute("aria-hidden", "true");
    document.body.appendChild(halo);
    document.body.classList.add("has-halo");
    var x = -999, y = -999, tx = -999, ty = -999, raf = 0, seen = false;
    function tick() {
      x += (tx - x) * 0.14;
      y += (ty - y) * 0.14;
      halo.style.transform = "translate3d(" + x.toFixed(1) + "px," + y.toFixed(1) + "px,0)";
      raf = Math.abs(tx - x) > 0.4 || Math.abs(ty - y) > 0.4 ? requestAnimationFrame(tick) : 0;
    }
    document.addEventListener(
      "pointermove",
      function (e) {
        if (e.pointerType && e.pointerType !== "mouse") return;
        tx = e.clientX;
        ty = e.clientY;
        if (!seen) {
          seen = true;
          x = tx;
          y = ty;
        }
        if (!raf) raf = requestAnimationFrame(tick);
      },
      { passive: true }
    );
  }

  /* ---------- نطة بين الصفحات: تلاشي بسيط بدل القطع ---------- */
  function initPageFade() {
    if (!window.matchMedia || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    document.documentElement.classList.add("page-enter");
    document.addEventListener("click", function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!a) return;
      if (a.target && a.target !== "_self") return;
      if (a.hasAttribute("download")) return;
      var href = a.getAttribute("href") || "";
      if (!href || href.charAt(0) === "#") return;
      var url;
      try {
        url = new URL(a.href, location.href);
      } catch (err) {
        return;
      }
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.hash) return;
      e.preventDefault();
      document.body.classList.add("is-leaving");
      setTimeout(function () {
        location.href = a.href;
      }, 150);
    });
  }

  function observeSections() {
    if (reduce) return;
    if (!("IntersectionObserver" in window)) return;
    if (!io) {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          en.target.classList.add("is-in");
          io.unobserve(en.target);
        });
      }, { rootMargin: "0px 0px -6% 0px", threshold: 0.2 });
    }
    var heads = document.querySelectorAll(".catalog-root .section-header:not(.reveal)");
    heads.forEach(function (s) {
      s.classList.add("reveal");
      io.observe(s);
    });
  }

  function revealInView() {
    var heads = document.querySelectorAll(".section-header.reveal:not(.is-in)");
    for (var i = 0; i < heads.length; i++) {
      if (heads[i].getBoundingClientRect().top < window.innerHeight * 0.94) {
        heads[i].classList.add("is-in");
      }
    }
  }

  function start() {
    buildArc();
    runIntro();
    if (hoverCapable && !reduce) {
      if (arcSection) initArcHover(arcSection);
      initCardHover();
      bindDetailTilt();
    }
    watchDialogs();
    initRandom();
    if (!reduce) observeCards();
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scroll", revealInView, { passive: true });
    revealInView();

    initCursorHalo();
    initPageFade();

    observeSections();
    var root = document.getElementById("catalogRoot");
    if (root && "MutationObserver" in window) {
      var t = null;
      new MutationObserver(function () {
        clearTimeout(t);
        t = setTimeout(function () {
          observeSections();
          if (!reduce) observeCards();
        }, 200);
      }).observe(root, { childList: true });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
