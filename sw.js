/* كتالوج العطور — Service Worker
   بيخلي الموقع يفتح بسرعة من الشاشة الرئيسية ويشتغل لو النت قطع.
   لما الكود يتحدث، غيّر رقم VERSION عشان المتصفح ينزّل النسخة الجديدة. */
var VERSION = "2026-12-31-80";




var STATIC = "perfume-static-" + VERSION;
var PAGE = "perfume-page-" + VERSION;

var PRECACHE = [
  "./",
  "index.html",
  "styles.css",
  "brand.css",
  "data.js",
  "app.js",
  "catalog-boot.js",
  "account.js",
  "perfume-extras.js",
  "perfume-smart.js",
  "perfume-ocr.js",
  "buy-links.js",
  "price-watch.js",
  "manifest.json",
  "icons/icon-192.png",
  "icons/icon-512.png"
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
