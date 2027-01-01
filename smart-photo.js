/*!
 * قارورة Qaroura — بدائل أرخص (بيسأل عنها شات باجيرا).
 *
 * زر «افحص صورة» وكل اللي كان بيفتحه اتشال من الواجهة خلاص:
 * مفيش قراية تاج سعر، ولا سطر جاهز، ولا أي لينك بره الموقع.
 * اللي فاضل هنا دالة واحدة بترجع بدائل أرخص بنوتات مشتركة أو نفس العيلة،
 * وبتتنادى من bagira.js في إجابة «فيه أرخص؟».
 */
(function () {
  "use strict";

  function notesOf(p) {
    var out = (p.notes || []).slice();
    var py = p.pyramid || {};
    ["top", "heart", "base"].forEach(function (k) {
      (py[k] || []).forEach(function (n) {
        if (out.indexOf(n) === -1) out.push(n);
      });
    });
    return out;
  }

  function cheaperAlternatives(p, limit) {
    var all = window.PERFUMES || [];
    var mine = notesOf(p);
    var myPrice = p.price || 0;
    var out = [];
    all.forEach(function (q) {
      if (!q || q.id === p.id) return;
      if (!q.price || !myPrice || q.price >= myPrice) return;
      var shared = 0;
      var qn = notesOf(q);
      qn.forEach(function (n) {
        if (mine.indexOf(n) !== -1) shared++;
      });
      var sameFamily = q.family && p.family && q.family === p.family ? 2 : 0;
      var sameCat = q.category === p.category ? 0.5 : 0;
      var score = shared + sameFamily + sameCat;
      if (score <= 0) return;
      out.push({ p: q, score: score, shared: shared });
    });
    out.sort(function (a, b) {
      return b.score - a.score || a.p.price - b.p.price;
    });
    return out.slice(0, limit || 3);
  }

  window.QAROURA_SCAN = {
    cheaperAlternatives: cheaperAlternatives
  };
})();
