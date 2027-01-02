/* شريط التبخّر — بيرسم الساعات على منحنى مبني على بيانات العطر نفسها.
   مفيش مكتبات، ومفيش سكرول، والتحديث بيحصل على ٣ عناصر بس عشان الموبايل. */
(function () {
  "use strict";
  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function run(box) {
    var hours = parseFloat(box.getAttribute("data-hours")) || 8;
    var range = box.querySelector(".evolve-range");
    var now = box.querySelector(".evolve-now");
    var phases = [].slice.call(box.querySelectorAll(".evolve-phase"));
    if (!range) return;
    function strength(kind, t) {
      var x = t / hours;
      if (kind === "top") return clamp(1 - x / 0.25);
      if (kind === "heart") return x < 0.35 ? clamp(x / 0.35) : clamp(1 - (x - 0.35) / 0.65);
      return clamp(x / 0.4) * clamp((1 - x) / 0.12 + 0.35);
    }
    function paint() {
      var t = parseFloat(range.value) || 0;
      for (var i = 0; i < phases.length; i++) {
        var ph = phases[i];
        var s = strength(ph.getAttribute("data-phase"), t);
        ph.style.opacity = (0.2 + s * 0.8).toFixed(3);
        var bar = ph.querySelector(".evolve-bar i");
        if (bar) bar.style.width = Math.round(s * 100) + "%";
      }
      if (now) now.textContent = "الساعة " + (t % 1 === 0 ? t : t.toFixed(1));
    }
    range.addEventListener("input", paint, { passive: true });
    paint();
  }
  function init() { [].slice.call(document.querySelectorAll(".evolve")).forEach(run); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
