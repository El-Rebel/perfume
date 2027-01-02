/* كتالوج العطور — Service Worker
   بيخلي الموقع يفتح بسرعة من الشاشة الرئيسية ويشتغل لو النت قطع.
   لما الكود يتحدث، غيّر رقم VERSION عشان المتصفح ينزّل النسخة الجديدة. */
var VERSION = "2027-01-01-77";




var STATIC = "perfume-static-" + VERSION;
var PAGE = "perfume-page-" + VERSION;

var PRECACHE = [
  "./",
  "index.html",
  "styles.css",
  "brand.css",
  "motion.css",
  "data.js",
  "notes-data.js",
  "brands-data.js",
  "app.js",
  "motion.js",
  "smart.js",
  "smart-photo.js",
  "bagira.js",
  "catalog-boot.js",
  "account.js",
  "perfume-extras.js",
  "perfume-smart.js",
  "perfume-guide.js",
  "perfume-ocr.js",
  "buy-links.js",
  "store-prices-data.js",
  "price-history.js",
  "price-history-ui.js",
  "store-prices.js",
  "weather-pick.js",
  "shelves.js",
  "price-watch.js",
  "push-config.js",
  "push-admin.js",
  "manifest.json",
  "icons/icon-16.png",
  "icons/icon-32.png",
  "icons/icon-48.png",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
  "icons/icon-maskable-512.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    (async function () {
      var cache = await caches.open(STATIC);
      await Promise.all(
        PRECACHE.map(function (url) {
          return cache.add(new Request(url, { cache: "reload" })).catch(function () {});
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    (async function () {
      var keys = await caches.keys();
      await Promise.all(
        keys
          .filter(function (k) {
            return k !== STATIC && k !== PAGE;
          })
          .map(function (k) {
            return caches.delete(k);
          })
      );
      await self.clients.claim();
    })()
  );
});

function timedFetch(request, ms) {
  return new Promise(function (resolve, reject) {
    var timer = setTimeout(function () {
      reject(new Error("timeout"));
    }, ms);
    fetch(request).then(
      function (res) {
        clearTimeout(timer);
        resolve(res);
      },
      function (err) {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function networkFirst(request) {
  var cache = await caches.open(PAGE);
  try {
    var fresh = await timedFetch(request, 4000);
    if (fresh && fresh.ok) cache.put(request, fresh.clone());
    return fresh;
  } catch (e) {
    var hit = (await cache.match(request)) || (await caches.match(request, { ignoreSearch: true }));
    if (hit) return hit;
    var shell = (await caches.match("index.html")) || (await caches.match("./"));
    if (shell) return shell;
    return new Response("مفيش اتصال بالنت", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}

async function staleWhileRevalidate(request) {
  var cache = await caches.open(STATIC);
  var cached = await cache.match(request);
  var network = fetch(request)
    .then(function (res) {
      if (res && res.ok) cache.put(request, res.clone());
      return res;
    })
    .catch(function () {
      return null;
    });
  if (cached) return cached;
  var fresh = await network;
  if (fresh) return fresh;
  var any = await caches.match(request, { ignoreSearch: true });
  if (any) return any;
  return new Response("", { status: 504 });
}

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;

  var url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf("sw.js") !== -1) return;

  if (req.mode === "navigate") {
    event.respondWith(networkFirst(req));
    return;
  }
  if (/\.(?:js|css|json)$/i.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(req));
  }
});

/* ------------------------------------------------------------------ *
 * إشعارات السعر: الخدمة دي بتستقبل الإشعار من السيرفر وهي مقفولة،
 * وبتفتح العطر نفسه لما المستخدم يدوس عليه.
 * ------------------------------------------------------------------ */

self.addEventListener("push", function (event) {
  var data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    try {
      data = { body: event.data ? event.data.text() : "" };
    } catch (e2) {
      data = {};
    }
  }
  var title = data.title || "قارورة Qaroura";
  var body = data.body || "في جديد في الأسعار";
  var url = data.url || "./";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: body,
      dir: "rtl",
      lang: "ar",
      icon: "icons/icon-192.png",
      badge: "icons/icon-192.png",
      tag: data.tag || "qaroura-price",
      renotify: false,
      data: { url: url }
    })
  );
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var target = (event.notification.data && event.notification.data.url) || "./";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (c.url.indexOf(target.split("#")[0]) === 0) {
          if (c.navigate) return c.navigate(target).then(function () { return c.focus(); });
          return c.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
    })
  );
});
