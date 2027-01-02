/*!
 * BAGIRA — مساعد العطور بتاع قارورة.
 *
 * دائرة صغيرة على جنب الصفحة، بتفتح شات جوه الصفحة نفسها (مش مودال فوق المحتوى).
 * كل إجابة بتيجي من كتالوج الموقع نفسه: أسعار حقيقية، نوتات حقيقية، وميرور
 * متعلّم. لو مفيش حاجة مطابقة بيقول «مش عندي» بدل ما يخترع، ولو السؤال مش عن
 * عطور بيرفض بهدوء.
 */
(function () {
  "use strict";

  function S() { return window.QAROURA_SMART || null; }
  function all() { return window.PERFUMES || []; }
  function fmt(n) { return Number(n || 0).toLocaleString("en-US"); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function byId(id) {
    var list = all();
    for (var i = 0; i < list.length; i++) if (String(list[i].id) === String(id)) return list[i];
    return null;
  }
  function notesOf(p) {
    var out = (p.notes || []).slice();
    var py = p.pyramid || {};
    ["top", "heart", "base"].forEach(function (k) {
      (py[k] || []).forEach(function (n) { if (out.indexOf(n) === -1) out.push(n); });
    });
    return out;
  }
  function priceLine(p) {
    if (p.price == null) return "السعر مش متحقق";
    var s = fmt(p.price) + " ج.م";
    if (p.sizeMl) s += " · " + p.sizeMl + " مل";
    if (p.priceVerified) s += " · متأكد";
    return s;
  }
  function isMirror(p) {
    return /ميرور|mirror|تقل[يى]د/i.test(String(p.familyLine || ""));
  }

  /* ------------------------------------------------------------------ *
   * الإجابات
   * ------------------------------------------------------------------ */
  var OFFTOPIC = [
    "أنا BAGIRA، شغلي العطور بس. اسألني عن عطر، سعر، نوتات، أو بديل أرخص.",
    "ده برّه شغلي. أنا هنا للعطور اللي في كتالوج قارورة.",
    "معرفش أجاوب في الموضوع ده — بس لو عندك سؤال عن عطر أنا موجود."
  ];

  function notFound(extra) {
    return "مش عندي حاجة في الكتالوج بالمواصفات دي." + (extra ? " " + extra : "") + " جرّب تقلّل الشروط أو تكتب اسم عطر معروف.";
  }

  function cards(list) {
    return list.slice(0, 4).map(function (p) {
      return {
        id: p.id,
        name: p.name,
        brand: p.brand,
        image: p.image,
        price: priceLine(p),
        meta: (p.concentration || "") + (p.inEgypt ? " · موجود في مصر" : "")
      };
    });
  }

  function answerPrice(p) {
    var ppm = p.price && p.sizeMl ? Math.round(p.price / p.sizeMl) : null;
    var bits = ["**" + p.name + "** — " + p.brand, priceLine(p)];
    if (ppm) bits.push("حوالين " + ppm + " ج.م لكل مل");
    if (isMirror(p)) bits.push("⚠️ ده ميرور مش الأصلي: " + String(p.familyLine || ""));
    return { text: bits.join("\n"), cards: cards([p]) };
  }

  function answerNotes(p) {
    var py = p.pyramid || {};
    var lines = ["**" + p.name + "** — النوتات:"];
    if ((py.top || []).length) lines.push("الافتتاحية: " + py.top.join(" · "));
    if ((py.heart || []).length) lines.push("القلب: " + py.heart.join(" · "));
    if ((py.base || []).length) lines.push("القاعدة: " + py.base.join(" · "));
    if (lines.length === 1) {
      var flat = notesOf(p);
      if (!flat.length) return { text: "مفيش نوتات مسجّلة للعطر ده في الكتالوج.", cards: cards([p]) };
      lines.push(flat.join(" · "));
    }
    return { text: lines.join("\n"), cards: cards([p]) };
  }

  function answerSeason(p) {
    var s = (p.seasons || []).join(" · ");
    return {
      text: "**" + p.name + "** مناسب لـ: " + (s || "مفيش موسم مسجّل") +
        ((p.longevity != null || p.projection != null) ? "\nثبات تقديري " + (p.longevity == null ? "؟" : p.longevity + "%") + " وفوحان " + (p.projection == null ? "؟" : p.projection + "%") : ""),
      cards: cards([p])
    };
  }

  function answerCheaper(p) {
    var scan = window.QAROURA_SCAN;
    var list = scan && scan.cheaperAlternatives ? scan.cheaperAlternatives(p, 4) : [];
    if (!list.length) return { text: "مفيش بديل أرخص بنوتات قريبة من **" + p.name + "** في الكتالوج.", cards: cards([p]) };
    return {
      text: "بدائل أرخص من **" + p.name + "** (" + priceLine(p) + ") بنوتات مشتركة:",
      cards: cards(list.map(function (x) { return x.p; }))
    };
  }

  function answerCompare(a, b) {
    var lines = ["**" + a.name + "** ضد **" + b.name + "**"];
    lines.push("السعر: " + priceLine(a) + " مقابل " + priceLine(b));
    var an = notesOf(a), bn = notesOf(b);
    var shared = an.filter(function (n) { return bn.indexOf(n) !== -1; });
    if (shared.length) lines.push("نوتات مشتركة: " + shared.slice(0, 6).join(" · "));
    lines.push("موسم " + a.name + ": " + ((a.seasons || []).join(" · ") || "—"));
    lines.push("موسم " + b.name + ": " + ((b.seasons || []).join(" · ") || "—"));
    return { text: lines.join("\n"), cards: cards([a, b]) };
  }

  function answerSimilar(p) {
    var mine = notesOf(p);
    var out = [];
    all().forEach(function (q) {
      if (q.id === p.id || isMirror(q)) return;
      var qn = notesOf(q);
      var shared = qn.filter(function (n) { return mine.indexOf(n) !== -1; });
      if (shared.length >= 2) out.push({ p: q, n: shared.length });
    });
    out.sort(function (x, y) { return y.n - x.n || (x.p.price || 1e9) - (y.p.price || 1e9); });
    if (!out.length) return { text: "مفيش عطور تانية بنوتات قريبة من **" + p.name + "**.", cards: cards([p]) };
    return { text: "قريبين من **" + p.name + "** (نوتات مشتركة):", cards: cards(out.map(function (x) { return x.p; })) };
  }

  function answerBrowse(parsed, raw) {
    var smart = S();
    var max = parsed.price && parsed.price.max;
    var list = all().filter(function (p) {
      if (isMirror(p)) return false;
      if (max && (p.price == null || p.price > max)) return false;
      if (parsed.season && (p.seasons || []).indexOf(parsed.season) === -1) return false;
      if (parsed.category && p.category !== parsed.category) return false;
      if (parsed.noteGroups && parsed.noteGroups.length) {
        var nw = (smart && smart.noteWords) ? smart.noteWords[parsed.noteGroups[0]] || [parsed.noteGroups[0]] : [parsed.noteGroups[0]];
        var mine = notesOf(p).join(" ") + " " + String(p.family || "") + " " + String(p.familyLine || "");
        var okNote = nw.some(function (w) { return mine.indexOf(w) !== -1; });
        if (!okNote) return false;
      }
      return true;
    });
    if (!list.length) return { text: notFound() };
    list.sort(function (a, b) { return (a.price || 1e9) - (b.price || 1e9); });
    return { text: "لقيت " + list.length + " عطر" + (max ? " تحت " + fmt(max) + " ج.م" : "") + " — أول " + Math.min(4, list.length) + ":", cards: cards(list) };
  }

  function answerBrand(name) {
    var list = all().filter(function (p) {
      return String(p.brand || "").indexOf(name) !== -1 || String(p.brandEn || "").toLowerCase() === name.toLowerCase();
    });
    if (!list.length) return { text: "مفيش براند بالاسم ده في الكتالوج." };
    list.sort(function (a, b) { return (a.price || 1e9) - (b.price || 1e9); });
    return { text: "عطور **" + name + "** في الكتالوج (" + list.length + "):", cards: cards(list) };
  }

  /* ------------------------------------------------------------------ *
   * الفهم
   * ------------------------------------------------------------------ */
  var OFFTOPIC_HINTS = /(كورة|ماتش|سياسة|انتخابات|برمجة|كود|رياضيات|دوا|فيزا|طيران|بنك|عملة|بيتكوين|دين|صلاة|زواج|فيلم|أغنية|لعبة|طقس)/i;

  var STOP = ["ايه","إيه","نوتات","نوتة","بكام","كام","سعر","سعره","عندك","عندكم","في","ماركة","براند","الفرق","بين","مع","ضد","عايز","عاوز","محتاج","رشح","رشحلي","لي","لـ","ل","من","عن","ده","دي","عطر","عطور","حاجة","حاجه","ايه؟","ينفع","مناسب","ممكن","قولي","قول","ازاي","إزاي","بديل","أرخص","ارخص","شبه","زي","قريب","نفس","يشبه","برضو","كمان","على","اي","إيه"];

  function cleanQuery(text) {
    var t = " " + String(text || "").replace(/[؟?!.،,]/g, " ") + " ";
    STOP.forEach(function (w) {
      t = t.split(" " + w + " ").join(" ");
    });
    return t.replace(/\s+/g, " ").trim();
  }

  function reply(raw) {
    var text = String(raw || "").trim();
    if (!text) return { text: "اكتب سؤالك وأنا أجاوب من كتالوج قارورة." };
    var smart = S();
    if (!smart) return { text: "لسه بحمّل الكتالوج… جرّب تاني بعد لحظة." };
    var norm = smart.skeleton ? smart.skeleton(text) : text.toLowerCase();

    /* ترحيب */
    if (/^(هاي|هلا|سلام|السلام|ازيك|إزيك|صباح|مساء|hello|hi)\b/i.test(text) || text.length <= 3) {
      return { text: "أهلًا، أنا **BAGIRA**، مساعد العطور في قارورة. اسألني مثلًا:\n• «بكام Sauvage Eau de Parfum؟»\n• «عطور دخانية تحت 1000»\n• «بديل أرخص لـ Le Male»" };
    }

    var clean = cleanQuery(text);
    var hits = smart.matchPerfumes(clean, 4);
    if (!hits.length) hits = smart.matchPerfumes(text, 4);
    if (!hits.length && smart.bestFromText) hits = smart.bestFromText(clean || text, 4);

    /* براند بالاسم قبل أي حاجة (أسماء البراندات العربي من الكتالوج نفسه) */
    var seenBrand = {};
    for (var bi = 0; bi < all().length; bi++) {
      var bn = String(all()[bi].brand || "");
      if (bn.length < 3 || seenBrand[bn]) continue;
      seenBrand[bn] = 1;
      if (text.indexOf(bn) !== -1 && /(ماركة|براند|عطور|عندك|عندكم|كل|فيه)/.test(text)) return answerBrand(bn);
    }

    /* بره الموضوع: لو مفيش عطر مطابق بثقة عالية */
    if (OFFTOPIC_HINTS.test(text) && (!hits.length || hits[0].score < 0.9)) {
      return { text: OFFTOPIC[Math.floor(Math.random() * OFFTOPIC.length)] };
    }

    /* مقارنة */
    var cmp = text.match(/(?:الفرق بين|قارن|مقارنة)\s+(.+?)\s+(?:و|مع|ضد)\s+(.+)/i);
    if (cmp) {
      var a = smart.matchPerfumes(cmp[1], 1)[0];
      var b = smart.matchPerfumes(cmp[2], 1)[0];
      if (a && b && a.p.id !== b.p.id) return answerCompare(a.p, b.p);
      return { text: "مش لاقي العطرين دول في الكتالوج. اكتب أسمائهم زي ما هي في الموقع." };
    }

    /* عايز/عاوزة + شروط */
    var parsed = smart.parse(text);
    var wantsList = /(عايز|عاوز|محتاج|رشح|اقترح|فيه ايه|إيه فيه|اقتراحات|عطور)/i.test(text);

    if (hits.length) {
      var p = hits[0].p;
      if (/(نوت|ريحته|مكونات|نوتات)/i.test(text)) return answerNotes(p);
      if (/(موسم|صيف|شتا|برد|ينفع|مناسب)/i.test(text) && !wantsList) return answerSeason(p);
      if (/(أرخص|ارخص|بديل|زيها|شبهه|زي|يشبه)/i.test(text)) {
        if (/(أرخص|ارخص)/i.test(text)) return answerCheaper(p);
        return answerSimilar(p);
      }
      if (/(بكام|سعر|كام|price)/i.test(text)) return answerPrice(p);
      if (isMirror(p) && /(اصلي|أصلي|ميرور|mirror)/i.test(text)) {
        return { text: "**" + p.name + "** من **" + p.brand + "** — " + String(p.familyLine || "") + "\nالسعر: " + priceLine(p), cards: cards([p]) };
      }
      if (wantsList && (parsed.hasFilters || parsed.price.max)) return answerBrowse(parsed, text);
      return {
        text: "أقرب حاجة في الكتالوج لسؤالك:\n**" + p.name + "** — " + p.brand + "\n" + priceLine(p) +
          ((p.notes || []).length ? "\nنوتاته: " + (p.notes || []).slice(0, 5).join(" · ") : ""),
        cards: cards(hits.slice(0, 3).map(function (h) { return h.p; }))
      };
    }

    if (parsed.hasFilters) return answerBrowse(parsed, text);

    /* براند */
    for (var bk in seenBrand) {
      if (text.indexOf(bk) !== -1) return answerBrand(bk);
    }

    if (OFFTOPIC_HINTS.test(text)) {
      return { text: OFFTOPIC[Math.floor(Math.random() * OFFTOPIC.length)] };
    }
    return {
      text: notFound("أنا BAGIRA وبعرف الكتالوج اللي في الموقع بس — مفيش عندي معلومة برّه كده.")
    };
  }

  /* ------------------------------------------------------------------ *
   * الواجهة
   * ------------------------------------------------------------------ */
  /* أيقونة BAGIRA — SVG داخلي عشان تفضل حادة على أي مقاس وشاشة رتينا */
  function iconSvg() {
    return '<svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">' +
      '<circle cx="50" cy="50" r="50" fill="#F4EDE4"/>' +
      '<circle cx="50" cy="50" r="33" fill="none" stroke="#B08D57" stroke-width="5.9"/>' +
      '<text x="50" y="63.5" text-anchor="middle" font-family="Georgia, \'Times New Roman\', serif" font-size="38" font-weight="700" fill="#2A1D17">B</text>' +
      '<line x1="71" y1="22" x2="71" y2="18" stroke="#2A1D17" stroke-width="1.9" stroke-linecap="round"/>' +
      '<circle cx="71" cy="29" r="6.7" fill="#2A1D17"/>' +
      '<circle cx="68.7" cy="27.9" r="1.5" fill="#E8C87E"/>' +
      '<circle cx="73.3" cy="27.9" r="1.5" fill="#E8C87E"/>' +
      '</svg>';
  }

  function css() {
    if (document.getElementById("bagiraCss")) return;
    var s = document.createElement("style");
    s.id = "bagiraCss";
    s.textContent = [
      ".bagira-fab{position:fixed;left:16px;bottom:96px;z-index:55;width:56px;height:56px;border-radius:50%;border:none;background:none;padding:0;cursor:pointer;display:block;transition:transform .2s cubic-bezier(.22,1,.36,1)}",
      ".bagira-fab svg{display:block;width:100%;height:100%;border-radius:50%;box-shadow:0 12px 28px rgba(36,25,20,.28)}",
      ".bagira-fab:hover{transform:translateY(-2px)}",
      ".bagira-fab:hover svg{box-shadow:0 16px 34px rgba(36,25,20,.32)}",
      ".bagira-fab:focus-visible{outline:2px solid var(--espresso,#3b2d26);outline-offset:3px}",
      ".bagira-panel{position:fixed;left:16px;bottom:96px;z-index:56;width:min(360px,calc(100vw - 24px));height:min(520px,calc(100vh - 140px));background:#fff;border:1px solid var(--border,#e7ded6);border-radius:18px;box-shadow:0 24px 60px rgba(36,25,20,.22);display:flex;flex-direction:column;overflow:hidden;transform-origin:bottom left;animation:bagira-in .34s cubic-bezier(.16,1.02,.3,1) both}",
      ".bagira-panel[hidden]{display:none}",
      "@keyframes bagira-in{from{opacity:0;transform:translateY(64px) scale(.96)}to{opacity:1;transform:none}}",
      ".bagira-head{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--border,#e7ded6);background:var(--surface,#f4efec)}",
      ".bagira-ava{width:30px;height:30px;border-radius:50%;flex:0 0 auto;display:block;overflow:hidden}",
      ".bagira-ava svg{display:block;width:100%;height:100%}",
      ".bagira-title{flex:1;font:600 14px/1.3 var(--font-serif,serif);color:var(--espresso,#3b2d26)}",
      ".bagira-title small{display:block;font:400 11px/1.4 system-ui,sans-serif;color:var(--muted,#8b7d73);margin-top:2px}",
      ".bagira-x{border:none;background:none;font-size:20px;line-height:1;color:var(--muted,#8b7d73);cursor:pointer;padding:4px}",
      ".bagira-log{flex:1;overflow-y:auto;padding:12px;display:flex;flex-direction:column;gap:10px;background:#fff}",
      ".bagira-log[hidden],.bagira-chips[hidden],.bagira-form[hidden]{display:none}",
      ".bagira-gate{padding:20px 18px;display:flex;flex:1;flex-direction:column;align-items:center;justify-content:center;gap:9px;text-align:center}",
      ".bagira-gate[hidden]{display:none}",
      ".bagira-gate-icon svg{width:64px;height:64px;display:block}",
      ".bagira-gate-title{font:600 13.5px/1.6 var(--font-serif,serif);color:var(--espresso,#3b2d26);margin:0}",
      ".bagira-gate-sub{font:400 11.5px/1.7 system-ui,sans-serif;color:var(--muted,#8b7d73);margin:0;max-width:250px}",
      ".bagira-gate-btn{margin-top:4px;border:none;border-radius:12px;background:var(--gold,#b08d57);color:#fff;padding:10px 18px;font:600 12.5px/1 system-ui,sans-serif;cursor:pointer}",
      ".bagira-gate-btn:hover{filter:brightness(1.06)}",
      ".bagira-gate-wait{font:400 12px/1.7 system-ui,sans-serif;color:var(--muted,#8b7d73);padding:22px 0}",
      ".bagira-msg{max-width:88%;padding:9px 12px;border-radius:14px;font-size:13px;line-height:1.65;white-space:pre-wrap;word-break:break-word}",
      ".bagira-msg.bot{background:var(--surface,#f4efec);color:var(--espresso,#3b2d26);border-bottom-right-radius:6px;align-self:flex-start}",
      ".bagira-msg.me{background:var(--gold,#b08d57);color:#fff;border-bottom-left-radius:6px;align-self:flex-end}",
      ".bagira-msg b{font-weight:700}",
      ".bagira-cards{display:flex;flex-direction:column;gap:6px;align-self:stretch}",
      ".bagira-card{display:flex;align-items:center;gap:9px;border:1px solid var(--border,#e7ded6);border-radius:12px;padding:7px;background:#fff;cursor:pointer;text-align:right}",
      ".bagira-card:hover{border-color:var(--gold,#b08d57)}",
      ".bagira-card img{width:38px;height:50px;object-fit:cover;border-radius:8px;background:var(--surface,#f4efec);flex:0 0 auto}",
      ".bagira-card div{min-width:0}",
      ".bagira-card b{display:block;font-size:12.5px;color:var(--espresso,#3b2d26)}",
      ".bagira-card span{display:block;font-size:11.5px;color:var(--muted,#8b7d73);margin-top:2px}",
      ".bagira-chips{display:flex;gap:6px;flex-wrap:wrap;padding:8px 12px 0}",
      ".bagira-chip{border:1px solid var(--border,#e7ded6);background:#fff;border-radius:999px;padding:5px 10px;font:inherit;font-size:11.5px;color:var(--espresso,#3b2d26);cursor:pointer;max-width:100%;white-space:normal;text-align:right;line-height:1.5}",
      ".bagira-chip:hover{border-color:var(--gold,#b08d57)}",
      ".bagira-form{display:flex;gap:8px;padding:10px 12px;border-top:1px solid var(--border,#e7ded6);background:#fff}",
      ".bagira-in{flex:1;height:40px;border-radius:12px;border:1px solid var(--border,#e7ded6);padding:0 12px;font:inherit;font-size:13px}",
      ".bagira-send{width:40px;height:40px;border-radius:12px;border:none;background:var(--gold,#b08d57);color:#fff;cursor:pointer;font-size:16px}",
      "@media (max-width:640px){.bagira-fab{left:12px;bottom:84px;width:52px;height:52px}.bagira-panel{left:8px;bottom:84px;width:calc(100vw - 16px);height:min(70vh,520px)}}",
      "@media (prefers-reduced-motion: reduce){.bagira-panel{animation:none}.bagira-fab{transition:none}}"
    ].join("\n");
    document.head.appendChild(s);
  }

  function md(s) {
    return esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  }

  function build() {
    css();
    var fab = document.createElement("button");
    fab.type = "button";
    fab.id = "bagiraFab";
    fab.className = "bagira-fab";
    fab.setAttribute("aria-label", "BAGIRA — مساعد العطور");
    fab.innerHTML = iconSvg();
    document.body.appendChild(fab);

    var panel = document.createElement("section");
    panel.id = "bagiraPanel";
    panel.className = "bagira-panel";
    panel.hidden = true;
    panel.setAttribute("aria-label", "محادثة BAGIRA");
    panel.innerHTML =
      '<div class="bagira-head">' +
      '<span class="bagira-ava" aria-hidden="true">' + iconSvg() + '</span>' +
      '<span class="bagira-title">BAGIRA<small>مساعد العطور — من كتالوج قارورة</small></span>' +
      '<button type="button" class="bagira-x" aria-label="إغلاق">×</button>' +
      "</div>" +
      '<div class="bagira-log" id="bagiraLog" role="log" aria-live="polite"></div>' +
      '<div class="bagira-chips" id="bagiraChips"></div>' +
      '<form class="bagira-form" id="bagiraForm">' +
      '<input class="bagira-in" id="bagiraInput" placeholder="اسأل عن عطر…" autocomplete="off" />' +
      '<button class="bagira-send" type="submit" aria-label="ابعت">↑</button>' +
      "</form>";
    document.body.appendChild(panel);

    /* بوابة التسجيل: بتتحط جوه البانل، بين الهيدر واللوج */
    var gate = document.createElement("div");
    gate.className = "bagira-gate";
    gate.hidden = true;
    panel.insertBefore(gate, panel.querySelector("#bagiraLog"));

    var log = panel.querySelector("#bagiraLog");
    var chips = panel.querySelector("#bagiraChips");
    var input = panel.querySelector("#bagiraInput");
    var form = panel.querySelector("#bagiraForm");

    function bubble(html, who) {
      var d = document.createElement("div");
      d.className = "bagira-msg " + who;
      d.innerHTML = html;
      log.appendChild(d);
      if (who === "me") log.scrollTop = log.scrollHeight;
      return d;
    }

    /* بنوّدي أول الرسالة نفسها مش آخرها، عشان يقرا الرد من أوله */
    function showFrom(node) {
      if (!node) return;
      var top = node.offsetTop - log.offsetTop - 6;
      log.scrollTop = Math.max(0, top);
    }

    function cardBlock(list) {
      if (!list || !list.length) return;
      var wrap = document.createElement("div");
      wrap.className = "bagira-cards";
      wrap.setAttribute("data-bagira-cards", "1");
      list.forEach(function (c) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "bagira-card";
        b.innerHTML = '<img src="' + esc(c.image) + '" alt="" loading="lazy" />' +
          "<div><b>" + esc(c.name) + "</b><span>" + esc(c.brand) + " · " + esc(c.price) + "</span></div>";
        b.addEventListener("click", function () {
          panel.hidden = true;
          fab.hidden = false;
          var card = document.querySelector('.catalog-root .perfume-card[data-id="' + c.id + '"]');
          if (card) { card.scrollIntoView({ block: "center" }); card.click(); }
          else location.href = "/perfume/p/" + c.id + ".html";
        });
        wrap.appendChild(b);
      });
      log.appendChild(wrap);
    }

    function say(raw) {
      bubble(md(raw), "me");
      var r = reply(raw);
      var b = bubble(md(r.text), "bot");
      if (r.cards) cardBlock(r.cards);
      showFrom(b);
    }

    ["بكام Sauvage Eau de Parfum؟", "عطور دخانية تحت 1000", "بديل أرخص لـ Le Male"].forEach(function (q) {
      var c = document.createElement("button");
      c.type = "button";
      c.className = "bagira-chip";
      c.textContent = q;
      c.addEventListener("click", function () { say(q); });
      chips.appendChild(c);
    });

    panel.querySelector("#bagiraForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var v = input.value.trim();
      if (!v) return;
      input.value = "";
      say(v);
    });

    panel.querySelector(".bagira-x").addEventListener("click", function () {
      panel.hidden = true;
      fab.hidden = false;
      fab.focus();
    });

    /* ---------- حالة الدخول ---------- */
    var authState = "unknown";   /* unknown | in | out */
    var authResolved = false;
    var pendingOpen = false;

    function signedIn() {
      try {
        return !!(window.PerfumeAccount && window.PerfumeAccount.ready && window.PerfumeAccount.ready());
      } catch (e) {
        return false;
      }
    }

    function setAuth(resolved, state) {
      authResolved = resolved;
      authState = state;
      renderGate();
      if (state === "in" && pendingOpen) {
        pendingOpen = false;
        openChat();
      }
    }

    function openChat() {
      panel.hidden = false;
      fab.hidden = true;
      gate.hidden = true;
      log.hidden = false;
      chips.hidden = false;
      form.hidden = false;
      if (!log.childNodes.length) {
        bubble(md("أهلًا، أنا **BAGIRA**. بعرف كل عطور كتالوج قارورة: الأسعار، النوتات، الموسم، والبدائل. اسألني."), "bot");
        log.scrollTop = 0;
      }
      input.focus();
    }

    function renderGate() {
      if (authState === "in") {
        gate.hidden = true;
        log.hidden = false;
        chips.hidden = false;
        form.hidden = false;
        return;
      }
      gate.hidden = false;
      log.hidden = true;
      chips.hidden = true;
      form.hidden = true;
      if (authState === "unknown") {
        /* لسه بنعرف إذا كان مسجّل — مش بنقفل ولا بنفتح، بنستنى */
        gate.innerHTML = '<div class="bagira-gate-wait">ثانية واحدة…</div>';
        return;
      }
      gate.innerHTML =
        '<div class="bagira-gate-icon">' + iconSvg() + "</div>" +
        '<p class="bagira-gate-title">عشان تكلم BAGIRA، سجّل دخول الأول</p>' +
        '<p class="bagira-gate-sub">الحساب مجاني وبالإيميل. أول ما تسجّل، الشات بيفتح لوحده.</p>' +
        '<button type="button" class="bagira-gate-btn">سجّل دخول / اعمل حساب</button>';
      var btn = gate.querySelector(".bagira-gate-btn");
      if (btn) {
        btn.addEventListener("click", function () {
          pendingOpen = true;
          try {
            if (window.PerfumeAccount && window.PerfumeAccount.open) window.PerfumeAccount.open();
          } catch (e) {}
        });
      }
    }

    /* الحساب بيبلّغنا أول ما يحدد حالته (داخل أو خارج) */
    try {
      if (window.PerfumeAccount && window.PerfumeAccount.onChange) {
        window.PerfumeAccount.onChange(function () {
          setAuth(true, signedIn() ? "in" : "out");
        });
      }
    } catch (e) {}

    setAuth(signedIn(), signedIn() ? "in" : "unknown");

    /* لو لسه بيحمّل: بنسيبها «ثانية واحدة» لحد ما يحسم، وبعد 8 ثواني نحسم احتياطي */
    if (authState === "unknown") {
      var poll = setInterval(function () {
        if (signedIn()) {
          clearInterval(poll);
          setAuth(true, "in");
        }
      }, 400);
      setTimeout(function () {
        clearInterval(poll);
        if (authState === "unknown") setAuth(true, signedIn() ? "in" : "out");
      }, 8000);
    }

    fab.addEventListener("click", function () {
      if (signedIn()) {
        setAuth(true, "in");
        openChat();
        return;
      }
      panel.hidden = false;
      fab.hidden = true;
      pendingOpen = true;
      renderGate();
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !panel.hidden) {
        panel.hidden = true;
        fab.hidden = false;
        fab.focus();
      }
    });
  }

  window.BAGIRA = { reply: reply };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build);
  else build();
})();
