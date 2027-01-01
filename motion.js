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

  function arcLayout(sec) {
    var inner = sec.querySelector(".hero-arc-inner");
    var items = inner.children;
    if (!items.length) return;
    var w = sec.clientWidth || 360;
    var narrow = w < 700;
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
      it.style.transform = "rotate(" + Math.round(t * 12) + "deg)";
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

  /* ---------- ظهور الأقسام مرة واحدة ---------- */
  var io = null;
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
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scroll", revealInView, { passive: true });
    revealInView();

    observeSections();
    var root = document.getElementById("catalogRoot");
    if (root && "MutationObserver" in window) {
      var t = null;
      new MutationObserver(function () {
        clearTimeout(t);
        t = setTimeout(observeSections, 200);
      }).observe(root, { childList: true });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
