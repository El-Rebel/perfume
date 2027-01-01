/*!
 * ذكاء الكتالوج — الشبيه، عطر اليوم، جدول المقارنة الموسّع، وهدف السعر
 * كل الحسابات هنا مبنية على بيانات الكتالوج نفسه (النوتات، العائلة، روابط الميرور)
 * مفيش أي معلومة مخترعة: لو مفيش بديل قريب بنقولها صريحة.
 */
(function () {
  "use strict";

  var CMP_KEY = "perfume_catalog_compare_v1";
  var MAX_CMP = 4;
  var MIRROR_RE = /^ميرور لـ\s*/;

  /* ------------------------------------------------------------------ *
   * أدوات
   * ------------------------------------------------------------------ */
  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmt(n) {
    return Number(n || 0).toLocaleString("en-US");
  }

  function list() {
    return window.PERFUMES || [];
  }

  function byId(id) {
    var all = list();
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  }

  function acct() {
    return window.PerfumeAccount || null;
  }

  function signedIn() {
    var a = acct();
    return !!(a && a.ready());
  }

  function toast(msg) {
    var t = document.getElementById("psToast");
    if (!t) {
      t = document.createElement("div");
      t.id = "psToast";
      t.className = "toast";
      t.style.top = "200px";
      t.setAttribute("role", "status");
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(t._timer);
    t._timer = setTimeout(function () {
      t.hidden = true;
    }, 3200);
  }

  /* ------------------------------------------------------------------ *
   * فهرسة النوتات والأسماء
   * ------------------------------------------------------------------ */
  var idx = null;

  function tokens(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[’`´]/g, "'")
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter(function (x) {
        return x.length > 1;
      });
  }

  function notesOf(p) {
    var s = new Set(p.notes || []);
    var py = p.pyramid || {};
    ["top", "heart", "base"].forEach(function (k) {
      (py[k] || []).forEach(function (n) {
        s.add(n);
      });
    });
    return s;
  }

  function buildIndex() {
    idx = list().map(function (p) {
      return {
        p: p,
        t: new Set(tokens(p.name).concat(tokens(p.brandEn || ""))),
        n: notesOf(p)
      };
    });
  }

  function jac(a, b) {
    if (!a.size || !b.size) return 0;
    var inter = 0;
    a.forEach(function (x) {
      if (b.has(x)) inter++;
    });
    return inter / (a.size + b.size - inter);
  }

  function sharedNotes(a, b) {
    var out = [];
    a.forEach(function (x) {
      if (b.has(x)) out.push(x);
    });
    return out;
  }

  function entryOf(id) {
    if (!idx) buildIndex();
    for (var i = 0; i < idx.length; i++) if (idx[i].p.id === id) return idx[i];
    return null;
  }

  /* أصل الميرور: بنطابق اسم الأصل مع أسماء الكتالوج */
  function findOriginal(name, excludeId) {
    var want = tokens(name);
    if (!want.length) return null;
    var best = null;
    var bestScore = 0;
    for (var i = 0; i < idx.length; i++) {
      var e = idx[i];
      if (e.p.id === excludeId) continue;
      var hit = 0;
      for (var k = 0; k < want.length; k++) if (e.t.has(want[k])) hit++;
      var score = hit / want.length;
      if (score > bestScore) {
        bestScore = score;
        best = e.p;
      }
    }
    return bestScore >= 0.7 ? best : null;
  }

  function mirrorTargetName(p) {
    var fl = p.familyLine || "";
    return MIRROR_RE.test(fl) ? fl.replace(MIRROR_RE, "").trim() : "";
  }

  /* ------------------------------------------------------------------ *
   * الشبيه
   * ------------------------------------------------------------------ */
  function similarFor(p) {
    if (!idx) buildIndex();
    var me = entryOf(p.id);
    var mirrors = [];
    var seen = {};
    seen[p.id] = 1;

    function addMirror(other, tag, note) {
      if (!other || seen[other.id]) return;
      seen[other.id] = 1;
      mirrors.push({ p: other, tag: tag, note: note || "" });
    }

    var target = mirrorTargetName(p);
    var original = null;

    if (target) {
      original = findOriginal(target, p.id);
      if (original) addMirror(original, "النسخة الأصلية", "الأصل اللي بيتقال عليه");
      for (var i = 0; i < list().length; i++) {
        var other = list()[i];
        if (other.id === p.id) continue;
        var ot = mirrorTargetName(other);
        if (!ot) continue;
        var matches = original ? findOriginal(ot, other.id) === original : tokens(ot).join(" ") === tokens(target).join(" ");
        if (matches) addMirror(other, "ميرور", "نسخة تانية من نفس الأصل");
      }
    } else {
      for (var j = 0; j < idx.length; j++) {
        var cand = idx[j];
        if (cand.p.id === p.id) continue;
        var ct = mirrorTargetName(cand.p);
        if (!ct) continue;
        var o = findOriginal(ct, cand.p.id);
        if (o && o.id === p.id) addMirror(cand.p, "ميرور", "نسخة أرخص من العطر ده");
      }
    }

    /* «قريب في النوتات»: الترتيب من النوتات المشتركة نفسها.
       لو النوتات المشتركة قليلة، بنوسّع الشرط شوية بدل ما نرجّع فاضي. */
    var sims = [];
    for (var k = 0; k < idx.length; k++) {
      var e = idx[k];
      if (e.p.id === p.id || seen[e.p.id]) continue;
      if (e.p.category !== p.category) continue;
      var shared = sharedNotes(me.n, e.n);
      if (!shared.length) continue;
      var j2 = jac(me.n, e.n);
      var sameFamily = e.p.family === p.family;
      var score = j2 + (sameFamily ? 0.25 : 0) + shared.length * 0.04;
      if (p.price && e.p.price && e.p.price < p.price) score += 0.03;
      sims.push({ p: e.p, score: score, shared: shared, sameFamily: sameFamily });
    }
    sims.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return b.shared.length - a.shared.length;
    });

    var similar = sims.filter(function (x) { return x.shared.length >= 2; }).slice(0, 5);
    if (similar.length < 3) {
      var more = sims.filter(function (x) {
        return x.shared.length === 1 && similar.indexOf(x) === -1;
      });
      similar = similar.concat(more.slice(0, 3 - similar.length));
    }
    if (!similar.length && p.family) {
      for (var m = 0; m < list().length && similar.length < 3; m++) {
        var f = list()[m];
        if (f.family === p.family && f.category === p.category && f.id !== p.id && !seen[f.id]) {
          similar.push({ p: f, score: 0, shared: [], sameFamily: true });
        }
      }
    }

    return {
      mirrors: mirrors.slice(0, 2),
      mirrorCount: mirrors.length,
      similar: similar,
      originalName: target && !original ? target : "",
      hasOriginal: !!original
    };
  }

  function priceNote(base, other) {
    if (!base || !other || !base.price || !other.price) return "";
    var diff = Math.round(((other.price - base.price) / base.price) * 100);
    if (diff === 0) return "نفس السعر";
    if (diff < 0) return "أرخص " + Math.abs(diff) + "%";
    return "";
  }

  /* ------------------------------------------------------------------ *
   * بلوك نافذة العطر
   * ------------------------------------------------------------------ */
  var CSS = [
    ".ps-block{margin-top:18px;padding-top:16px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:14px}",
    ".ps-title{display:flex;align-items:baseline;gap:8px;margin:0}",
    ".ps-title strong{font-size:14px;font-weight:600;color:var(--espresso)}",
    ".ps-title span{font-size:11.5px;color:var(--muted-light)}",
    ".ps-list{display:flex;flex-direction:column;gap:8px}",
    ".ps-item{display:flex;align-items:center;gap:10px;padding:8px;border:1px solid var(--border);border-radius:12px;background:#fff;cursor:pointer;text-align:right;font-family:inherit;width:100%;max-width:100%;box-sizing:border-box;overflow:hidden}",
    ".ps-item:hover{border-color:var(--border-strong);background:var(--surface)}",
    ".ps-item img{width:44px;height:56px;object-fit:cover;border-radius:8px;background:var(--surface);flex-shrink:0}",
    ".ps-item-body{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:2px;text-align:right;overflow:hidden}",
    ".ps-item-name{display:-webkit-box;min-width:0;max-width:100%;margin:0;font-size:13px;color:var(--espresso);font-weight:500;overflow:hidden;-webkit-line-clamp:2;-webkit-box-orient:vertical;white-space:normal;overflow-wrap:anywhere}",
    ".ps-item-meta{display:flex;flex-wrap:wrap;gap:2px 6px;min-width:0;max-width:100%;margin:0;font-size:11.5px;line-height:1.5;color:var(--muted)}",
    ".ps-meta-part{white-space:nowrap;overflow-wrap:anywhere}",
    ".ps-item-shared{display:block;font-size:11px;color:var(--gold-ink);line-height:1.5;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".ps-tag{flex-shrink:0;font-size:10.5px;padding:3px 9px;border-radius:999px;background:var(--gold-bg);color:var(--gold-ink);border:1px solid #efe2c4;white-space:nowrap}",
    ".ps-tag.is-orig{background:var(--sage-bg);color:var(--sage-ink);border-color:#d7e6da}",
    ".ps-empty{margin:0;font-size:12.5px;color:var(--muted);line-height:1.7}",
    ".ps-target{display:flex;flex-direction:column;gap:6px}",
    ".ps-target-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}",
    ".ps-target input{width:120px;height:34px;padding:0 10px;border-radius:10px;border:1px solid var(--border);font-family:inherit;font-size:13px;color:var(--espresso);text-align:center}",
    ".ps-target input:focus{outline:none;border-color:var(--espresso)}",
    ".ps-btn{min-height:44px;height:44px;padding:0 18px;touch-action:manipulation;border-radius:999px;border:1px solid var(--border);background:#fff;color:var(--muted);font-family:inherit;font-size:12.5px;cursor:pointer}",
    ".ps-btn:hover{border-color:var(--border-strong);color:var(--espresso)}",
    ".ps-btn.is-on{background:var(--espresso);border-color:var(--espresso);color:#fff}",
    ".ps-status{margin:0;font-size:12px;line-height:1.6;color:var(--muted)}",
    ".ps-status.is-hit{color:var(--sage-ink)}",
    ".ps-status.is-over{color:#a9482f}",
    ".ps-actions{display:flex;gap:10px;flex-wrap:wrap;align-items:center}",
    ".ps-daily{margin:0 0 30px;padding:18px;border:1px solid var(--border);border-radius:var(--radius-lg);background:linear-gradient(180deg,var(--gold-bg),#fff);cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}",
    ".ps-daily:active{transform:scale(.997)}",
    ".ps-daily-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px}",
    ".ps-daily-head strong{font-size:13px;letter-spacing:.02em;color:var(--gold-ink)}",
    ".ps-daily-head span{font-size:11.5px;color:var(--muted-light)}",
    ".ps-daily-body{display:flex;gap:14px;align-items:center}",
    ".ps-daily-body img{width:82px;height:104px;object-fit:cover;border-radius:12px;background:#fff;flex-shrink:0}",
    ".ps-daily-info{min-width:0;flex:1 1 auto}",
    ".ps-daily-date{margin-inline-start:auto;align-self:flex-start;font-size:11.5px;color:var(--muted-light);white-space:nowrap}",
    ".ps-daily-name{margin:0;font-family:var(--font-serif);font-size:22px;font-weight:700;color:var(--espresso);line-height:1.2}",
    ".ps-daily-brand{margin:4px 0 0;font-size:12.5px;color:var(--muted)}",
    ".ps-daily-line{margin:6px 0 10px;font-size:12.5px;color:var(--muted);line-height:1.7}",
    ".ps-duo{display:grid;grid-template-columns:1fr;gap:18px;margin:0 0 30px;align-items:start}",
    ".ps-duo>.ps-daily,.ps-duo>.wx-card{margin:0;min-width:0}",
    "@media (min-width:980px){.ps-duo{grid-template-columns:1fr 1fr}}",
    ".ps-pill{position:fixed;left:14px;bottom:14px;z-index:45;display:none;align-items:center;gap:8px;height:42px;padding:0 18px;border-radius:999px;border:1px solid var(--espresso);background:var(--espresso);color:#fff;font-family:inherit;font-size:13px;box-shadow:var(--shadow-md);cursor:pointer}",
    ".ps-pill.is-on{display:inline-flex}",
    ".ps-cmp-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch}",
    ".ps-cmp{border-collapse:collapse;width:100%;min-width:520px;font-size:12.5px}",
    ".ps-cmp th,.ps-cmp td{border-bottom:1px solid var(--border);padding:9px 8px;text-align:right;vertical-align:top}",
    ".ps-cmp thead th{vertical-align:top;width:25%}",
    ".ps-cmp thead img{width:56px;height:72px;object-fit:cover;border-radius:8px;display:block;margin:0 0 6px auto;background:var(--surface)}",
    ".ps-cmp-name{font-weight:600;color:var(--espresso);font-size:12.5px;display:block;line-height:1.4}",
    ".ps-cmp-brand{font-size:11px;color:var(--muted-light);display:block;margin-top:2px}",
    ".ps-cmp tbody th{font-weight:400;color:var(--muted-light);width:96px;white-space:nowrap}",
    ".ps-cmp-x{background:none;border:none;padding:0;margin-top:6px;color:#a9482f;font-family:inherit;font-size:11px;text-decoration:underline;cursor:pointer}",
    ".ps-cmp-actions{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:16px}",
    "@media (max-width:520px){.ps-daily-body{flex-direction:row}.ps-daily-name{font-size:19px}}"
  ].join("\n");

  function injectCss() {
    if (document.getElementById("psStyles")) return;
    var st = document.createElement("style");
    st.id = "psStyles";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function lastOpenedId() {
    var id = window.__psLastId;
    if (id) return id;
    var dlg = document.getElementById("detailDialog");
    var title = document.getElementById("detailTitle");
    if (!dlg || !dlg.open || !title) return null;
    var t = title.textContent.trim();
    var all = list();
    for (var i = 0; i < all.length; i++) if (all[i].name.trim() === t) return all[i].id;
    return null;
  }

  document.addEventListener(
    "click",
    function (e) {
      var card = e.target && e.target.closest ? e.target.closest(".perfume-card") : null;
      if (card && card.dataset && card.dataset.id) window.__psLastId = card.dataset.id;
    },
    true
  );

  function buildBlock(id) {
    var p = byId(id);
    if (!p) return "";
    var sim = similarFor(p);
    var html = '<div class="ps-block" data-ps-block="1">';

    html += '<div><p class="ps-title"><strong>عطور شبهه</strong><span>بدائل قريبة منه، محسوبة من النوتات</span></p>';
    if (sim.similar.length) {
      html += '<div class="ps-list">';
      sim.similar.forEach(function (it) {
        var o = it.p;
        var meta = [];
        if (o.brand) meta.push(o.brand);
        if (o.price) meta.push(fmt(o.price) + " ج.م");
        var pn = priceNote(p, o);
        if (pn) meta.push(pn);
        var metaHtml = meta.map(function (x) { return '<span class="ps-meta-part">' + esc(x) + "</span>"; }).join("");
        var sharedTxt = it.shared.length
          ? "نوتات مشتركة: " + it.shared.slice(0, 3).join(" · ")
          : (it.sameFamily ? "نفس العائلة: " + (o.family || "") : "");
        html +=
          '<button type="button" class="ps-item" data-ps-open="' + esc(o.id) + '">' +
          '<img src="' + esc(o.image || "") + '" alt="" loading="lazy" />' +
          '<span class="ps-item-body">' +
          '<span class="ps-item-name">' + esc(o.name) + "</span>" +
          '<span class="ps-item-meta">' + metaHtml + "</span>" +
          (sharedTxt ? '<span class="ps-item-shared">' + esc(sharedTxt) + "</span>" : "") +
          "</span>" +
          (it.shared.length ? '<span class="ps-tag">' + esc(it.shared.length) + " نوتة</span>" : "") +
          "</button>";
      });
      html += "</div>";
    } else {
      html += '<p class="ps-empty">مفيش عطر قريب منه في النوتات لحد الآن — مبنخترعش بدائل.' +
        (p.family ? " جرّب تشوف نفس العائلة العطرية: <strong>" + esc(p.family) + "</strong>." : " البراند مش ناشر نوتات العطر ده، فلما تنزل نضيفها هنا.") + "</p>";
    }
    html += "</div>";

    if (sim.mirrors.length) {
      html += '<div><p class="ps-title"><strong>نسخ وبدائل</strong><span>' +
        (sim.mirrorCount > sim.mirrors.length ? "أقرب " + sim.mirrors.length + " من " + sim.mirrorCount : "من بيانات الكتالوج") +
        "</span></p>";
      html += '<div class="ps-list">';
      sim.mirrors.forEach(function (it) {
        var o = it.p;
        var meta = [];
        if (o.brand) meta.push(o.brand);
        if (o.price) meta.push(fmt(o.price) + " ج.م");
        var pn = priceNote(p, o);
        if (pn) meta.push(pn);
        html +=
          '<button type="button" class="ps-item" data-ps-open="' + esc(o.id) + '">' +
          '<img src="' + esc(o.image || "") + '" alt="" loading="lazy" />' +
          '<span class="ps-item-body">' +
          '<span class="ps-item-name">' + esc(o.name) + "</span>" +
          '<span class="ps-item-meta">' + meta.map(function (x) { return '<span class="ps-meta-part">' + esc(x) + "</span>"; }).join("") + "</span>" +
          "</span>" +
          '<span class="ps-tag' + (it.tag === "النسخة الأصلية" ? " is-orig" : "") + '">' + esc(it.tag) + "</span>" +
          "</button>";
      });
      html += "</div></div>";
    }
    if (sim.originalName) {
      html += '<p class="ps-empty">ده ميرور لـ <strong>' + esc(sim.originalName) + "</strong> — الأصل لسه مش موجود في الكتالوج.</p>";
    }

    if (signedIn()) {
      var tg = acct().getTarget(id);
      var status = "";
      var cls = "ps-status";
      if (tg) {
        var diff = (Number(p.price) || 0) - tg.price;
        if (diff <= 0) {
          cls += " is-hit";
          status = "دلوقتي بـ " + fmt(p.price) + " ج.م — عند هدفك أو أقل ✓";
        } else {
          cls += " is-over";
          status = "دلوقتي بـ " + fmt(p.price) + " ج.م — فوق هدفك بـ " + fmt(diff) + " ج.م";
        }
      } else {
        status = "حدد السعر اللي مستعد تدفعه، وهنقارنه بسعر الكتالوج (" + fmt(p.price) + " ج.م).";
      }
      html +=
        '<div class="ps-target"><p class="ps-title"><strong>هدف السعر</strong><span>سعر الكتالوج مش بيتابع لحظياً</span></p>' +
        '<div class="ps-target-row">' +
        '<input type="number" inputmode="numeric" min="1" data-ps-target-input placeholder="مثال: 2000" value="' + (tg ? tg.price : "") + '" aria-label="السعر اللي مستعد تدفعه" />' +
        '<button type="button" class="ps-btn" data-ps-target-save="1">حفظ الهدف</button>' +
        (tg ? '<button type="button" class="ps-btn" data-ps-target-clear="1">مسح</button>' : "") +
        "</div>" +
        '<p class="' + cls + '" data-ps-target-status>' + esc(status) + "</p></div>";
    }

    html +=
      '<div class="ps-actions">' +
      '<button type="button" class="ps-btn' + (inCompare(id) ? " is-on" : "") + '" data-ps-cmp="1">' +
      (inCompare(id) ? "✓ في جدول المقارنة" : "＋ ضيفه لجدول المقارنة") +
      "</button>" +
      "</div>";

    html += "</div>";
    return html;
  }

  function bind(block, id) {
    var a = acct();

    block.querySelectorAll("[data-ps-open]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        document.dispatchEvent(new CustomEvent("perfume-open", { detail: { id: btn.getAttribute("data-ps-open") } }));
      });
    });

    var saveT = block.querySelector("[data-ps-target-save]");
    if (saveT) saveT.addEventListener("click", function () {
      if (!a || !signedIn()) return;
      var input = block.querySelector("[data-ps-target-input]");
      var val = parseInt(input ? input.value : "", 10);
      if (!isFinite(val) || val <= 0) {
        toast("اكتب سعر أكبر من صفر");
        return;
      }
      a.setTarget(id, val);
      if (a.shelfOf(id).indexOf("want") === -1) a.setShelf(id, "want", true);
      toast("اتحفظ هدف السعر، والعطر بقى في قايمة عايزه");
    });

    var clearT = block.querySelector("[data-ps-target-clear]");
    if (clearT) clearT.addEventListener("click", function () {
      if (!a || !signedIn()) return;
      a.setTarget(id, 0);
      toast("اتمسح هدف السعر");
    });

    var cmpBtn = block.querySelector("[data-ps-cmp]");
    if (cmpBtn) cmpBtn.addEventListener("click", function () {
      if (inCompare(id)) {
        removeCompare(id);
        cmpBtn.classList.remove("is-on");
        cmpBtn.textContent = "＋ ضيفه لجدول المقارنة";
      } else if (addCompare(id)) {
        cmpBtn.classList.add("is-on");
        cmpBtn.textContent = "✓ في جدول المقارنة";
        openCompare();
      }
    });
  }

  function detailBody() {
    var dlg = document.getElementById("detailDialog");
    if (!dlg || !dlg.open) return null;
    var content = document.getElementById("detailContent");
    return content ? content.querySelector(".detail-body") : null;
  }

  function inject() {
    var host = detailBody();
    if (!host) return;
    var id = lastOpenedId();
    if (!id) return;
    var old = host.querySelector(".ps-block");
    if (old) {
      if (old.getAttribute("data-ps-for") === id) return;
      old.parentNode.removeChild(old);
    }
    var wrap = document.createElement("div");
    wrap.innerHTML = buildBlock(id);
    var block = wrap.firstChild;
    if (!block) return;
    block.setAttribute("data-ps-for", id);
    host.appendChild(block);
    bind(block, id);
  }

  /* ------------------------------------------------------------------ *
   * عطر اليوم
   * ------------------------------------------------------------------ */
  /* عطر اليوم بيتغير مرتين في اليوم بس: ٦ الصبح و٦ بالليل (بتوقيت الزائر) */
  var DAILY_MORNING_HOUR = 6;
  var DAILY_EVENING_HOUR = 18;

  function dailySlot(d) {
    var h = d.getHours();
    return (h >= DAILY_MORNING_HOUR && h < DAILY_EVENING_HOUR) ? 0 : 1;
  }

  function dailyPick() {
    var all = list();
    if (!all.length) return null;
    var now = new Date();
    var days = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
    var pool = all.filter(function (p) {
      return p.price > 0 && p.image;
    });
    if (!pool.length) pool = all;
    return pool[(days * 2 + dailySlot(now)) % pool.length];
  }

  function dailyLine(p) {
    var parts = [];
    if (p.family) parts.push(p.family);
    var notes = (p.notes || []).slice(0, 3);
    if (notes.length) parts.push("نوتاته " + notes.join(" و"));
    if ((p.seasons || []).length) parts.push("مناسب لـ " + p.seasons.join(" و"));
    return parts.join(" · ");
  }

  function injectDaily() {
    var hero = document.querySelector(".catalog-container .hero");
    if (!hero || document.getElementById("psDaily")) return;
    var p = dailyPick();
    if (!p) return;
    var sec = document.createElement("section");
    sec.id = "psDaily";
    sec.className = "ps-daily";
    sec.setAttribute("data-slot", String(dailySlot(new Date())));
    sec.innerHTML =
      '<div class="ps-daily-head"><strong>عطر اليوم</strong></div>' +
      '<div class="ps-daily-body">' +
      '<img src="' + esc(p.image) + '" alt="" />' +
      '<div class="ps-daily-info">' +
      '<p class="ps-daily-name">' + esc(p.name) + "</p>" +
      '<p class="ps-daily-brand">' + esc(p.brand) + (p.price ? " · " + fmt(p.price) + " ج.م" : "") + "</p>" +
      '<p class="ps-daily-line">' + esc(dailyLine(p)) + "</p>" +
      '<button type="button" class="ps-btn" data-ps-open="' + esc(p.id) + '">شوف تفاصيله</button>' +
      "</div>" +
      '<span class="ps-daily-date">' +
      new Date().toLocaleDateString("ar-EG", { weekday: "long", day: "numeric", month: "long" }) +
      "</span>" +
      "</div>";
    hero.parentNode.insertBefore(sec, hero.nextSibling);
    watchDuo();
    sec.setAttribute("role", "button");
    sec.setAttribute("tabindex", "0");
    sec.setAttribute("aria-label", "شوف تفاصيل " + p.name);
    function openDaily(ev) {
      /* أي تاتش على الكارت كله يفتح العطر، مش الزرار لوحده */
      if (ev && ev.target && ev.target.closest && ev.target.closest("a")) return;
      document.dispatchEvent(new CustomEvent("perfume-open", { detail: { id: p.id } }));
    }
    sec.addEventListener("click", openDaily);
    sec.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        openDaily(ev);
      }
    });

    /* لو الصفحة فاضلة مفتوحة وعدّى ٦ الصبح أو ٦ بالليل، بنبدّل الكارت لوحده */
    if (!window.__psDailyTimer) {
      window.__psDailyTimer = setInterval(function () {
        var old = document.getElementById("psDaily");
        if (!old) return;
        if (old.getAttribute("data-slot") !== String(dailySlot(new Date()))) {
          old.parentNode.removeChild(old);
          injectDaily();
        }
      }, 300000);
    }
  }

  /* عطر اليوم وجو النهاردة جنب بعض على الشاشات الكبيرة، تحت بعض على الموبايل */
  function layoutDuo() {
    var d = document.getElementById("psDaily");
    var w = document.getElementById("wxCard");
    if (!d || !w) return false;
    var wrap = document.querySelector(".ps-duo");
    if (wrap && wrap.contains(d) && wrap.contains(w)) return true;
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.className = "ps-duo";
      d.parentNode.insertBefore(wrap, d);
    }
    wrap.appendChild(d);
    wrap.appendChild(w);
    return true;
  }

  function watchDuo() {
    if (layoutDuo()) return;
    var n = 0;
    var t = setInterval(function () {
      if (layoutDuo() || ++n > 25) clearInterval(t);
    }, 400);
  }

  /* ------------------------------------------------------------------ *
   * جدول المقارنة الموسّع
   * ------------------------------------------------------------------ */
  function readCompare() {
    try {
      var l = JSON.parse(localStorage.getItem(CMP_KEY) || "[]");
      return Array.isArray(l) ? l.filter(function (x) { return typeof x === "string"; }).slice(0, MAX_CMP) : [];
    } catch (e) {
      return [];
    }
  }

  function writeCompare(l) {
    try {
      localStorage.setItem(CMP_KEY, JSON.stringify(l.slice(0, MAX_CMP)));
    } catch (e) {
      /* ignore */
    }
    renderPill();
  }

  function inCompare(id) {
    return readCompare().indexOf(id) !== -1;
  }

  function addCompare(id) {
    var l = readCompare();
    if (l.indexOf(id) !== -1) return true;
    if (l.length >= MAX_CMP) {
      toast("الجدول بياخد " + MAX_CMP + " عطور كحد أقصى — شيل واحد الأول");
      return false;
    }
    l.push(id);
    writeCompare(l);
    return true;
  }

  function removeCompare(id) {
    writeCompare(
      readCompare().filter(function (x) {
        return x !== id;
      })
    );
  }

  function renderPill() {
    var pill = document.getElementById("psPill");
    var l = readCompare();
    if (!l.length) {
      if (pill) pill.classList.remove("is-on");
      return;
    }
    if (!pill) {
      pill = document.createElement("button");
      pill.id = "psPill";
      pill.type = "button";
      pill.className = "ps-pill";
      pill.addEventListener("click", openCompare);
      document.body.appendChild(pill);
    }
    pill.textContent = "جدول المقارنة (" + l.length + ")";
    pill.classList.add("is-on");
  }

  function cell(p, key) {
    switch (key) {
      case "price":
        return p.price ? fmt(p.price) + " ج.م" : "—";
      case "ppm":
        return p.sizeMl && p.price ? Math.round(p.price / p.sizeMl) + " ج.م/مل" : "—";
      case "conc":
        return esc(p.concentration || "—");
      case "family":
        return esc(p.family || "—");
      case "seasons":
        return esc((p.seasons || []).join(" · ") || "—");
      case "notes":
        return esc((p.notes || []).slice(0, 5).join(" · ") || "—");
      case "longevity":
        return p.longevity == null ? "غير معروف" : p.longevity + "%";
      case "projection":
        return p.projection == null ? "غير معروف" : p.projection + "%";
      case "egypt":
        return p.inEgypt ? "أيوه" : "لأ";
      case "local":
        return p.isEgyptian ? "أيوه" : "لأ";
      default:
        return "";
    }
  }

  var ROWS = [
    ["price", "السعر"],
    ["ppm", "سعر الملي"],
    ["conc", "التركيز"],
    ["family", "العائلة"],
    ["seasons", "الموسم"],
    ["notes", "النوتات"],
    ["longevity", "الثبات (تقديري)"],
    ["projection", "الفوحان (تقديري)"],
    ["egypt", "موجود في مصر"],
    ["local", "براند مصري"]
  ];

  function ensureCompareDialog() {
    var d = document.getElementById("psCmpDialog");
    if (d) return d;
    d = document.createElement("dialog");
    d.id = "psCmpDialog";
    d.className = "modal";
    d.innerHTML = '<div class="modal-card modal-wide" id="psCmpCard"></div>';
    document.body.appendChild(d);
    d.addEventListener("click", function (e) {
      if (e.target === d) d.close();
    });
    return d;
  }

  function openCompare() {
    var ids = readCompare();
    if (!ids.length) {
      toast("ضيف عطر للجدول الأول");
      return;
    }
    var d = ensureCompareDialog();
    var card = document.getElementById("psCmpCard");
    var items = ids.map(byId).filter(Boolean);

    var head = items
      .map(function (p) {
        return (
          '<th scope="col"><img src="' + esc(p.image || "") + '" alt="" />' +
          '<span class="ps-cmp-name">' + esc(p.name) + "</span>" +
          '<span class="ps-cmp-brand">' + esc(p.brand) + "</span>" +
          '<button type="button" class="ps-cmp-x" data-ps-cmp-remove="' + esc(p.id) + '">شيل</button></th>'
        );
      })
      .join("");

    var body = ROWS.map(function (row) {
      return (
        "<tr><th scope=\"row\">" + row[1] + "</th>" +
        items.map(function (p) {
          return "<td>" + cell(p, row[0]) + "</td>";
        }).join("") +
        "</tr>"
      );
    }).join("");

    card.innerHTML =
      '<div class="modal-head"><div>' +
      '<h2 class="modal-title">جدول المقارنة</h2>' +
      '<p class="modal-subtitle">' + items.length + " من " + MAX_CMP + " عطور جنب بعض — ضيف من نافذة أي عطر</p>" +
      "</div>" +
      '<button type="button" class="modal-close" data-ps-cmp-close aria-label="إغلاق">×</button></div>' +
      '<div class="ps-cmp-wrap"><table class="ps-cmp"><thead><tr><th scope="col"></th>' + head + "</tr></thead><tbody>" + body + "</tbody></table></div>" +
      '<div class="ps-cmp-actions"><button type="button" class="text-btn" data-ps-cmp-clear>مسح الجدول</button><button type="button" class="pill pill-cta" data-ps-cmp-close>تم</button></div>';

    card.querySelectorAll("[data-ps-cmp-close]").forEach(function (b) {
      b.addEventListener("click", function () {
        d.close();
      });
    });
    card.querySelectorAll("[data-ps-cmp-remove]").forEach(function (b) {
      b.addEventListener("click", function () {
        removeCompare(b.getAttribute("data-ps-cmp-remove"));
        openCompare();
        var host = detailBody();
        if (host) inject();
      });
    });
    var clear = card.querySelector("[data-ps-cmp-clear]");
    if (clear) clear.addEventListener("click", function () {
      writeCompare([]);
      d.close();
    });

    if (typeof d.showModal === "function") d.showModal();
    else d.setAttribute("open", "");
  }

  /* ------------------------------------------------------------------ *
   * التشغيل
   * ------------------------------------------------------------------ */
  function start() {
    injectCss();
    buildIndex();
    injectDaily();
    renderPill();
    var content = document.getElementById("detailContent");
    if (content) {
      new MutationObserver(function () {
        if (detailBody()) inject();
      }).observe(content, { childList: true, subtree: false });
    }
    var a = acct();
    if (a && a.onChange) {
      a.onChange(function () {
        var host = detailBody();
        if (host) {
          var old = host.querySelector(".ps-block");
          if (old) old.parentNode.removeChild(old);
          inject();
        }
      });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
