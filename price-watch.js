/* متابعة السعر: «آخر تحديث للكتالوج» + «بلّغني لو السعر اتغير».
   المتابعة بتتخزن على الجهاز ده (localStorage) وبتتسجّل على السيرفر كمان،
   فأول ما السعر يتغير بيوصل إشعار على الموبايل حتى لو الموقع مقفول.
   لو الإشعارات مش مسموحة أو السيرفر مش راضي، بيفضل شغال زي الأول:
   مقارنة وقت فتح الصفحة ورسالة فوق. */
(function () {
  var KEY = "qaroura.priceWatch.v1";
  var SERVER_KEY = "qaroura.priceWatch.server.v1";
  var MONTHS = [
    "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
    "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"
  ];

  var lastId = null;
  var busy = false;
  var pendingPermission = null;

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function read() {
    try {
      return JSON.parse(localStorage.getItem(KEY) || "{}") || {};
    } catch (e) {
      return {};
    }
  }

  function write(obj) {
    try {
      localStorage.setItem(KEY, JSON.stringify(obj));
    } catch (e) {
      /* التخزين مقفول — بنكمل من غير متابعة */
    }
  }

  function readServer() {
    try {
      return JSON.parse(localStorage.getItem(SERVER_KEY) || "{}") || {};
    } catch (e) {
      return {};
    }
  }

  function writeServer(obj) {
    try {
      localStorage.setItem(SERVER_KEY, JSON.stringify(obj));
    } catch (e) {
      /* ignore */
    }
  }

  function markServer(id, on) {
    var all = readServer();
    if (on) all[id] = Date.now();
    else delete all[id];
    writeServer(all);
  }

  function fmtDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    if (!m) return "";
    var day = parseInt(m[3], 10);
    var month = MONTHS[parseInt(m[2], 10) - 1] || "";
    return day + " " + month + " " + m[1];
  }

  function fmtPrice(n) {
    return Number(n).toLocaleString("en-US");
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

  /* ------------------------------------------------------------------ *
   * إشعارات السيرفر (Web Push)
   * ------------------------------------------------------------------ */

  var PUSH = window.QAROURA_PUSH || {};

  function pushConfigured() {
    return !!(PUSH.endpoint && PUSH.publicKey);
  }

  function pushSupported() {
    return pushConfigured() && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  }

  function b64ToBytes(base64) {
    var pad = "=".repeat((4 - (base64.length % 4)) % 4);
    var s = (base64 + pad).replace(/-/g, "+").replace(/_/g, "/");
    var raw = atob(s);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function registration() {
    if (!("serviceWorker" in navigator)) return Promise.resolve(null);
    /* بنستنى الـ service worker يبقى شغّال فعلاً: لو داس بسرعة بعد فتح الصفحة
       وهو لسه بيتثبّت، الاشتراك بيفشل من غير سبب واضح. */
    var wait = new Promise(function (resolve) {
      setTimeout(function () {
        resolve(null);
      }, 8000);
    });
    return Promise.race([navigator.serviceWorker.ready, wait]).then(function (reg) {
      if (reg) return reg;
      return navigator.serviceWorker.register("sw.js").catch(function () {
        return null;
      });
    });
  }

  function ensureSubscription(askPermission) {
    return registration().then(function (reg) {
      if (!reg) return null;
      return reg.pushManager.getSubscription().then(function (sub) {
        if (sub) return sub;
        var perm = Notification.permission;
        if (perm === "denied") return null;
        var ask;
        if (perm === "granted") ask = Promise.resolve("granted");
        else if (pendingPermission) ask = pendingPermission;
        else if (askPermission) ask = Notification.requestPermission();
        else return null;
        return ask.then(function (result) {
          pendingPermission = null;
          if (result !== "granted") return null;
          return reg.pushManager
            .subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(PUSH.publicKey) })
            .catch(function () {
              return null;
            });
        });
      });
    });
  }

  function api(path, body) {
    return fetch(PUSH.endpoint + path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    })
      .then(function (res) {
        return res.json().catch(function () {
          return null;
        });
      })
      .catch(function () {
        return null;
      });
  }

  function subscribeOnServer(p, askPermission) {
    return ensureSubscription(askPermission).then(function (sub) {
      if (!sub) {
        var granted = "Notification" in window && Notification.permission === "granted";
        return { ok: false, reason: granted ? "subscribe_failed" : "no_permission" };
      }
      return api("/subscribe", {
        subscription: sub.toJSON(),
        perfume: { id: p.id, name: p.name, price: p.price || 0 }
      }).then(function (res) {
        if (res && res.ok) {
          markServer(p.id, true);
          return { ok: true };
        }
        return { ok: false, reason: "server" };
      });
    });
  }

  function unsubscribeOnServer(p) {
    return ensureSubscription(false).then(function (sub) {
      if (!sub) return null;
      return api("/unsubscribe", { endpoint: sub.endpoint, id: p.id }).then(function () {
        markServer(p.id, false);
        return null;
      });
    });
  }

  var CSS = [
    ".pw-block{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:10px;font-size:11.5px;color:var(--muted-light)}",
    ".pw-btn{border:1px solid var(--border);background:#fff;color:var(--espresso);font-family:inherit;font-size:11.5px;height:32px;padding:0 12px;border-radius:999px;cursor:pointer}",
    ".pw-btn.is-on{border-color:var(--brand-accent);background:var(--brand-accent-soft);color:var(--brand-accent-deep);font-weight:600}",
    ".pw-btn.pw-test{height:28px;font-size:11px;color:var(--brand-accent-deep)}",
    ".pw-note{font-size:11px;line-height:1.6;color:var(--muted-light)}",
    ".pw-banner{position:fixed;top:10px;left:10px;right:10px;z-index:9999;background:var(--espresso);color:#fdf8ec;border-radius:12px;padding:12px 14px;font-family:inherit;font-size:12.5px;line-height:1.7;box-shadow:0 10px 30px rgba(0,0,0,.28);display:flex;gap:10px;align-items:flex-start}",
    ".pw-banner b{font-weight:700}",
    ".pw-banner button{margin-inline-start:auto;background:none;border:0;color:#fdf8ec;font-size:18px;line-height:1;cursor:pointer;padding:0 2px}"
  ].join("\n");

  function injectCss() {
    if (document.getElementById("pwStyles")) return;
    var st = document.createElement("style");
    st.id = "pwStyles";
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  var transient = {};

  function setNote(block, text) {
    var el = block.querySelector("[data-pw-note]");
    if (!el) {
      el = document.createElement("span");
      el.className = "pw-note";
      el.setAttribute("data-pw-note", "1");
      block.appendChild(el);
    }
    el.textContent = text;
  }

  function blockMarkup(p) {
    var w = read()[p.id];
    var on = !!w;
    var onServer = !!readServer()[p.id];
    var updated = fmtDate(window.CATALOG_UPDATED);
    var label = updated ? "بيانات الكتالوج آخر تحديث: " + updated : "";
    var note = transient[p.id] || "";
    if (!note && on && onServer) note = "هيجيلك إشعار على الموبايل أول ما السعر يتغير.";
    else if (!note && on && pushConfigured()) note = "متابعة على الجهاز ده بس لحد ما الإشعارات تتفعّل.";
    return (
      (label ? "<span>" + esc(label) + "</span>" : "") +
      '<button type="button" class="pw-btn' + (on ? " is-on" : "") + '" data-pw-toggle="1" aria-pressed="' + (on ? "true" : "false") + '">' +
      (on ? "متابع السعر ✓" : "بلّغني لو السعر اتغير") +
      "</button>" +
      (on && onServer ? '<button type="button" class="pw-btn pw-test" data-pw-test="1">ابعت إشعار تجربة</button>' : "") +
      (note ? '<span class="pw-note" data-pw-note="1">' + esc(note) + "</span>" : "")
    );
  }

  /* بنعيد رسم كل الأزرار اللي على الصفحة من الحالة المحفوظة.
     بندوّر عليها من جديد كل مرة، لأن نافذة العطر نفسها بتتعاد بناؤها أحيانًا
     والعنصر القديم بيبقى معلّق برة الصفحة. */
  function refresh(p) {
    var blocks = document.querySelectorAll("[data-pw-block]");
    for (var i = 0; i < blocks.length; i++) {
      blocks[i].innerHTML = blockMarkup(p);
      bind(blocks[i], p);
    }
  }

  function inject() {
    var host = detailBody();
    if (!host || !lastId) return;
    if (host.querySelector("[data-pw-block]")) return;
    var p = perfumeById(lastId);
    if (!p) return;
    var block = document.createElement("div");
    block.className = "pw-block";
    block.setAttribute("data-pw-block", "1");
    block.innerHTML = blockMarkup(p);
    var buy = host.querySelector("[data-buy-block]");
    if (buy && buy.parentNode === host) host.insertBefore(block, buy.nextSibling);
    else host.appendChild(block);
    bind(block, p);
  }

  function bind(block, p) {
    var btn = block.querySelector("[data-pw-toggle]");
    if (btn) {
      btn.addEventListener("click", function () {
        if (busy) return;
        var all = read();
        var turningOn = !all[p.id];
        delete transient[p.id];
        if (turningOn) all[p.id] = { price: p.price || 0, at: Date.now(), name: p.name };
        else delete all[p.id];
        write(all);
        if (!pushConfigured()) {
          refresh(p);
          return;
        }
        busy = true;
        if (turningOn && "Notification" in window && Notification.permission === "default") {
          try {
            pendingPermission = Notification.requestPermission();
          } catch (e) {
            pendingPermission = null;
          }
        }
        var job = turningOn ? subscribeOnServer(p, true) : unsubscribeOnServer(p);
        job.then(function (res) {
          busy = false;
          if (turningOn && res && res.reason === "no_permission") {
            transient[p.id] = "الإشعارات مقفولة من إعدادات المتصفح. المتابعة شغالة على الجهاز ده بس.";
          } else if (turningOn && res && (res.reason === "server" || res.reason === "subscribe_failed")) {
            transient[p.id] = "مش قادر أشغّل الإشعارات دلوقتي، هنحاول تاني لما تفتح الصفحة.";
          }
          refresh(p);
          if (turningOn && res && res.ok) {
            banner("<div><b>تمام، متابع السعر</b></div><div>أول ما سعر " + esc(p.name) + " يتغير هيجيلك إشعار على الموبايل.</div>");
          }
        });
      });
    }

    var test = block.querySelector("[data-pw-test]");
    if (test) {
      test.addEventListener("click", function () {
        test.disabled = true;
        test.textContent = "بيبعت…";
        ensureSubscription(false).then(function (sub) {
          if (!sub) {
            test.disabled = false;
            test.textContent = "ابعت إشعار تجربة";
            return;
          }
          return api("/test", { endpoint: sub.endpoint }).then(function (res) {
            test.disabled = false;
            test.textContent = "ابعت إشعار تجربة";
            if (res && res.ok) {
              banner("<div><b>الإشعار في السكة</b></div><div>استنى ثانية، ولو مجاش اتفقّد إعدادات الإشعارات في المتصفح.</div>");
            } else {
              banner("<div><b>الإشعار مجاش</b></div><div>جرّب تفتح الموقع من الأيقونة على الشاشة الرئيسية.</div>");
            }
          });
        });
      });
    }
  }

  function banner(html) {
    var old = document.querySelector(".pw-banner");
    if (old) old.parentNode.removeChild(old);
    var el = document.createElement("div");
    el.className = "pw-banner";
    el.innerHTML = html + '<button type="button" aria-label="إغلاق">×</button>';
    el.querySelector("button").addEventListener("click", function () {
      el.parentNode.removeChild(el);
    });
    document.body.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 14000);
  }

  /* كل مرة الصفحة تفتح: نقارن الأسعار المتابَعة بالأسعار الحالية */
  function checkChanges() {
    var all = read();
    var changes = [];
    Object.keys(all).forEach(function (id) {
      var p = perfumeById(id);
      if (!p || !p.price) return;
      var was = all[id].price;
      if (was && was !== p.price) changes.push({ p: p, was: was, now: p.price });
    });
    if (!changes.length) return;
    var lines = changes.slice(0, 3).map(function (c) {
      return (
        "<div><b>" + esc(c.p.name) + "</b>: كان " + fmtPrice(c.was) + " ج.م، بقى " +
        fmtPrice(c.now) + " ج.م</div>"
      );
    }).join("");
    var more = changes.length > 3 ? "<div>و" + (changes.length - 3) + " كمان</div>" : "";
    banner("<div><b>في أسعار اتغيرت</b></div>" + lines + more);
    /* بنحدّث السعر المخزّن بعد ما بلّغناه */
    changes.forEach(function (c) {
      all[c.p.id].price = c.now;
    });
    write(all);
  }

  /* لو فيه متابعات قديمة على الجهاز مش مسجّلة على السيرفر، بنسجّلها بهدوء */
  function syncPending() {
    if (!pushSupported()) return;
    if (Notification.permission !== "granted") return;
    var all = read();
    var onServer = readServer();
    Object.keys(all)
      .filter(function (id) {
        return !onServer[id];
      })
      .slice(0, 5)
      .forEach(function (id) {
        var p = perfumeById(id);
        if (p) subscribeOnServer(p, false);
      });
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
    checkChanges();
    syncPending();
    var dlg = document.getElementById("detailDialog");
    if (dlg && dlg.open) inject();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
