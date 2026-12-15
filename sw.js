/* Механіка: service worker додатка.
   Він нічого не кешує з навчальних матеріалів: сторінки завжди беруться з мережі,
   а без інтернету показується сторінка «Немає інтернету».
   Також він показує сповіщення, які надсилає сервер (через Firebase Cloud Messaging). */
'use strict';

var VERSION = 'app-1';
var OFFLINE = 'offline.html';
var SHELL = [OFFLINE, 'img/app/icon-192.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

// Лише переходи між сторінками цього сайту. Усе інше (вхід Google, сервер, файли) браузер робить сам, як і раніше.
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.mode !== 'navigate' || req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(fetch(req).catch(function () {
    return caches.match(OFFLINE).then(function (r) { return r || Response.error(); });
  }));
});

/* ---------- сповіщення ---------- */
function sameSite(link) {
  try {
    var u = new URL(link || '', self.registration.scope);
    if (u.origin === self.location.origin && u.href.indexOf(self.registration.scope) === 0) return u.href;
  } catch (e) { /* ігноруємо */ }
  return new URL('portal/', self.registration.scope).href;
}

self.addEventListener('push', function (e) {
  var p = {};
  try { p = e.data ? e.data.json() : {}; } catch (err) { p = { data: { body: e.data ? e.data.text() : '' } }; }
  var d = p.data || {}, n = p.notification || {};
  var title = n.title || d.title || 'Механіка';
  var opts = {
    body: n.body || d.body || '',
    icon: new URL('img/app/icon-192.png', self.registration.scope).href,
    tag: d.tag || undefined,
    renotify: !!d.tag,
    data: { link: sameSite(d.link || (p.fcmOptions && p.fcmOptions.link)) },
    lang: 'uk'
  };
  e.waitUntil(self.registration.showNotification(title, opts));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var link = (e.notification.data && e.notification.data.link) || sameSite('');
  var title = e.notification.title;
  // Якщо сайт уже відкрито, не перериваємо роботу (тест, 3D-хол): показуємо підказку з посиланням.
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.url.indexOf(self.registration.scope) === 0 && 'focus' in c) {
        c.postMessage({ type: 'push-open', title: title, link: link });
        return c.focus();
      }
    }
    return self.clients.openWindow(link);
  }));
});
