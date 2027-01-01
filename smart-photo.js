/*!
 * قارورة Qaroura — «افحص صورة»: تاج سعر، عطر مش معروف، أو بديل أرخص.
 *
 * بيستخدم نفس worker الرؤية الموجود (qaroura-vision) ونفس حدود الاستخدام،
 * ولو الوركر مش متاح بيرجع لخطوة يدوية بسيطة بدل ما يقفل في وش المستخدم.
 * مفيش أي كتابة على الكتالوج من المتصفح: بنجهّز سطر جاهز + لينك إيشو،
 * أو بنفتح نموذج الإضافة الموجود أصلاً (للدخول بحساب الأدمن بس).
 */
(function () {
  "use strict";

  var REPO = "El-Rebel/perfume";
  var ISSUE_URL = "https://github.com/" + REPO + "/issues/new";

  function smart() {
    return window.QAROURA_SMART || null;
  }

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

  function injectCss() {
    if (document.getElementById("smartScanCss")) return;
    var s = document.createElement("style");
    s.id = "smartScanCss";
    s.textContent = [
      ".smart-scan-btn{position:absolute;left:50px;top:50%;transform:translateY(-50%);width:34px;height:34px;border-radius:50%;border:1px solid var(--brand-accent);background:var(--brand-accent-soft);color:var(--brand-accent-deep);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0;z-index:2}",
      ".smart-scan-btn:hover{background:var(--brand-accent);color:var(--brand-ink)}",
      ".smart-scan-btn svg{width:18px;height:18px;stroke:currentColor}",
      "#smartScanDialog .modal-card{width:min(460px,calc(100vw - 24px))}",
      ".ss-body{display:flex;flex-direction:column;gap:12px;margin-top:6px}",
      ".ss-drop{border:1.5px dashed var(--border);border-radius:14px;padding:18px 14px;text-align:center;color:var(--muted);font-size:13px}",
      ".ss-drop b{color:var(--espresso)}",
      ".ss-status{font-size:13px;color:var(--muted);min-height:18px}",
      ".ss-read{font-size:13px;color:var(--muted);background:var(--surface);border-radius:10px;padding:8px 10px;line-height:1.6}",
      ".ss-price{font-size:26px;font-weight:700;color:var(--espresso)}",
      ".ss-row{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border)}",
      ".ss-row:last-child{border-bottom:none}",
      ".ss-row img{width:42px;height:52px;object-fit:cover;border-radius:8px;background:var(--surface)}",
      ".ss-row-main{flex:1;min-width:0}",
      ".ss-row-name{font-size:13.5px;color:var(--espresso);font-weight:600}",
      ".ss-row-sub{font-size:12px;color:var(--muted)}",
      ".ss-actions{display:flex;gap:8px;flex-wrap:wrap}",
      ".ss-btn{border:1px solid var(--border);background:var(--surface);border-radius:999px;padding:7px 13px;font:inherit;font-size:12.5px;cursor:pointer;color:var(--espresso)}",
      ".ss-btn.primary{background:var(--gold);border-color:var(--gold);color:#fff}",
      ".ss-btn:hover{opacity:.92}",
      ".ss-line{width:100%;font-family:ui-monospace,Menlo,monospace;font-size:11.5px;direction:ltr;text-align:left;border:1px solid var(--border);border-radius:10px;padding:8px;background:#fff;color:#3b2d26}",
      ".ss-note{font-size:12px;color:var(--muted)}"
    ].join("\n");
    document.head.appendChild(s);
  }

  /* ------------------------------------------------------------------ *
   * بدائل أرخص: نفس العيلة أو نوتات مشتركة + سعر أقل
   * ------------------------------------------------------------------ */
  function notesOf(p) {
    var out = (p.notes || []).slice();
    var py = p.pyramid || {};
    ["top", "heart", "base"].forEach(function (k) {
      (py[k] || []).forEach(function (n) { if (out.indexOf(n) === -1) out.push(n); });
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
      qn.forEach(function (n) { if (mine.indexOf(n) !== -1) shared++; });
      var sameFamily = q.family && p.family && q.family === p.family ? 2 : 0;
      var sameCat = q.category === p.category ? 0.5 : 0;
      var score = shared + sameFamily + sameCat;
      if (score <= 0) return;
      out.push({ p: q, score: score, shared: shared });
    });
    out.sort(function (a, b) { return b.score - a.score || a.p.price - b.p.price; });
    return out.slice(0, limit || 3);
  }

  /* ------------------------------------------------------------------ *
   * النافذة
   * ------------------------------------------------------------------ */
  function dialog() {
    var d = document.getElementById("smartScanDialog");
    if (d) return d;
    d = document.createElement("dialog");
    d.id = "smartScanDialog";
    d.className = "modal";
    d.innerHTML =
      '<div class="modal-card">' +
      '<button type="button" class="modal-close" data-ss-close aria-label="إغلاق">×</button>' +
      '<h2 class="modal-title">افحص صورة</h2>' +
      '<p class="modal-subtitle">صوّر تاج سعر أو قزازة عطر، ونقرا اللي مكتوب ونشوفه في الكتالوج.</p>' +
      '<div class="ss-body">' +
      '<label class="ss-drop" for="ssFile"><b>اختار صورة أو صوّرها دلوقتي</b><br />JPG أو PNG — لحد ١.٤ ميجا</label>' +
      '<input id="ssFile" type="file" accept="image/*" capture="environment" hidden />' +
      '<div class="ss-status" id="ssStatus"></div>' +
      '<div id="ssResult"></div>' +
      "</div>" +
      "</div>";
    document.body.appendChild(d);
    d.addEventListener("click", function (e) {
      if (e.target === d) d.close();
    });
    d.querySelector("[data-ss-close]").addEventListener("click", function () { d.close(); });
    d.querySelector("#ssFile").addEventListener("change", function (e) {
      var f = e.target.files && e.target.files[0];
      if (f) run(f);
    });
    return d;
  }

  function status(msg) {
    var el = document.getElementById("ssStatus");
    if (el) el.textContent = msg || "";
  }

  function result(html) {
    var el = document.getElementById("ssResult");
    if (el) el.innerHTML = html || "";
  }

  function run(file) {
    var d = dialog();
    if (!/^image\//.test(file.type)) {
      status("الملف ده مش صورة.");
      return;
    }
    status("بجهز الصورة…");
    result("");
    var img = new Image();
    var url = URL.createObjectURL(file);
    img.onload = function () {
      URL.revokeObjectURL(url);
      readWithFallback(img);
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      status("الصورة دي مش مدعومة في المتصفح — جرّب JPG.");
    };
    img.src = url;
    if (typeof d.showModal === "function" && !d.open) d.showModal();
  }

  function readWithFallback(img) {
    var V = window.QarouraVision;
    if (!V || !V.available()) {
      manual("مفيش قراية على السيرفر دلوقتي.");
      return;
    }
    V.read({
      img: img,
      source: img,
      usedCrop: false,
      status: function (m) { if (m) status(m); },
      render: function () {},
      finish: function (res) {
        status("");
        show(res && res.raw, (res && res.matches) || []);
      },
      local: function () {
        manual("السيرفر مش متاح أو وصلنا لحد الاستخدام دلوقتي.");
      }
    });
  }

  function manual(why) {
    status(why || "");
    result(
      '<div class="ss-note">' + esc(why || "") + " مش مشكلة — اكتب اسم العطر أو السعر بإيدك وهنجهز نفس الطلب.</div>" +
      '<div class="ss-actions" style="margin-top:10px">' +
      '<button type="button" class="ss-btn" data-ss-manual>اكتب الاسم بنفسي</button>' +
      "</div>"
    );
    var b = document.querySelector("[data-ss-manual]");
    if (b) b.addEventListener("click", function () {
      var input = document.getElementById("searchInput");
      var d = document.getElementById("smartScanDialog");
      if (d) d.close();
      if (input) { input.focus(); }
    });
  }

  /* ------------------------------------------------------------------ *
   * عرض النتيجة
   * ------------------------------------------------------------------ */
  function looksLikePrice(text) {
    var t = String(text || "");
    if (!/\d/.test(t)) return false;
    var letters = (t.match(/[A-Za-z\u0600-\u06FF]/g) || []).length;
    var digits = (t.match(/\d/g) || []).length;
    if (/ج\.?م|جنيه|egp|le\b|price|سعر/i.test(t)) return true;
    return digits >= 3 && digits >= letters;
  }

  function show(text, matches) {
    var raw = String(text || "").trim();
    if (!raw && !matches.length) {
      status("مقدرتش أقرا حاجة من الصورة. جرّب صورة أوضح وأقرب.");
      return;
    }
    if (looksLikePrice(raw)) return showPrice(raw, matches);
    return showBottle(raw, matches);
  }

  function showPrice(raw, matches) {
    var S = smart();
    matches = matches || [];
    var price = S ? S.priceFromText(raw) : { max: null, min: null };
    var value = price.max || price.min;
    var head =
      '<div class="ss-read">قرأت: ' + esc(raw.slice(0, 120)) + "</div>" +
      (value
        ? '<div class="ss-price">' + fmt(value) + " ج.م</div>"
        : '<div class="ss-note">مفيش رقم واضح في الصورة — اكتب السعر اللي شوفته.</div>') +
      '<div style="margin-top:10px"><label class="ss-note" for="ssPriceInput">السعر (جنيه)</label>' +
      '<input id="ssPriceInput" type="number" inputmode="numeric" value="' + (value || "") + '" style="width:100%;height:40px;border-radius:10px;border:1px solid var(--border);padding:0 10px;font:inherit" /></div>' +
      '<div style="margin-top:10px"><label class="ss-note" for="ssWhich">طبّقه على أنهي عطر؟</label>' +
      '<input id="ssWhich" placeholder="اسم العطر…" style="width:100%;height:40px;border-radius:10px;border:1px solid var(--border);padding:0 10px;font:inherit" /></div>' +
      '<div id="ssPick"></div>' +
      '<div id="ssLineBox"></div>';

    result(head);

    var pick = document.getElementById("ssPick");
    function renderPick(list) {
      if (!list.length) { pick.innerHTML = ""; return; }
      pick.innerHTML = list
        .slice(0, 4)
        .map(function (h, i) {
          return (
            '<button type="button" class="ss-row" data-ss-pick="' + i + '" style="width:100%;background:none;border:none;border-bottom:1px solid var(--border);text-align:right;cursor:pointer">' +
            '<img src="' + esc(h.p.image) + '" alt="" />' +
            '<span class="ss-row-main"><span class="ss-row-name">' + esc(h.p.name) + "</span>" +
            '<span class="ss-row-sub">' + esc(h.p.brand) + (h.p.price ? " · " + fmt(h.p.price) + " ج.م" : "") + "</span></span>" +
            "</button>"
          );
        })
        .join("");
      pick.querySelectorAll("[data-ss-pick]").forEach(function (b) {
        b.addEventListener("click", function () {
          chosen = list[Number(b.dataset.ssPick)].p;
          document.getElementById("ssWhich").value = chosen.name;
          buildLine();
        });
      });
    }

    var chosen = matches.length ? matches[0].p : null;
    if (!chosen && S) {
      var guess = S.bestFromText ? S.bestFromText(raw, 3) : S.matchPerfumes(raw, 1);
      if (guess.length && guess[0].score >= 0.62) {
        chosen = guess[0].p;
        matches = guess;
      }
    }
    if (chosen) document.getElementById("ssWhich").value = chosen.name;
    renderPick(matches.slice(0, 4).map(function (m) { return { p: m.p }; }));

    var which = document.getElementById("ssWhich");
    which.addEventListener("input", function () {
      var S2 = smart();
      if (!S2) return;
      var hits = S2.matchPerfumes(which.value, 4);
      chosen = hits.length ? hits[0].p : null;
      renderPick(hits);
      buildLine();
    });

    function buildLine() {
      var priceEl = document.getElementById("ssPriceInput");
      var val = parseInt(priceEl.value, 10);
      var box = document.getElementById("ssLineBox");
      if (!chosen || !isFinite(val) || val <= 0) {
        if (box) box.innerHTML = '<div class="ss-note">اختار عطر واكتب سعر صحيح.</div>';
        return;
      }
      var line = JSON.stringify({ id: chosen.id, price: val, priceVerified: true, source: "صورة تاج سعر" });
      var body =
        "السعر ده اتقرا من صورة تاج:\n\n```json\n" + line + "\n```\n\nالعطر: " + chosen.name + " (" + chosen.id + ")\nالسعر الحالي في الكتالوج: " + (chosen.price || "غير محدد") + " ج.م\n";
      var issue = ISSUE_URL + "?title=" + encodeURIComponent("سعر جديد: " + chosen.name + " — " + val + " ج.م") + "&body=" + encodeURIComponent(body);
      box.innerHTML =
        '<div class="ss-note" style="margin-top:12px">ده سطر جاهز يتلزق في الكتالوج (أو يتفتح كإيشو):</div>' +
        '<textarea class="ss-line" id="ssLine" rows="3" readonly>' + esc(line) + "</textarea>" +
        '<div class="ss-actions" style="margin-top:8px">' +
        '<button type="button" class="ss-btn primary" id="ssCopy">انسخ السطر</button>' +
        '<a class="ss-btn" href="' + issue + '" target="_blank" rel="noopener">افتح إيشو بالسعر</a>' +
        "</div>";
      var copy = document.getElementById("ssCopy");
      if (copy) copy.addEventListener("click", function () {
        var t = document.getElementById("ssLine");
        t.select();
        if (navigator.clipboard) navigator.clipboard.writeText(t.value).catch(function () {});
        else document.execCommand("copy");
        copy.textContent = "اتنسخ ✓";
      });
    }

    var priceInput = document.getElementById("ssPriceInput");
    priceInput.addEventListener("input", buildLine);
    if (chosen) buildLine();
  }

  function showBottle(raw, matches) {
    var S = smart();
    if (S && S.rankMatches && matches && matches.length) {
      matches = S.rankMatches(matches);
    }
    var best = matches.length ? matches[0].p : null;
    var html = '<div class="ss-read">قرأت: ' + esc(String(raw || "").slice(0, 120) || "—") + "</div>";

    if (!best) {
      html +=
        '<div class="ss-note" style="margin-top:10px"><b>العطر ده مش موجود في الكتالوج.</b> تحب تبعته كطلب إضافة؟</div>' +
        '<div class="ss-actions" style="margin-top:8px">' +
        '<button type="button" class="ss-btn primary" id="ssAskAdd">جهّز طلب إضافة</button>' +
        "</div>" +
        '<div id="ssAddBox"></div>';
      result(html);
      var ask = document.getElementById("ssAskAdd");
      if (ask) ask.addEventListener("click", function () { buildAdd(raw); });
      return;
    }

    html += '<div class="ss-note" style="margin-top:10px">أقرب حاجة في الكتالوج:</div>';
    html += matches
      .slice(0, 3)
      .map(function (m) {
        return (
          '<div class="ss-row">' +
          '<img src="' + esc(m.p.image) + '" alt="" />' +
          '<span class="ss-row-main"><span class="ss-row-name">' + esc(m.p.name) + "</span>" +
          '<span class="ss-row-sub">' + esc(m.p.brand) + (m.p.price ? " · " + fmt(m.p.price) + " ج.م" : " · مفيش سعر متحقق") + "</span></span>" +
          '<button type="button" class="ss-btn" data-ss-open="' + esc(m.p.id) + '">افتح</button>' +
          "</div>"
        );
      })
      .join("");

    var cheap = cheaperAlternatives(best, 3);
    if (cheap.length) {
      html +=
        '<div class="ss-note" style="margin-top:12px">بدائل أرخص بنفس الروح (نوتات مشتركة):</div>' +
        cheap
          .map(function (c) {
            return (
              '<div class="ss-row">' +
              '<img src="' + esc(c.p.image) + '" alt="" />' +
              '<span class="ss-row-main"><span class="ss-row-name">' + esc(c.p.name) + "</span>" +
              '<span class="ss-row-sub">' + fmt(c.p.price) + " ج.م · " + c.shared + " نوتة مشتركة</span></span>" +
              '<button type="button" class="ss-btn" data-ss-open="' + esc(c.p.id) + '">افتح</button>' +
              "</div>"
            );
          })
          .join("");
    } else {
      html += '<div class="ss-note" style="margin-top:12px">مفيش بديل أرخص بنوتات قريبة في الكتالوج.</div>';
    }

    result(html);
    document.querySelectorAll("#smartScanDialog [data-ss-open]").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = b.getAttribute("data-ss-open");
        var d = document.getElementById("smartScanDialog");
        if (d) d.close();
        var card = document.querySelector('.catalog-root .perfume-card[data-id="' + id + '"]');
        if (card) card.click();
        else location.href = "/perfume/p/" + id + ".html";
      });
    });
  }

  function buildAdd(raw) {
    var draft = {
      name: String(raw || "").split("\n")[0].slice(0, 60) || "",
      brand: "",
      price: null,
      source: "صورة من المستخدم",
      note: "مش موجود في الكتالوج"
    };
    var line = JSON.stringify(draft);
    var body = "طلب إضافة عطر من صورة:\n\n```json\n" + line + "\n```\n\nالنص المقروء من الصورة:\n" + String(raw || "").slice(0, 400) + "\n";
    var issue = ISSUE_URL + "?title=" + encodeURIComponent("طلب إضافة عطر: " + (draft.name || "من صورة")) + "&body=" + encodeURIComponent(body);
    var box = document.getElementById("ssAddBox");
    if (!box) return;
    box.innerHTML =
      '<textarea class="ss-line" id="ssAddLine" rows="3" readonly>' + esc(line) + "</textarea>" +
      '<div class="ss-actions" style="margin-top:8px">' +
      '<button type="button" class="ss-btn primary" id="ssCopyAdd">انسخ الطلب</button>' +
      '<a class="ss-btn" href="' + issue + '" target="_blank" rel="noopener">افتح إيشو بالطلب</a>' +
      '<button type="button" class="ss-btn" id="ssOpenForm">افتح نموذج الإضافة</button>' +
      "</div>";
    var copy = document.getElementById("ssCopyAdd");
    if (copy) copy.addEventListener("click", function () {
      var t = document.getElementById("ssAddLine");
      t.select();
      if (navigator.clipboard) navigator.clipboard.writeText(t.value).catch(function () {});
      else document.execCommand("copy");
      copy.textContent = "اتنسخ ✓";
    });
    var openForm = document.getElementById("ssOpenForm");
    if (openForm) openForm.addEventListener("click", function () {
      var d = document.getElementById("smartScanDialog");
      if (d) d.close();
      document.dispatchEvent(new CustomEvent("perfume-add"));
    });
  }

  /* ------------------------------------------------------------------ *
   * الزر
   * ------------------------------------------------------------------ */
  function addButton() {
    var wrap = document.querySelector(".search-wrap");
    if (!wrap || document.getElementById("smartScanBtn")) return;
    injectCss();
    var btn = document.createElement("button");
    btn.type = "button";
    btn.id = "smartScanBtn";
    btn.className = "smart-scan-btn";
    btn.title = "افحص صورة: تاج سعر أو عطر";
    btn.setAttribute("aria-label", "افحص صورة تاج سعر أو عطر");
    btn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M4 7V5.5A1.5 1.5 0 015.5 4H7M17 4h1.5A1.5 1.5 0 0120 5.5V7M20 17v1.5a1.5 1.5 0 01-1.5 1.5H17M7 20H5.5A1.5 1.5 0 014 18.5V17"/>' +
      '<path d="M8.5 15.5l6-7M8.5 8.5h.01M15.5 15.5h.01"/>' +
      "</svg>";
    btn.addEventListener("click", function () {
      var d = dialog();
      status("");
      result("");
      if (typeof d.showModal === "function") d.showModal();
      else d.setAttribute("open", "");
    });
    wrap.appendChild(btn);
  }

  window.QAROURA_SCAN = {
    open: function () {
      var d = dialog();
      if (typeof d.showModal === "function") d.showModal();
      else d.setAttribute("open", "");
    },
    show: show,
    cheaperAlternatives: cheaperAlternatives
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addButton);
  else addButton();
  setTimeout(addButton, 900);
})();
