/*!
 * إشعارات المشتركين — زر صاحب الموقع بس.
 * بيظهر في فوتر الموقع لما يكون مسجّل دخول بإيميل صاحب الموقع،
 * وبيعمل لينك قصير المدة يفتح صفحة الإرسال على السيرفر.
 * أي حد تاني مش شايف الزر، والسيرفر نفسه بيرفض أي حد غيره.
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

  var btn = null;
  var busy = false;

  function ensureStyle() {
    if (document.getElementById("qarouraOwnerStyle")) return;
    var st = document.createElement("style");
    st.id = "qarouraOwnerStyle";
    st.textContent =
      ".topbar-actions.qaroura-owner{column-gap:4px !important}" +
      "#qarouraBroadcastBtn{padding:0;background:none;border:0;font-size:11.5px;letter-spacing:-.1px}";
    document.head.appendChild(st);
  }

  function ensureButton() {
    if (btn) return btn;
    ensureStyle();
    var actions = document.querySelector(".topbar-actions");
    if (!actions) return null;
    btn = document.createElement("button");
    btn.type = "button";
    btn.id = "qarouraBroadcastBtn";
    btn.className = "topbar-link";
    btn.textContent = "إشعار";
    btn.title = "إشعار لكل المشتركين";
    btn.style.display = "none";
    btn.addEventListener("click", open);
    actions.insertBefore(btn, actions.firstChild);
    return btn;
  }

  function show(on) {
    var el = on ? ensureButton() : btn;
    if (!el) return;
    el.style.display = on ? "" : "none";
    var actions = document.querySelector(".topbar-actions");
    if (actions) actions.classList.toggle("qaroura-owner", !!on);
    document.dispatchEvent(new CustomEvent("qaroura-owner", { detail: { on: on } }));
  }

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

  function open() {
    if (busy) return;
    busy = true;
    note("");
    var win = null;
    try {
      win = window.open("", "_blank");
    } catch (e) {
      win = null;
    }
    if (btn) btn.textContent = "بيفتح…";

    auth
      .currentUser.getIdToken()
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
        if (btn) btn.textContent = "إشعار";
      });
  }

  var auth = null;

  function boot() {
    if (!PUSH.endpoint || !window.firebase) {
      /* بنكمّل من غير ما نلمس حاجة لو الحساب مش محمّل */
    }
    Promise.all([import(SDK + "firebase-app.js"), import(SDK + "firebase-auth.js")])
      .then(function (mods) {
        var appMod = mods[0];
        var authMod = mods[1];
        var app = appMod.getApps && appMod.getApps().length ? appMod.getApps()[0] : appMod.initializeApp(FIREBASE_CONFIG);
        auth = authMod.getAuth(app);
        authMod.onAuthStateChanged(auth, function (user) {
          var isAdmin = !!(user && String(user.email || "").toLowerCase() === ADMIN_EMAIL);
          show(isAdmin);
          if (!isAdmin) {
            var el = document.getElementById("qarouraBroadcastNote");
            if (el) el.textContent = "";
          }
        });
      })
      .catch(function () {
        /* مش مشكلة: الزر مش بيظهر وخلاص */
      });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
