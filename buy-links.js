/* «فين أشتريه» — لينكات بحث في متاجر مصرية + جوجل.
   دي لينكات بحث، مش عروض أسعار منّنا: السعر اللي في الكتالوج تقدير،
   والسعر الحقيقي هو اللي المتجر بيقوله وقت الشراء. */
(function () {
  var STORES = [
    {
      key: "jumia",
      label: "جوميا مصر",
      href: function (q) {
        return "https://www.jumia.com.eg/catalog/?q=" + encodeURIComponent(q);
      }
    },
    {
      key: "noon",
      label: "نون مصر",
      href: function (q) {
        return "https://www.noon.com/egypt-en/search/?q=" + encodeURIComponent(q);
      }
    },
    {
      key: "google",
      label: "جوجل",
      href: function (q) {
        return "https://www.google.com/search?q=" + encodeURIComponent(q + " سعر مصر");
      }
    }
  ];

  var CSS = [
    ".buy-block{border:1px solid var(--border);border-radius:14px;padding:14px;background:var(--surface);display:flex;flex-direction:column;gap:10px;margin-top:14px}",
    ".buy-title{margin:0;font-size:13.5px;font-weight:700;color:var(--espresso)}",
    ".buy-btns{display:flex;gap:8px;flex-wrap:wrap}",
    ".buy-btn{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;border-radius:999px;border:1px solid var(--brand-accent);background:#fff;color:var(--brand-accent-deep);font-family:inherit;font-size:12.5px;font-weight:600;text-decoration:none}",
    ".buy-btn:hover{background:var(--brand-accent);color:var(--brand-ink)}",
    ".buy-btn.is-brand{background:var(--brand-accent);color:var(--brand-ink);font-weight:700}",
    ".buy-btn.is-brand:hover{background:var(--brand-accent-deep);color:#fff}",
    ".buy-note{margin:0;font-size:11px;line-height:1.7;color:var(--muted-light)}"
  ].join("\n");

  var lastId = null;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function perfumeById(id) {
    var list = window.PERFUMES || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }

  function detailBody() {
    var dlg = document.getElementById("detailDialog");
    if (!dlg || !dlg.open) return null;
    var content = document.getElementById("detailContent");
    if (!content) return null;
    return content.querySelector(".detail-body");
  }

  function injectCss() {
    if (document.getElementById("buyStyles")) return;
    var st = document.createElement("style");
    st.id = "buyStyles";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  function queryFor(p) {
    var brand = p.brandEn || p.brand || "";
    return (brand + " " + (p.name || "")).trim();
  }

  function buildBlock(p) {
    var q = queryFor(p);
    var brandBtn = "";
    if (p.shopUrl) {
      brandBtn =
        '<a class="buy-btn is-brand" href="' + esc(p.shopUrl) + '" target="_blank" rel="noopener noreferrer">اشتريه من موقع البراند</a>';
    } else if (p.officialUrl) {
      brandBtn =
        '<a class="buy-btn is-brand" href="' + esc(p.officialUrl) + '" target="_blank" rel="noopener noreferrer">موقع البراند الرسمي</a>';
    }
    /* البراندات المصرية والمحلية: جوميا ونون مش بيبيعوها فعليًا، فبنشيل لينكات البحث
       ونسيب موقع البراند نفسه بس. لو مفيش موقع متحقق، منحطش لينكات خالص. */
    var isLocal = !!p.isEgyptian;
    var btns = isLocal
      ? brandBtn
      : brandBtn + STORES.map(function (s) {
          return (
            '<a class="buy-btn" href="' + esc(s.href(q)) + '" target="_blank" rel="noopener noreferrer">' +
            esc(s.label) + "</a>"
          );
        }).join("");

    var extra = "";
    if (p.inEgypt === false) {
      extra =
        '<p class="buy-note">العطر ده مش متوفر رسميًا في مصر، فالنتايج ممكن تكون استيراد أو سعر مختلف.</p>';
    }

    return (
      '<div class="buy-block" data-buy-block="1">' +
      '<p class="buy-title">فين أشتريه</p>' +
      '<div class="buy-btns">' + btns + "</div>" +
      (isLocal
        ? (brandBtn
            ? '<p class="buy-note">بيتباع من موقع البراند نفسه' + (p.shopUrl ? " (صفحة العطر)" : "") + '، ومفيش متاجر تانية موثوقة للبراند ده. السعر اللي فوق تقدير من الكتالوج.</p>'
            : '<p class="buy-note">براند مصري بيبيع مباشرة — مفيش لينك شراء متحقق نضيفه، فمنحطش لينكات بحث لمتاجر مش بتبيعه.</p>')
        : (p.officialUrl
            ? '<p class="buy-note">اللينك الأول بيوديك على موقع البراند نفسه' + (p.shopUrl ? " (صفحة العطر)" : "") + '، والباقي لينكات بحث في متاجر مصرية. السعر اللي فوق تقدير من الكتالوج، والسعر الحقيقي هو اللي المتجر بيقوله وقت الشراء.</p>'
            : '<p class="buy-note">دي لينكات بحث في متاجر، مش عرض سعر منّنا — السعر اللي فوق تقدير من الكتالوج، والسعر الحقيقي هو اللي المتجر بيقوله وقت الشراء.</p>')) +
      extra +
      "</div>"
    );
  }

  function inject() {
    var host = detailBody();
    if (!host || !lastId) return;
    if (host.querySelector("[data-buy-block]")) return;
    var p = perfumeById(lastId);
    if (!p) return;
    var wrap = document.createElement("div");
    wrap.innerHTML = buildBlock(p);
    var block = wrap.firstChild;
    /* بنحطها بعد أزرار العطر على طول، قبل قايمة الشبيه والبدائل */
    var actions = host.querySelector(".detail-actions");
    if (actions && actions.parentNode === host) host.insertBefore(block, actions.nextSibling);
    else host.appendChild(block);
  }

  function watch() {
    var content = document.getElementById("detailContent");
    if (!content) return;
    new MutationObserver(function () {
      inject();
    }).observe(content, { childList: true, subtree: false });
  }

  document.addEventListener(
    "click",
    function (e) {
      var card = e.target && e.target.closest ? e.target.closest(".perfume-card") : null;
      if (card && card.dataset && card.dataset.id) lastId = card.dataset.id;
    },
    true
  );

  document.addEventListener("perfume-open", function (e) {
    if (e.detail && e.detail.id) lastId = e.detail.id;
  });

  function start() {
    injectCss();
    watch();
    if (document.getElementById("detailDialog") && document.getElementById("detailDialog").open) inject();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
