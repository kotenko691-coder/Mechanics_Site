/* Механіка як додаток на телефоні:
   1) реєструє service worker (sw.js у корені сайту);
   2) кнопки «Встановити застосунок» ([data-install]) і невелика пропозиція внизу екрана на телефоні;
   3) MechPush: дозвіл на сповіщення й адреса пристрою для сповіщень (Firebase Cloud Messaging).
   Якщо браузер чогось не вміє, сайт працює як раніше. */
(function () {
  'use strict';

  var me = document.currentScript;
  var BASE = me ? me.src.replace(/app\.js(\?.*)?$/, '') : '';
  var FB = {
    apiKey: 'AIzaSyC1J4G_RZJ7HjF1uVc5ceCz5D7TX_6zBpg',
    authDomain: 'mechanics-hall.firebaseapp.com',
    projectId: 'mechanics-hall',
    messagingSenderId: '216048313188',
    appId: '1:216048313188:web:c003832219fcf1dd33d071'
  };
  var FB_VER = '10.12.2';

  var ua = navigator.userAgent || '';
  var IOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var PHONE = IOS || /Android|Mobi/i.test(ua);
  function standalone() {
    return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  }
  function ls(k, v) {
    try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* без сховища */ }
    return null;
  }

  /* ---------- service worker ---------- */
  var swReady = null;
  if ('serviceWorker' in navigator && BASE && location.protocol === 'https:') {
    swReady = navigator.serviceWorker.register(BASE + 'sw.js', { scope: BASE }).catch(function () { return null; });
    navigator.serviceWorker.addEventListener('message', function (e) {
      if (e.data && e.data.type === 'push-open') toast(e.data.title, e.data.link);
    });
  }

  /* ---------- стилі (свої, щоб не чіпати style.css) ---------- */
  var css = '' +
    '.app-ov{position:fixed;inset:0;background:rgba(10,20,40,.55);z-index:10000;display:flex;align-items:flex-end;justify-content:center}' +
    '@media(min-width:600px){.app-ov{align-items:center}}' +
    '.app-dlg{background:#fff;color:#12284a;width:100%;max-width:420px;border-radius:14px 14px 0 0;padding:20px 20px 24px;font-family:Arial,sans-serif;line-height:1.5;box-shadow:0 -6px 30px rgba(0,0,0,.25)}' +
    '@media(min-width:600px){.app-dlg{border-radius:14px}}' +
    '.app-dlg h3{margin:0 0 10px;font-size:19px;display:flex;align-items:center;gap:10px}' +
    '.app-dlg h3 img{width:36px;height:36px;border-radius:8px}' +
    '.app-dlg ol{margin:6px 0 14px;padding-left:22px}.app-dlg li{margin:6px 0}' +
    '.app-dlg .app-sh{display:inline-block;vertical-align:-4px;width:20px;height:20px}' +
    '.app-btns{display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap}' +
    '.app-b{background:#12284a;color:#fff;border:0;border-radius:8px;padding:11px 18px;font-size:15px;cursor:pointer;font-family:inherit}' +
    '.app-b.sec{background:#e4e9f1;color:#12284a}' +
    '.app-bar{position:fixed;left:10px;right:10px;bottom:10px;z-index:9999;background:#12284a;color:#fff;border-radius:12px;padding:10px 10px 10px 12px;display:flex;align-items:center;gap:10px;font-family:Arial,sans-serif;font-size:14px;line-height:1.35;box-shadow:0 6px 24px rgba(0,0,0,.3)}' +
    '.app-bar img{width:38px;height:38px;border-radius:9px;flex:none}' +
    '.app-bar span{flex:1}' +
    '.app-bar .app-b{background:#f5a300;color:#12284a;font-weight:700;padding:9px 12px;flex:none}' +
    '.app-bar .app-x{background:none;border:0;color:#fff;font-size:22px;line-height:1;padding:4px 6px;cursor:pointer;flex:none}' +
    '.app-toast{position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:10001;background:#12284a;color:#fff;border-radius:10px;padding:10px 14px;font-family:Arial,sans-serif;font-size:14px;max-width:92vw;box-shadow:0 6px 24px rgba(0,0,0,.3)}' +
    '.app-toast a{color:#f5a300;margin-left:10px;font-weight:700}' +
    '[data-install][hidden]{display:none!important}';
  function addCss() {
    if (document.getElementById('app-css')) return;
    var s = document.createElement('style'); s.id = 'app-css'; s.textContent = css; document.head.appendChild(s);
  }

  /* ---------- встановлення ---------- */
  var deferred = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    refreshButtons();
  });
  window.addEventListener('appinstalled', function () {
    deferred = null; ls('app-installed', '1'); refreshButtons(); hideBar();
  });

  var SHARE_SVG = '<svg class="app-sh" viewBox="0 0 24 24" fill="none" stroke="#1a73e8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5"/><path d="M6 11H5v10h14V11h-1"/></svg>';

  function dialog(html, buttons) {
    addCss();
    var ov = document.createElement('div');
    ov.className = 'app-ov';
    ov.innerHTML = '<div class="app-dlg" role="dialog" aria-modal="true">' + html + '<div class="app-btns"></div></div>';
    var row = ov.querySelector('.app-btns');
    (buttons || [['Зрозуміло', null]]).forEach(function (b, i) {
      var el = document.createElement('button');
      el.type = 'button'; el.className = 'app-b' + (i ? ' sec' : ''); el.textContent = b[0];
      el.onclick = function () { ov.remove(); if (b[1]) b[1](); };
      row.appendChild(el);
    });
    ov.addEventListener('click', function (e) { if (e.target === ov) ov.remove(); });
    document.body.appendChild(ov);
    var f = row.querySelector('button'); if (f) f.focus();
  }

  var HEAD = '<h3><img src="' + BASE + 'img/app/icon-192.png" alt="">Встановити «Механіку»</h3>';

  function install() {
    if (standalone()) { dialog(HEAD + '<p>Додаток уже встановлено, ви зараз у ньому.</p>'); return; }
    if (deferred) {
      var d = deferred; deferred = null;
      d.prompt();
      (d.userChoice || Promise.resolve({})).then(function (c) {
        if (c && c.outcome === 'accepted') { ls('app-installed', '1'); hideBar(); }
        refreshButtons();
      });
      return;
    }
    if (IOS) {
      var safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|YaBrowser|OPiOS/.test(ua);
      dialog(HEAD + (safari ? '' : '<p><b>Відкрийте цей сайт у Safari</b>: на iPhone встановити додаток можна лише з нього.</p>') +
        '<ol><li>Натисніть кнопку «Поділитися» ' + SHARE_SVG + ' внизу екрана (на iPad угорі).</li>' +
        '<li>Прокрутіть список і оберіть «На початковий екран».</li>' +
        '<li>Натисніть «Додати». Іконка «Механіка» з’явиться серед ваших програм.</li></ol>' +
        '<p>Сповіщення на iPhone приходять лише тоді, коли сайт відкрито з цієї іконки.</p>');
      return;
    }
    dialog(HEAD + '<ol><li>Відкрийте меню браузера (три крапки ⋮ угорі праворуч).</li>' +
      '<li>Оберіть «Встановити додаток» або «Додати на головний екран».</li>' +
      '<li>Підтвердьте. Іконка «Механіка» з’явиться на екрані.</li></ol>' +
      '<p>Найпростіше це зробити в Chrome. Якщо такого пункту немає, оновіть браузер.</p>');
  }

  function refreshButtons() {
    var hide = standalone();
    Array.prototype.forEach.call(document.querySelectorAll('[data-install]'), function (b) { b.hidden = hide; });
  }

  // Невелика пропозиція внизу екрана: лише на телефоні, не в додатку, не частіше ніж раз на 10 днів після «×»
  var bar = null;
  function hideBar() { if (bar) { bar.remove(); bar = null; } }
  function maybeBar() {
    if (!PHONE || standalone() || ls('app-installed')) return;
    if (document.body && document.body.getAttribute('data-no-appbar') !== null) return;
    var t = Number(ls('app-bar-off') || 0);
    if (t && Date.now() - t < 10 * 864e5) return;
    addCss();
    bar = document.createElement('div');
    bar.className = 'app-bar';
    bar.innerHTML = '<img src="' + BASE + 'img/app/icon-192.png" alt=""><span>Встановіть «Механіку» як додаток: іконка на екрані й сповіщення.</span>' +
      '<button type="button" class="app-b">Встановити</button><button type="button" class="app-x" aria-label="Закрити">×</button>';
    bar.querySelector('.app-b').onclick = function () { hideBar(); install(); };
    bar.querySelector('.app-x').onclick = function () { ls('app-bar-off', String(Date.now())); hideBar(); };
    document.body.appendChild(bar);
  }

  function toast(text, link) {
    addCss();
    var t = document.createElement('div');
    t.className = 'app-toast'; t.setAttribute('role', 'status');
    t.textContent = text || 'Нове сповіщення';
    if (link) { var a = document.createElement('a'); a.href = link; a.textContent = 'Відкрити'; t.appendChild(a); }
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 8000);
  }

  function wire() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-install]'), function (b) {
      if (b.__app) return; b.__app = 1;
      b.addEventListener('click', function (e) { e.preventDefault(); install(); });
    });
    refreshButtons();
    setTimeout(maybeBar, 1500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();

  /* ---------- сповіщення ---------- */
  function loadScript(src) {
    return new Promise(function (ok, bad) {
      var s = document.createElement('script'); s.src = src; s.async = true;
      s.onload = ok; s.onerror = function () { bad(new Error('LOAD')); };
      document.head.appendChild(s);
    });
  }
  var msgP = null;
  function messaging() {
    if (msgP) return msgP;
    var u = 'https://www.gstatic.com/firebasejs/' + FB_VER + '/';
    msgP = (window.firebase && firebase.messaging ? Promise.resolve() :
      loadScript(u + 'firebase-app-compat.js').then(function () { return loadScript(u + 'firebase-messaging-compat.js'); }))
      .then(function () {
        var app;
        try { app = firebase.app('mech-push'); } catch (e) { app = firebase.initializeApp(FB, 'mech-push'); }
        return firebase.messaging(app);
      });
    msgP.catch(function () { msgP = null; });
    return msgP;
  }

  // 'ok' | 'ios-install' (iPhone: спершу встановити) | 'no' (браузер не вміє) | 'denied' (заборонено в налаштуваннях)
  function pushState() {
    if (IOS && !standalone()) return 'ios-install';
    if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window) || !swReady) return 'no';
    if (Notification.permission === 'denied') return 'denied';
    return 'ok';
  }

  function deviceName() {
    if (IOS) return /iPad/.test(ua) ? 'iPad' : 'iPhone';
    if (/Android/.test(ua)) return 'Android';
    if (/Windows/.test(ua)) return 'Windows';
    if (/Mac/.test(ua)) return 'Mac';
    return 'Інший';
  }

  // Повертає адресу пристрою для сповіщень. ask=true: можна показати запит дозволу (лише після натискання кнопки).
  function getToken(ask) {
    if (pushState() !== 'ok') return Promise.reject(new Error('PUSH_' + pushState().toUpperCase()));
    var perm = Notification.permission === 'granted' ? Promise.resolve('granted') :
      (ask ? new Promise(function (ok) { var r = Notification.requestPermission(ok); if (r && r.then) r.then(ok); }) : Promise.resolve('default'));
    return perm.then(function (p) {
      if (p !== 'granted') throw new Error(p === 'denied' ? 'PUSH_DENIED' : 'PUSH_LATER');
      return Promise.all([swReady.then(function (r) { if (!r) throw new Error('PUSH_NO'); return navigator.serviceWorker.ready; }), messaging()]);
    }).then(function (x) {
      return x[1].getToken({ serviceWorkerRegistration: x[0] });
    }).then(function (tok) {
      if (!tok) throw new Error('PUSH_NO_TOKEN');
      return tok;
    });
  }

  function dropToken() {
    return messaging().then(function (m) { return m.deleteToken(); }).catch(function () { return false; });
  }

  window.MechApp = { install: install, standalone: standalone, ios: IOS, phone: PHONE, toast: toast };
  window.MechPush = { state: pushState, getToken: getToken, dropToken: dropToken, device: deviceName };
})();
