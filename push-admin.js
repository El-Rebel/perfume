/*!
 * إشعار لكل المشتركين — لصاحب الموقع بس.
 *
 * الملف ده مش بيضيف أي حاجة في الشريط العلوي. وظيفته:
 *   - يعرف إذا كان اللي فاتح الموقع هو صاحب الموقع (بالإيميل).
 *   - يسلّم مفتاح فتح صفحة الإرسال لبقية الموقع: window.QAROURA_OWNER
 *     والجرس في الشريط بيعرض سطر «إشعار لكل المشتركين» لصاحب الموقع بس.
 *
 * السيرفر نفسه بيرفض أي حد غير صاحب الموقع، فالزر مش هو الحماية.
 */
(function () {
  "use strict";

  var ADMIN_EMAIL = String(window.QAROURA_ADMIN_EMAIL || "ahmedragaey889@gmail.com").toLowerCase();
  var PUSH = window.QAROURA_PUSH || {};
  var SDK = "https://www.gstatic.com/firebasejs/10.12.2/";
  var FIREBASE_CONFIG = {
    apiKey: "AIzaSyD422vDqaqH-_7koxj3wE7Ry8g_v5w1Ntk",
    authDomain: "perfume-46fd5.firebaseapp.com",
    projectId: "perfume-46fd5",
    storageBucket: "perfume-46fd5.firebasestorage.app",
    messagingSenderId: "603877209438",
    appId: "1:603877209438:web:26f3d6838e9f34dbeb8bcf"
  };

  var auth = null;
  var busy = false;

  window.QAROURA_OWNER = { on: false, openBroadcast: openBroadcast };

  function note(text) {
    var el = document.getElementById("qarouraBroadcastNote");
    if (!el) {
      el = document.createElement("div");
      el.id = "qarouraBroadcastNote";
      el.style.cssText =
        "position:fixed;left:10px;right:10px;bottom:14px;z-index:9999;background:#241914;color:#fdf8ec;" +
        "border-radius:12px;padding:11px 14px;font-family:inherit;font-size:12px;line-height:1.7;text-align:center";
      document.body.appendChild(el);
    }
    el.textContent = text;
    if (text) {
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 6000);
    }
  }

  function openBroadcast() {
    if (busy || !auth || !auth.currentUser) return;
    busy = true;
    note("");
    var win = null;
    try {
      win = window.open("", "_blank");
    } catch (e) {
      win = null;
    }
    auth.currentUser
      .getIdToken()
      .then(function (token) {
        return fetch(PUSH.endpoint + "/broadcast/login", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ idToken: token })
        });
      })
      .then(function (res) {
        return res.json();
      })
      .then(function (j) {
        if (j && j.ok && j.url) {
          if (win && !win.closed) win.location = j.url;
          else window.location.href = j.url;
        } else {
          if (win && !win.closed) win.close();
          note("مش قادر أفتح الصفحة دلوقتي. جرّب تاني.");
        }
      })
      .catch(function () {
        if (win && !win.closed) win.close();
        note("مشكلة في النت. جرّب تاني.");
      })
      .then(function () {
        busy = false;
      });
  }

  function boot() {
    if (!PUSH.endpoint) return;
    Promise.all([import(SDK + "firebase-app.js"), import(SDK + "firebase-auth.js")])
      .then(function (mods) {
        var appMod = mods[0];
        var authMod = mods[1];
        var app = appMod.getApps && appMod.getApps().length ? appMod.getApps()[0] : appMod.initializeApp(FIREBASE_CONFIG);
        auth = authMod.getAuth(app);
        authMod.onAuthStateChanged(auth, function (user) {
          var isAdmin = !!(user && String(user.email || "").toLowerCase() === ADMIN_EMAIL);
          window.QAROURA_OWNER.on = isAdmin;
          document.dispatchEvent(new CustomEvent("qaroura-owner", { detail: { on: isAdmin } }));
        });
      })
      .catch(function () {
        /* من غير الحساب: مفيش سطر الإرسال، والباقي شغال عادي */
      });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
