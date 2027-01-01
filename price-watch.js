/* متابعة السعر: «آخر تحديث للكتالوج» + «بلّغني لو السعر اتغير».
   المتابعة بتتخزن على الجهاز ده (localStorage) وبتتسجّل على السيرفر كمان،
   فأول ما السعر يتغير بيوصل إشعار على الموبايل حتى لو الموقع مقفول.
   لو الإشعارات مش مسموحة أو السيرفر مش راضي، بيفضل شغال زي الأول:
   مقارنة وقت فتح الصفحة ورسالة فوق. */
(function () {
  var KEY = "qaroura.priceWatch.v1";
  var SERVER_KEY = "qaroura.priceWatch.server.v1";
  var DEVICE_KEY = "qaroura.push.device.v1";
  var ENDPOINT_KEY = "qaroura.push.endpoint.v1";
  var BRAND_KEY = "qaroura.brandWatch.v1";
  var OFF_KEY = "qaroura.priceWatch.off.v1";
  var OFF_TTL = 10 * 60 * 1000;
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

  function readOff() {
    try {
      return JSON.parse(localStorage.getItem(OFF_KEY) || "{}") || {};
    } catch (e) {
      return {};
    }
  }

  function markOff(id, on) {
    var all = readOff();
    if (on) all[id] = Date.now();
    else delete all[id];
    try {
      localStorage.setItem(OFF_KEY, JSON.stringify(all));
    } catch (e) {
      /* ignore */
    }
  }

  function isOff(id) {
    var all = readOff();
    var at = all[id];
    if (!at) return false;
    if (Date.now() - at > OFF_TTL) {
      delete all[id];
      try {
        localStorage.setItem(OFF_KEY, JSON.stringify(all));
      } catch (e) {
        /* ignore */
      }
      return false;
    }
    return true;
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

  function readBrands() {
    try {
      return JSON.parse(localStorage.getItem(BRAND_KEY) || "{}") || {};
    } catch (e) {
      return {};
    }
  }

  function writeBrands(obj) {
    try {
      localStorage.setItem(BRAND_KEY, JSON.stringify(obj));
    } catch (e) {
      /* ignore */
    }
  }

  function brandKey(p) {
    var raw = String((p && (p.brandEn || p.brand)) || "").trim().toLowerCase();
    return raw.replace(/\s+/g, " ");
  }

  function brandLabel(p) {
    return String((p && (p.brand || p.brandEn)) || "").trim();
  }

  function followBrand(p) {
    var bk = brandKey(p);
    return ensureSubscription(true).then(function (sub) {
      if (!sub) {
        var granted = "Notification" in window && Notification.permission === "granted";
        reportFail(granted ? "subscribe_failed" : "no_permission", "brand:" + bk);
        return { ok: false, reason: granted ? "subscribe_failed" : "no_permission" };
      }
      return api("/brand", {
        subscription: sub.toJSON(),
        brand: { key: bk, name: brandLabel(p) }
      }).then(function (res) {
        if (res && res.ok) {
          setDeviceOn(true);
          var all = readBrands();
          all[bk] = { name: brandLabel(p), at: Date.now() };
          writeBrands(all);
          return { ok: true };
        }
        return { ok: false, reason: "server" };
      });
    });
  }

  function unfollowBrand(key) {
    return ensureSubscription(false, false).then(function (sub) {
      var all = readBrands();
      delete all[key];
      writeBrands(all);
      if (!sub) return null;
      return api("/brand/off", { endpoint: sub.endpoint, key: key });
    });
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

  var subPromise = null;

  /* كل الطلبات بتتشارك نفس المحاولة: من غير كده ممكن يتعمل اشتراكين
     لنفس الجهاز لو اتنين ندوا subscribe في نفس اللحظة. */
  function ensureSubscription(askPermission, allowCreate) {
    /* مسار القراءة بس مبيتخزّنش: لو اتخزن، أول دوسة بتحصل على "مفيش اشتراك"
       من غير ما تحاول تعمل واحد. */
    if (allowCreate === false) return doEnsureSubscription(false, false);
    if (subPromise) return subPromise;
    subPromise = doEnsureSubscription(askPermission, allowCreate).then(
      function (sub) {
        subPromise = null;
        if (sub && sub.endpoint) rememberEndpoint(sub.endpoint);
        return sub;
      },
      function (err) {
        subPromise = null;
        throw err;
      }
    );
    return subPromise;
  }

  /* لو المتصفح عمل اشتراك جديد (بعد تحديث أو تصفير)، بنشيل القديم من السيرفر
     عشان الجهاز مايتحسبش مرتين. */
  function rememberEndpoint(ep) {
    try {
      var old = localStorage.getItem(ENDPOINT_KEY);
      if (old && old !== ep) api("/device/off", { endpoint: old });
      localStorage.setItem(ENDPOINT_KEY, ep);
    } catch (e) {
      /* ignore */
    }
  }

  function waitActive(reg) {
    if (!reg || reg.active) return Promise.resolve(reg);
    var worker = reg.installing || reg.waiting;
    if (!worker) return Promise.resolve(reg);
    return new Promise(function (resolve) {
      var timer = setTimeout(function () {
        resolve(reg);
      }, 6000);
      worker.addEventListener("statechange", function () {
        if (worker.state === "activated") {
          clearTimeout(timer);
          resolve(reg);
        }
      });
    });
  }

  function doEnsureSubscription(askPermission, allowCreate) {
    if (allowCreate === false && !(Notification && Notification.permission === "granted")) {
      /* مسار تأكيد بس: مش بنعمل اشتراك جديد */
    }
    return registration().then(waitActive).then(function (reg) {
      if (!reg) return null;
      return reg.pushManager.getSubscription().then(function (sub) {
        if (sub) return sub;
        if (allowCreate === false) return null;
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

  /* بنقول للسيرفر إن جهاز حاول ومقدرش، عشان الفشل يبان بعدين بدل ما يختفي */
  function reportFail(reason, id) {
    if (!pushConfigured()) return;
    try {
      fetch(PUSH.endpoint + "/subscribe-fail", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          reason: String(reason || "unknown"),
          id: id || "",
          ua: (navigator.userAgent || "").slice(0, 120)
        })
      }).catch(function () {});
    } catch (e) {
      /* ignore */
    }
  }

  function subscribeOnServer(p, askPermission) {
    return ensureSubscription(askPermission).then(function (sub) {
      if (!sub) {
        var granted = "Notification" in window && Notification.permission === "granted";
        var why = granted ? "subscribe_failed" : "no_permission";
        reportFail(why, p && p.id);
        return { ok: false, reason: why };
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
    ".pw-banner button{margin-inline-start:auto;background:none;border:0;color:#fdf8ec;font-size:18px;line-height:1;cursor:pointer;padding:0 2px}",
    ".pw-mine{width:min(560px,94vw);max-height:86vh;padding:0;border:1px solid var(--border);border-radius:18px;background:var(--cream,#fdf8ec);color:var(--espresso);overflow:hidden}",
    ".pw-mine::backdrop{background:rgba(36,25,20,.45)}",
    ".pw-mine-head{display:flex;align-items:center;gap:10px;padding:16px 18px 6px}",
    ".pw-mine-head h3{margin:0;font-size:16px;font-weight:700}",
    ".pw-mine-close{margin-inline-start:auto;background:transparent !important;border:0 !important;box-shadow:none !important;font-size:20px;line-height:1;color:var(--muted-light);cursor:pointer;padding:4px 6px;width:auto;height:auto;border-radius:8px}",
    ".pw-mine-sub{padding:0 18px 10px;font-size:12px;color:var(--muted-light);line-height:1.7}",
    ".pw-mine-list{padding:0 12px 16px;overflow:auto;max-height:calc(86vh - 110px)}",
    ".pw-mine-row{display:flex;align-items:center;gap:12px;padding:11px 8px;border-bottom:1px solid var(--border)}",
    ".pw-mine-row:last-child{border-bottom:0}",
    ".pw-mine-img{width:44px;height:56px;border-radius:8px;object-fit:cover;background:#efe7da;flex:0 0 auto}",
    ".pw-mine-txt{min-width:0;flex:1}",
    ".pw-mine-name{font-size:13.5px;font-weight:600;line-height:1.5;cursor:pointer}",
    ".pw-mine-meta{font-size:11.5px;color:var(--muted-light);line-height:1.6}",
    ".pw-mine-off{border:1px solid var(--border);background:#fff;color:#8a2020;font-family:inherit;font-size:11px;height:30px;padding:0 11px;border-radius:999px;cursor:pointer;flex:0 0 auto}",
    ".pw-mine-empty{padding:22px 12px;text-align:center;font-size:12.5px;color:var(--muted-light);line-height:1.9}",
    ".pw-device{display:flex;align-items:center;gap:12px;margin:4px 8px 12px;padding:12px;border-radius:14px;background:#f6efdf;border:1px solid #e8dcc4}",
    ".pw-device.is-on{background:#eef5ea;border-color:#cbe3cb}",
    ".pw-device-txt{flex:1;min-width:0}",
    ".pw-device-txt b{display:block;font-size:13px}",
    ".pw-device-txt span{font-size:11.5px;color:var(--muted-light);line-height:1.7}",
    ".pw-device button{border:1px solid var(--border);background:#fff;color:var(--espresso);font-family:inherit;font-size:11.5px;height:32px;padding:0 14px;border-radius:999px;cursor:pointer;flex:0 0 auto}",
    ".pw-bell{width:min(420px,92vw);padding:0;border:1px solid var(--border);border-radius:18px;background:var(--cream,#fdf8ec);color:var(--espresso)}",
    ".pw-bell::backdrop{background:rgba(36,25,20,.45)}",
    ".pw-bell-body{padding:4px 12px 16px}",
    ".pw-bell-row{display:flex;align-items:center;gap:10px;width:100%;text-align:start;padding:13px 12px;margin-top:8px;border:1px solid var(--border);border-radius:14px;background:#fff;color:var(--espresso);font-family:inherit;font-size:13px;cursor:pointer}",
    ".pw-bell-row span:first-child{flex:1}",
    ".pw-bell-sub{font-size:11px;color:var(--muted-light)}",
    ".pw-mine-note{margin:0 8px 10px;padding:9px 11px;border-radius:10px;background:#f6efdf;border:1px solid #e8dcc4;font-size:11.5px;color:#5b4a3a;line-height:1.7}"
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
      (brandKey(p) ? '<button type="button" class="pw-btn pw-brand' + (readBrands()[brandKey(p)] ? " is-on" : "") + '" data-pw-brand="1" aria-pressed="' + (readBrands()[brandKey(p)] ? "true" : "false") + '">' + (readBrands()[brandKey(p)] ? "متابع جديد " + esc(brandLabel(p)) + " ✓" : "قولي لما ينزل جديد من " + esc(brandLabel(p))) + "</button>" : "") +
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
        if (turningOn) {
          all[p.id] = { price: p.price || 0, at: Date.now(), name: p.name };
          markOff(p.id, false);
        }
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
          syncTopLink();
          if (turningOn && res && res.ok) {
            banner("<div><b>تمام، متابع السعر</b></div><div>أول ما سعر " + esc(p.name) + " يتغير هيجيلك إشعار على الموبايل.</div>");
          }
        });
      });
    }

    var brandBtn = block.querySelector("[data-pw-brand]");
    if (brandBtn) {
      brandBtn.addEventListener("click", function () {
        if (busy) return;
        busy = true;
        var bk = brandKey(p);
        var turningOn = !readBrands()[bk];
        brandBtn.disabled = true;
        var job = turningOn ? followBrand(p) : unfollowBrand(bk);
        job.then(function (res) {
          busy = false;
          refresh(p);
          syncTopLink();
          if (turningOn && res && res.ok) {
            banner("<div><b>تمام، متابع " + esc(brandLabel(p)) + "</b></div><div>أول ما ينزل عطر جديد من البراند ده هيجيلك إشعار.</div>");
          } else if (turningOn && res && !res.ok) {
            banner(
              res.reason === "no_permission"
                ? "<div><b>الإشعارات مقفولة</b></div><div>من إعدادات المتصفح اسمح للموقع بالإشعارات وجرّب تاني.</div>"
                : "<div><b>مش قادر أسجّل المتابعة دلوقتي</b></div><div>جرّب تاني بعد شوية.</div>"
            );
          }
        });
      });
    }

    var test = block.querySelector("[data-pw-test]");
    if (test) {
      test.addEventListener("click", function () {
        test.disabled = true;
        test.textContent = "بيبعت…";
        ensureSubscription(false, false).then(function (sub) {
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

  /* ------------------------------------------------------------------ *
   * «متابعاتي»: كل عطر متابع + إلغاء المتابعة. المصدر هو السيرفر،
   * ومعه اللي على الجهاز لو الإشعارات مش متفعّلة.
   * ------------------------------------------------------------------ */

  var mineBtn = null;
  var bellBtn = null;

  function deviceOn() {
    try {
      return !!(JSON.parse(localStorage.getItem(DEVICE_KEY) || "{}") || {}).on;
    } catch (e) {
      return false;
    }
  }

  function setDeviceOn(on) {
    try {
      localStorage.setItem(DEVICE_KEY, JSON.stringify({ on: !!on, at: Date.now() }));
    } catch (e) {
      /* ignore */
    }
  }

  function clearServerMarks() {
    try {
      localStorage.removeItem(SERVER_KEY);
    } catch (e) {
      /* ignore */
    }
  }

  function enableDevice(askPermission) {
    return ensureSubscription(askPermission).then(function (sub) {
      if (!sub) {
        var granted = "Notification" in window && Notification.permission === "granted";
        var why = granted ? "subscribe_failed" : "no_permission";
        reportFail(why, p && p.id);
        return { ok: false, reason: why };
      }
      return api("/device", { subscription: sub.toJSON() }).then(function (res) {
        if (res && res.ok) {
          setDeviceOn(true);
          return { ok: true };
        }
        return { ok: false, reason: "server" };
      });
    });
  }

  function disableDevice() {
    return ensureSubscription(false, false).then(function (sub) {
      var ep = sub ? sub.endpoint : null;
      var done = ep ? api("/device/off", { endpoint: ep }) : Promise.resolve(null);
      return done.then(function () {
        setDeviceOn(false);
        clearServerMarks();
        if (sub && sub.unsubscribe) {
          try {
            sub.unsubscribe();
          } catch (e) {
            /* ignore */
          }
        }
        return { ok: true };
      });
    });
  }

  function syncBell() {
    var actions = document.querySelector(".topbar-actions");
    if (!actions) return;
    if (!bellBtn) {
      bellBtn = document.createElement("button");
      bellBtn.type = "button";
      bellBtn.id = "pwBellBtn";
      bellBtn.className = "topbar-link";
      bellBtn.addEventListener("click", onBellClick);
      actions.insertBefore(bellBtn, actions.firstChild);
    }
    var on = deviceOn();
    bellBtn.textContent = on ? "إشعارات ✓" : "إشعارات";
    bellBtn.setAttribute("aria-pressed", on ? "true" : "false");
    bellBtn.setAttribute("aria-label", on ? "الإشعارات شغالة على الجهاز ده" : "تشغيل إشعارات الأسعار على الجهاز ده");
    bellBtn.title = on ? "الإشعارات شغالة على الجهاز ده" : "شغّل إشعارات الأسعار على الجهاز ده";
  }

  function onBellClick() {
    if (busy) return;
    if (!pushConfigured()) {
      banner("<div><b>الإشعارات مش متظبطة</b></div><div>جرّب تفتح الموقع من النت عادي.</div>");
      return;
    }
    openBell();
  }

  function ensureBellDialog() {
    var dlg = document.getElementById("pwBellDialog");
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.id = "pwBellDialog";
    dlg.className = "pw-bell";
    dlg.innerHTML =
      '<div class="pw-mine-head"><h3>الإشعارات</h3>' +
      '<button type="button" class="pw-mine-close" aria-label="إغلاق">×</button></div>' +
      '<div class="pw-bell-body" id="pwBellBody"></div>';
    document.body.appendChild(dlg);
    dlg.querySelector(".pw-mine-close").addEventListener("click", function () {
      dlg.close();
    });
    dlg.addEventListener("click", function (e) {
      if (e.target === dlg) dlg.close();
    });
    return dlg;
  }

  function ownerOn() {
    return !!(window.QAROURA_OWNER && window.QAROURA_OWNER.on && typeof window.QAROURA_OWNER.openBroadcast === "function");
  }

  function openBell() {
    var dlg = ensureBellDialog();
    var body = dlg.querySelector("#pwBellBody");
    var on = deviceOn();
    var n = watchCount();
    var html =
      '<div class="pw-device' + (on ? " is-on" : "") + '">' +
      '<div class="pw-device-txt"><b>الإشعارات على الجهاز ده</b><span>' +
      (on ? "شغالة — هيوصلك إشعار بأي جديد" : "مقفولة — مش هيوصلك أي إشعار") +
      "</span></div>" +
      '<button type="button" data-pw-device="' + (on ? "off" : "on") + '">' +
      (on ? "إيقاف" : "تشغيل") +
      "</button></div>";
    if (n > 0) {
      html +=
        '<button type="button" class="pw-bell-row" data-pw-mine="1"><span>متابعاتي</span>' +
        '<span class="pw-bell-sub">' + n + " عطر</span></button>";
    }
    if (window.QAROURA_SHELVES && window.PerfumeAccount && window.PerfumeAccount.ready && window.PerfumeAccount.ready()) {
      var haveN = window.QAROURA_SHELVES.count("have");
      var wantN = window.QAROURA_SHELVES.count("want");
      html +=
        '<button type="button" class="pw-bell-row" data-pw-shelves="1"><span>رفوفي</span>' +
        '<span class="pw-bell-sub">عندي ' + haveN + " · عايزه " + wantN + "</span></button>";
    }
    if (ownerOn()) {
      html +=
        '<button type="button" class="pw-bell-row" data-pw-broadcast="1"><span>إشعار لكل المشتركين</span>' +
        '<span class="pw-bell-sub">صفحة الإرسال</span></button>';
    }
    body.innerHTML = html;
    if (!dlg.open) dlg.showModal();
    bindBell(dlg);
  }

  function bindBell(dlg) {
    var body = dlg.querySelector("#pwBellBody");
    var dev = body.querySelector("[data-pw-device]");
    if (dev) {
      dev.addEventListener("click", function () {
        if (busy) return;
        busy = true;
        dev.disabled = true;
        var turningOn = dev.getAttribute("data-pw-device") === "on";
        var job = turningOn ? enableDevice(true) : disableDevice();
        job.then(function (res) {
          busy = false;
          syncBell();
          syncTopLink();
          if (turningOn && res && !res.ok) {
            dlg.close();
            banner(
              res.reason === "no_permission"
                ? "<div><b>الإشعارات مقفولة</b></div><div>من إعدادات المتصفح اسمح للموقع بالإشعارات وجرّب تاني.</div>"
                : "<div><b>مش قادر أشغّل الإشعارات دلوقتي</b></div><div>جرّب تاني بعد شوية.</div>"
            );
            return;
          }
          openBell();
          if (turningOn && res && res.ok) {
            banner("<div><b>الإشعارات شغالة</b></div><div>هيوصلك إشعار على الموبايل بأي جديد في الموقع.</div>");
          }
        });
      });
    }
    var shelvesBtn = body.querySelector("[data-pw-shelves]");
    if (shelvesBtn) {
      shelvesBtn.addEventListener("click", function () {
        dlg.close();
        window.QAROURA_SHELVES.open();
      });
    }
    var mine = body.querySelector("[data-pw-mine]");
    if (mine) {
      mine.addEventListener("click", function () {
        dlg.close();
        openMine();
      });
    }
    var bc = body.querySelector("[data-pw-broadcast]");
    if (bc) {
      bc.addEventListener("click", function () {
        dlg.close();
        window.QAROURA_OWNER.openBroadcast();
      });
    }
  }

  /* لو الإشعارات مسموحة وعندنا اشتراك، بنتأكد إن السيرفر عارف الجهاز */
  function syncDevice() {
    if (!pushSupported()) return;
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    ensureSubscription(false, false).then(function (sub) {
      if (!sub) return;
      if (!deviceOn()) setDeviceOn(true);
      api("/device", { subscription: sub.toJSON() });
      syncBell();
    });
  }


  function watchCount() {
    return Object.keys(read()).length + Object.keys(readBrands()).length;
  }

  function syncTopLink() {
    var actions = document.querySelector(".topbar-actions");
    if (!actions) return;
    if (!mineBtn) {
      mineBtn = document.createElement("button");
      mineBtn.type = "button";
      mineBtn.id = "pwMineBtn";
      mineBtn.className = "topbar-link";
      mineBtn.textContent = "متابعاتي";
      mineBtn.addEventListener("click", openMine);
      actions.insertBefore(mineBtn, actions.firstChild);
    }
    mineBtn.hidden = watchCount() === 0 && !mineBtn.getAttribute("data-server");
  }

  function ensureDialog() {
    var dlg = document.getElementById("pwMineDialog");
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.id = "pwMineDialog";
    dlg.className = "pw-mine";
    dlg.innerHTML =
      '<div class="pw-mine-head"><h3>متابعاتي</h3>' +
      '<button type="button" class="pw-mine-close" aria-label="إغلاق">×</button></div>' +
      '<div class="pw-mine-sub">الأسعار اللي متابعها. أول ما سعر أي عطر فيهم يتغير هيجيلك إشعار على الموبايل.</div>' +
      '<div class="pw-mine-list" id="pwMineList"></div>';
    document.body.appendChild(dlg);
    dlg.querySelector(".pw-mine-close").addEventListener("click", function () {
      dlg.close();
    });
    dlg.addEventListener("click", function (e) {
      if (e.target === dlg) dlg.close();
    });
    return dlg;
  }

  function serverWatches() {
    if (!pushConfigured()) return Promise.resolve(null);
    return ensureSubscription(false, false).then(function (sub) {
      if (!sub) return null;
      return fetch(PUSH.endpoint + "/list?endpoint=" + encodeURIComponent(sub.endpoint))
        .then(function (r) {
          return r.json();
        })
        .then(function (j) {
          return j && j.ok ? j.watches : null;
        })
        .catch(function () {
          return null;
        });
    });
  }

  /* بننزّل المتابعات اللي على السيرفر للجهاز ده، عشان الصفحة تعكس الحقيقة
     حتى لو المستخدم مسح بيانات المتصفح. */
  function syncFromServer() {
    if (!pushConfigured()) return;
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    serverWatches().then(function (server) {
      if (!server || !server.length) return;
      var all = read();
      var changed = false;
      if (server.brands && server.brands.length) {
        var lb = readBrands();
        var changedB = false;
        server.brands.forEach(function (b) {
          if (!lb[b.key]) {
            lb[b.key] = { name: b.name, at: Date.now() };
            changedB = true;
          }
        });
        if (changedB) writeBrands(lb);
      }
      server.forEach(function (w) {
        if (isOff(w.id)) return;
        markServer(w.id, true);
        if (!all[w.id]) {
          all[w.id] = { price: w.price || 0, at: Date.now(), name: w.name };
          changed = true;
        }
      });
      if (changed) write(all);
      syncTopLink();
    });
  }

  function openMine() {
    var dlg = ensureDialog();
    var list = dlg.querySelector("#pwMineList");
    list.innerHTML = '<div class="pw-mine-empty">بنجيب المتابعات…</div>';
    if (!dlg.open) dlg.showModal();
    serverWatches().then(function (server) {
      renderMine(list, server);
    });
  }

  function bindDeviceCard(list) {
    var b = list.querySelector("[data-pw-device]");
    if (!b) return;
    b.addEventListener("click", function () {
      if (busy) return;
      busy = true;
      b.disabled = true;
      var turningOn = b.getAttribute("data-pw-device") === "on";
      var job = turningOn ? enableDevice(true) : disableDevice();
      job.then(function (res) {
        busy = false;
        syncBell();
        syncTopLink();
        openMine();
        if (turningOn && res && !res.ok) {
          banner(
            res.reason === "no_permission"
              ? "<div><b>الإشعارات مقفولة</b></div><div>من إعدادات المتصفح اسمح للموقع بالإشعارات وجرّب تاني.</div>"
              : "<div><b>مش قادر أشغّل الإشعارات دلوقتي</b></div><div>جرّب تاني بعد شوية.</div>"
          );
        }
      });
    });
  }

  function renderMine(list, server) {
    var local = read();
    var rows = [];
    var seen = {};
    var serverIds = {};

    if (server) {
      server.forEach(function (w) {
        if (isOff(w.id)) return;
        serverIds[w.id] = 1;
        seen[w.id] = 1;
        rows.push({ id: w.id, name: w.name || w.id, serverPrice: w.price, onServer: true });
      });
    }
    Object.keys(local).forEach(function (id) {
      if (seen[id]) return;
      seen[id] = 1;
      rows.push({ id: id, name: local[id].name || id, onServer: !!serverIds[id] });
    });

    mineBtn.setAttribute("data-server", server && server.length ? "1" : "");
    mineBtn.hidden = rows.length === 0;

    var devOn = deviceOn();
    var card =
      '<div class="pw-device' + (devOn ? " is-on" : "") + '">' +
      '<div class="pw-device-txt"><b>الإشعارات على الجهاز ده</b><span>' +
      (devOn ? "شغالة — هيوصلك إشعار بأي جديد" : "مقفولة — مش هيوصلك أي إشعار") +
      "</span></div>" +
      '<button type="button" data-pw-device="' + (devOn ? "off" : "on") + '">' +
      (devOn ? "إيقاف" : "تشغيل") +
      "</button></div>";

    if (!rows.length && !Object.keys(readBrands()).length) {
      list.innerHTML =
        card +
        '<div class="pw-mine-empty">' +
        (devOn
          ? "مفيش عطور متابعة لسه.<br>افتح أي عطر ودوس «بلّغني لو السعر اتغير»."
          : "مفيش عطور متابعة لسه.<br>شغّل الإشعارات فوق، وبعدها افتح أي عطر ودوس «بلّغني لو السعر اتغير».") +
        "</div>";
      bindDeviceCard(list);
      return;
    }

    var html = card;
    if (!server) {
      html +=
        '<div class="pw-mine-note">الإشعارات مش متفعّلة على الجهاز ده، فالمتابعة شغالة هنا بس: بنقارن السعر كل مرة تفتح الصفحة.</div>';
    }
    rows.forEach(function (r) {
      var p = perfumeById(r.id);
      var name = p ? p.name : r.name;
      var brand = p ? p.brand || p.brandEn || "" : "";
      var price = p && p.price ? p.price : r.serverPrice || 0;
      var img = p && p.image ? p.image : "";
      var meta = brand ? esc(brand) + " · " : "";
      meta += price ? "السعر الحالي " + fmtPrice(price) + " ج.م" : "السعر مش معروف";
      html +=
        '<div class="pw-mine-row" data-id="' + esc(r.id) + '">' +
        (img ? '<img class="pw-mine-img" src="' + esc(img) + '" alt="" loading="lazy">' : '<span class="pw-mine-img"></span>') +
        '<div class="pw-mine-txt">' +
        '<div class="pw-mine-name" data-pw-open="' + esc(r.id) + '">' + esc(name) + "</div>" +
        '<div class="pw-mine-meta">' + meta + "</div>" +
        "</div>" +
        '<button type="button" class="pw-mine-off" data-pw-off="' + esc(r.id) + '">إلغاء المتابعة</button>' +
        "</div>";
    });
    /* براندات متابعة */
    var localBrands = readBrands();
    if (server && server.brands) {
      server.brands.forEach(function (b) {
        if (!localBrands[b.key]) localBrands[b.key] = { name: b.name };
      });
    }
    Object.keys(localBrands).forEach(function (k) {
      html +=
        '<div class="pw-mine-row" data-brand="' + esc(k) + '">' +
        '<div class="pw-mine-txt">' +
        '<div class="pw-mine-name">جديد من ' + esc(localBrands[k].name || k) + "</div>" +
        '<div class="pw-mine-meta">إشعار أول ما ينزل عطر جديد من البراند ده</div>' +
        "</div>" +
        '<button type="button" class="pw-mine-off" data-pw-brand-off="' + esc(k) + '">إلغاء المتابعة</button>' +
        "</div>";
    });

    list.innerHTML = html;
    bindDeviceCard(list);

    Array.prototype.forEach.call(list.querySelectorAll("[data-pw-brand-off]"), function (el) {
      el.addEventListener("click", function () {
        var k = el.getAttribute("data-pw-brand-off");
        el.disabled = true;
        el.textContent = "بنشيل…";
        unfollowBrand(k).then(function () {
          var row = el.closest(".pw-mine-row");
          if (row && row.parentNode) row.parentNode.removeChild(row);
          syncTopLink();
          if (!list.querySelector(".pw-mine-row")) {
            list.innerHTML = '<div class="pw-mine-empty">مفيش عطور متابعة لسه.</div>';
          }
        });
      });
    });

    Array.prototype.forEach.call(list.querySelectorAll("[data-pw-open]"), function (el) {
      el.addEventListener("click", function () {
        var id = el.getAttribute("data-pw-open");
        var dlg = document.getElementById("pwMineDialog");
        if (dlg) dlg.close();
        document.dispatchEvent(new CustomEvent("perfume-open", { detail: { id: id } }));
      });
    });

    Array.prototype.forEach.call(list.querySelectorAll("[data-pw-off]"), function (el) {
      el.addEventListener("click", function () {
        var id = el.getAttribute("data-pw-off");
        var row = el.closest(".pw-mine-row");
        el.disabled = true;
        el.textContent = "بنشيل…";
        var all = read();
        delete all[id];
        write(all);
        markOff(id, true);
        var p = perfumeById(id) || { id: id };
        unsubscribeOnServer(p).then(function () {
          if (row && row.parentNode) row.parentNode.removeChild(row);
          transient[id] = "";
          syncTopLink();
          if (!list.querySelector(".pw-mine-row")) {
            list.innerHTML = '<div class="pw-mine-empty">مفيش عطور متابعة لسه.</div>';
          }
        });
      });
    });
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

  document.addEventListener("qaroura-owner", function () {
    syncTopLink();
  });

  document.addEventListener("perfume-open", function (e) {
    if (e.detail && e.detail.id) lastId = e.detail.id;
  });

  function start() {
    injectCss();
    syncTopLink();
    syncBell();
    syncDevice();
    syncFromServer();
    watch();
    checkChanges();
    syncPending();
    var dlg = document.getElementById("detailDialog");
    if (dlg && dlg.open) inject();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
