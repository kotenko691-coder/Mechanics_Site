/* Кабінет студента: вхід через Google, реєстрація, лекції, прогрес, кабінет викладача.
   Усі дані та лекції приходять із сервера Apps Script тільки після перевірки входу. */
(function () {
  'use strict';

  var CFG = window.PORTAL || {};
  var $ = function (s) { return document.querySelector(s); };

  var token = '';
  try { token = sessionStorage.getItem('portalToken') || ''; } catch (e) { /* без сховища теж працює */ }

  var me = null;          // відповідь сервера на «me»
  var items = [];         // лекції поточної групи
  var viewGroup = '';     // група, яку дивиться викладач
  var current = null;     // відкрита лекція
  var blobUrl = null;

  var ERR = {
    AUTH: 'Сеанс завершився. Увійдіть знову.',
    BAD_MARK: 'Оберіть оцінку від 1 до 5.',
    BAD_ROW: 'Відгук не знайдено.',
    BAD_POINTS: 'Перевірте бали: потрібне число від -1000 до 1000 і назва завдання.',
    BAD_EMAIL: 'Перевірте пошту: вона має виглядати як name@gmail.com.',
    BAD_NAME: 'Напишіть прізвище та ім’я (не менше 3 символів).',
    BAD_GROUP: 'Оберіть групу зі списку.',
    BAD_CODE: 'Невірний код семестру. Запитайте його у викладача.',
    BLOCKED: 'Доступ закрито. Зверніться до викладача.',
    NOT_REGISTERED: 'Спочатку пройдіть реєстрацію.',
    FORBIDDEN: 'Ця дія недоступна.',
    TOO_BIG: 'Файл завеликий для перегляду тут.',
    NETWORK: 'Немає зв’язку із сервером. Спробуйте ще раз.',
    NO_KEY: 'Для цього тесту ще немає ключа відповідей. Викладач скоро його додасть.',
    NOT_TEST: 'Цей файл не є тестом.',
    NO_ATTEMPT: 'Тест не відкрито. Відкрийте його ще раз.',
    BAD_FILES: 'Додайте від 1 до 6 файлів.',
    BAD_FILE_TYPE: 'Цей тип файлу не підходить. Підійдуть фото, PDF або Word.',
    BAD_WORK: 'Напишіть назву роботи.',
    BAD_GRADE: 'Впишіть оцінку.',
    OWNER_PREVIEW: 'У режимі викладача це недоступно: здає лише студент.',
    NOT_FOUND: 'Запис не знайдено. Оновіть сторінку.',
    NOT_STARTED: 'Студент ще не відкривав цю роботу, тож дозволяти нічого не треба.',
    UPLOADS_OFF: 'Здачу файлів прибрано. Практичну розв’язуйте прямо на сторінці роботи.',
    CLASS_OFF: 'Служба Google Класу на сервері ще не ввімкнена.',
    BAD_COURSE: 'Такого класу немає серед ваших активних класів у Google Класі. Оновіть сторінку.',
    NOT_OPEN: 'Цей матеріал ще не відкрито. Викладач відкриє його пізніше.',
    PUSH_OFF: 'Сповіщення поки не налаштовані. Спробуйте пізніше.',
    BAD_TEXT: 'Напишіть текст оголошення.',
    BAD_TOKEN: 'Не вдалося увімкнути сповіщення на цьому пристрої. Спробуйте ще раз.',
    PUSH_NO_TOKEN: 'Не вдалося увімкнути сповіщення на цьому пристрої. Спробуйте ще раз.',
    PUSH_NO: 'Цей браузер не вміє показувати сповіщення.'
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- запити до сервера ---------- */
  var LOADING = {
    me: 'Входимо в кабінет…', register: 'Реєструємо…', lectures: 'Завантажуємо лекції…',
    lecture: 'Відкриваємо лекцію…', done: 'Зберігаємо…', admin: 'Завантажуємо список студентів…',
    admin_status: 'Зберігаємо…', admin_code: 'Зберігаємо…', admin_points: 'Зберігаємо…', rating: 'Рахуємо рейтинг…',
    test_open: 'Відкриваємо тест…', test_submit: 'Перевіряємо відповіді…', my_grades: 'Збираємо ваші справи…',
    work_submit: 'Надсилаємо роботу…', auto_open: 'Готуємо ваше завдання…', auto_step: 'Перевіряємо крок…', auto_submit: 'Перевіряємо роботу…', admin_stats: 'Рахуємо статистику…', auto_reset: 'Готуємо нові числа…', admin_journal: 'Завантажуємо журнал…', admin_grade: 'Зберігаємо оцінку…', admin_grade_del: 'Видаляємо…', push_sub: 'Вмикаємо сповіщення…', admin_auto: 'Збираємо роботи студентів…', admin_auto_report: 'Готуємо звіт…', admin_auto_retake: 'Дозволяємо пройти знову…'
  };
  var pending = 0, loaderTimer = null;

  /* Заставки завантаження з механіки: щоразу випадкова */
  function gearPath(cx, cy, r, n) {
    var pts = [], step = Math.PI * 2 / n, ri = r * 0.78;
    for (var i = 0; i < n; i++) {
      var a = i * step;
      [[0, ri], [0.18, r], [0.5, r], [0.68, ri]].forEach(function (p) {
        var ang = a + p[0] * step;
        pts.push((cx + Math.cos(ang) * p[1]).toFixed(1) + ',' + (cy + Math.sin(ang) * p[1]).toFixed(1));
      });
    }
    return 'M' + pts.join('L') + 'Z';
  }
  var LOADERS = [
    // ферма з точкою, що біжить по розкосах (чорно-біла)
    function () {
      return '<svg viewBox="4 38 112 34" fill="none" stroke="#000" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M10 65H110M10 45H110M10 45V65M30 45V65M50 45V65M70 45V65M90 45V65M110 45V65"/>' +
        '<path d="M10 65L30 45L50 65L70 45L90 65L110 45"/>' +
        '<circle r="4.5" fill="#000" stroke="none"><animateMotion dur="1.6s" repeatCount="indefinite" calcMode="spline" keyTimes="0;1" keySplines=".45 0 .55 1" path="M10 65L30 45L50 65L70 45L90 65L110 45"/></circle></svg>';
    }
  ];
  var lastLoader = -1;
  function pickLoader() {
    var ico = $('#loader-ico');
    if (!ico) return;
    var k;
    do { k = Math.floor(Math.random() * LOADERS.length); } while (k === lastLoader && LOADERS.length > 1);
    lastLoader = k;
    ico.innerHTML = LOADERS[k]();
  }

  function loaderOn(action) {
    pending++;
    var lt = $('#loader-text'), lb = $('#loader');
    if (!lt || !lb) return;
    lt.textContent = LOADING[action] || 'Завантаження…';
    if (!loaderTimer) loaderTimer = setTimeout(function () { pickLoader(); lb.hidden = false; }, 200);
  }

  function loaderOff() {
    pending = Math.max(0, pending - 1);
    if (pending === 0) {
      clearTimeout(loaderTimer); loaderTimer = null;
      var lb = $('#loader');
      if (lb) lb.hidden = true;
    }
  }

  function api(action, data, quiet) {
    var body = JSON.stringify(Object.assign({ token: token, action: action }, data || {}));
    if (!quiet) loaderOn(action);
    var ac = null, tm = 0;
    if (action === 'lecture' && window.AbortController) { ac = new AbortController(); tm = setTimeout(function () { try { ac.abort(); } catch (e) {} }, 90000); }
    var p = fetch(CFG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: body,
      signal: ac ? ac.signal : undefined
    }).then(function (r) { return r.json(); }, function () {
      throw new Error('NETWORK');
    }).then(function (j) { clearTimeout(tm); return j; }, function (e) { clearTimeout(tm); throw e; }).then(function (j) {
      if (!j.ok) throw new Error(j.error || 'NETWORK');
      return j;
    });
    if (!quiet) p.then(loaderOff, loaderOff);
    return p;
  }

  /* ---------- кеш: список лекцій у пам'яті пристрою, вміст лекцій у пам'яті сторінки ---------- */
  var LS_KEY = 'portalCache1';
  function cacheLoad() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch (e) { return null; }
  }
  function cacheSave() {
    try {
      if (!me) return;
      localStorage.setItem(LS_KEY, JSON.stringify({ me: me, items: items, group: viewGroup, t: Date.now() }));
    } catch (e) { /* не страшно */ }
  }
  function cacheClear() { try { localStorage.removeItem(LS_KEY); } catch (e) { /* ігноруємо */ } }

  var lecCache = {};      // ключ -> {t, p: Promise}
  var LEC_TTL = 10 * 60 * 1000;
  function lecKey(it) { return (viewGroup || '') + '|' + it.id; }
  function getLecture(it, quiet) {
    var k = lecKey(it), c = lecCache[k];
    if (c && Date.now() - c.t < LEC_TTL) return c.p;
    var p = api('lecture', { id: it.id, group: viewGroup }, quiet);
    lecCache[k] = { t: Date.now(), p: p };
    p.catch(function () { if (lecCache[k] && lecCache[k].p === p) delete lecCache[k]; });
    return p;
  }
  var prefetchTimer = null;
  function prefetchAll() {
    clearTimeout(prefetchTimer);
    var queue = items.filter(function (it) { return it.kind !== 'pdf' && !lecCache[lecKey(it)]; });
    (function next() {
      var it = queue.shift();
      if (!it) return;
      if (!$('#v-lecture').hidden) { prefetchTimer = setTimeout(next, 1500); return; }
      getLecture(it, true).then(function () { prefetchTimer = setTimeout(next, 300); },
        function () { prefetchTimer = setTimeout(next, 300); });
    })();
  }
  $('#lec-list').addEventListener('mouseover', function (e) {
    var b = e.target.closest('button[data-i]');
    if (b && items[+b.getAttribute('data-i')]) getLecture(items[+b.getAttribute('data-i')], true);
  });

  /* ---------- показ екранів і повідомлень ---------- */
  var VIEWS = ['v-login', 'v-register', 'v-home', 'v-lecture', 'v-admin', 'v-rating', 'v-tasks', 'v-task', 'v-calc', 'v-test', 'v-my', 'v-grades', 'v-fb'];

  var BG_THEME = { 'v-rating': 'city', 'v-tasks': 'gears', 'v-task': 'gears', 'v-admin': 'grid', 'v-calc': 'gears' };

  var curView = '';
  function show(id) {
    if (window.PortalBG) window.PortalBG.set(BG_THEME[id] || 'formulas');
    document.body.setAttribute('data-view', id);
    VIEWS.forEach(function (v) { $('#' + v).hidden = (v !== id); });
    navShow(id);
    curView = id;
    var hh = document.querySelector('header h1'), hp = document.querySelector('header p');
    if (hh) hh.textContent = id === 'v-admin' ? 'Кабінет викладача' : 'Кабінет студента';
    if (hp) hp.textContent = id === 'v-admin' ? 'Перевірка робіт, журнал оцінок і студенти' : 'Лекції з механіки для самостійного вивчення';
    window.scrollTo(0, 0);
  }

  // які пункти меню видно; на телефоні головні лишаються в рядку, решта за кнопкою «Ще»
  function navShow(id) {
    var loggedIn = id !== 'v-login';
    $('#nav-home').hidden = !loggedIn || id === 'v-register';
    $('#nav-journal').hidden = !loggedIn || id === 'v-register' || !(me && me.journal);
    $('#nav-tasks').hidden = !loggedIn || id === 'v-register';
    $('#nav-calc').hidden = !loggedIn || id === 'v-register';
    $('#nav-fb').hidden = !loggedIn || id === 'v-register';
    $('#nav-hall').hidden = !loggedIn || id === 'v-register';
    $('#nav-my').hidden = !loggedIn || id === 'v-register' || !(me && me.journal && !me.isOwner);
    $('#nav-logout').hidden = !loggedIn;
    var owner = !!(me && me.isOwner), n = document.querySelector('nav');
    $('#nav-admin').hidden = !owner;
    var full = loggedIn && id !== 'v-register';
    $('#nav-more').hidden = !full;
    n.classList.toggle('nav-m', full);
    var top = owner ? ['nav-home', 'nav-admin'] : ['nav-home', 'nav-calc', 'nav-hall'];
    Array.prototype.forEach.call(n.querySelectorAll('a'), function (a) { a.classList.toggle('nav-top', top.indexOf(a.id) >= 0); });
    navOpen(false);
  }
  function navOpen(on) {
    var n = document.querySelector('nav');
    n.classList.toggle('open', on);
    $('#nav-more').setAttribute('aria-expanded', on ? 'true' : 'false');
  }
  $('#nav-more').addEventListener('click', function (e) { e.preventDefault(); navOpen(!document.querySelector('nav').classList.contains('open')); });
  document.addEventListener('click', function (e) {
    var n = document.querySelector('nav');
    if (n.classList.contains('open') && !(e.target.closest && e.target.closest('#nav-more'))) navOpen(false);
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') navOpen(false); });

  function say(text, isError) {
    var m = $('#msg');
    if (!text) { m.hidden = true; return; }
    m.textContent = text;
    m.className = 'msg' + (isError ? ' error' : '');
    m.hidden = false;
    clearTimeout(say.t);
    if (curView === 'v-admin' && !isError) say.t = setTimeout(function () { m.hidden = true; }, 6000);
  }

  function fail(err) {
    var code = err && err.message;
    if (code === 'AUTH') { logout(ERR.AUTH); return; }
    say(ERR[code] || ('Помилка: ' + code), true);
  }

  /* ---------- вхід Google ---------- */
  // Google не пускає вхід усередині вбудованих браузерів месенджерів (Telegram, Viber, Instagram тощо)
  function loginHint() {
    var ua = navigator.userAgent || '';
    var ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && 'ontouchend' in document);
    // Telegram на iPhone відкриває сайт у власному вікні з «безпечним» User-Agent, тому шукаємо його сліди окремо
    var inApp = !!(window.TelegramWebviewProxy || window.TelegramWebviewProxyProto || window.TelegramGameProxy) ||
      /FBAN|FBAV|Instagram|Telegram|Viber|Line\/|MicroMessenger|TikTok|; wv\)|GSA\//.test(ua) ||
      (ios && !/Safari\//.test(ua));
    var el = $('#login-hint');
    if (!inApp && !ios) return;
    el.innerHTML = '';
    var t = document.createElement('span');
    t.textContent = inApp
      ? 'Сайт відкрито всередині месенджера (наприклад, Telegram). Google не дозволяє вхід у такому вікні: відкриється порожня сторінка. Скопіюйте адресу й відкрийте її в Safari або Chrome. '
      : 'На iPhone/iPad, якщо вхід не спрацьовує: у Налаштування → Safari вимкніть «Запобігати міжсайтовому відстеженню» та дозвольте спливаючі вікна, або відкрийте сайт у Chrome. ';
    el.appendChild(t);
    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'btn btn-ghost'; btn.textContent = 'Скопіювати адресу';
    btn.addEventListener('click', function () {
      var url = location.href.split('#')[0];
      var done = function () { btn.textContent = 'Адресу скопійовано. Вставте її в Safari'; };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done, function () { window.prompt('Скопіюйте адресу:', url); });
      } else { window.prompt('Скопіюйте адресу:', url); }
    });
    el.appendChild(btn);
    if (inApp) el.classList.add('is-warn');
    el.hidden = false;
  }

  function initGoogle() {
    loginHint();
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      if (window.google && google.accounts && google.accounts.id) {
        clearInterval(timer);
        google.accounts.id.initialize({
          client_id: CFG.CLIENT_ID,
          callback: onCredential,
          auto_select: true,
          itp_support: true
        });
        google.accounts.id.renderButton($('#gbtn'), {
          theme: 'filled_blue', size: 'large', text: 'signin_with', locale: 'uk'
        });
        $('#login-wait').hidden = true;
      } else if (tries > 80) {
        clearInterval(timer);
        $('#login-wait').textContent = 'Не вдалося завантажити вхід Google. Оновіть сторінку.';
      }
    }, 150);
  }

  function onCredential(resp) {
    token = resp.credential;
    try { sessionStorage.setItem('portalToken', token); } catch (e) { /* ігноруємо */ }
    say('');
    boot();
  }

  function logout(message) {
    pushForget();
    token = '';
    me = null; items = []; lecCache = {}; myData = null; jr = null; cacheClear();
    try { sessionStorage.removeItem('portalToken'); } catch (e) { /* ігноруємо */ }
    if (window.google && google.accounts && google.accounts.id) {
      google.accounts.id.disableAutoSelect();
    }
    say(message || '', !!message);
    show('v-login');
    initGoogle();
  }

  /* ---------- старт ---------- */
  // пошта з квитка входу Google; якщо прочитати не вдалося, вважаємо, що людина та сама (сервер усе одно перевірить)
  function sameUser(email) {
    try {
      var p = token.split('.');
      var mail = p.length === 3 && p[1].length > 20 ? JSON.parse(atob(p[1].replace(/-/g, '+').replace(/_/g, '/'))).email : (token.indexOf('@') > 0 ? token : '');
      return !mail || !email || String(mail).toLowerCase() === String(email).toLowerCase();
    } catch (e) { return true; }
  }
  var early = null;
  function boot() {
    // кеш із попереднього візиту: показуємо одразу, перевіряємо у фоні
    var c = cacheLoad();
    // на спільному комп'ютері кеш міг лишитися від іншої людини: не показуємо її кабінет
    if (c && c.me && !sameUser(c.me.email)) { cacheClear(); c = null; }
    if (c && c.me && c.items && (c.me.registered || c.me.isOwner) && !c.me.blocked && token) {
      me = c.me; items = c.items; viewGroup = c.group || '';
      showHomeShell();
      renderHome();
      show('v-home');
      deepGo(false);
      api('me', null, true).then(function (r) {
        me = r;
        if (r.blocked) { say(ERR.BLOCKED, true); cacheClear(); show('v-login'); return; }
        if (!r.registered && !r.isOwner) { cacheClear(); showRegister(); return; }
        showHomeShell();
        navShow(curView);
        refreshLectures();
      }).catch(function (err) { if (err && err.message === 'AUTH') fail(err); });
      return;
    }
    // перший вхід: список лекцій просимо одночасно з «me»
    early = (c && c.me && !c.me.isOwner) ? api('lectures', { group: '' }, true) : null;
    if (early) early.catch(function () {});
    api('me').then(function (r) {
      me = r;
      if (r.blocked) { say(ERR.BLOCKED, true); show('v-login'); return; }
      if (!r.registered && !r.isOwner) { showRegister(); return; }
      showHome();
      if (r.isExpert) say('Режим перевіряльника: перегляд як студента (будь-яка група) і як викладача. Змінювати дані не можна.');
    }).catch(fail);
  }

  /* ---------- реєстрація ---------- */
  function showRegister() {
    $('#reg-email').textContent = me.email;
    $('#reg-name').value = me.googleName || '';
    $('#reg-group').innerHTML = '<option value="">Оберіть групу</option>' +
      me.groups.map(function (g) { return '<option>' + esc(g) + '</option>'; }).join('');
    show('v-register');
  }

  $('#reg-form').addEventListener('submit', function (e) {
    e.preventDefault();
    say('');
    api('register', {
      fullName: $('#reg-name').value,
      group: $('#reg-group').value,
      code: $('#reg-code').value
    }).then(function (r) { me = r; showHome(); }).catch(fail);
  });

  /* ---------- головна: вежа й список лекцій ---------- */
  function tower(done, total) {
    /* поверхів не більше 12, щоб будинок було видно навіть при великій кількості матеріалів */
    var n = Math.max(Math.min(total, 12), 1);
    var shown = total > n ? Math.floor(done * n / total) : done;
    if (done > 0 && shown === 0) shown = 1;
    if (done < total && shown >= n) shown = n - 1;
    var fh = Math.min(30, Math.floor(230 / n));
    var w = 120, base = 250, top = base - n * fh;
    var vy = Math.min(0, top - 48);
    var s = '<svg viewBox="0 ' + vy + ' 170 ' + (270 - vy) + '" role="img" aria-label="Опрацьовано ' + done + ' з ' + total + '" fill="none" stroke="#000" stroke-linecap="round" stroke-linejoin="round">';
    s += '<line x1="8" y1="' + base + '" x2="162" y2="' + base + '" stroke-width="1.5"/>';
    for (var i = 0; i < n; i++) {
      var y = base - (i + 1) * fh;
      var ok = i < shown;
      if (ok) {
        s += '<rect class="floor-done" style="animation-delay:' + (i * 90) + 'ms" x="25" y="' + y + '" width="' + w + '" height="' + (fh - 3) + '" fill="#000" stroke="none"/>' +
             '<line x1="40" y1="' + (y + (fh - 3) / 2) + '" x2="130" y2="' + (y + (fh - 3) / 2) + '" stroke="#fff" stroke-width="1" stroke-dasharray="8 6"/>';
      } else {
        s += '<rect x="25" y="' + y + '" width="' + w + '" height="' + (fh - 3) + '" stroke="#000" stroke-opacity=".45" stroke-width="1" stroke-dasharray="4 3"/>';
      }
    }
    /* тонкий баштовий кран праворуч */
    var cx = 156, ct = top - 40;
    s += '<path d="M' + cx + ' ' + base + 'V' + ct + 'M' + (cx - 26) + ' ' + ct + 'H' + (cx + 8) + 'M' + cx + ' ' + (ct + 14) + 'L' + (cx - 26) + ' ' + ct + '" stroke-width="1" stroke-opacity=".6"/>' +
         '<path d="M' + (cx - 22) + ' ' + ct + 'V' + (ct + 12) + '" stroke-width="1" stroke-opacity=".6"/>';
    var complete = total > 0 && done >= total;
    if (complete) {
      s += '<polygon points="25,' + top + ' 145,' + top + ' 85,' + (top - 26) + '" fill="#000" stroke="none"/>';
    } else {
      s += '<line x1="85" y1="' + top + '" x2="85" y2="' + (top - 26) + '" stroke-width="1.5"/>' +
           '<circle cx="85" cy="' + (top - 30) + '" r="4.5" fill="#fff" stroke-width="1.5"/>';
    }
    return s + '</svg>';
  }

  function showHome() {
    showHomeShell();
    if (early) {
      var e = early; early = null;
      e.then(function (r) { items = r.items; cacheSave(); renderHome(); show('v-home'); prefetchAll(); deepGo(true); })
        .catch(function () { loadLectures(); });
      return;
    }
    loadLectures();
  }

  function showHomeShell() {
    say('');
    var owner = me.isOwner;
    $('#owner-bar').hidden = !owner;
    $('#nav-my').hidden = !(me.journal && !owner);
    if (owner) {
      if (!viewGroup) viewGroup = me.groups[0] || '';
      $('#owner-group').innerHTML = me.groups.map(function (g) {
        return '<option' + (g === viewGroup ? ' selected' : '') + '>' + esc(g) + '</option>';
      }).join('');
    }
    $('#home-title').textContent = me.student
      ? 'Вітаємо, ' + me.student.name + ' · ' + me.student.group
      : 'Матеріали (перегляд викладача)';
  }

  function loadLectures(fresh) {
    if (fresh) lecCache = {};
    api('lectures', { group: viewGroup, fresh: fresh ? true : undefined }).then(function (r) {
      items = r.items;
      cacheSave();
      renderHome();
      show('v-home');
      prefetchAll();
      deepGo(true);
    }).catch(fail);
  }

  function refreshLectures() {
    api('lectures', { group: viewGroup }, true).then(function (r) {
      items = r.items;
      cacheSave();
      if (!$('#v-home').hidden) renderHome();
      prefetchAll();
      deepGo(true);
    }).catch(function (err) { if (err && err.message === 'AUTH') fail(err); });
  }

  /* посилання з Google Класу: portal/?w=ID одразу відкриває роботу */
  var deepW = (/[?&]w=([A-Za-z0-9_-]{10,100})/.exec(location.search) || [])[1] || '';
  function deepGo(final) {
    if (!deepW || !me) return;
    var it = null;
    items.forEach(function (x) { if (x.id === deepW) it = x; });
    if (!it && !final) return;
    var id = deepW; deepW = '';
    try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) {}
    if (it) { openLecture(it); return; }
    if (!me.isOwner) say('Ця робота для вашої групи ще не відкрита або її вже прибрали. Знайдіть її у списку, коли викладач відкриє.', true);
    else if (id) say('Ця робота не з вибраної групи. Перемкніть групу вгорі й знайдіть її у списку.', true);
  }

  var SEC_NAME = {
    lec: { all: 'Лекцій', empty: 'Лекцій для цієї групи поки немає. Загляньте пізніше.' },
    prac: { all: 'Практичних', empty: 'Практичних робіт для цієї групи поки немає. Загляньте пізніше.' },
    extra: { all: 'Додатково', empty: 'Матеріалів поки немає. Загляньте пізніше.' },
    zosh: { all: 'Зошит', empty: 'Зошитів поки немає. Загляньте пізніше.' },
    test: { all: 'Тести', empty: 'Тестів поки немає. Загляньте пізніше.' }
  };
  var section = 'lec';

  /* ---------- предмети групи ----------
     Предмет файлу задається на початку назви: «[Опір матеріалів] Лекція 01. …».
     Без такої мітки файл належить основному предмету групи.
     «Додатково. …» на початку назви (після мітки) переносить файл у вкладку «Додатково». */
  var SUBJ_DEFAULT = { 'Б-31': 'Будівельна механіка', 'Б-21': 'Теоретична механіка', 'АП-28': 'Технічна механіка', 'АП-29': 'Технічна механіка', 'Д-6': 'Технічна механіка', 'Д-7': 'Технічна механіка' };
  var subject = '';
  function curGroup() { return viewGroup || (me && me.student && me.student.group) || ''; }
  function prepItems(list) {
    var def = SUBJ_DEFAULT[curGroup()] || '';
    (list || []).forEach(function (i) {
      var t = String(i.title || '');
      var m = /^\s*\[([^\]]{1,60})\]\s*/.exec(t);
      if (m) { i.subject = m[1].trim(); t = t.slice(m[0].length); }
      else if (i.subject == null) i.subject = def;
      var x = /^Додатково\s*[.:]\s*/i.exec(t);
      if (x) { i.section = 'extra'; t = t.slice(x[0].length); }
      var y = /^Тести\s*[.:]\s*/i.exec(t);
      if (y) { i.section = 'test'; t = t.slice(y[0].length); }
      if (/^Зошит/i.test(t)) i.section = 'zosh';
      i.title = t;
    });
    return list;
  }
  function subjectsOf(list) {
    var seen = {}, out = [];
    list.forEach(function (i) { var s = i.subject || ''; if (!seen[s]) { seen[s] = 1; out.push(s); } });
    var def = SUBJ_DEFAULT[curGroup()] || '';
    out.sort(function (a, b) { return (a === def ? -1 : b === def ? 1 : a.localeCompare(b, 'uk')); });
    return out;
  }
  function inView(i) {
    if ((i.section || 'lec') === 'extra') return true;
    return !subject || (i.subject || '') === subject;
  }

  function renderHome() {
    prepItems(items);
    homeTodo();
    pushBox();
    if (jOn() && !me.isOwner && !myData && !myLoading) {
      myLoading = true;
      loadMy(true).then(function () { myLoading = false; homeTodo(); }, function () { myLoading = false; });
    }
    var subs = subjectsOf(items.filter(function (i) { return (i.section || 'lec') !== 'extra'; }));
    if (subs.indexOf(subject) < 0) subject = subs.length > 1 ? subs[0] : '';
    var sb = $('#subj');
    if (sb) {
      sb.hidden = subs.length < 2 || section === 'extra';
      sb.innerHTML = subs.length < 2 ? '' : subs.map(function (s) {
        return '<button type="button" data-subj="' + esc(s) + '" class="' + (s === subject ? 'on' : '') + '" aria-pressed="' + (s === subject) + '">' + esc(s || 'Інше') + '</button>';
      }).join('');
    }
    var doneAll = items.filter(function (i) { return i.done; }).length;
    $('#tower').innerHTML = tower(doneAll, items.length);
    var tabs = $('#tabs').querySelectorAll('button');
    Array.prototype.forEach.call(tabs, function (b) {
      var s = b.getAttribute('data-sec');
      var n = items.filter(function (i) { return (i.section || 'lec') === s && inView(i); }).length;
      b.classList.toggle('on', s === section);
      b.setAttribute('aria-selected', s === section ? 'true' : 'false');
      b.textContent = (s === 'lec' ? 'Лекції' : s === 'prac' ? 'Практичні роботи' : s === 'zosh' ? 'Зошит' : s === 'test' ? 'Тести' : 'Додатково') + ' (' + n + ')';
      if (s === 'extra' || s === 'zosh' || s === 'test') b.hidden = !n;
    });
    var curBtn = $('#tabs').querySelector('button[data-sec="' + section + '"]');
    if (curBtn && curBtn.hidden) { section = 'lec'; document.body.setAttribute('data-sec', section); return renderHome(); }
    var cur = items.filter(function (i) { return (i.section || 'lec') === section && inView(i); });
    var done = cur.filter(function (i) { return i.done; }).length;
    $('#progress-text').textContent = cur.length
      ? 'Опрацьовано: ' + done + ' з ' + cur.length
      : '';
    var list = $('#lec-list');
    if (!cur.length) {
      list.innerHTML = '<li class="lec-empty">' + SEC_NAME[section].empty + '</li>';
      return;
    }
    list.innerHTML = items.map(function (it, i) {
      if ((it.section || 'lec') !== section || !inView(it)) return '';
      return '<li class="' + (it.done ? 'done' : '') + '"><button type="button" data-i="' + i + '">' +
        '<span>' + esc(it.title) + '</span>' +
        '<span class="mark">' + (it.done ? 'опрацьовано' : 'не опрацьовано') + '</span>' +
        (me && me.isOwner && it.open && !openNow(it.open) ? '<span class="mark mark-shut">студентам: ' + esc(openText(it.open)) + '</span>' : '') + '</button></li>';
    }).join('');
  }

  if ($('#subj')) $('#subj').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-subj]');
    if (!b) return;
    subject = b.getAttribute('data-subj');
    renderHome();
  });

  $('#tabs').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-sec]');
    if (!b) return;
    section = b.getAttribute('data-sec');
    document.body.setAttribute('data-sec', section);
    renderHome();
  });

  $('#lec-list').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-i]');
    if (b) openLecture(items[+b.getAttribute('data-i')]);
  });

  $('#owner-refresh').addEventListener('click', function () { loadLectures(true); });

  $('#owner-group').addEventListener('change', function (e) {
    viewGroup = e.target.value;
    loadLectures();
  });

  /* ---------- перегляд лекції ---------- */
  function openLecture(it, force) {
    if (it.section === 'test' && jOn() && !force) return openTest(it);
    say('');
    current = it;
    renderWorkBox(it);
    var auP = auOpen(it);
    $('#lec-title').textContent = it.title;
    var backText = '← До списку ' + ((it.section || 'lec') === 'prac' ? 'практичних робіт' : (it.section === 'zosh' ? 'зошитів' : it.section === 'test' ? 'тестів' : (it.section === 'extra' ? 'додаткових матеріалів' : 'лекцій')));
    $('#lec-back-top').textContent = backText;
    $('#lec-back').textContent = backText.replace('← ', '');
    $('#lec-body').innerHTML = '<p class="muted">Завантаження лекції…</p>';
    $('#lec-done').hidden = !!it.done;
    $('#lec-done-top').hidden = !!it.done;
    $('#lec-full').hidden = true;
    $('#lec-full-top').hidden = true;
    lecFrame = null;
    exitFull();
    show('v-lecture');
    autoFrames = [];
    getLecture(it).then(function (r) {
      return auP.then(function (v) { return [r, v]; });
    }).then(function (rv) {
      var r = rv[0], av = rv[1];
      if (current !== it) return;
      var box = $('#lec-body');
      box.innerHTML = '';
      if (r.kind === 'html') {
        var parts = comboParts(r.html);
        if (parts) { buildCombo(box, r.title, parts); }
        else {
          var auto = /name=["']portal-height["']/.test(r.html);
          var hh = (av && !av.done) ? auHide(r.html) : r.html;
          var f = makeFrame(r.title, auto ? withReporter(hh) : hh, auto);
          box.appendChild(f);
          lecFrame = f;
        }
      } else {
        if (blobUrl) URL.revokeObjectURL(blobUrl);
        var bin = atob(r.base64), bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        blobUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        var a = document.createElement('p');
        a.className = 'muted';
        a.innerHTML = 'Якщо файл не відкрився на телефоні, <a target="_blank" rel="noopener" href="' + blobUrl + '">відкрийте його в новій вкладці</a>.';
        box.appendChild(a);
        var pf = document.createElement('iframe');
        pf.className = 'lec-frame';
        pf.title = r.title;
        pf.src = blobUrl;
        pf.setAttribute('allow', 'fullscreen');
        pf.setAttribute('allowfullscreen', '');
        box.appendChild(pf);
        lecFrame = pf;
      }
      $('#lec-full').hidden = false;
      $('#lec-full-top').hidden = false;
    }).catch(fail);
  }

  /* ---------- рамка лекції: одна прокрутка на всій сторінці ---------- */
  var autoFrames = [];

  // Текст у рамці повідомляє свою висоту, і рамка стає такою ж високою: прокручується лише сторінка кабінету.
  var REPORTER = '<script>(function(){function h(){var b=document.body,c=getComputedStyle(b);' +
    'return Math.ceil(b.getBoundingClientRect().height+(parseFloat(c.marginTop)||0)+(parseFloat(c.marginBottom)||0));}' +
    'function s(){parent.postMessage({portalHeight:h()},"*");}' +
    'addEventListener("load",s);addEventListener("resize",s);' +
    'if(window.ResizeObserver)new ResizeObserver(s).observe(document.body);setTimeout(s,300);})();<\/script>';

  /* Оформлення тексту конспекту в стилі сайту: перекриває власні стилі файлу лекції */
  var NOTES_CSS = '<style id="portal-notes-style">' +
    "@import url('https://fonts.googleapis.com/css2?family=Manrope:wght@500;700;800&family=Roboto:wght@300;400;500;700&display=swap&subset=cyrillic');" +
    'html{background:#fff}' +
    'body{font-family:Roboto,Arial,sans-serif!important;font-size:17px!important;line-height:1.75!important;color:#3b4046!important;max-width:760px!important;padding:6px 4px 40px!important;background:#fff!important}' +
    'h1{font-family:Manrope,Roboto,Arial,sans-serif!important;font-size:clamp(28px,5vw,42px)!important;font-weight:800!important;line-height:1.1!important;letter-spacing:-.02em!important;color:#000!important;margin:0 0 18px!important}' +
    'h2{font-family:Manrope,Roboto,Arial,sans-serif!important;font-size:clamp(21px,3vw,27px)!important;font-weight:800!important;letter-spacing:-.01em!important;color:#000!important;border:0!important;border-top:1px solid #000!important;padding:18px 0 0!important;margin:54px 0 14px!important}' +
    'h3{font-family:Manrope,Roboto,Arial,sans-serif!important;font-size:18px!important;font-weight:700!important;color:#000!important;margin:28px 0 6px!important}' +
    'p{margin:12px 0!important;color:#3b4046!important}' +
    '.write{background:#f6f6f6!important;border:0!important;border-left:2px solid #000!important;border-radius:0!important;padding:18px 22px!important;margin:22px 0!important;color:#1a1d20!important}' +
    '.write>b,.main>b{display:block;font-size:11px!important;font-weight:700!important;letter-spacing:.22em;text-transform:uppercase;margin-bottom:10px}' +
    '.write>b{color:#000!important}' +
    '.write ul{margin:0!important;padding-left:20px!important}.write li{margin:7px 0}' +
    '.main{background:#000!important;color:#fff!important;border-radius:0!important;padding:20px 24px!important;margin:22px 0 8px!important}' +
    '.main>b{color:#bdbdbd!important}.main p{color:#fff!important;font-family:Manrope,Roboto,Arial,sans-serif;font-size:19px;font-weight:700;line-height:1.4;margin:0!important}' +
    '.formula{background:#f6f6f6!important;border:0!important;border-left:2px solid #000!important;border-radius:0!important;color:#000!important;padding:12px 18px!important}' +
    '.fig{margin:26px 0!important}.fig img{border:1px solid #ececec}' +
    'a{color:#000!important}' +
    '</style>';

  function withReporter(html) {
    // сторінка з власним оформленням (мета portal-style=own) не отримує біле оформлення конспекту
    var own = /name=["']portal-style["']\s+content=["']own["']/.test(html);
    var hi = html.indexOf('</head>');
    if (!own) { if (hi >= 0) html = html.slice(0, hi) + NOTES_CSS + html.slice(hi); else html = NOTES_CSS + html; }
    var i = html.lastIndexOf('</body>');
    return i < 0 ? html + REPORTER : html.slice(0, i) + REPORTER + html.slice(i);
  }

  // Сторінки в рамках (бланки) просять ім'я студента й збереження: у рамці без allow-same-origin своє сховище недоступне
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || typeof d !== 'object' || !(d.portalReq || d.portalSave !== undefined || d.portalDownload)) return;
    var ok = false, frs = document.querySelectorAll('iframe.lec-frame');
    for (var i = 0; i < frs.length; i++) if (frs[i].contentWindow === e.source) ok = true;
    if (!ok) return;
    if (d.portalDownload) {
      var dl = d.portalDownload, nmf = String(dl.name || 'answers.doc').replace(/[\\/:*?"<>|]/g, ' ').slice(0, 120);
      var bl = new Blob(['\ufeff' + String(dl.html || '').slice(0, 2000000)], { type: 'application/msword' });
      var an = document.createElement('a'); an.href = URL.createObjectURL(bl); an.download = nmf;
      document.body.appendChild(an); an.click();
      setTimeout(function () { an.remove(); URL.revokeObjectURL(an.href); }, 1000);
      return;
    }
    var em = String((me && me.student && me.student.email) || (me && me.email) || 'x'), k = 'pf|' + em + '|' + String(d.key || '').slice(0, 40);
    if (d.portalReq) {
      var st = null; try { st = localStorage.getItem(k); } catch (x) {}
      var nm = (me && me.student && me.student.name) || '';
      e.source.postMessage({ portalWho: { name: nm, group: (me && me.student && me.student.group) || '' }, portalStore: st }, '*');
    } else if (typeof d.portalSave === 'string' && d.portalSave.length < 200000) {
      try { localStorage.setItem(k, d.portalSave); } catch (x) {}
    }
  });

  function makeFrame(title, html, auto) {
    var f = document.createElement('iframe');
    f.className = 'lec-frame' + (auto ? ' auto' : '');
    f.title = title;
    // sandbox без allow-same-origin: скрипти лекції не бачать ні токен, ні сторінку кабінету
    f.setAttribute('sandbox', 'allow-scripts allow-popups');
    f.setAttribute('allow', 'fullscreen');
    f.setAttribute('allowfullscreen', '');
    f.srcdoc = html;
    if (auto) autoFrames.push(f);
    return f;
  }

  window.addEventListener('message', function (e) {
    var d = e.data;
    if (!d || typeof d.portalHeight !== 'number') return;
    for (var i = 0; i < autoFrames.length; i++) {
      if (autoFrames[i].contentWindow === e.source) {
        if (autoFrames[i].classList.contains('is-full')) return;
        autoFrames[i].style.height = Math.min(Math.max(d.portalHeight, 120), 30000) + 'px';
      }
    }
  });

  // Сервер склеює конспект, презентацію і PDF в одну сторінку; тут розбираємо її на рамки з вкладками кабінету
  function comboParts(html) {
    if (html.indexOf('id="pn"') < 0 && html.indexOf('id="pl"') < 0 && (html.indexOf('id="pd"') < 0 || html.indexOf('id="td"') < 0)) return null;
    try {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      var n = doc.querySelector('#pn iframe'), l = doc.querySelector('#pl iframe'), d = doc.querySelector('#pd iframe'), p = doc.querySelector('#pp');
      if (!d && !n && !l) return null;
      return {
        notes: n ? (n.getAttribute('srcdoc') || '') : '',
        lec: l ? (l.getAttribute('srcdoc') || '') : '',
        deck: d ? (d.getAttribute('srcdoc') || '') : '',
        pdf: p ? (p.getAttribute('data-pdf') || '') : ''
      };
    } catch (err) { return null; }
  }

  function buildCombo(box, title, parts) {
    var tabs = document.createElement('div');
    tabs.className = 'tabs';
    var list = [];
    if (parts.notes) list.push({ label: 'Конспект', frame: makeFrame(title + ' (конспект)', withReporter(parts.notes), true) });
    if (parts.lec) list.push({ label: 'Лекція', frame: makeFrame(title + ' (лекція)', withReporter(parts.lec), true) });
    if (parts.deck) list.push({ label: 'Презентація', frame: makeFrame(title + ' (презентація)', parts.deck, false) });
    if (parts.pdf) list.push({ label: 'PDF', pdf: parts.pdf });
    list.forEach(function (t, i) {
      t.btn = document.createElement('button');
      t.btn.type = 'button';
      t.btn.textContent = t.label;
      tabs.appendChild(t.btn);
      if (t.frame) { t.frame.hidden = i !== 0; }
    });
    function pdfFrame(t) {
      if (t.frame) return t.frame;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      var bin = atob(t.pdf), bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      blobUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      var pf = document.createElement('iframe');
      pf.className = 'lec-frame';
      pf.title = title + ' (PDF)';
      pf.src = blobUrl;
      pf.setAttribute('allow', 'fullscreen');
      pf.setAttribute('allowfullscreen', '');
      box.appendChild(pf);
      t.frame = pf;
      return pf;
    }
    function pick(k) {
      exitFull();
      list.forEach(function (t, i) {
        if (i === k && t.pdf) pdfFrame(t);
        if (t.frame) t.frame.hidden = i !== k;
        t.btn.className = i === k ? 'on' : '';
      });
      lecFrame = list[k].frame;
      if (k > 0) { try { box.scrollIntoView({ block: 'start' }); } catch (err) {} }
    }
    list.forEach(function (t, i) { t.btn.addEventListener('click', function () { pick(i); }); });
    box.appendChild(tabs);
    list.forEach(function (t) { if (t.frame) box.appendChild(t.frame); });
    list[0].btn.className = 'on';
    lecFrame = list[0].frame;
  }

  /* ---------- на весь екран ---------- */
  var lecFrame = null;

  function exitFull() {
    document.body.classList.remove('pseudo-full');
    if (lecFrame) lecFrame.classList.remove('is-full');
    $('#lec-full').textContent = '⛶ На весь екран';
    $('#lec-full-top').textContent = '⛶ На весь екран';
  }

  function onFullClick() {
    if (!lecFrame) return;
    if (document.fullscreenElement || lecFrame.classList.contains('is-full')) {
      if (document.fullscreenElement) document.exitFullscreen();
      exitFull();
      return;
    }
    if (lecFrame.requestFullscreen) {
      lecFrame.requestFullscreen().catch(function () { pseudoFull(); });
    } else {
      pseudoFull(); // iPhone та інші браузери без повного екрана для елементів
    }
  }
  $('#lec-full').addEventListener('click', onFullClick);
  $('#lec-full-top').addEventListener('click', onFullClick);

  function pseudoFull() {
    document.body.classList.add('pseudo-full');
    lecFrame.classList.add('is-full');
    $('#lec-full').textContent = '✕ Закрити повний екран';
    $('#lec-full-top').textContent = '✕ Закрити повний екран';
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && lecFrame && lecFrame.classList.contains('is-full')) exitFull();
  });

  /* Повернення до списку: показуємо вже завантажене одразу, а свіжі дані підтягуємо у фоні */
  function backToList() {
    if (items.length) { renderHome(); show('v-home'); refreshLectures(); }
    else { loadLectures(); }
  }
  $('#lec-back').addEventListener('click', backToList);
  $('#lec-back-top').addEventListener('click', backToList);

  function onDoneClick() {
    if (!current) return;
    api('done', { id: current.id, title: current.title }).then(function () {
      current.done = true;
      say('Тему відмічено. Вежа виросла на поверх.');
      renderHome();
      show('v-home');
      refreshLectures();
    }).catch(fail);
  }
  $('#lec-done').addEventListener('click', onDoneClick);
  $('#lec-done-top').addEventListener('click', onDoneClick);

  /* ---------- рейтинг ---------- */
  // Топ-5: каркас висотки, що будується. Кожен поверх = студент, заливка поверху = бали, на даху кран піднімає балку лідерові
  function topSvg(top, tmax) {
    var W = 560, H = 410, ground = 372, fh = 60, fx = 16, fw = 392, n = 5;
    var cut = function (t, m) { t = String(t); return t.length > m ? t.slice(0, m - 1) + '…' : t; };
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="rt-svg rt-top-svg" role="img" aria-label="Топ-5 студентів: ' +
      esc(top.map(function (x) { return x.place + '. ' + x.name + ' (' + x.group + ') ' + num(x.points); }).join('; ')) + '">' +
      '<defs><linearGradient id="sky2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f4f4"/><stop offset="1" stop-color="#ffffff"/></linearGradient>' +
      '<pattern id="haz2" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="16" fill="#000"/><rect x="8" width="8" height="16" fill="#fff"/></pattern>' +
      '<linearGradient id="glass2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9a9a9a"/><stop offset="1" stop-color="#bdbdbd"/></linearGradient></defs>' +
      '<rect width="' + W + '" height="' + ground + '" fill="url(#sky2)"/>' +
      '<g fill="#fff" opacity="0"><ellipse cx="470" cy="46" rx="34" ry="9"/><ellipse cx="452" cy="40" rx="20" ry="8"/><ellipse cx="90" cy="30" rx="30" ry="8"/></g>' +
      '<rect y="' + ground + '" width="' + W + '" height="' + (H - ground) + '" fill="#f0f0f0"/><rect y="' + ground + '" width="' + W + '" height="8" fill="url(#haz2)"/>' +
      // кран (праворуч)
      '<g stroke="' + INK + '" stroke-width="2.4" fill="none"><rect x="470" y="40" width="22" height="' + (ground - 40) + '" fill="#fff"/>' +
      '<path d="M470 ' + (ground) + ' L492 ' + (ground - 40) + ' M492 ' + ground + ' L470 ' + (ground - 40) + ' M470 ' + (ground - 40) + ' L492 ' + (ground - 80) + ' M492 ' + (ground - 40) + ' L470 ' + (ground - 80) + '" stroke="' + INK + '" stroke-width="1.4"/>' +
      '<rect x="60" y="22" width="470" height="14" fill="#fff"/><path d="M60 36 L100 22 L140 36 L180 22 L220 36 L260 22 L300 36 L340 22 L380 36 L420 22 L460 36 L500 22" stroke-width="1.4"/>' +
      '<rect x="500" y="36" width="30" height="22" fill="#888"/></g>' +
      '<g class="rt-hook"><line x1="130" y1="36" x2="130" y2="' + (ground - fh * n - 28) + '" stroke="' + INK + '" stroke-width="2"/>' +
      '<rect x="92" y="' + (ground - fh * n - 28) + '" width="76" height="12" fill="url(#haz2)" stroke="' + INK + '" stroke-width="2"/></g>' +
      // фундамент
      '<rect x="' + (fx - 8) + '" y="' + (ground - 8) + '" width="' + (fw + 16) + '" height="10" fill="#888" stroke="' + INK + '" stroke-width="2"/>';
    for (var i = 0; i < n; i++) {
      var e = top[n - 1 - i];                       // знизу місце 5, нагорі місце 1
      var y = ground - 8 - (i + 1) * fh + 8;
      if (!top[n - 1 - i]) { // вільний поверх: лише каркас
        s += '<rect x="' + fx + '" y="' + y + '" width="' + fw + '" height="' + fh + '" fill="none" stroke="' + INK + '" stroke-width="1.6" stroke-dasharray="6 5" opacity="0.45"/>';
        continue;
      }
      var pw = tmax > 0 ? Math.max(14, Math.round(e.points / tmax * (fw - 8))) : 14;
      var mine = e.me;
      s += '<g class="rt-floor" style="animation-delay:' + (i * 120) + 'ms">' +
        '<rect x="' + fx + '" y="' + y + '" width="' + fw + '" height="' + fh + '" fill="#f4f4f4" stroke="' + INK + '" stroke-width="2"/>' +
        '<rect x="' + (fx + 4) + '" y="' + (y + 8) + '" width="' + pw + '" height="' + (fh - 16) + '" fill="' + (mine ? '#000' : 'url(#glass2)') + '"/>' +
        '<g stroke="rgba(255,255,255,.35)" stroke-width="1">' + [1, 2, 3, 4, 5, 6, 7].map(function (k) { return '<line x1="' + (fx + 4 + k * 48) + '" y1="' + (y + 8) + '" x2="' + (fx + 4 + k * 48) + '" y2="' + (y + fh - 8) + '"/>'; }).join('') + '</g>' +
        '<rect x="' + (fx - 4) + '" y="' + (y - 3) + '" width="' + (fw + 8) + '" height="7" fill="#d0d0d0" stroke="' + INK + '" stroke-width="1.6"/>' +
        '<text x="' + (fx + 14) + '" y="' + (y + 27) + '" font-size="17" font-weight="700" fill="#fff" style="paint-order:stroke;stroke:#000;stroke-width:3px">' + e.place + '. ' + esc(cut(e.name, 22)) + '</text>' +
        '<text x="' + (fx + 14) + '" y="' + (y + 47) + '" font-size="13" fill="#fff" style="paint-order:stroke;stroke:#000;stroke-width:2.5px">' + esc(e.group) + '</text>' +
        '<rect x="' + (fx + fw - 74) + '" y="' + (y + 14) + '" width="64" height="32" rx="4" fill="#fff" stroke="' + INK + '" stroke-width="2"/>' +
        '<text x="' + (fx + fw - 42) + '" y="' + (y + 36) + '" font-size="18" font-weight="800" text-anchor="middle" fill="' + INK + '">' + esc(num(e.points)) + '</text>';
      if (e.place === 1) {
        s += '<line x1="' + (fx + fw - 40) + '" y1="' + (y - 3) + '" x2="' + (fx + fw - 40) + '" y2="' + (y - 40) + '" stroke="' + INK + '" stroke-width="2.4"/>' +
          '<polygon points="' + (fx + fw - 40) + ',' + (y - 40) + ' ' + (fx + fw - 12) + ',' + (y - 32) + ' ' + (fx + fw - 40) + ',' + (y - 24) + '" fill="#000" stroke="' + INK + '" stroke-width="1.5"/>';
      }
      s += '</g>';
    }
    // каска на даху
    return s + '</svg>';
  }

  function ratingRow(place, label, value, max, me, extra) {
    var medal = place === 1 ? 'gold' : place === 2 ? 'silver' : place === 3 ? 'bronze' : '';
    var w = max > 0 ? Math.max(3, Math.round(Math.max(value, 0) / max * 100)) : 3;
    return '<li class="rt-row' + (me ? ' me' : '') + '"><span class="rt-place ' + medal + '">' + place + '</span>' +
      '<span class="rt-body"><span class="rt-name">' + esc(label) + (extra ? ' <small>' + esc(extra) + '</small>' : '') + '</span>' +
      '<span class="rt-bar"><i style="width:' + (value > 0 ? w : 0) + '%"></i></span></span>' +
      '<span class="rt-pts">' + esc(String(Math.round(value * 100) / 100)) + '</span></li>';
  }

  var MEDAL = { 1: '#000000', 2: '#9a9a9a', 3: '#d9d9d9' };
  var INK = '#000000';

  function num(v) { return String(Math.round(v * 100) / 100); }

  // Каска: колір за місцем, всередині ініціали
  function helmet(col, text, size) {
    return '<svg viewBox="0 0 64 56" width="' + size + '" height="' + (size * 56 / 64) + '" aria-hidden="true">' +
      '<path d="M8 38a24 24 0 0 1 48 0z" fill="' + col + '" stroke="' + INK + '" stroke-width="3" stroke-linejoin="round"/>' +
      '<rect x="27" y="10" width="10" height="28" fill="#fff" opacity="0.55"/>' +
      '<rect x="3" y="38" width="58" height="8" rx="3" fill="' + col + '" stroke="' + INK + '" stroke-width="3"/>' +
      (text ? '<text x="32" y="34" text-anchor="middle" font-size="13" font-weight="800" fill="' + (col === '#000000' ? '#fff' : INK) + '">' + esc(text) + '</text>' : '') +
      '</svg>';
  }

  // Будмайданчик: кожна група будує будинок, поверхи ростуть із балами; у лідера будинок уже з дахом
  function towersSvg(groups, gmax) {
    var cw = 92, W = groups.length * cw, H = 330, ground = 236, fh = 19, maxF = 9;
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Будівництво: рейтинг груп" class="rt-svg">' +
      '<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f4f4"/><stop offset="1" stop-color="#ffffff"/></linearGradient>' +
      '<pattern id="haz" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="16" fill="#000"/><rect x="8" width="8" height="16" fill="#fff"/></pattern></defs>' +
      '<rect width="' + W + '" height="' + ground + '" fill="url(#sky)"/>' +
      '<g fill="#fff" opacity="0"><ellipse cx="' + (W * 0.2) + '" cy="40" rx="30" ry="9"/><ellipse cx="' + (W * 0.2 + 18) + '" cy="34" rx="20" ry="8"/>' +
      '<ellipse cx="' + (W * 0.7) + '" cy="62" rx="34" ry="9"/><ellipse cx="' + (W * 0.7 - 20) + '" cy="56" rx="20" ry="8"/></g>' +
      '<rect y="' + ground + '" width="' + W + '" height="' + (H - ground) + '" fill="#f0f0f0"/>' +
      '<rect y="' + ground + '" width="' + W + '" height="7" fill="url(#haz)"/>';
    groups.forEach(function (g, i) {
      var x = i * cw + 10, w = 60, cx = x + w / 2;
      var fl = g.total > 0 && gmax > 0 ? Math.max(1, Math.round(g.total / gmax * maxF)) : 0;
      var done = g.place === 1 && fl > 0;
      var body = g.mine ? '#000' : '#bdbdbd';
      var top = ground - fl * fh;
      s += '<g class="rt-tower" style="animation-delay:' + (i * 130) + 'ms">';
      // фундамент
      s += '<rect x="' + (x - 5) + '" y="' + (ground - 5) + '" width="' + (w + 10) + '" height="6" fill="#888" stroke="' + INK + '" stroke-width="1.5"/>';
      for (var f = 0; f < fl; f++) {
        var y = ground - 5 - (f + 1) * fh + 5;
        s += '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + fh + '" fill="' + body + '" stroke="' + INK + '" stroke-width="1.6"/>' +
             '<rect x="' + (x + 9) + '" y="' + (y + 5) + '" width="11" height="9" fill="#fff" stroke="' + INK + '" stroke-width="1"/>' +
             '<rect x="' + (x + 24) + '" y="' + (y + 5) + '" width="11" height="9" fill="#fff" stroke="' + INK + '" stroke-width="1"/>' +
             '<rect x="' + (x + 39) + '" y="' + (y + 5) + '" width="11" height="9" fill="#fff" stroke="' + INK + '" stroke-width="1"/>';
      }
      var t = ground - fl * fh;
      if (done) {
        s += '<polygon points="' + (x - 4) + ',' + t + ' ' + (x + w + 4) + ',' + t + ' ' + cx + ',' + (t - 22) + '" fill="#000" stroke="' + INK + '" stroke-width="1.6"/>' +
             '<line x1="' + cx + '" y1="' + (t - 22) + '" x2="' + cx + '" y2="' + (t - 46) + '" stroke="' + INK + '" stroke-width="2.4"/>' +
             '<polygon points="' + cx + ',' + (t - 46) + ' ' + (cx + 24) + ',' + (t - 39) + ' ' + cx + ',' + (t - 32) + '" fill="#000" stroke="' + INK + '" stroke-width="1.5"/>';
        top = t - 52;
      } else {
        // риштування над останнім поверхом і кран
        var sy = t - fh;
        if (fl > 0) {
          s += '<rect x="' + (x - 3) + '" y="' + sy + '" width="' + (w + 6) + '" height="' + fh + '" fill="none" stroke="' + INK + '" stroke-width="1.4"/>' +
               '<line x1="' + (x - 3) + '" y1="' + sy + '" x2="' + (x + w + 3) + '" y2="' + t + '" stroke="' + INK + '" stroke-width="1.1"/>' +
               '<line x1="' + (x + w + 3) + '" y1="' + sy + '" x2="' + (x - 3) + '" y2="' + t + '" stroke="' + INK + '" stroke-width="1.1"/>';
        }
        var cy = Math.min(t, ground - 20) - 54, mx = x + w + 9;
        s += '<line x1="' + mx + '" y1="' + ground + '" x2="' + mx + '" y2="' + cy + '" stroke="#000" stroke-width="4"/>' +
             '<line x1="' + (mx - 40) + '" y1="' + cy + '" x2="' + (mx + 9) + '" y2="' + cy + '" stroke="#000" stroke-width="4"/>' +
             '<polygon points="' + (mx - 3) + ',' + cy + ' ' + mx + ',' + (cy - 14) + ' ' + (mx + 3) + ',' + cy + '" fill="#000"/>' +
             '<rect x="' + (mx + 3) + '" y="' + (cy + 2) + '" width="8" height="8" fill="' + INK + '"/>' +
             '<line x1="' + (mx - 32) + '" y1="' + cy + '" x2="' + (mx - 32) + '" y2="' + (Math.min(t, ground) - 12) + '" stroke="' + INK + '" stroke-width="1.2"/>' +
             '<rect x="' + (mx - 37) + '" y="' + (Math.min(t, ground) - 12) + '" width="10" height="8" fill="#000" stroke="' + INK + '" stroke-width="1.2"/>';
        top = cy - 16;
      }
      s += '</g>';
      s += '<text x="' + cx + '" y="' + Math.max(16, top - 6) + '" text-anchor="middle" font-size="15" font-weight="800" fill="' + INK + '">' + num(g.total) + '</text>';
      // табличка групи на майданчику
      s += '<rect x="' + (x - 6) + '" y="' + (ground + 14) + '" width="' + (w + 12) + '" height="26" rx="3" fill="' + (g.mine ? '#000' : '#fff') + '" stroke="' + INK + '" stroke-width="2"/>' +
           '<text x="' + cx + '" y="' + (ground + 32) + '" text-anchor="middle" font-size="14" font-weight="800" fill="' + (g.mine ? '#fff' : INK) + '">' + esc(g.group) + '</text>';
      s += '<g transform="translate(' + (cx - 14) + ',' + (ground + 46) + ')">' + helmet(MEDAL[g.place] || '#ffffff', '', 28) + '</g>' +
           '<text x="' + (cx + 20) + '" y="' + (ground + 66) + '" font-size="13" font-weight="800" fill="' + INK + '">' + g.place + '</text>' +
           '<text x="' + cx + '" y="' + (ground + 84) + '" text-anchor="middle" font-size="10.5" fill="#666">' + g.count + ' студ.</text>';
    });
    return s + '</svg>';
  }

  function initials(name) {
    var p = String(name).trim().split(/\s+/);
    return ((p[0] || '').charAt(0) + (p[1] || '').charAt(0)).toUpperCase();
  }

  // Бригада: трійка найкращих у касках на цегляних стовпах, 2 - 1 - 3
  function podiumHtml(students) {
    var top = students.slice(0, 3);
    if (!top.length || top[0].points <= 0) return '';
    var order = top.length === 3 ? [1, 0, 2] : top.length === 2 ? [1, 0] : [0];
    var hs = [120, 92, 72];
    return order.map(function (idx) {
      var st = top[idx];
      return '<div class="pd-col' + (st.me ? ' me' : '') + '" style="animation-delay:' + (idx * 140) + 'ms">' +
        '<div class="pd-ava">' + helmet(MEDAL[st.place] || '#fbfcfe', initials(st.name), 64) + '</div>' +
        '<div class="pd-name">' + esc(st.name) + '</div>' +
        '<div class="pd-pts">' + num(st.points) + '</div>' +
        '<div class="pd-block" style="height:' + hs[idx] + 'px"><span>' + st.place + '</span></div></div>';
    }).join('');
  }

  /* ---------- таблиця лідерів у стилі «синька»: скошені рядки ---------- */
  var TROPHY = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3"/><path d="M12 14v4M8 20h8"/></svg>';
  function lbRow(place, name, sub, score, me) {
    return '<li class="lb-row' + (me ? ' me' : '') + (place <= 3 ? ' p' + place : '') + '">' +
      '<span class="lb-rank">' + (place <= 3 ? TROPHY : '') + '<b>' + place + '</b></span>' +
      '<span class="lb-name">' + esc(name) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>' +
      '<span class="lb-score"><b>' + esc(num(score)) + '</b></span></li>';
  }
  function topHtml(top) {
    return '<ol class="lb">' + top.map(function (e) { return lbRow(e.place, e.name, e.group, e.points, e.me); }).join('') + '</ol>';
  }
  function groupsHtml(groups) {
    return '<ol class="lb">' + groups.map(function (g) {
      return lbRow(g.place, 'Група ' + g.group, g.count + ' студ.', g.total, g.mine);
    }).join('') + '</ol>';
  }

  function heroHtml(r, myG) {
    if (!r.me) {
      return '<div class="rt-hero-body"><div class="rt-hero-title">Група ' + esc(r.group) + '</div>' +
        '<div class="rt-hero-sub">' + (myG ? myG.place + ' місце · ' + num(myG.total) + ' балів' : '') + '</div></div>';
    }
    var higher = r.students.filter(function (s) { return s.points > r.me.points; })
      .map(function (s) { return s.points; });
    var next = higher.length ? Math.min.apply(null, higher) : null;
    var hint = r.me.points <= 0 ? 'Бали з’являться після перших завдань.'
      : next === null ? 'Ви перший у своїй бригаді.'
      : 'До наступного місця в бригаді не вистачає ' + num(next - r.me.points) + ' балів.';
    return '<div class="rt-bigplace"><b>' + r.me.place + '</b><small>місце</small></div>' +
      '<div class="rt-hero-body"><div class="rt-hero-title">' + num(r.me.points) + ' балів</div>' +
      '<div class="rt-hero-sub">' + esc(hint) + '</div>' +
      '<div class="rt-hero-sub">Ваша група ' + esc(r.group) + ': ' + (myG ? myG.place + ' місце, ' + num(myG.total) + ' балів' : '') + '</div></div>';
  }

  function renderRating(r) {
    var gmax = Math.max.apply(null, r.groups.map(function (g) { return g.total; }).concat([0]));
    var smax = Math.max.apply(null, r.students.map(function (s) { return s.points; }).concat([0]));
    var gs = r.groups.slice().sort(function (a, b) { return a.place - b.place || a.group.localeCompare(b.group, 'uk'); });
    var myG = r.groups.filter(function (g) { return g.mine; })[0];
    var top = r.top || [], tmax = Math.max.apply(null, top.map(function (s) { return s.points; }).concat([0]));
    $('#rt-top').innerHTML = top.length ? topHtml(top.slice(0, 5)) : '';
    $('#rt-top-empty').hidden = top.length > 0;
    $('#rt-hero').innerHTML = heroHtml(r, myG);
    $('#rt-towers').innerHTML = groupsHtml(gs);
    $('#rt-title').textContent = 'Бригада ' + r.group;
    $('#rt-podium').innerHTML = '';
    $('#rt-podium').hidden = true;
    $('#rt-students').className = 'lb';
    $('#rt-students').innerHTML = r.students.map(function (s) {
      return lbRow(s.place, s.name, '', s.points, s.me);
    }).join('');
    $('#rt-empty').hidden = gmax > 0;
    show('v-rating');
  }

  function showRating() {
    api('rating', { group: viewGroup }).then(renderRating).catch(fail);
  }

  // Показ без входу на вигаданих даних: portal/?demo=rating (нічого не пишеться на сервер)
  function demoRating() {
    var names = ['Іваненко Іван', 'Коваль Марія', 'Мельник Тарас', 'Бондар Олена', 'Шевчук Дмитро', 'Ткач Андрій', 'Лисенко Катерина'];
    var pts = [86, 74, 61, 45, 32, 18, 6];
    renderRating({
      ok: true, group: 'АП-28',
      groups: [
        { group: 'АП-28', count: 7, total: 322, place: 1, mine: true }, { group: 'АП-29', count: 6, total: 251, place: 2, mine: false },
        { group: 'Б-21', count: 8, total: 251, place: 2, mine: false }, { group: 'Б-31', count: 5, total: 168, place: 4, mine: false },
        { group: 'Д-6', count: 4, total: 74, place: 5, mine: false }, { group: 'Д-7', count: 3, total: 0, place: 6, mine: false }
      ],
      students: names.map(function (n, i) { return { name: n, points: pts[i], place: i + 1, me: i === 1 }; }),
      me: { name: names[1], points: pts[1], place: 2, me: true },
      top: [{ name: 'Петренко Остап', group: 'Б-21', points: 112, place: 1 }, { name: names[0], group: 'АП-28', points: 86, place: 2, me: false },
        { name: 'Гнатюк Софія', group: 'АП-29', points: 80, place: 3 }, { name: names[1], group: 'АП-28', points: 74, place: 4, me: true },
        { name: 'Руденко Артем', group: 'Д-7', points: 70, place: 5 }]
    });
    say('Це демонстрація на вигаданих даних.');
  }

  // «Рейтинг» тепер вкладка всередині «Завдань»
  Array.prototype.forEach.call(document.querySelectorAll('.tk-tabs'), function (bar) {
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-tk]');
      if (!b || b.classList.contains('on')) return;
      say('');
      if (b.getAttribute('data-tk') === 'rating') showRating(); else showTasks();
    });
  });

  // «Журнал» у меню: викладачу журнал оцінок у кабінеті, студенту його оцінки
  $('#nav-journal').addEventListener('click', function (e) {
    e.preventDefault(); say('');
    if (me && me.isOwner) { admWant = 'journal'; if (curView === 'v-admin') setAdmTab('journal'); else showAdmin(); return; }
    showGrades();
  });

  /* ---------- завдання ---------- */
  function mm(sec) { return window.PortalTasks.mmss(sec); }

  function renderTaskList(r) {
    var list = r.items || [];
    $('#tk-empty').hidden = list.length > 0;
    $('#tk-list').innerHTML = list.map(function (t) {
      var st = t.done
        ? '<span class="tk-badge ok">Пройдено · ' + mm(t.seconds) + ' · ' + t.points + ' балів</span>'
        : '<span class="tk-badge">до ' + t.max + ' балів · ліміт ' + mm(t.limit) + '</span>';
      return '<li><button type="button" class="tk-card" data-task="' + esc(t.id) + '"><b>' + esc(t.name) + '</b>' + st + '</button></li>';
    }).join('');
    show('v-tasks');
  }
  function showTasks() { api('tasks').then(renderTaskList).catch(fail); }

  var taskRun = null;
  function openTask(info, submit) {
    var box = $('#tk-box');
    $('#tk-title').textContent = info.name;
    show('v-task');
    taskRun = window.PortalTasks.run(box, info, { submit: submit, back: showTasks });
  }
  function startTask(id) {
    api('task_start', { task: id, v: 2 }).then(function (r) {
      r.id = id;
      openTask(r, function (answer) { return api('task_done', { task: id, answer: answer }, true); });
    }).catch(fail);
  }
  $('#tk-list').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-task]');
    if (b) startTask(b.getAttribute('data-task'));
  });
  // Завдання 6: 3D-хол із п'яти кімнат. Бали й час рахує сервер так само, як у списку завдань вище.
  window.PortalHall = {
    api: function (action, data) { return api(action, data, true); },
    token: function () { return token; },
    who: function () {
      var st = me && me.student;
      return { name: String((st && st.name) || 'Викладач').slice(0, 40), group: String((st && st.group) || '').slice(0, 12), owner: !!(me && me.isOwner), cam: me && me.cam !== undefined ? !!(me.isOwner || me.cam) : !!(me && me.isOwner) || !!(me && String(me.email || '').toLowerCase() === 'vladislavaneznaiko@gmail.com') };   // поки сервер не надсилає cam, діє попередній дозвіл
    },
    // теми для парт у кабінетах: назви лекцій і практичних групи поточного користувача
    lectures: function () {
      var strip = function (a) { return a.map(function (i) { return { id: i.id, title: String(i.title || ''), section: i.section || 'lec' }; }); };
      if (items && items.length) return Promise.resolve(strip(prepItems(items)));
      return api('lectures', { group: viewGroup }, true).then(function (r) { items = r.items || []; return strip(prepItems(items)); });
    },
    // частини теми для телевізора: {notes, deck, pdf(base64)}
    lectureParts: function (id) {
      var it = null; items.forEach(function (i) { if (i.id === id) it = i; });
      if (!it) return Promise.reject(new Error('no'));
      return getLecture(it, true).then(function (r) {
        if (r.kind === 'html') { var parts = comboParts(r.html); return parts ? { notes: parts.notes, lec: parts.lec, deck: parts.deck, pdf: parts.pdf } : { notes: r.html, lec: '', deck: '', pdf: '' }; }
        return { notes: '', deck: '', pdf: r.base64 || '' };
      });
    },
    // відкрити конспект/презентацію/PDF теми поверх хола
    openLecture: function (id) {
      var it = null; items.forEach(function (i) { if (i.id === id) it = i; });
      if (!it) return;
      var ov = document.getElementById('hall-lec');
      if (!ov) {
        ov = document.createElement('div'); ov.id = 'hall-lec';
        ov.style.cssText = 'position:fixed;inset:0;z-index:10000;background:#fff;overflow:auto;-webkit-overflow-scrolling:touch';
        ov.innerHTML = '<div style="position:sticky;top:0;z-index:2;display:flex;gap:10px;align-items:center;justify-content:space-between;padding:8px 12px;background:#111;color:#fff"><b id="hall-lec-t" style="font:600 15px/1.3 Georgia,serif"></b><button type="button" id="hall-lec-x" style="padding:8px 14px;font:15px Georgia,serif;background:#fff;color:#111;border:0;cursor:pointer">Закрити</button></div><div id="hall-lec-b" style="padding:10px 14px"></div>';
        document.body.appendChild(ov);
        ov.querySelector('#hall-lec-x').addEventListener('click', function () { ov.style.display = 'none'; ov.querySelector('#hall-lec-b').innerHTML = ''; });
      }
      ov.style.display = 'block'; ov.scrollTop = 0;
      ov.querySelector('#hall-lec-t').textContent = it.title;
      var box = ov.querySelector('#hall-lec-b'); box.innerHTML = '<p class="muted">Завантаження…</p>'; autoFrames = [];
      getLecture(it, true).then(function (r) {
        box.innerHTML = '';
        if (r.kind === 'html') {
          var parts = comboParts(r.html);
          if (parts) buildCombo(box, r.title, parts);
          else { var auto = /name=["']portal-height["']/.test(r.html); box.appendChild(makeFrame(r.title, auto ? withReporter(r.html) : r.html, auto)); }
        } else {
          if (blobUrl) URL.revokeObjectURL(blobUrl);
          var bin = atob(r.base64), bytes = new Uint8Array(bin.length);
          for (var k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
          blobUrl = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
          var pf = document.createElement('iframe'); pf.className = 'lec-frame'; pf.title = r.title; pf.src = blobUrl; box.appendChild(pf);
        }
      }).catch(function () { box.innerHTML = '<p class="muted">Не вдалося відкрити. Спробуйте ще раз.</p>'; });
    }
  };
  var hallFrom = '';
  function openHall() {
    hallFrom = curView;
    var ov = document.getElementById('hall-ov');
    if (!ov) {
      ov = document.createElement('div'); ov.id = 'hall-ov';
      ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#000';
      ov.innerHTML = '<iframe id="hall-frame" title="Хол" allow="fullscreen; microphone; display-capture" style="display:block;width:100%;height:100%;border:0"></iframe>';
      document.body.appendChild(ov);
    }
    ov.hidden = false; ov.style.display = 'block';
    /* номер версії холу береться з файлу без кешу: нова версія підхоплюється одразу, без чекання і Ctrl+F5 */
    var hv = 63, fr = document.getElementById('hall-frame'); fr.src = 'about:blank';
    var go = function () { if (ov.style.display !== 'none') fr.src = 'hall/?v=' + hv; };
    try { fetch('hall-version.json?_=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) { if (j && j.v) hv = j.v; }).catch(function () {}).then(go); } catch (e) { go(); }
    // повний екран: запит іде з кліку студента; там, де браузер не дозволяє (iPhone), хол і так займає весь екран
    try { var rq = ov.requestFullscreen || ov.webkitRequestFullscreen; if (rq) { var pr = rq.call(ov); if (pr && pr.catch) pr.catch(function () {}); } } catch (e) { /* ігноруємо */ }
  }
  function closeHall() {
    var ov = document.getElementById('hall-ov');
    if (ov) { ov.style.display = 'none'; document.getElementById('hall-frame').src = 'about:blank'; }
    try { var fe = document.fullscreenElement || document.webkitFullscreenElement; if (fe) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } } catch (e) { /* ігноруємо */ }
    if (hallFrom === 'v-tasks' || hallFrom === 'v-task') showTasks();
    else if (hallFrom === 'v-rating') showRating();
    else if (hallFrom === 'v-calc') show('v-calc');
    else loadLectures();
  }
  $('#nav-hall').addEventListener('click', function (e) { e.preventDefault(); say(''); openHall(); });
  $('#nav-calc').addEventListener('click', function (e) { e.preventDefault(); say(''); show('v-calc'); });
  $('#tk-list').addEventListener('click', function (e) {
    if (e.target.closest('button[data-hall]')) openHall();
  });
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || !e.data || !e.data.hallExit) return;
    closeHall();
  });
  $('#tk-back').addEventListener('click', function () { showTasks(); });

  /* ---------- гостьова книга ---------- */
  var fbMark = 0;
  function fbStars(n, cls) { var s = ''; for (var i = 1; i <= 5; i++) s += '<span class="' + (i <= n ? 'on' : '') + '">★</span>'; return '<span class="fb-st ' + (cls || '') + '" aria-label="' + n + ' з 5">' + s + '</span>'; }
  function fbPick(n) {
    fbMark = n;
    Array.prototype.forEach.call($('#fb-stars').children, function (b, i) { b.className = i < n ? 'on' : ''; b.setAttribute('aria-checked', i + 1 === n ? 'true' : 'false'); });
  }
  function fbRender(r) {
    $('#fb-sum').innerHTML = r.count ? '<b>' + String(r.avg).replace('.', ',') + '</b> з 5 ' + fbStars(Math.round(r.avg)) + ' <span class="muted">(оцінок: ' + r.count + ')</span>' : '<span class="muted">Оцінок поки немає.</span>';
    if (r.mine) { fbPick(r.mine.mark); $('#fb-text').value = r.mine.text; }
    var ul = $('#fb-list'); ul.innerHTML = '';
    r.items.forEach(function (x) {
      if (!x.text && !x.mark) return;
      var li = document.createElement('li');
      var d = new Date(x.time);
      var head = document.createElement('div'); head.className = 'fb-h';
      var nm = document.createElement('b'); nm.textContent = x.name + (x.group ? ', ' + x.group : '');
      head.appendChild(nm);
      var st = document.createElement('span'); st.innerHTML = fbStars(x.mark); head.appendChild(st);
      var dt = document.createElement('span'); dt.className = 'muted'; dt.textContent = d.toLocaleDateString('uk-UA'); head.appendChild(dt);
      li.appendChild(head);
      if (x.text) { var p = document.createElement('p'); p.textContent = x.text; li.appendChild(p); }
      if (r.owner && x.row) {
        var del = document.createElement('button'); del.type = 'button'; del.className = 'btn btn-ghost fb-del'; del.textContent = 'Видалити';
        del.addEventListener('click', function () { if (confirm('Видалити цей відгук?')) api('fb_del', { row: x.row }).then(fbRender).catch(fail); });
        li.appendChild(del);
      }
      ul.appendChild(li);
    });
    $('#fb-empty').hidden = !!ul.children.length;
  }
  function showFb() {
    var box = $('#fb-stars');
    if (!box.children.length) {
      for (var i = 1; i <= 5; i++) (function (n) {
        var b = document.createElement('button'); b.type = 'button'; b.textContent = '★'; b.setAttribute('role', 'radio'); b.setAttribute('aria-label', n + ' з 5');
        b.addEventListener('click', function () { fbPick(n); }); box.appendChild(b);
      })(i);
    }
    show('v-fb');
    api('fb_list').then(fbRender).catch(fail);
  }
  $('#nav-fb').addEventListener('click', function (e) { e.preventDefault(); say(''); showFb(); });
  $('#fb-form').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!fbMark) { say(ERR.BAD_MARK, true); return; }
    api('fb_add', { mark: fbMark, text: $('#fb-text').value }).then(function (r) { fbRender(r); say('Дякуємо за відгук!'); }).catch(fail);
  });
  $('#nav-tasks').addEventListener('click', function (e) { e.preventDefault(); say(''); showTasks(); });

  // Показ без входу: portal/?demo=task (перевірка коду локально, на сервер нічого не йде)
  function demoTask() {
    var t0 = Date.now();
    var z6 = false, z5 = /[?&]demo=task5/.test(location.search), z4 = /[?&]demo=task4/.test(location.search), z3 = /[?&]demo=task3/.test(location.search), z2 = /[?&]demo=task2/.test(location.search), code = z5 ? '3472' : z4 ? '1001' : z3 ? '0302' : z2 ? '2016' : '84';
    openTask({ id: z6 ? 'z6' : z5 ? 'z5' : z4 ? 'z4' : z3 ? 'z3' : z2 ? 'z2' : 'z1', name: z5 ? 'Інженерна лабораторія' : z4 ? 'Склад' : z3 ? 'Лабораторія' : z2 ? 'Будмайданчик' : 'Майстерня', limit: (z5 || z6) ? 1080 : 600, max: 100, min: 10, elapsed: 0 }, function (answer) {
      return new Promise(function (res) {
        setTimeout(function () {
          var sec = Math.round((Date.now() - t0) / 1000);
          if (sec > ((z5 || z6) ? 1080 : 600)) { res({ ok: true, correct: false, expired: true, points: 0, seconds: sec }); return; }
          if (String(answer) !== code) { res({ ok: true, correct: false }); return; }
          res({ ok: true, correct: true, seconds: sec, points: window.PortalTasks.pointsNow({ limit: (z5 || z6) ? 1080 : 600, max: 100, min: 10 }, sec) });
        }, 300);
      });
    });
    say('Демонстрація: код ' + code + ', бали нікуди не записуються.');
  }

  /* ---------- кабінет викладача ---------- */
  var admStudents = [], admTasks = [];

  function fillAdminSelects() {
    var act = admStudents.filter(function (s) { return s.status === 'активний'; })
      .sort(function (a, b) { return (a.group + a.name).localeCompare(b.group + b.name, 'uk'); });
    var gopts = '<option value="">Усі групи</option>' + me.groups.map(function (g) { return '<option>' + esc(g) + '</option>'; }).join('');
    ['pts', 'rs'].forEach(function (p) {
      var gs = $('#' + p + '-group'), gk = gs.value, sel = $('#' + p + '-student'), keep = sel.value;
      gs.innerHTML = gopts;
      gs.value = me.groups.indexOf(gk) >= 0 ? gk : '';
      sel.innerHTML = act.filter(function (s) { return !gs.value || s.group === gs.value; }).map(function (s) {
        return '<option value="' + esc(s.email) + '">' + esc(s.group + ' · ' + s.name + ' · ' + s.points + ' б.') + '</option>';
      }).join('');
      if (keep) sel.value = keep;
    });
    var keepT = $('#rs-task').value;
    $('#rs-task').innerHTML = admTasks.map(function (t) { return '<option value="' + esc(t.id) + '">' + esc(t.name) + '</option>'; }).join('');
    if (keepT) $('#rs-task').value = keepT;
    showResetInfo();
  }

  function showResetInfo() {
    var em = $('#rs-student').value, id = $('#rs-task').value;
    var s = admStudents.filter(function (x) { return x.email === em; })[0];
    var d = s && s.tasks && s.tasks[id];
    $('#rs-btn').disabled = !d;
    var tv = $('#ts-val'); if (tv) tv.value = d ? d.points : '';
    $('#rs-info').textContent = !s || !id ? '' : d
      ? 'Пройдено: ' + window.PortalTasks.mmss(d.seconds) + ', ' + d.points + ' балів.'
      : 'Це завдання студент ще не здавав.';
  }
  $('#rs-student').addEventListener('change', showResetInfo);
  $('#rs-task').addEventListener('change', showResetInfo);

  var lastAdmin = null;
  function renderAdmin(r, tasks) {
    lastAdmin = { r: r, t: tasks };
    $('#adm-sheet').href = r.sheetUrl;
    $('#adm-folder').href = r.folderUrl;
    $('#adm-code').value = r.code;
    $('#adm-empty').hidden = r.students.length > 0;
    admStudents = r.students;
    admTasks = tasks || admTasks;
    fillAdminSelects();
    if (jr) jrSelects();
    $('#add-group').innerHTML = me.groups.map(function (g) { return '<option>' + esc(g) + '</option>'; }).join('');
    var gsel = $('#adm-filter'), gkeep = gsel.value;
    gsel.innerHTML = '<option value="">Усі групи</option>' + me.groups.map(function (g) { return '<option>' + esc(g) + '</option>'; }).join('');
    gsel.value = me.groups.indexOf(gkeep) >= 0 ? gkeep : '';
    function gi(g) { var i = me.groups.indexOf(g); return i < 0 ? 999 : i; }
    var q = ($('#adm-search').value || '').trim().toLowerCase();
    var rows = r.students.filter(function (s) { return (!gsel.value || s.group === gsel.value) && (!q || (s.name + ' ' + s.email).toLowerCase().indexOf(q) >= 0); })
      .sort(function (a, b) { return gi(a.group) - gi(b.group) || a.name.localeCompare(b.name, 'uk'); });
    $('#adm-body').innerHTML = rows.map(function (s) {
      var active = s.status === 'активний';
      return '<tr class="' + (active ? '' : 'blocked') + '"><td>' + esc(s.name) + '</td><td>' + esc(s.group) +
        '</td><td>' + esc(s.email) + '</td><td>' + s.done + '</td><td>' + s.points + '</td><td><button type="button" data-email="' +
        esc(s.email) + '" data-to="' + (active ? 'заблокований' : 'активний') + '">' +
        (active ? 'Закрити доступ' : 'Відновити') + '</button></td></tr>';
    }).join('');
    if (curView !== 'v-admin' || admWant) { if (curView !== 'v-admin') show('v-admin'); setAdmTab(admTabWanted()); }
    admStats();
  }

  /* вкладки кабінету викладача */
  var admTab = '', admWant = '';
  function admTabWanted() {
    var t = admWant;
    admWant = '';
    if (t) return t;
    try { t = localStorage.getItem('admTab') || ''; } catch (err) {}
    var ok = $('#adm-tabs').querySelector('button[data-at="' + t + '"]');
    if (!t || !ok || (ok.getAttribute('data-j') && !jOn()) || (ok.getAttribute('data-o') && !oOn()) || (ok.getAttribute('data-p') && !pOn()) || (ok.getAttribute('data-g') && !gOn()) || (ok.getAttribute('data-st') && !stOn())) t = jOn() ? 'check' : 'students';
    return t;
  }
  function setAdmTab(t) {
    var btns = $('#adm-tabs').querySelectorAll('button');
    Array.prototype.forEach.call(btns, function (b) {
      if (b.getAttribute('data-j')) b.hidden = !jOn();
      if (b.getAttribute('data-o')) b.hidden = !oOn();
      if (b.getAttribute('data-p')) b.hidden = !pOn();
      if (b.getAttribute('data-g')) b.hidden = !gOn();
      if (b.getAttribute('data-st')) b.hidden = !stOn();
      b.className = b.getAttribute('data-at') === t ? 'on' : '';
      b.setAttribute('aria-selected', b.getAttribute('data-at') === t ? 'true' : 'false');
    });
    Array.prototype.forEach.call(document.querySelectorAll('#v-admin .adm-pane'), function (p) {
      p.hidden = p.getAttribute('data-pane') !== t;
    });
    admTab = t;
    try { localStorage.setItem('admTab', t); } catch (err) {}
    if (t === 'grade' && jr) jrGrid();
    if (t === 'check' && jr) renderCheck();
    if (t === 'journal' && jr) renderJournalView();
    if (t === 'push') loadPushInfo();
    if (t === 'stats') stLoad();
    if (t === 'gclass') loadGclass();
    if (t === 'open') {
      me.groups.forEach(function (g) { if (!Object.keys(opDirty).some(function (k) { return k.indexOf(g + '|') === 0; })) { delete grpAll[g]; delete jrItems[g]; } });
      renderOpen();
    }
  }
  $('#adm-tabs').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-at]');
    if (b) setAdmTab(b.getAttribute('data-at'));
  });
  $('#adm-stats').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-go]');
    if (b) setAdmTab(b.getAttribute('data-go'));
  });
  function admStats() {
    var act = admStudents.filter(function (s) { return s.status === 'активний'; }).length;
    var tiles = [];
    if (jOn() && jr) {
      var wait = jr.works.filter(function (w) { return w.state !== 'перевірено'; }).length;
      tiles.push(['check', wait, wait ? 'робіт чекають оцінки' : 'нових робіт немає']);
      tiles.push(['journal', jr.grades.length, 'оцінок у журналі']);
    }
    tiles.push(['students', act, 'активних студентів']);
    $('#adm-stats').innerHTML = tiles.map(function (t) {
      return '<button type="button" data-go="' + t[0] + '"' + (t[0] === 'check' && t[1] ? ' class="hot"' : '') + '><b>' + t[1] + '</b><span>' + esc(t[2]) + '</span></button>';
    }).join('');
  }

  function showAdmin() {
    Promise.all([api('admin'), api('tasks', null, true).catch(function () { return { items: [] }; })])
      .then(function (a) { renderAdmin(a[0], a[1].items); loadJournal(); }).catch(fail);
  }

  $('#adm-body').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-email]');
    if (!b) return;
    api('admin_status', { email: b.getAttribute('data-email'), status: b.getAttribute('data-to') })
      .then(showAdmin).catch(fail);
  });

  function refreshAdmin() {
    api('admin', null, true).then(function (r) { renderAdmin(r); }).catch(function () {});
  }

  // Змінити бали за одне завдання (решта балів студента не чіпається)
  $('#ts-btn').addEventListener('click', function () {
    var em = $('#rs-student').value, id = $('#rs-task').value, raw = $('#ts-val').value;
    var val = Number(raw);
    if (!em || !id || raw === '' || !isFinite(val) || val < 0 || val > 1000) { say('Оберіть студента й завдання та впишіть бали від 0 до 1000.', true); return; }
    var sel = $('#rs-student'), who = sel.options[sel.selectedIndex].textContent.split(' · ')[1];
    var old = ((admStudents.filter(function (x) { return x.email === em; })[0] || {}).tasks || {})[id];
    api('admin_task_set', { email: em, task: id, points: val }).then(function () {
      say('Бали змінено: ' + who + ', ' + val + '.'); refreshAdmin();
    }).catch(function (err) {
      // старий сервер ще не знає цієї дії: записуємо різницю окремим рядком (у рейтингу буде вірна сума)
      if (err && err.message === 'BAD_ACTION') {
        var delta = val - (old ? old.points : 0);
        if (!delta) { say('Бали вже такі.'); return; }
        api('admin_points', { email: em, task: 'Корекція: ' + ($('#rs-task').options[$('#rs-task').selectedIndex].textContent), points: delta })
          .then(function () { say('Бали змінено (сервер без оновлення: записано корекцію ' + (delta > 0 ? '+' : '') + delta + ').'); refreshAdmin(); }).catch(fail);
      } else fail(err);
    });
  });

  $('#rs-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var em = $('#rs-student').value, id = $('#rs-task').value;
    if (!em || !id) return;
    var who = $('#rs-student').options[$('#rs-student').selectedIndex].textContent.split(' · ')[1];
    api('admin_task_reset', { email: em, task: id }).then(function (r) {
      say('Результат скинуто: ' + who + '. Студент може пройти завдання знову.');
      refreshAdmin();
    }).catch(fail);
  });

  var ptsSign = 1;
  $('#pts-add').addEventListener('click', function () { ptsSign = 1; });
  $('#pts-sub').addEventListener('click', function () { ptsSign = -1; });
  $('#pts-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var sign = ptsSign; ptsSign = 1;
    var sel = $('#pts-student'), email = sel.value, task = $('#pts-task').value;
    var val = Math.abs(Number($('#pts-val').value));
    if (!email || !task.trim() || !(val > 0)) { say('Оберіть студента, напишіть завдання (або причину) і бали більше нуля.', true); return; }
    var who = sel.options[sel.selectedIndex].textContent.split(' · ')[1] || '';
    api('admin_points', { email: email, task: task, points: sign * val }).then(function () {
      say((sign > 0 ? 'Додано ' : 'Знято ') + val + ' балів: ' + who + '.');
      $('#pts-val').value = '';
      refreshAdmin();
    }).catch(fail);
  });

  ['pts', 'rs'].forEach(function (p) {
    $('#' + p + '-group').addEventListener('change', function () { fillAdminSelects(); });
  });
  $('#adm-filter').addEventListener('change', function () { if (lastAdmin) renderAdmin(lastAdmin.r, lastAdmin.t); });
  $('#adm-search').addEventListener('input', function () { if (lastAdmin) renderAdmin(lastAdmin.r, lastAdmin.t); });
  $('#add-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = $('#add-name').value, email = $('#add-email').value, group = $('#add-group').value;
    if (!name.trim() || !email.trim()) { say('Впишіть ПІБ і пошту, оберіть групу.', true); return; }
    api('admin_add_student', { fullName: name, email: email, group: group }).then(function (r) {
      say((r.updated ? 'Дані оновлено: ' : 'Студента додано: ') + name.trim() + ', ' + group + '.');
      $('#add-name').value = ''; $('#add-email').value = '';
      refreshAdmin();
    }).catch(fail);
  });

  $('#code-form').addEventListener('submit', function (e) {
    e.preventDefault();
    api('admin_code', { code: $('#adm-code').value }).then(function () {
      say('Код семестру змінено.');
    }).catch(fail);
  });

  /* ---------- журнал: тести, здача робіт, мої справи, оцінки ----------
     Працює лише з оновленим сервером (me.journal). Зі старим сервером кабінет поводиться як раніше. */
  function jOn() { return !!(me && me.journal); }
  // вид оцінки: практичні, тести, зошит, інше (контрольні тощо)
  var KINDS = [['prac', 'Практичні'], ['test', 'Тести'], ['zosh', 'Зошит'], ['other', 'Контрольні та інше']];
  function gKind(x) {
    var w = String(x.work || '');
    if (String(x.id || '').indexOf('test|') === 0 || x.source === 'тест' || /^тест/i.test(w)) return 'test';
    if (/зошит/i.test(w)) return 'zosh';
    if (/практ/i.test(w) || x.source === 'здача' || x.source === 'авто') return 'prac';
    return 'other';
  }
  function kindName(k) { for (var i = 0; i < KINDS.length; i++) if (KINDS[i][0] === k) return KINDS[i][1]; return ''; }
  function kindIdx(k) { for (var i = 0; i < KINDS.length; i++) if (KINDS[i][0] === k) return i; return 9; }
  function fmtDate(v) {
    var d = new Date(v);
    if (!v || isNaN(d)) return '';
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return p(d.getDate()) + '.' + p(d.getMonth() + 1) + '.' + d.getFullYear();
  }
  var myLoading = false;
  var myData = null;      // мої оцінки, здані роботи й пройдені тести
  function loadMy(quiet) {
    if (!jOn() || me.isOwner) return Promise.resolve(null);
    return api('my_grades', null, quiet).then(function (r) { myData = r; return r; });
  }
  function testDone(id) {
    return myData ? myData.tests.filter(function (t) { return t.id === id; })[0] : null;
  }
  // спроба автоперевірки цієї практичної (якщо студент її відкривав)
  function autoOf(it) {
    return myData && myData.autos ? myData.autos.filter(function (a) { return a.id === it.id; })[0] || null : null;
  }
  // «робота» в «Моїх справах» — лише практична, яку перевіряє сайт. Зошит для навчання, без здачі й оцінок.
  function needsWork(it) { return (it.section || 'lec') === 'prac' && !!it.auto; }
  // зошит і практичні без автоперевірки в «Моїх справах» не рахуються
  function inMy(it) { var s = it.section || 'lec'; return s !== 'extra' && s !== 'zosh' && !(s === 'prac' && !it.auto); }

  /* ----- тест ----- */
  var LETTERS = ['А', 'Б', 'В', 'Г', 'Д'];
  var tq = null;          // {it, r, key}
  function tqKey(it) { return 'tq|' + ((me && me.email) || '') + '|' + it.id; }
  function tqLoad(it) { try { return JSON.parse(localStorage.getItem(tqKey(it)) || '{}') || {}; } catch (e) { return {}; } }
  function tqSave(it, a) { try { localStorage.setItem(tqKey(it), JSON.stringify(a)); } catch (e) { /* не страшно */ } }
  function tqClear(it) { try { localStorage.removeItem(tqKey(it)); } catch (e) { /* не страшно */ } }

  function openTest(it) {
    say('');
    current = it;
    $('#tq-title').textContent = it.title;
    $('#tq-sub').textContent = it.subject || '';
    $('#tq-box').innerHTML = '<p class="muted">Відкриваємо тест…</p>';
    show('v-test');
    api('test_open', { id: it.id, group: viewGroup }).then(function (r) { renderTest(it, r); }).catch(function (err) {
      $('#tq-box').innerHTML = me.isOwner
        ? '<p class="muted">' + esc(ERR[err.message] || ('Помилка: ' + err.message)) + '</p><button type="button" class="btn btn-ghost" id="tq-doc">Показати документ тесту</button>'
        : '<p class="muted">' + esc(ERR[err.message] || ('Помилка: ' + err.message)) + '</p>';
      fail(err);
    });
  }

  // лекція на ту саму тему, що й тест: спочатку за назвою, потім за номером теми
  function lectureFor(it) {
    var norm = function (t) { return String(t || '').toLowerCase().replace(/^\s*(тема|лекція|лекции)?\s*№?\s*\d+\s*[.:)\-–]?\s*/, '').replace(/[^а-яіїєґa-z0-9]+/g, ' ').trim(); };
    var lec = items.filter(function (x) { return (x.section || 'lec') === 'lec' && !x.locked && (x.subject || '') === (it.subject || ''); }), t = norm(it.title), num = /(\d+)/.exec(it.title || ''), f = null;
    if (t) lec.forEach(function (x) { var y = norm(x.title); if (!f && y && (y === t || (y.length > 8 && t.length > 8 && (y.indexOf(t) >= 0 || t.indexOf(y) >= 0)))) f = x; });
    if (!f && num) lec.forEach(function (x) { var m = /^\s*(?:тема|лекція)\s*№?\s*(\d+)/i.exec(x.title || ''); if (!f && m && +m[1] === +num[1]) f = x; });
    return f;
  }
  function resultHtml(score, total, again, wrong, it) {
    var h = '<div class="tq-result"><b>' + score + ' з ' + total + '</b><span>' +
      (again ? 'Цей тест ви вже здали. Спроба була одна.' : 'Тест здано. Бали записано у ваш журнал.') + '</span></div>';
    if (wrong && wrong.length) {
      var lec = it && lectureFor(it);
      h += '<h3>Питання, у яких ви помилилися</h3><ol class="tq-wrong">' + wrong.map(function (w) {
        return '<li><b>' + esc(w.text) + '</b>' + (w.mine == null ? '' : '<span class="muted">' + (w.mine ? 'Ваша відповідь: ' + esc(w.mine) : 'Ви не відповіли') + '</span>') + '</li>';
      }).join('') + '</ol>' + (lec ? '<p><button type="button" class="btn" data-lec="' + esc(lec.id) + '">Повторити тему: ' + esc(lec.title) + '</button></p>' : '<p class="muted">Знайдіть відповіді в конспекті цієї теми.</p>');
    }
    return h;
  }

  function renderTest(it, r) {
    var box = $('#tq-box');
    tq = { it: it, r: r };
    if (r.done) {
      box.innerHTML = resultHtml(r.score, r.total, true, r.wrong, it);
      return;
    }
    var saved = me.isOwner ? {} : tqLoad(it);
    var html = r.preview
      ? '<p class="tq-note">Так тест бачить студент (тут варіант 1). Питання й відповіді щоразу в іншому порядку, правильні відповіді студентам не надсилаються. Здати тест може лише студент.</p>' +
        '<p><button type="button" class="btn btn-ghost" id="tq-doc">Показати документ тесту</button></p>'
      : '<p class="tq-note">Оберіть одну відповідь у кожному питанні. Спроба одна: після «Здати тест» змінити відповіді не вийде. Бали ви побачите одразу.</p>';
    html += '<form id="tq-form">';
    r.questions.forEach(function (q, i) {
      html += '<fieldset class="tq-q"><legend><b>' + (i + 1) + '.</b> ' + esc(q.text) + '</legend>';
      q.opts.forEach(function (o, k) {
        html += '<label class="tq-opt"><input type="radio" name="q' + q.n + '" value="' + esc(o.c) + '"' +
          (saved[q.n] === o.c ? ' checked' : '') + '><span class="tq-l">' + LETTERS[k] + '</span><span>' + esc(o.t) + '</span></label>';
      });
      html += '</fieldset>';
    });
    if (!r.preview) html += '<p id="tq-count" class="progress-text"></p><button class="btn" type="submit" id="tq-send">Здати тест</button>';
    html += '</form>';
    box.innerHTML = html;
    tqCount();
  }

  function tqAnswers() {
    var a = {};
    if (!tq) return a;
    tq.r.questions.forEach(function (q) {
      var c = document.querySelector('#tq-form input[name="q' + q.n + '"]:checked');
      if (c) a[q.n] = c.value;
    });
    return a;
  }
  function tqCount() {
    var el = $('#tq-count');
    if (!el || !tq) return;
    var n = Object.keys(tqAnswers()).length;
    el.textContent = 'Відповіли: ' + n + ' з ' + tq.r.questions.length;
  }

  $('#tq-box').addEventListener('change', function () {
    if (!tq || tq.r.preview) return;
    tqSave(tq.it, tqAnswers());
    tqCount();
  });
  $('#tq-box').addEventListener('click', function (e) {
    if (e.target.closest('#tq-doc') && current) openLecture(current, true);
    var lb = e.target.closest('[data-lec]');
    if (lb) items.forEach(function (x) { if (x.id === lb.getAttribute('data-lec')) openLecture(x); });
  });
  $('#tq-box').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!tq || tq.r.preview) return;
    var it = tq.it, a = tqAnswers(), n = Object.keys(a).length, total = tq.r.questions.length;
    var q = n < total
      ? 'Ви відповіли на ' + n + ' з ' + total + ' питань. Питання без відповіді не зарахуються. Здати тест?'
      : 'Здати тест? Змінити відповіді після цього не вийде.';
    if (!window.confirm(q)) return;
    $('#tq-send').disabled = true;
    api('test_submit', { id: it.id, answers: a }).then(function (r) {
      tqClear(it);
      $('#tq-box').innerHTML = resultHtml(r.score, r.total, r.again, r.wrong, it);
      window.scrollTo(0, 0);
      if (!it.done) {
        it.done = true;
        api('done', { id: it.id, title: it.title }, true).then(function () { cacheSave(); }, function () {});
      }
      loadMy(true).catch(function () {});
    }).catch(function (err) { $('#tq-send').disabled = false; fail(err); });
  });
  $('#tq-back').addEventListener('click', function () { backToList(); });

  /* ---------- автоперевірка практичних: своє завдання з власними числами ----------
     Числа, правильні відповіді, час і оцінку тримає сервер. Тут лише малюємо умову й надсилаємо відповіді. */
  var AU_UNITS = ['кН', 'кН·м', 'кН/м', 'м'];
  var AU_FIELDS = {
    scheme: [],
    Q: [['Q', 'Q', ''], ['xQ', 'x', 'Q']],
    F: [['Fx', 'F', 'x'], ['Fy', 'F', 'y']],
    RAx: [['RAx', 'R', 'Ax']],
    RBy: [['RBy', 'R', 'By']],
    RAy: [['RAy', 'R', 'Ay']]
  };
  var AU_ASK = {
    scheme: 'Позначте, які реакції дає кожна опора. Вибрані реакції одразу з’являться на схемі.',
    Q: 'Замініть розподілене навантаження q однією силою Q. Яка вона і на якій відстані від лівого краю балки прикладена?',
    F: 'Розкладіть силу F на дві складові: уздовж балки (F<sub>x</sub>) і поперек балки (F<sub>y</sub>).',
    RAx: 'Знайдіть R<sub>Ax</sub> із рівняння ΣF<sub>x</sub> = 0. Мінус означає, що реакція діє вліво.',
    RBy: 'Знайдіть R<sub>By</sub> із рівняння моментів відносно опори A: ΣM<sub>A</sub> = 0.',
    RAy: 'Знайдіть R<sub>Ay</sub> із рівняння моментів відносно опори B: ΣM<sub>B</sub> = 0. Потім перевірте себе в зошиті рівнянням ΣF<sub>y</sub> = 0.'
  };
  var AU_SUPS = { A: [['RAx', 'R', 'Ax'], ['RAy', 'R', 'Ay'], ['MA', 'M', 'A']], B: [['RBx', 'R', 'Bx'], ['RBy', 'R', 'By'], ['MB', 'M', 'B']] };
  var au = null;   // { it, v, sel: {A:[],B:[]}, vals: {}, msg: {cls,text} }

  function auOn(it) { return !!(it && jOn() && me.auto && it.auto && it.section === 'prac'); }
  function auName(n, s) { return esc(n) + (s ? '<sub>' + esc(s) + '</sub>' : ''); }
  // «R_Ax», «ΣF_x» із сервера показуємо з нижнім індексом
  function auSub(t) { return esc(t).replace(/([A-Za-zΣσφλτμ])_([A-Za-z0-9]+)/g, '$1<sub>$2</sub>'); }

  // Калькулятор самоперевірки на сторінці практичної ховаємо, поки своє завдання не розв'язано
  function auHideScript() {
    var h = [].slice.call(document.querySelectorAll('h2')).filter(function (x) { return /Калькулятор/i.test(x.textContent); })[0];
    var st = document.getElementById('au-hide-css');
    var hid = [], note = null;
    if (h) {
      var n = h;
      while (n && !(n !== h && n.tagName === 'H2')) { hid.push(n); n = n.nextElementSibling; }
      hid.forEach(function (x) { x.setAttribute('data-auhide', x.style.display || ''); x.style.display = 'none'; });
      note = document.createElement('p');
      note.style.cssText = 'padding:12px 16px;border-left:2px solid #000;background:#f6f6f6';
      note.textContent = 'Калькулятор для самоперевірки відкриється, коли ви розв’яжете своє завдання внизу сторінки.';
      h.parentNode.insertBefore(note, h);
    }
    addEventListener('message', function (e) {
      if (e.source !== parent || !e.data || e.data.portalCalc !== 'show') return;
      hid.forEach(function (x) { x.style.display = x.getAttribute('data-auhide') || ''; });
      if (note) note.remove();
      if (st) st.remove();
    });
  }
  function auHide(html) {
    var add = '<style id="au-hide-css">.calc,.calc1,.presets{display:none!important}</style><script>(' + auHideScript.toString() + ')();<\/script>';
    var i = html.lastIndexOf('</body>');
    return i < 0 ? html + add : html.slice(0, i) + add + html.slice(i);
  }
  function auShowCalc() {
    var frs = document.querySelectorAll('#lec-body iframe');
    for (var i = 0; i < frs.length; i++) { try { frs[i].contentWindow.postMessage({ portalCalc: 'show' }, '*'); } catch (e) {} }
  }

  function auOpen(it) {
    var box = $('#au-box');
    au = null;
    $('#au-jump').hidden = true;
    if (!auOn(it)) { box.hidden = true; box.innerHTML = ''; return Promise.resolve(null); }
    box.hidden = false;
    box.innerHTML = '<h3>Ваше завдання</h3><p class="muted">Готуємо ваше завдання…</p>';
    return api('auto_open', { id: it.id, group: viewGroup }, true).then(function (v) {
      if (current !== it) return v;
      au = { it: it, v: v, sel: { A: [], B: [] }, vals: {}, msg: null };
      renderAuto();
      return v;
    }, function (e) {
      if (current === it) {
        box.innerHTML = '<h3>Ваше завдання</h3><p class="msg error">' + esc(e && e.message === 'NETWORK' ? 'Немає зв’язку з сервером.' : 'Не вдалося відкрити завдання.') + '</p>' +
          '<button type="button" class="btn btn-ghost" id="au-retry">Спробувати ще раз</button>';
      }
      return null;
    });
  }

  function auField(f, st) {
    var k = f[0], val = (au.vals[(st ? st + '|' : '') + k] || {});
    return '<label class="au-f"><span class="au-n">' + auName(f[1], f[2]) + ' =</span>' +
      '<input type="text" inputmode="decimal" autocomplete="off" data-k="' + k + '" value="' + esc(val.v || '') + '">' +
      '<select data-u="' + k + '" aria-label="Одиниці"><option value="">одиниці</option>' +
      AU_UNITS.map(function (u) { return '<option' + (val.u === u ? ' selected' : '') + '>' + u + '</option>'; }).join('') + '</select></label>';
  }

  function auGenField(f, st) {
    var val = au.vals[(st ? st + '|' : '') + f.k] || {};
    var lab = '<span class="au-n">' + auName(f.n, f.s) + (f.o ? '' : ' =') + '</span>';
    if (f.o) {
      return '<label class="au-f">' + lab + '<select data-k="' + f.k + '"><option value="">виберіть</option>' +
        f.o.map(function (o) { return '<option' + (val.v === o ? ' selected' : '') + '>' + esc(o) + '</option>'; }).join('') + '</select></label>';
    }
    return '<label class="au-f">' + lab + '<input type="text" inputmode="decimal" autocomplete="off" data-k="' + f.k + '" value="' + esc(val.v || '') + '">' +
      (f.u ? '<span class="au-u">' + esc(f.u) + '</span>' : '') + '</label>';
  }
  function auGenStep() {
    var v = au.v, sf = v.stepsFull || [], k = v.steps[v.cur] ? v.steps[v.cur].key : '';
    for (var i = 0; i < sf.length; i++) if (sf[i].key === k) return sf[i];
    return null;
  }

  // Нова здача: студент вписує відповіді в усі кроки, перевірка одна після «Відправити роботу»
  function auWhole() { return !!(au && me && me.whole); }
  function auStepOf(k) { var sf = au.v.stepsFull || []; for (var i = 0; i < sf.length; i++) if (sf[i].key === k) return sf[i]; return null; }
  function auWholeForm() {
    var v = au.v, steps = v.steps || [], html = '';
    html += '<form class="au-whole" id="au-form" novalidate>';
    for (var i = v.cur; i < steps.length; i++) {
      var key = steps[i].key;
      html += '<fieldset class="au-step au-ws" data-step="' + key + '"><legend class="au-k">Крок ' + (i + 1) + ' з ' + steps.length + ': ' + auSub(steps[i].name) + '</legend>' +
        '<p>' + (v.gen ? ((auStepOf(key) || {}).ask || '') : (AU_ASK[key] || '')) + '</p>';
      if (v.gen) {
        html += '<div class="au-fields">' + (((auStepOf(key) || {}).fields) || []).map(function (f) { return auGenField(f, key); }).join('') + '</div>';
      } else if (key === 'scheme') {
        html += ['A', 'B'].map(function (s) {
          return '<fieldset class="au-sup"><legend>Опора ' + s + (s === 'A' ? ', нерухома' : ', рухома') + '</legend>' +
            AU_SUPS[s].map(function (r) {
              return '<label><input type="checkbox" data-s="' + s + '" value="' + r[0] + '"' + (au.sel[s].indexOf(r[0]) >= 0 ? ' checked' : '') + '> ' + auName(r[1], r[2]) + '</label>';
            }).join('') + '</fieldset>';
        }).join('');
      } else {
        html += '<div class="au-fields">' + (AU_FIELDS[key] || []).map(function (f) { return auField(f, key); }).join('') + '</div>';
      }
      html += '</fieldset>';
    }
    if (au.msg) html += '<p class="au-msg ' + au.msg.cls + '">' + au.msg.text + '</p>';
    html += '<button type="submit" class="btn">' + (au.confirm ? 'Так, відправити роботу' : 'Відправити роботу') + '</button>' +
      '<p class="muted au-note">Після відправки змінити відповіді вже не можна.</p></form>';
    return html;
  }
  // Збирає відповіді всієї роботи з форми; пам'ятає введене, щоб не загубити при перемальовуванні
  function auCollect(f) {
    var ans = {}, miss = [];
    [].forEach.call(f.querySelectorAll('fieldset.au-ws'), function (fs, idx) {
      var key = fs.getAttribute('data-step'), a = {}, empty = false;
      if (key === 'scheme' && !au.v.gen) {
        a.A = au.sel.A.slice(); a.B = au.sel.B.slice();
        if (!a.A.length && !a.B.length) empty = true;
      } else if (au.v.gen) {
        [].forEach.call(fs.querySelectorAll('[data-k]'), function (el) {
          var val = String(el.value || '').trim(), k = el.getAttribute('data-k');
          au.vals[key + '|' + k] = { v: val };
          if (!val) empty = true;
          a[k] = val;
        });
      } else {
        (AU_FIELDS[key] || []).forEach(function (fl) {
          var k = fl[0], inp = fs.querySelector('[data-k="' + k + '"]'), un = fs.querySelector('[data-u="' + k + '"]');
          var val = String(inp.value || '').trim();
          au.vals[key + '|' + k] = { v: val, u: un.value };
          if (!val || !un.value) empty = true;
          a[k] = val; a[k + 'u'] = un.value;
        });
      }
      ans[key] = a;
      if (empty) miss.push(au.v.cur + idx + 1);
    });
    return { ans: ans, miss: miss };
  }

  function renderAuto() {
    var box = $('#au-box');
    if (!au) return;
    var v = au.v, steps = v.steps || [], html = '';
    var whole = auWhole();
    html += '<h3>Ваше завдання: свої числа</h3>';
    if (!v.preview && v.attempt > 1) html += '<p class="au-prev">Викладач дозволив пройти цю роботу ще раз (спроба ' + v.attempt + '). Числа нові. Оцінка за цю спробу замінить попередню.</p>';
    if (v.preview) {
      html += '<p class="au-prev">Так завдання бачать студенти. У кожного студента свої числа, у вас пробні. ' +
        '<button type="button" class="btn btn-ghost" id="au-reset">Почати заново з новими числами</button></p>';
    }
    var numHint = v.gen ? 'Дробові числа пишіть через кому, одиниці вказані біля поля.' : 'Дробові числа пишіть до сотих, через кому.';
    if (whole && !v.done) {
      html += '<p class="muted">Розв’яжіть задачу в зошиті й впишіть відповіді в усі кроки. Сайт перевірить роботу один раз, коли ви натиснете «Відправити роботу», і покаже помилки та оцінку. ' +
        'За кожен правильний крок 2 бали. ' + numHint + '</p>';
    } else if (!whole) {
      html += '<p class="muted">Розв’язуйте в зошиті й вписуйте відповіді крок за кроком: сайт перевіряє кожен крок одразу. ' +
        'На крок ' + v.tries + ' спроби: з першої 2 бали, з другої 1. ' + numHint + '</p>';
    }
    if (v.gen) {
      var svg = '';
      try { svg = window.AUD && window.AUD[v.type] ? window.AUD[v.type](v.params) : ''; } catch (er) { svg = ''; }
      html += '<div class="au-cv au-svg" role="img" aria-label="Схема до завдання">' + svg + '</div>';
      if (v.type === 'nsig' || v.type === 'disp') html += '<p class="muted">A у мм², l у ' + (v.type === 'disp' ? 'мм' : 'м') + ', F у кН. Сила зі стрілкою вліво від бруса розтягує його.</p>';
    } else html += '<div class="au-cv"><canvas id="au-cv" role="img" aria-label="Схема балки з навантаженнями"></canvas></div>';
    if (v.list && v.list.length) {
      var bad = v.list.filter(function (x) { return !x.ok; }).length;
      if (v.done && whole) html += '<p class="au-res-h"><b>' + (bad ? 'Помилки в кроках: ' + bad + ' з ' + v.list.length + '.' : 'Усі кроки правильні.') + '</b></p>';
      else if (!v.done && whole) html += '<p class="muted">Ці кроки ви вже здали раніше:</p>';
      html += '<ol class="au-done">' + v.list.map(function (x) {
        return '<li class="' + (x.ok ? 'ok' : x.carry ? 'part' : 'bad') + '"><b>' + (x.ok ? '✓' : x.carry ? '≈' : '✗') + ' ' + auSub(x.name) + '</b>' +
          (x.ok ? ' <span class="muted">' + x.pts + ' ' + (x.pts === 1 ? 'бал' : 'бали') + (x.tries > 1 ? ', з ' + x.tries + '-ї спроби' : '') + '</span>'
            : ' <span class="muted">' + (x.carry ? x.pts + ' ' + (x.pts === 1 ? 'бал' : 'бали') + ', частково.' : '0 балів.') + '</span>' + (x.hint ? '<span class="au-hint">' + auSub(x.hint) + '</span>' : '') +
              '<span class="au-right">Правильно: ' + auSub(x.shown) + '</span>') + '</li>';
      }).join('') + '</ol>';
    }
    if (au.msg && !(whole && !v.done)) html += '<p class="au-msg ' + au.msg.cls + '">' + au.msg.text + '</p>';
    if (v.done) {
      html += '<div class="au-final"><p><b>Готово: ' + v.points + ' з ' + v.max + ' балів, оцінка ' + esc(v.grade) + '.</b></p>' +
        (v.preview ? (v.flag ? '<p>Студент із таким часом отримав би позначку «дуже швидко».</p>' : '') +
          '<p class="muted">Студентам оцінка сама потрапляє в журнал, у колонку цієї практичної.</p>'
          : '<p>Оцінка вже в журналі. Розв’язок залиште в зошиті: викладач може попросити показати його на парі.</p>') + '</div>';
    } else if (whole) {
      html += auWholeForm();
    } else {
      var key = steps[v.cur] ? steps[v.cur].key : '';
      var left = v.tries - (v.curTries || 0);
      html += '<form class="au-step" id="au-form" data-step="' + key + '" novalidate>' +
        '<p class="au-k">Крок ' + (v.cur + 1) + ' з ' + steps.length + ': ' + auSub(steps[v.cur] ? steps[v.cur].name : '') + '</p>' +
        '<p>' + (v.gen ? ((auGenStep() || {}).ask || '') : (AU_ASK[key] || '')) + '</p>';
      if (v.gen) {
        html += '<div class="au-fields">' + (((auGenStep() || {}).fields) || []).map(auGenField).join('') + '</div>';
      } else if (key === 'scheme') {
        html += ['A', 'B'].map(function (s) {
          return '<fieldset class="au-sup"><legend>Опора ' + s + (s === 'A' ? ', нерухома' : ', рухома') + '</legend>' +
            AU_SUPS[s].map(function (r) {
              return '<label><input type="checkbox" data-s="' + s + '" value="' + r[0] + '"' + (au.sel[s].indexOf(r[0]) >= 0 ? ' checked' : '') + '> ' + auName(r[1], r[2]) + '</label>';
            }).join('') + '</fieldset>';
        }).join('');
      } else {
        html += '<div class="au-fields">' + (AU_FIELDS[key] || []).map(auField).join('') + '</div>';
      }
      html += '<p class="au-left muted">' + (left < v.tries ? 'Залишилось спроб: ' + left + '.' : '') + '</p>' +
        '<button type="submit" class="btn">Перевірити</button></form>';
    }
    box.innerHTML = html;
    box.hidden = false;
    $('#au-jump').hidden = !!v.done;
    if (!v.gen) auDraw();
  }

  // ---- схема балки на полотні: умова тільки малюнком ----
  function auArrow(c, x1, y1, x2, y2, col, w) {
    var a = Math.atan2(y2 - y1, x2 - x1), hl = 10;
    c.strokeStyle = col; c.fillStyle = col; c.lineWidth = w || 2;
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2 - Math.cos(a) * hl * 0.8, y2 - Math.sin(a) * hl * 0.8); c.stroke();
    c.beginPath(); c.moveTo(x2, y2);
    c.lineTo(x2 - hl * Math.cos(a - 0.4), y2 - hl * Math.sin(a - 0.4));
    c.lineTo(x2 - hl * Math.cos(a + 0.4), y2 - hl * Math.sin(a + 0.4));
    c.closePath(); c.fill();
  }
  function auText(c, main, sub, x, y, col, align) {
    var F1 = '600 14px Roboto, Arial, sans-serif', F2 = '600 10px Roboto, Arial, sans-serif';
    c.font = F1; var w1 = c.measureText(main).width;
    c.font = F2; var w2 = sub ? c.measureText(sub).width : 0;
    var x0 = align === 'left' ? x : align === 'right' ? x - w1 - w2 : x - (w1 + w2) / 2;
    c.fillStyle = 'rgba(255,255,255,.88)'; c.fillRect(x0 - 3, y - 10, w1 + w2 + 6, 21);
    c.fillStyle = col || '#000'; c.textAlign = 'left'; c.textBaseline = 'middle';
    c.font = F1; c.fillText(main, x0, y);
    if (sub) { c.font = F2; c.fillText(sub, x0 + w1, y + 5); }
  }
  function auMoment(c, x, y, r, cw, col) {
    c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 2;
    var a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;   // дуга зверху, ~270°
    c.beginPath(); c.arc(x, y, r, a0, a1, false); c.stroke();
    var end = cw ? a1 : a0, dir = cw ? 1 : -1;
    var ex = x + r * Math.cos(end), ey = y + r * Math.sin(end);
    var tx = -Math.sin(end) * dir, ty = Math.cos(end) * dir;   // дотична в напрямку обертання
    c.beginPath(); c.moveTo(ex + tx * 8, ey + ty * 8);
    c.lineTo(ex - ty * 5, ey + tx * 5); c.lineTo(ex + ty * 5, ey - tx * 5); c.closePath(); c.fill();
  }

  // cvArg/vArg/wArg: малюнок умови для звіту викладача (без відповідей студента)
  function auDraw(cvArg, vArg, wArg) {
    var cv = cvArg || $('#au-cv');
    var V = vArg || (au && au.v);
    if (!cv || !V) return;
    var c = null;
    try { c = cv.getContext && cv.getContext('2d'); } catch (e) { c = null; }
    if (!c) return;
    var p = V.params, list = vArg ? [] : (V.list || []);
    var W = wArg || Math.max(300, Math.min(760, (cv.parentNode.clientWidth || 700))), H = 330;
    var dpr = window.devicePixelRatio || 1;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
    var ml = 84, mr = 40, s = (W - ml - mr) / p.L, y = 150;
    var X = function (m) { return ml + m * s; };
    var RED = '#c62828', BLUE = '#1565c0', PURP = '#6a1b9a', GREEN = '#2e7d32', YEL = '#b8860b', INK = '#000';
    var doneOf = function (k) { for (var i = 0; i < list.length; i++) if (list[i].key === k) return list[i]; return null; };

    // розподілене q
    if (p.q && p.xq2 > p.xq1) {
      var qx1 = X(p.xq1), qx2 = X(p.xq2), qt = y - 44;
      c.strokeStyle = BLUE; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(qx1, qt); c.lineTo(qx2, qt); c.stroke();
      var nq = Math.max(2, Math.round((qx2 - qx1) / 22));
      for (var i = 0; i <= nq; i++) { var xx = qx1 + (qx2 - qx1) * i / nq; auArrow(c, xx, qt, xx, y - 6, BLUE, 1.5); }
      // підпис q ставимо там, де він не налазить на силу F і момент M
      var avoid = [X(p.xF), X(p.xF) - Math.cos(p.alpha * Math.PI / 180) * 92, X(p.xM)];
      var cand = [(qx1 + qx2) / 2, Math.min(qx1 + 48, (qx1 + qx2) / 2), Math.max(qx2 - 48, (qx1 + qx2) / 2)];
      var qlx = cand[0], best = -1;
      cand.forEach(function (cx) { var d = Math.min.apply(null, avoid.map(function (ax2) { return Math.abs(ax2 - cx); })); if (d > best + 20) { best = d; qlx = cx; } });
      auText(c, 'q = ' + String(p.q).replace('.', ',') + ' кН/м', '', qlx, qt - 12, BLUE);
    }
    // балка
    c.fillStyle = '#9aa3ad'; c.strokeStyle = INK; c.lineWidth = 1.5;
    c.fillRect(X(0), y - 5, p.L * s, 10); c.strokeRect(X(0), y - 5, p.L * s, 10);

    // опора A: шарнірно-нерухома
    var ax = X(p.xA), bx = X(p.xB);
    c.strokeStyle = INK; c.fillStyle = '#fff'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(ax, y + 5); c.lineTo(ax - 15, y + 32); c.lineTo(ax + 15, y + 32); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.arc(ax, y + 5, 3.5, 0, Math.PI * 2); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(ax - 22, y + 32); c.lineTo(ax + 22, y + 32); c.stroke();
    c.lineWidth = 1;
    for (var h = -20; h < 22; h += 7) { c.beginPath(); c.moveTo(ax + h, y + 32); c.lineTo(ax + h - 6, y + 39); c.stroke(); }
    // опора B: шарнірно-рухома
    c.lineWidth = 2;
    c.beginPath(); c.moveTo(bx, y + 5); c.lineTo(bx - 13, y + 26); c.lineTo(bx + 13, y + 26); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); c.arc(bx, y + 5, 3.5, 0, Math.PI * 2); c.fill(); c.stroke();
    c.beginPath(); c.arc(bx - 7, y + 30, 4, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(bx + 7, y + 30, 4, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(bx - 22, y + 35); c.lineTo(bx + 22, y + 35); c.stroke();
    c.lineWidth = 1;
    for (var h2 = -20; h2 < 22; h2 += 7) { c.beginPath(); c.moveTo(bx + h2, y + 35); c.lineTo(bx + h2 - 6, y + 42); c.stroke(); }
    auText(c, 'A', '', ax - 26, y + 22, INK);
    auText(c, 'B', '', bx + 27, y + 22, INK);

    // сила F під кутом α до балки, вниз праворуч
    var al = p.alpha * Math.PI / 180, fx = X(p.xF), fl = 92;
    var fsx = fx - Math.cos(al) * fl, fsy = (y - 6) - Math.sin(al) * fl;
    auArrow(c, fsx, fsy, fx, y - 6, RED, 2.5);
    auText(c, 'F = ' + p.F + ' кН', '', fsx + (p.alpha === 90 ? 0 : -6), fsy - 12, RED, p.alpha === 90 ? '' : 'right');
    c.strokeStyle = RED; c.lineWidth = 1;
    c.beginPath(); c.arc(fx, y - 6, 26, Math.PI, Math.PI + al, false); c.stroke();
    auText(c, 'α = ' + p.alpha + '°', '', fx - 32, y - 18, RED, 'right');

    // момент M
    auMoment(c, X(p.xM), y, 20, p.dirM === 'cw', PURP);
    auText(c, 'M = ' + p.M + ' кН·м', '', X(p.xM), y - 34, PURP);

    // що вже зроблено: Q і складові сили
    var dQ = doneOf('Q');
    if (dQ && p.q && p.xq2 > p.xq1) {
      var xq = X((p.xq1 + p.xq2) / 2);
      c.setLineDash([5, 4]); auArrow(c, xq, y - 100, xq, y - 6, BLUE, 2); c.setLineDash([]);
      auText(c, 'Q', '', xq + 8, y - 96, BLUE, 'left');
    }
    var dF = doneOf('F');
    if (dF) {
      c.setLineDash([5, 4]);
      if (p.alpha !== 90) { auArrow(c, fx - Math.max(30, Math.cos(al) * 60), y + 20, fx, y + 20, RED, 1.8); auText(c, 'F', 'x', fx - Math.max(30, Math.cos(al) * 60) - 4, y + 20, RED, 'right'); }
      auArrow(c, fx + 14, y - 6 - Math.sin(al) * 62, fx + 14, y - 6, RED, 1.8);
      c.setLineDash([]);
      auText(c, 'F', 'y', fx + 20, y - 6 - Math.sin(al) * 62 + 8, RED, 'left');
    }

    // реакції: поки крок «схема» триває, малюємо вибрані; потім правильні
    var dS = doneOf('scheme');
    var sel = dS ? { A: ['RAx', 'RAy'], B: ['RBy'] } : (vArg ? { A: [], B: [] } : au.sel);
    var drawR = function (sx, key, sub) {
      if (key.charAt(0) === 'M') { auMoment(c, sx, y, 30, false, GREEN); auText(c, 'M', sub, sx - 34, y - 26, GREEN, 'right'); return; }
      if (/x$/.test(key)) { auArrow(c, sx - 56, y + 14, sx - 6, y + 14, YEL, 2.5); auText(c, 'R', sub, sx - 58, y + 14, YEL, 'right'); return; }
      auArrow(c, sx - 2, y + 92, sx - 2, y + 9, GREEN, 2.5); auText(c, 'R', sub, sx + 6, y + 82, GREEN, 'left');
    };
    (sel.A || []).forEach(function (k) { drawR(ax, k, k === 'MA' ? 'A' : k.slice(1)); });
    (sel.B || []).forEach(function (k) { drawR(bx, k, k === 'MB' ? 'B' : k.slice(1)); });

    // розміри в метрах
    var pts = [0, p.L, p.xA, p.xB, p.xF, p.xM];
    if (p.q && p.xq2 > p.xq1) pts.push(p.xq1, p.xq2);
    pts = pts.filter(function (v2, i2, a2) { return a2.indexOf(v2) === i2; }).sort(function (a2, b2) { return a2 - b2; });
    var dy = y + 122;
    c.strokeStyle = INK; c.lineWidth = 1;
    c.beginPath(); c.moveTo(X(0), dy); c.lineTo(X(p.L), dy); c.stroke();
    pts.forEach(function (m) {
      c.beginPath(); c.moveTo(X(m), dy - 7); c.lineTo(X(m), dy + 7); c.stroke();
      c.setLineDash([2, 3]); c.beginPath(); c.moveTo(X(m), y + 8); c.lineTo(X(m), dy - 7); c.strokeStyle = '#b0b0b0'; c.stroke(); c.setLineDash([]); c.strokeStyle = INK;
    });
    c.fillStyle = INK; c.font = '500 13px Roboto, Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'bottom';
    for (var k = 1; k < pts.length; k++) c.fillText(String(pts[k] - pts[k - 1]).replace('.', ','), (X(pts[k]) + X(pts[k - 1])) / 2, dy - 3);
    c.textBaseline = 'top'; c.fillText('Розміри в метрах', W / 2, dy + 14);
  }

  if ($('#au-box')) $('#au-box').addEventListener('change', function (e) {
    var t = e.target;
    if (!au) return;
    if (t.matches('input[type=checkbox][data-s]')) {
      var s = t.getAttribute('data-s'), arr = au.sel[s], i = arr.indexOf(t.value);
      if (t.checked && i < 0) arr.push(t.value);
      if (!t.checked && i >= 0) arr.splice(i, 1);
      auDraw();
    }
  });

  if ($('#au-box')) $('#au-box').addEventListener('click', function (e) {
    if (e.target.id === 'au-retry' && current) { auOpen(current); return; }
    if (e.target.id === 'au-reset' && au) {
      var it = au.it;
      api('auto_reset', { id: it.id, group: viewGroup }).then(function (v) {
        if (current !== it) return;
        au = { it: it, v: v, sel: { A: [], B: [] }, vals: {}, msg: null };
        renderAuto();
      }).catch(fail);
    }
  });

  if ($('#au-box')) $('#au-box').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!au || au.busy) return;
    if (auWhole()) { auSubmitWhole(e.target); return; }
    var f = e.target, key = f.getAttribute('data-step'), ans = {}, miss = false;
    if (au.v.gen) {
      [].forEach.call(f.querySelectorAll('[data-k]'), function (el) {
        var val = String(el.value || '').trim();
        au.vals[el.getAttribute('data-k')] = { v: val };
        if (!val) miss = true;
        ans[el.getAttribute('data-k')] = val;
      });
    } else if (key === 'scheme') {
      ans.A = au.sel.A.slice(); ans.B = au.sel.B.slice();
      if (!ans.A.length && !ans.B.length) miss = true;
    } else {
      (AU_FIELDS[key] || []).forEach(function (fl) {
        var k = fl[0], inp = f.querySelector('[data-k="' + k + '"]'), un = f.querySelector('[data-u="' + k + '"]');
        var val = String(inp.value || '').trim();
        au.vals[k] = { v: val, u: un.value };
        if (!val || !un.value) miss = true;
        ans[k] = val; ans[k + 'u'] = un.value;
      });
    }
    if (miss) {
      au.msg = { cls: 'bad', text: key === 'scheme' ? 'Позначте реакції хоча б однієї опори.' : au.v.gen ? 'Заповніть усі поля. Порожня відповідь не рахується як спроба.' : 'Впишіть усі числа й виберіть одиниці. Порожня відповідь не рахується як спроба.' };
      renderAuto();
      return;
    }
    var it = au.it;
    au.busy = true;
    api('auto_step', { id: it.id, group: viewGroup, step: key, ans: ans }).then(function (v) {
      au.busy = false;
      if (current !== it || !au) return;
      var wasDone = au.v.done;
      if (au.v.preview) v.preview = true;
      au.v = v;
      if (v.again) au.msg = { cls: 'bad', text: 'Цей крок уже зараховано, тому показую, де ви зараз.' };
      else if (v.right) { au.msg = { cls: 'ok', text: '✓ Правильно.' }; au.vals = {}; }
      else if (v.reveal) { au.msg = { cls: 'bad', text: auSub(v.hint) + ' Спроби на цей крок закінчились. Правильно: <b>' + auSub(v.reveal) + '</b>. Запишіть це в зошит і переходьте далі.' }; au.vals = {}; }
      else au.msg = { cls: 'bad', text: auSub(v.hint || 'Неправильно.') };
      renderAuto();
      if (v.done && !wasDone) {
        auShowCalc();
        if (!me.isOwner) loadMy(true).catch(function () {});
      }
    }, function (er) { au.busy = false; fail(er); });
  });

  function auSubmitWhole(f) {
    var c = auCollect(f);
    if (c.miss.length && !au.confirm) {
      au.confirm = true;
      au.msg = { cls: 'bad', text: 'Не заповнено: ' + (c.miss.length === 1 ? 'крок ' : 'кроки ') + c.miss.join(', ') + '. Порожні кроки отримають 0 балів. ' +
        'Допишіть їх або натисніть «Так, відправити роботу», якщо хочете відправити так.' };
      renderAuto();
      return;
    }
    var it = au.it;
    au.busy = true;
    var btn = f.querySelector('button[type=submit]');
    if (btn) btn.disabled = true;
    api('auto_submit', { id: it.id, group: viewGroup, ans: c.ans }).then(function (v) {
      au.busy = false;
      if (current !== it || !au) return;
      var wasDone = au.v.done;
      if (au.v.preview) v.preview = true;
      au.v = v; au.vals = {}; au.confirm = false;
      au.msg = v.again ? { cls: 'bad', text: 'Цю роботу вже відправлено раніше, тому показую її результат.' } : null;
      renderAuto();
      var b = $('#au-box');
      if (b && b.scrollIntoView) b.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (v.done && !wasDone) {
        auShowCalc();
        if (!me.isOwner) loadMy(true).catch(function () {});
      }
    }, function (er) { au.busy = false; if (btn) btn.disabled = false; fail(er); });
  }

  if ($('#au-jump')) $('#au-jump').addEventListener('click', function () {
    var b = $('#au-box');
    if (b && b.scrollIntoView) b.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  window.addEventListener('resize', function () { if (au && !au.v.gen && curView === 'v-lecture') auDraw(); });

  // Здачі файлів більше немає: практичні перевіряє сайт, зошит лише для навчання
  function renderWorkBox() { var box = $('#wk-box'); if (box) { box.hidden = true; box.innerHTML = ''; } }

  function showMy() {
    say('');
    var need = items.length ? Promise.resolve(null) : api('lectures', { group: '' }, true).then(function (r) { items = r.items; cacheSave(); });
    Promise.all([need, loadMy()]).then(function () { renderMy(); show('v-my'); }).catch(fail);
  }

  function itemBtn(it, note) {
    return '<li><button type="button" data-open="' + items.indexOf(it) + '"><span>' + esc(it.title) + '</span>' +
      (note ? '<span class="mark">' + note + '</span>' : '') + '</button></li>';
  }

  function renderMy() {
    prepItems(items);
    var list = items.filter(inMy);
    var subs = subjectsOf(list);
    var todoN = 0, doneN = 0, todo = '', done = '';
    var kn = { lec: [0, 0], test: [0, 0], prac: [0, 0] }, tPct = [];
    subs.forEach(function (sb) {
      var mine = list.filter(function (i) { return (i.subject || '') === sb; });
      var tTodo = [], wTodo = [], lTodo = [], tDone = [], wDone = [], lDone = [];
      mine.forEach(function (it) {
        var s = it.section || 'lec';
        if (s === 'test') { var t = testDone(it.id); if (t) tDone.push([it, t]); else tTodo.push(it); }
        else if (needsWork(it)) { var w = autoOf(it); if (w && w.done) wDone.push([it, w]); else wTodo.push([it, w]); }
        else { if (it.done) lDone.push(it); else lTodo.push(it); }
      });
      var nT = tTodo.length + wTodo.length + lTodo.length, nD = tDone.length + wDone.length + lDone.length;
      todoN += nT; doneN += nD;
      kn.lec[0] += lDone.length; kn.lec[1] += lDone.length + lTodo.length;
      kn.test[0] += tDone.length; kn.test[1] += tDone.length + tTodo.length;
      kn.prac[0] += wDone.length; kn.prac[1] += wDone.length + wTodo.length;
      tDone.forEach(function (x) { if (+x[1].total) tPct.push(100 * x[1].score / x[1].total); });
      var head = subs.length > 1 ? '<h4 class="my-subj">' + esc(sb || 'Інше') + '</h4>' : '';
      if (nT) {
        todo += head;
        if (tTodo.length) todo += '<p class="my-kind">Тести (' + tTodo.length + ')</p><ul class="lec-list">' + tTodo.map(function (it) { return itemBtn(it, 'пройти'); }).join('') + '</ul>';
        if (wTodo.length) todo += '<p class="my-kind">Практичні роботи (' + wTodo.length + ')</p><ul class="lec-list">' + wTodo.map(function (x) { return itemBtn(x[0], x[1] ? 'розпочато' : 'пройти'); }).join('') + '</ul>';
        if (lTodo.length) todo += '<p class="my-kind">Опрацювати лекції (' + lTodo.length + ')</p><ul class="lec-list">' + lTodo.map(function (it) { return itemBtn(it, 'не опрацьовано'); }).join('') + '</ul>';
      }
      if (nD) {
        done += head + '<ul class="lec-list my-done">';
        done += tDone.map(function (x) { return itemBtn(x[0], 'тест: ' + x[1].score + ' з ' + x[1].total); }).join('');
        done += wDone.map(function (x) { return itemBtn(x[0], 'пройдено: ' + esc(x[1].grade)); }).join('');
        done += '</ul>';
        if (lDone.length) done += '<details class="my-lec"><summary>Опрацьовано лекцій: ' + lDone.length + '</summary><ul class="lec-list">' +
          lDone.map(function (it) { return itemBtn(it, 'опрацьовано'); }).join('') + '</ul></details>';
      }
    });
    var grades = (myData && myData.grades) || [];
    // середня оцінка: лише оцінки за 5-бальною шкалою (тести рахуємо окремо, у відсотках)
    var nums = grades.map(function (g) { return String(g.grade || '').trim().replace(',', '.'); })
      .filter(function (x) { return /^[1-5](\.\d+)?$/.test(x); }).map(Number);
    var avg = nums.length ? nums.reduce(function (a, b) { return a + b; }, 0) / nums.length : null;
    var tAvg = tPct.length ? Math.round(tPct.reduce(function (a, b) { return a + b; }, 0) / tPct.length) : null;
    var all = todoN + doneN, pct = all ? Math.round(100 * doneN / all) : 0;
    var kindLine = [['lec', 'Лекції'], ['test', 'Тести'], ['prac', 'Практичні']].filter(function (k) { return kn[k[0]][1]; })
      .map(function (k) { return '<span>' + k[1] + ': <b>' + kn[k[0]][0] + ' з ' + kn[k[0]][1] + '</b></span>'; }).join('');
    $('#my-sum').innerHTML =
      '<div class="my-prog"><p class="my-prog-t"><b>Зроблено ' + doneN + ' з ' + all + '</b> <span>(' + pct + '%)</span></p>' +
      '<div class="my-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i style="width:' + pct + '%"></i></div>' +
      (kindLine ? '<p class="my-kinds">' + kindLine + '</p>' : '') + '</div>' +
      '<div><b>' + todoN + '</b><span>треба зробити</span></div>' +
      '<div><b>' + (avg == null ? '—' : String(Math.round(avg * 10) / 10).replace('.', ',')) + '</b><span>середня оцінка' + (nums.length ? ' (' + nums.length + ')' : '') + '</span></div>' +
      '<div><b>' + (tAvg == null ? '—' : tAvg + '%') + '</b><span>правильних у тестах</span></div>';
    $('#my-todo').innerHTML = todo || '<p class="muted">Усе зроблено. Нові завдання з’являться тут.</p>';
    $('#my-done').innerHTML = done || '<p class="muted">Поки нічого. Почніть із тесту або лекції зі списку вище.</p>';
    myLeft = { todo: todoN };
  }

  // «Мій журнал»: оцінки студента за предметами й видами робіт
  var myLeft = { todo: 0 };
  function renderGrades() {
    var grades = (myData && myData.grades) || [];
    var waitN = ((myData && myData.works) || []).filter(function (w) { return w.state !== 'перевірено'; }).length;
    $('#gr-sum').innerHTML =
      '<div><b>' + grades.length + '</b><span>оцінок</span></div>' +
      '<div><b>' + waitN + '</b><span>на перевірці</span></div>' +
      '<button type="button" id="gr-to-my"><b>' + myLeft.todo + '</b><span>треба зробити →</span></button>';
    if (!grades.length) { $('#my-grades').innerHTML = '<p class="muted">Оцінок поки немає. Тут з’являться бали за тести й оцінки викладача.</p>'; return; }
    var bySubj = {};
    grades.forEach(function (g) { (bySubj[g.subject || 'Інше'] = bySubj[g.subject || 'Інше'] || []).push(g); });
    $('#my-grades').innerHTML = Object.keys(bySubj).map(function (sb) {
      return '<h4 class="my-subj">' + esc(sb) + '</h4>' + KINDS.map(function (k) {
        var list = bySubj[sb].filter(function (g) { return gKind(g) === k[0]; });
        if (!list.length) return '';
        return '<p class="my-kind">' + esc(k[1]) + ' <span class="muted">(' + list.length + ')</span></p><div class="table-wrap"><table class="adm-table"><thead><tr><th>Робота</th><th>Оцінка</th><th>Коментар</th><th>Дата</th></tr></thead><tbody>' +
          list.map(function (g) {
            return '<tr><td>' + esc(g.work) + '</td><td><b>' + esc(g.grade) + '</b></td><td>' + esc(g.comment) + '</td><td>' + esc(fmtDate(g.date)) + '</td></tr>';
          }).join('') + '</tbody></table></div>';
      }).join('');
    }).join('');
  }

  $('#v-my').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-open]');
    if (b && items[+b.getAttribute('data-open')]) openLecture(items[+b.getAttribute('data-open')]);
  });
  $('#nav-my').addEventListener('click', function (e) { e.preventDefault(); showMy(); });
  $('#my-to-grades').addEventListener('click', function () { showGrades(); });
  $('#v-grades').addEventListener('click', function (e) { if (e.target.closest('#gr-to-my')) showMy(); });
  function showGrades() {
    say('');
    var need = items.length ? Promise.resolve(null) : api('lectures', { group: '' }, true).then(function (r) { items = r.items; cacheSave(); });
    Promise.all([need, loadMy()]).then(function () { renderMy(); renderGrades(); show('v-grades'); }).catch(fail);
  }
  $('#home-todo').addEventListener('click', function () { showMy(); });

  function homeTodo() {
    var el = $('#home-todo');
    if (!el) return;
    if (!jOn() || me.isOwner || !myData) { el.hidden = true; return; }
    prepItems(items);
    var n = items.filter(function (it) {
      var s = it.section || 'lec';
      if (!inMy(it)) return false;
      if (s === 'test') return !testDone(it.id);
      if (needsWork(it)) { var w = autoOf(it); return !(w && w.done); }
      return !it.done;
    }).length;
    el.textContent = n ? 'Треба зробити: ' + n + '. Відкрити «Мій прогрес» →' : 'Усе зроблено. Відкрити «Мій прогрес» →';
    el.hidden = false;
  }

  /* ----- журнал у кабінеті викладача ----- */
  var jr = null;
  function loadJournal() {
    if (!jOn() || !me.isOwner) return;
    ckLoad();
    api('admin_journal', null, true).then(function (r) { jr = r; renderJournal(); }).catch(function (err) {
      if (err && err.message === 'AUTH') fail(err);
    });
  }

  function jWait() { return jr ? jr.works.filter(function (w) { return w.state !== 'перевірено'; }) : []; }
  function same(a, b) { return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase(); }
  function gOpts(withAll, allLabel) {
    return (withAll ? '<option value="">' + (allLabel || 'Усі групи') + '</option>' : '') +
      me.groups.map(function (x) { return '<option>' + esc(x) + '</option>'; }).join('');
  }
  function setSel(sel, html, keep, fallback) {
    if (!sel.options.length) keep = null;
    sel.innerHTML = html;
    var vals = Array.prototype.map.call(sel.options, function (o) { return o.value; });
    sel.value = vals.indexOf(keep) >= 0 ? keep : (vals.indexOf(fallback) >= 0 ? fallback : (vals[0] || ''));
  }
  function activeIn(g) {
    return admStudents.filter(function (s) { return s.status === 'активний' && (!g || s.group === g); })
      .sort(function (a, b) { return (a.group + a.name).localeCompare(b.group + b.name, 'uk'); });
  }
  function defGroup() { return me.groups.indexOf(viewGroup) >= 0 ? viewGroup : (me.groups[0] || ''); }

  function renderJournal() {
    if (!jr) return;
    var n = jWait().length, c = $('#jr-cnt');
    c.textContent = n; c.hidden = !n;
    jrSelects();
    renderWorks();
    renderCheck();
    renderJournalView();
    admStats();
  }

  function jrSelects() {
    if (!jr) return;
    setSel($('#jr-wgroup'), gOpts(true), $('#jr-wgroup').value, '');
    var gs = $('#jr-group'), had = gs.value;
    setSel(gs, gOpts(false), had, defGroup());
    if (!$('#jr-subject').value || had !== gs.value) $('#jr-subject').value = SUBJ_DEFAULT[gs.value] || '';
    var subs = {};
    Object.keys(SUBJ_DEFAULT).forEach(function (k) { subs[SUBJ_DEFAULT[k]] = 1; });
    jr.grades.forEach(function (x) { if (x.subject) subs[x.subject] = 1; });
    $('#jr-subjects').innerHTML = Object.keys(subs).map(function (s) { return '<option value="' + esc(s) + '">'; }).join('');
    jrGroup();
    jrSubjFilter();
    var mode = '';
    try { mode = localStorage.getItem('jrMode') || ''; } catch (err) {}
    if (mode && !$('#jr-mode').dataset.set) { $('#jr-mode').value = mode; $('#jr-mode').dataset.set = '1'; }
    if (admTab === 'grade') jrGrid();
  }

  function jrSubjFilter(reset) {
    var g = jrGroup(), subs = {};
    if (reset || !$('#jr-fsubj').options.length) $('#jr-fsubj').innerHTML = '';
    if (SUBJ_DEFAULT[g]) subs[SUBJ_DEFAULT[g]] = 1;
    (jrItems[g] || []).forEach(function (i) { if (i.subj) subs[i.subj] = 1; });
    jr.grades.forEach(function (x) { if (x.subject && x.group === g) subs[x.subject] = 1; });
    var list = Object.keys(subs).sort(function (a, b) { return a.localeCompare(b, 'uk'); });
    setSel($('#jr-fsubj'), (list.length > 1 ? '<option value="">Усі предмети</option>' : '') + list.map(function (s) { return '<option>' + esc(s) + '</option>'; }).join(''),
      $('#jr-fsubj').value, SUBJ_DEFAULT[g] || list[0] || '');
  }

  /* --- роботи на перевірку --- */
  function renderWorks() {
    var box = $('#jr-works'), kept = {}, focus = document.activeElement;
    var fKey = focus && box.contains(focus) ? (focus.getAttribute('data-g') ? 'g' + focus.getAttribute('data-g') : focus.getAttribute('data-c') ? 'c' + focus.getAttribute('data-c') : '') : '';
    Array.prototype.forEach.call(box.querySelectorAll('input'), function (i) { kept[(i.getAttribute('data-g') ? 'g' + i.getAttribute('data-g') : 'c' + i.getAttribute('data-c'))] = i.value; });
    var g = $('#jr-wgroup').value;
    var wait = jWait().filter(function (w) { return !g || w.group === g; })
      .sort(function (a, b) { return new Date(a.date) - new Date(b.date); });
    box.innerHTML = wait.length ? wait.map(function (w) {
      var files = w.files.map(function (u, i) {
        return /^https:\/\/(drive|docs)\.google\.com\//.test(u) ? '<a class="jr-file" href="' + esc(u) + '" target="_blank" rel="noopener">Файл ' + (i + 1) + ' ↗</a>' : '';
      }).join('');
      return '<div class="jr-work" data-w="' + esc(w.id) + '">' +
        '<div class="jr-top"><div><b>' + esc(w.name) + '</b> <span class="muted">' + esc(w.group) + ' · ' + esc(w.subject) + '</span></div>' +
        '<span class="muted">здано ' + esc(fmtDate(w.date)) + '</span></div>' +
        '<div class="jr-what">' + esc(w.work) + '</div>' +
        (files ? '<div class="jr-files">' + files + '</div>' : '') +
        '<div class="jr-gr"><input type="text" maxlength="20" placeholder="Оцінка" aria-label="Оцінка: ' + esc(w.name) + '" data-g="' + esc(w.id) + '" class="jr-g" autocomplete="off">' +
        '<input type="text" maxlength="500" placeholder="Коментар студенту (необов’язково)" aria-label="Коментар" data-c="' + esc(w.id) + '" autocomplete="off">' +
        '<button type="button" class="btn" data-wid="' + esc(w.id) + '">Зберегти</button></div></div>';
    }).join('') : '<p class="muted jr-none">' + (g ? 'У групі ' + esc(g) + ' нових робіт немає.' : 'Нових робіт немає. Усе перевірено.') + '</p>';
    Array.prototype.forEach.call(box.querySelectorAll('input'), function (i) {
      var k = i.getAttribute('data-g') ? 'g' + i.getAttribute('data-g') : 'c' + i.getAttribute('data-c');
      if (kept[k]) i.value = kept[k];
      if (k === fKey) i.focus();
    });
  }
  $('#jr-wgroup').addEventListener('change', renderWorks);

  function saveWork(id) {
    var card = document.querySelector('#jr-works .jr-work[data-w="' + id + '"]');
    if (!card) return;
    var gi = card.querySelector('input[data-g]'), ci = card.querySelector('input[data-c]'), b = card.querySelector('button[data-wid]');
    if (!gi.value.trim()) { say('Впишіть оцінку.', true); gi.focus(); return; }
    if (b.disabled) return;
    b.disabled = true;
    api('admin_grade', { workId: id, grade: gi.value, comment: ci.value }).then(function () {
      var w = jr.works.filter(function (x) { return x.id === id; })[0];
      if (w) { w.state = 'перевірено'; w.grade = gi.value.trim(); }
      var next = card.nextElementSibling && card.nextElementSibling.querySelector('input[data-g]');
      say('Оцінку збережено: ' + (w ? w.name + ', ' + w.work : '') + ', оцінка ' + gi.value.trim() + '.');
      card.parentNode.removeChild(card);
      if (next) next.focus();
      var n = jWait().length, c = $('#jr-cnt'); c.textContent = n; c.hidden = !n;
      if (!document.querySelector('#jr-works .jr-work')) renderWorks();
      admStats();
      loadJournal();
    }).catch(function (err) { b.disabled = false; fail(err); });
  }
  $('#jr-works').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-wid]');
    if (b) saveWork(b.getAttribute('data-wid'));
  });
  $('#jr-works').addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    var i = e.target.closest('input[data-g], input[data-c]');
    if (!i) return;
    e.preventDefault();
    saveWork(i.getAttribute('data-g') || i.getAttribute('data-c'));
  });

  /* --- перевірка робіт: фільтр за групою, роботою, студентом; звіт і повторне проходження --- */
  var ck = null, ckG = '', ckW = '', ckS = '';
  function ckLoad() {
    if (!jOn() || !me.isOwner || !me.retake) return Promise.resolve(null);
    return api('admin_auto', null, true).then(function (r) { ck = r; renderCheck(); return r; }).catch(function (err) {
      if (err && err.message === 'AUTH') fail(err);
    });
  }
  function ckGroup() {
    if (me.groups.indexOf(ckG) < 0) ckG = jrGroup();
    return ckG;
  }
  // роботи групи для перевірки: практичні (з автоперевіркою і без) і тести, вже відкриті або з результатами
  function ckWorks(g) {
    var list = grpAll[g] || [];
    return list.filter(function (i) { return i.section === 'prac' || i.section === 'test'; }).map(function (i) {
      var k = i.section === 'test' ? 'test' : i.auto ? 'auto' : 'hand';
      return { id: i.id, k: k, title: i.title, subj: i.subject || '', open: i.open || '', n: i.n };
    }).filter(function (w) {
      if (openNow(w.open)) return true;
      return ck && w.k === 'auto' && ck.now.concat(ck.arch).some(function (x) { return x.id === w.id; });
    });
  }
  var CK_K = { auto: 'Практичні з автоперевіркою', hand: 'Практичні без автоперевірки', test: 'Тести' };
  // стан однієї роботи одного студента
  function ckCell(s, w) {
    var r = { k: w.k, st: 'miss', text: 'Не пройдено', grade: '', note: '', acts: [] };
    if (w.k === 'auto') {
      var cur = ck ? ck.now.filter(function (x) { return x.email === s.email && x.id === w.id; })[0] : null;
      var old = ck ? ck.arch.filter(function (x) { return x.email === s.email && x.id === w.id; }).sort(function (a, b) { return a.attempt - b.attempt; }) : [];
      r.old = old;
      if (cur && cur.done) {
        r.st = 'ok'; r.grade = cur.grade; r.text = 'Пройдено';
        r.note = cur.points + ' з ' + cur.max + ' балів · ' + fmtDate(cur.finished) + (cur.attempt > 1 ? ' · спроба ' + cur.attempt : '');
        r.flag = cur.flag;
        r.acts = ['report', 'retake'];
      } else if (cur) {
        r.st = 'wait'; r.text = 'Розпочато'; r.note = 'зроблено кроків: ' + cur.cur + ' з ' + cur.steps + (cur.attempt > 1 ? ' · спроба ' + cur.attempt : '');
        r.acts = ['report'];
      } else if (old.length) {
        r.st = 'wait'; r.text = 'Дозволено пройти знову';
        r.note = 'ще не почав · попередня оцінка ' + (old[old.length - 1].grade || '—');
      }
      return r;
    }
    var gr = jr ? jr.grades.filter(function (x) {
      if (x.email !== s.email) return false;
      if (w.k === 'test') return x.id === 'test|' + w.id;
      return same(x.subject, w.subj) && same(x.work, w.title);
    }) : [];
    if (w.k === 'test') {
      if (gr.length) { var t = gr[gr.length - 1]; r.st = 'ok'; r.text = 'Пройдено'; r.grade = t.grade; r.note = fmtDate(t.date); r.g = t; r.acts = ['retest']; }
      return r;
    }
    if (gr.length) { r.st = 'ok'; r.text = 'Оцінка в журналі'; r.grade = gr.map(function (x) { return x.grade; }).join(', '); r.note = 'виставлено вручну'; }
    else { r.st = 'none'; r.text = 'Оцінки ще немає'; r.note = 'цю практичну сайт не перевіряє, оцінку ставите ви'; }
    return r;
  }
  function ckBtns(s, w, r) {
    var h = '', d = ' data-em="' + esc(s.email) + '" data-id="' + esc(w.id) + '"';
    if (r.acts.indexOf('report') >= 0) h += '<button type="button" class="btn btn-ghost" data-ck="report"' + d + '>Звіт</button>';
    if (r.acts.indexOf('retake') >= 0 && !me.isExpert) h += '<button type="button" class="btn btn-ghost" data-ck="retake"' + d + '>Дозволити пройти знову</button>';
    if (r.acts.indexOf('retest') >= 0 && !me.isExpert) h += '<button type="button" class="btn btn-ghost" data-ck="retest"' + d + ' data-row="' + r.g.row + '" data-gid="' + esc(r.g.id) + '">Дозволити пройти знову</button>';
    (r.old || []).forEach(function (o) {
      h += '<button type="button" class="ck-oldrep" data-ck="report"' + d + ' data-att="' + o.attempt + '">звіт спроби ' + o.attempt + (o.grade ? ' (оцінка ' + esc(o.grade) + ')' : ' (не завершено)') + '</button>';
    });
    return h;
  }
  function ckRow(s, w, r, who) {
    return '<div class="ck-row ck-' + r.st + '">' +
      '<div class="ck-who">' + who + '</div>' +
      '<div class="ck-st"><b>' + esc(r.text) + (r.grade ? ': ' + esc(r.grade) : '') + '</b>' +
      (r.flag ? ' <span class="ck-flag" title="Робота пройдена дуже швидко. Варто перевірити зошит на парі.">дуже швидко</span>' : '') +
      (r.note ? '<span class="muted">' + esc(r.note) + '</span>' : '') + '</div>' +
      '<div class="ck-acts">' + ckBtns(s, w, r) + '</div></div>';
  }
  function setOptsKeep(sel, html, keep) {
    sel.innerHTML = html;
    var vals = Array.prototype.map.call(sel.options, function (o) { return o.value; });
    sel.value = vals.indexOf(keep) >= 0 ? keep : '';
    return sel.value;
  }
  function renderCheck() {
    if (!jr) return;
    var g = ckGroup();
    setSel($('#ck-group'), gOpts(false), g, g);
    var n = jWait().length;
    $('#ck-old').hidden = !n; $('#ck-old-n').textContent = n;
    if (!me.retake) {
      $('#ck-sum').textContent = 'Сервер кабінету ще старий: перевірка практичних з’явиться після його оновлення.';
      $('#ck-list').innerHTML = ''; $('#ck-tiles').hidden = true;
      return;
    }
    if (!grpAll[g] || !ck) {
      $('#ck-sum').textContent = 'Завантажую роботи групи…';
      $('#ck-list').innerHTML = ''; $('#ck-tiles').hidden = true;
      if (!grpAll[g]) grpLoad(g).then(function () { if (ckGroup() === g) renderCheck(); });
      return;
    }
    var works = ckWorks(g), studs = activeIn(g);
    var wh = '<option value="">Усі роботи</option>';
    ['auto', 'hand', 'test'].forEach(function (k) {
      var ws = works.filter(function (w) { return w.k === k; });
      if (ws.length) wh += '<optgroup label="' + CK_K[k] + '">' + ws.map(function (w) { return '<option value="' + esc(w.id) + '">' + esc(w.title) + '</option>'; }).join('') + '</optgroup>';
    });
    ckW = setOptsKeep($('#ck-work'), wh, ckW);
    ckS = setOptsKeep($('#ck-stud'), '<option value="">Усі студенти</option>' + studs.map(function (s) { return '<option value="' + esc(s.email) + '">' + esc(s.name) + '</option>'; }).join(''), ckS);
    var W = works.filter(function (w) { return w.id === ckW; })[0], S = studs.filter(function (s) { return s.email === ckS; })[0];
    var box = $('#ck-list'), tiles = $('#ck-tiles');
    tiles.hidden = true;
    if (S) {
      // один студент: усі його роботи
      var ws = W ? [W] : works, cnt = { ok: 0, miss: 0, wait: 0 };
      var rows = ws.map(function (w) {
        var r = ckCell(S, w);
        if (w.k !== 'hand') cnt[r.st === 'ok' ? 'ok' : r.st === 'wait' ? 'wait' : 'miss']++;
        return { w: w, r: r };
      });
      $('#ck-sum').innerHTML = '<b>' + esc(S.name) + '</b>, ' + esc(g) + (W ? ' · ' + esc(W.title) : ': усі роботи');
      if (!W) {
        tiles.innerHTML = '<div><b>' + cnt.ok + '</b><span>пройдено</span></div><div><b>' + cnt.wait + '</b><span>розпочато</span></div>' +
          '<div' + (cnt.miss ? ' class="jr-tile-miss"' : '') + '><b>' + cnt.miss + '</b><span>не пройдено</span></div>';
        tiles.hidden = false;
      }
      var last = '';
      box.innerHTML = rows.length ? rows.map(function (x) {
        var head = x.w.k !== last ? '<p class="my-kind">' + CK_K[x.w.k] + '</p>' : '';
        last = x.w.k;
        return head + ckRow(S, x.w, x.r, esc(x.w.title));
      }).join('') : '<p class="muted">Відкритих робіт поки немає.</p>';
      return;
    }
    if (W) {
      // одна робота: усі студенти групи
      var c2 = { ok: 0, wait: 0, miss: 0 };
      var html = studs.map(function (s) {
        var r = ckCell(s, W);
        c2[r.st === 'ok' ? 'ok' : r.st === 'wait' ? 'wait' : 'miss']++;
        return ckRow(s, W, r, '<button type="button" class="ck-name" data-ckst="' + esc(s.email) + '" title="Усі роботи студента">' + esc(s.name) + '</button>');
      }).join('');
      $('#ck-sum').innerHTML = '<b>' + esc(W.title) + '</b>, ' + esc(g) + ': ' +
        (W.k === 'hand' ? 'оцінки в журналі: ' + c2.ok + ' з ' + studs.length :
          '<span class="jr-c-ok">пройшли ' + c2.ok + ' з ' + studs.length + '</span>' + (c2.wait ? ' · <span class="jr-c-wait">' + (W.k === 'auto' ? 'розпочали або чекають нової спроби: ' : '') + c2.wait + '</span>' : '') +
          (c2.miss ? ' · <span class="jr-c-miss">не пройшли: ' + c2.miss + '</span>' : ''));
      box.innerHTML = html || '<p class="muted">У групі немає активних студентів.</p>';
      return;
    }
    // усі роботи: картки зі зведенням, як у Google Класі
    $('#ck-sum').innerHTML = '<b>' + esc(g) + '</b>: ' + plural(studs.length, 'студент', 'студенти', 'студентів') + '. Натисніть на роботу, щоб побачити кожного студента, або виберіть студента вгорі.';
    var lastK = '';
    box.innerHTML = works.length ? works.map(function (w) {
      var ok = 0, wait = 0, sum = 0, nn = 0, fast = 0;
      studs.forEach(function (s) {
        var r = ckCell(s, w);
        if (r.st === 'ok') { ok++; var gv = parseFloat(String(r.grade).replace(',', '.')); if (isFinite(gv)) { sum += gv; nn++; } }
        else if (r.st === 'wait') wait++;
        if (r.flag) fast++;
      });
      var head = w.k !== lastK ? '<p class="my-kind">' + CK_K[w.k] + '</p>' : '';
      lastK = w.k;
      var line = w.k === 'hand' ? 'оцінок у журналі: ' + ok + ' з ' + studs.length :
        'пройшли ' + ok + ' з ' + studs.length + (wait ? ' · розпочали ' + wait : '') + (nn ? ' · середня оцінка ' + String(Math.round(sum / nn * 10) / 10).replace('.', ',') : '') + (fast ? ' · дуже швидко: ' + fast : '');
      return head + '<button type="button" class="ck-card" data-ckw="' + esc(w.id) + '"><b>' + esc(w.title) + '</b><span class="muted">' + esc(line) + (openNow(w.open) ? '' : ' · ще не відкрита студентам') + '</span></button>';
    }).join('') : '<p class="muted">У групі поки немає відкритих практичних і тестів.</p>';
  }
  $('#ck-group').addEventListener('change', function () { ckG = $('#ck-group').value; ckW = ''; ckS = ''; renderCheck(); });
  $('#ck-work').addEventListener('change', function () { ckW = $('#ck-work').value; renderCheck(); });
  $('#ck-stud').addEventListener('change', function () { ckS = $('#ck-stud').value; renderCheck(); });
  $('#ck-list').addEventListener('click', function (e) {
    var c = e.target.closest('[data-ckw]');
    if (c) { ckW = c.getAttribute('data-ckw'); ckS = ''; renderCheck(); return; }
    var n = e.target.closest('[data-ckst]');
    if (n) { ckS = n.getAttribute('data-ckst'); ckW = ''; renderCheck(); return; }
    var b = e.target.closest('button[data-ck]');
    if (!b) return;
    var em = b.getAttribute('data-em'), id = b.getAttribute('data-id'), what = b.getAttribute('data-ck');
    var s = admStudents.filter(function (x) { return x.email === em; })[0] || { name: em };
    var w = ckWorks(ckGroup()).filter(function (x) { return x.id === id; })[0] || { title: '' };
    if (what === 'report') { openReport(em, id, b.getAttribute('data-att') || ''); return; }
    if (what === 'retake') {
      var cur = ck.now.filter(function (x) { return x.email === em && x.id === id; })[0];
      if (!window.confirm('Дозволити ' + s.name + ' пройти «' + w.title + '» знову?\n\nСтудент отримає нові числа. Поточна оцінка ' + (cur ? cur.grade : '') +
        ' лишається в журналі, доки він не пройде роботу знову. Потім її замінить нова. Звіт першої спроби збережеться.')) return;
      b.disabled = true;
      api('admin_auto_retake', { email: em, id: id }).then(function () {
        say(s.name + ' може пройти «' + w.title + '» знову.');
        return ckLoad();
      }).catch(function (err) { b.disabled = false; fail(err); });
      return;
    }
    if (what === 'retest') {
      if (!window.confirm('Дозволити ' + s.name + ' пройти тест «' + w.title + '» знову? Попередня оцінка за тест буде видалена.')) return;
      b.disabled = true;
      api('admin_grade_del', { row: +b.getAttribute('data-row'), id: b.getAttribute('data-gid'), email: em }).then(function () {
        say(s.name + ' може пройти тест «' + w.title + '» знову.');
        loadJournal();
      }).catch(function (err) { b.disabled = false; fail(err); });
    }
  });

  /* --- звіт про спробу практичної: відкривається з перевірки, зберігається файлом --- */
  var rpData = null;
  function rpAns(r, step, a) {
    if (!a) return '';
    if (step.key === 'scheme' && !r.gen) {
      var nm = function (x) { return String(x).replace(/^([RM])(.+)$/, '$1_$2'); };
      return 'опора A: ' + ((a.A || []).map(nm).join(', ') || 'нічого') + '; опора B: ' + ((a.B || []).map(nm).join(', ') || 'нічого');
    }
    var flds = [];
    if (r.gen) { (r.stepsFull || []).forEach(function (sf) { if (sf.key === step.key) flds = sf.fields.map(function (f) { return { k: f.k, n: f.n + (f.s ? '_' + f.s : ''), u: f.u ? String(f.u).split(',')[0] : '' }; }); }); }
    else flds = (AU_FIELDS[step.key] || []).map(function (f) { return { k: f[0], n: f[1] + (f[2] ? '_' + f[2] : ''), u: '', uk: f[0] + 'u' }; });
    if (!flds.length) flds = Object.keys(a).map(function (k) { return { k: k, n: k, u: '' }; });
    return flds.map(function (f) {
      var v = a[f.k] == null || a[f.k] === '' ? '—' : String(a[f.k]);
      var u = f.uk ? (a[f.uk] || 'без одиниць') : f.u;
      return f.n + ' = ' + v + (u ? ' ' + u : '');
    }).join('; ');
  }
  function rpTime(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m ? m + ' хв ' + s + ' с' : s + ' с';
  }
  function rpDateTime(v) {
    var d = new Date(v);
    if (!v || isNaN(d)) return '—';
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return fmtDate(v) + ', ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  // HTML звіту: той самий текст іде і на екран, і у файл
  function rpHtml(r, figure) {
    var total = 0;
    r.list.forEach(function (s) { if (s.done) total += s.sec || 0; });
    var head = [
      ['Студент', r.name], ['Група', r.group], ['Предмет', r.subject || '—'], ['Робота', r.title || '—'],
      ['Спроба', String(r.attempt || 1) + (r.archived ? ' (попередня, викладач дозволив пройти знову)' : '')],
      ['Розпочато', rpDateTime(r.opened)], ['Завершено', r.done ? rpDateTime(r.finished) : 'ще не завершено'],
      ['Час на кроки', rpTime(total)], ['Бали', r.points + ' з ' + r.max], ['Оцінка', r.done ? r.grade : '—']
    ];
    if (r.flag) head.push(['Позначка', 'дуже швидко: варто перевірити зошит на парі']);
    var h = '<h2 id="rp-title">Звіт про практичну роботу</h2>' +
      '<table class="rp-head">' + head.map(function (x) { return '<tr><th>' + esc(x[0]) + '</th><td>' + esc(x[1]) + '</td></tr>'; }).join('') + '</table>' +
      '<h3>Умова з числами студента</h3><div class="rp-fig">' + figure + '</div>' +
      '<h3>Відповіді по кроках</h3><p class="rp-note">' + (r.mode === 'all' ? 'На кожен крок одна спроба: правильно 2 бали, правильний хід зі своїм неправильним числом 1 бал, неправильно 0.' : 'На кожен крок ' + r.tries + ' спроби: з першої 2 бали, з другої 1, з третьої 0.') + '</p>' +
      '<table class="rp-steps"><thead><tr><th>Крок</th><th>Відповіді студента</th><th>Правильна відповідь</th><th>Результат</th></tr></thead><tbody>' +
      r.list.map(function (s, i) {
        var tries = (s.a || []).map(function (a, j) { return '<div>' + (s.a.length > 1 ? (j + 1) + '-а спроба: ' : '') + esc(rpAns(r, s, a)).replace(/([A-Za-zΣσφλτμ])_([A-Za-z0-9]+)/g, '$1<sub>$2</sub>') + '</div>'; }).join('');
        if (!tries) tries = s.done ? '<span class="rp-note">не збереглися: роботу пройдено до оновлення сайту</span>' : '';
        var res = !s.done ? (s.a && s.a.length ? 'у процесі' : 'ще не дійшов') :
          (s.ok ? '✓ правильно' + (s.tries > 1 ? ' з ' + s.tries + '-ї спроби' : ' з першої спроби') : s.carry ? '≈ хід правильний, але взято своє неправильне число з попереднього кроку' : r.mode === 'all' ? '✗ неправильно' : '✗ не розв’язав за ' + s.tries + ' спроби') +
          '<br>' + s.pts + ' ' + (s.pts === 1 ? 'бал' : 'бали') + ' · ' + rpTime(s.sec);
        return '<tr class="' + (!s.done ? '' : s.ok ? 'rp-ok' : s.carry ? 'rp-part' : 'rp-bad') + '"><td>' + (i + 1) + '. ' + auSub(s.name) + '</td><td>' + tries + '</td><td>' + auSub(s.right || '') + '</td><td>' + res + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<p class="rp-note">Звіт сформовано ' + rpDateTime(new Date().toISOString()) + ' на сайті з механіки.</p>';
    return h;
  }
  function rpFigure(r, forFile) {
    if (r.gen) {
      try { return window.AUD && window.AUD[r.type] ? window.AUD[r.type](r.params) : ''; } catch (e) { return ''; }
    }
    var cv = document.createElement('canvas');
    try { auDraw(cv, { params: r.params }, 760); } catch (e) { return ''; }
    var url = '';
    try { url = cv.toDataURL('image/png'); } catch (e) { url = ''; }
    return url && url.length > 100 ? '<img src="' + url + '" alt="Схема балки з навантаженнями" style="max-width:100%">' : '';
  }
  function openReport(em, id, att) {
    var q = { email: em, id: id };
    if (att) q.attempt = +att;
    api('admin_auto_report', q).then(function (r) {
      rpData = r;
      $('#rp-body').innerHTML = rpHtml(r, rpFigure(r));
      $('#rp-view').hidden = false;
      document.body.classList.add('rp-on');
      $('#rp-close').focus();
    }).catch(fail);
  }
  function closeReport() { $('#rp-view').hidden = true; document.body.classList.remove('rp-on'); rpData = null; }
  $('#rp-close').addEventListener('click', closeReport);
  $('#rp-view').addEventListener('keydown', function (e) { if (e.key === 'Escape') closeReport(); });
  var RP_CSS = 'body{font-family:Arial,sans-serif;color:#000;max-width:900px;margin:24px auto;padding:0 16px;line-height:1.45}' +
    'h2{font-size:22px}h3{font-size:17px;margin-top:22px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:6px 8px;text-align:left;vertical-align:top;font-size:14px}' +
    '.rp-head th{width:170px;background:#f3f3f3}.rp-steps thead th{background:#f3f3f3}.rp-ok td:last-child{color:#1f6f3a}.rp-bad td:last-child{color:#b3261e}.rp-part td:last-child{color:#8a5a00}' +
    '.rp-note{color:#555;font-size:13px}.rp-fig svg,.rp-fig img{max-width:100%;height:auto;border:1px solid #ddd}';
  $('#rp-save').addEventListener('click', function () {
    if (!rpData) return;
    var r = rpData;
    var doc = '<!DOCTYPE html><html lang="uk"><head><meta charset="utf-8"><title>Звіт: ' + esc(r.name) + ', ' + esc(r.title) + '</title><style>' + RP_CSS + '</style></head><body>' + rpHtml(r, rpFigure(r, true)) + '</body></html>';
    if (!window.URL || !URL.createObjectURL) { say('Цей браузер не вміє зберігати файл.', true); return; }
    var url = URL.createObjectURL(new Blob([doc], { type: 'text/html;charset=utf-8' }));
    var a = document.createElement('a');
    a.href = url; a.download = ('Звіт ' + r.name + ' ' + r.group + ' ' + r.title + (r.attempt > 1 ? ' спроба ' + r.attempt : '') + '.html').replace(/[\\/:*?"<>|]+/g, ' ');
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  });
  $('#rp-print').addEventListener('click', function () { window.print(); });

  /* --- оцінки всій групі --- */
  function jrGrid() {
    if (!jr) return;
    var g = $('#jr-group').value, subj = $('#jr-subject').value, work = $('#jr-work').value;
    var body = $('#jr-grid'), kept = {};
    Array.prototype.forEach.call(body.querySelectorAll('tr[data-em]'), function (tr) {
      kept[tr.getAttribute('data-em')] = [tr.querySelector('.jg').value, tr.querySelector('.jc').value];
    });
    var studs = activeIn(g);
    var have = {};
    if (work.trim()) jr.grades.forEach(function (x) {
      if (x.group === g && same(x.subject, subj) && same(x.work, work)) (have[x.email] = have[x.email] || []).push(x.grade);
    });
    body.innerHTML = studs.map(function (s, i) {
      return '<tr data-em="' + esc(s.email) + '"><td class="muted">' + (i + 1) + '</td><td>' + esc(s.name) + '</td>' +
        '<td><input class="jg" type="text" maxlength="20" aria-label="Оцінка: ' + esc(s.name) + '" autocomplete="off"></td>' +
        '<td><input class="jc" type="text" maxlength="500" aria-label="Коментар: ' + esc(s.name) + '" autocomplete="off"></td>' +
        '<td class="jr-have">' + esc((have[s.email] || []).join(', ')) + '</td></tr>';
    }).join('');
    Array.prototype.forEach.call(body.querySelectorAll('tr[data-em]'), function (tr) {
      var k = kept[tr.getAttribute('data-em')];
      if (k) { tr.querySelector('.jg').value = k[0]; tr.querySelector('.jc').value = k[1]; }
    });
    $('#jr-grid-empty').hidden = studs.length > 0;
    var ws = {}, wl = [];
    jr.grades.slice().reverse().forEach(function (x) {
      if (x.group === g && same(x.subject, subj) && x.work && !ws[x.work.toLowerCase()]) { ws[x.work.toLowerCase()] = 1; wl.push(x.work); }
    });
    (jrItems[g] || []).forEach(function (i) {
      var t = i.kind === 'test' ? 'Тест: ' + i.title : i.title;
      if (same(i.subj, subj) && !ws[t.toLowerCase()]) { ws[t.toLowerCase()] = 1; wl.push(t); }
    });
    if (!jrItems[g]) jrLoadItems(g).then(function () { if (admTab === 'grade' && $('#jr-group').value === g) jrGrid(); });
    $('#jr-works-list').innerHTML = wl.map(function (w) { return '<option value="' + esc(w) + '">'; }).join('');
    jrCount();
  }
  function jrCount(e) {
    var n = Array.prototype.filter.call(document.querySelectorAll('#jr-grid .jg'), function (i) { return i.value.trim(); }).length;
    $('#jr-save').textContent = n ? 'Зберегти оцінки (' + n + ')' : 'Зберегти оцінки';
    if (e && !jrSaving) $('#jr-save-info').textContent = '';
  }
  $('#jr-group').addEventListener('change', function () { $('#jr-subject').value = SUBJ_DEFAULT[$('#jr-group').value] || ''; $('#jr-grid').innerHTML = ''; jrGrid(); });
  $('#jr-subject').addEventListener('change', jrGrid);
  $('#jr-work').addEventListener('change', jrGrid);
  $('#jr-grid').addEventListener('input', function (e) { if (e.target.classList.contains('jg')) jrCount(e); });
  $('#jr-grid').addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    var tr = e.target.closest('tr'), nx = tr && tr.nextElementSibling;
    if (nx) nx.querySelector(e.target.classList.contains('jc') ? '.jc' : '.jg').focus();
    else $('#jr-save').focus();
  });

  var jrSaving = false;
  $('#jr-save').addEventListener('click', function () {
    if (jrSaving) return;
    var subj = $('#jr-subject').value.trim(), work = $('#jr-work').value.trim();
    var todo = Array.prototype.filter.call(document.querySelectorAll('#jr-grid tr[data-em]'), function (tr) { return tr.querySelector('.jg').value.trim(); });
    if (!work) { say('Напишіть назву роботи, наприклад «Контрольна 1».', true); $('#jr-work').focus(); return; }
    if (!todo.length) { say('Впишіть хоча б одну оцінку.', true); var f = document.querySelector('#jr-grid .jg'); if (f) f.focus(); return; }
    var dup = todo.filter(function (tr) { return tr.querySelector('.jr-have').textContent.trim(); }).length;
    if (dup && !window.confirm('У ' + dup + ' студ. за «' + work + '» уже є оцінка. Додати ще одну?')) return;
    jrSaving = true;
    var btn = $('#jr-save'), info = $('#jr-save-info'), done = 0;
    btn.disabled = true;
    function step(k) {
      if (k >= todo.length) {
        jrSaving = false; btn.disabled = false;
        say('Збережено оцінок: ' + done + ' (' + work + ').');
        info.textContent = 'Збережено: ' + done + '.';
        loadJournal();
        return;
      }
      var tr = todo[k];
      info.textContent = 'Зберігаю ' + (k + 1) + ' з ' + todo.length + '…';
      var gr = tr.querySelector('.jg').value.trim();
      api('admin_grade', { email: tr.getAttribute('data-em'), subject: subj, work: work, grade: gr, comment: tr.querySelector('.jc').value }, true).then(function () {
        done++;
        tr.classList.add('saved');
        var h = tr.querySelector('.jr-have'); h.textContent = h.textContent ? h.textContent + ', ' + gr : gr;
        tr.querySelector('.jg').value = ''; tr.querySelector('.jc').value = '';
        step(k + 1);
      }).catch(function (err) {
        jrSaving = false; btn.disabled = false;
        info.textContent = 'Збережено ' + done + ' з ' + todo.length + '. Решту не збережено.';
        fail(err);
        loadJournal();
      });
    }
    step(0);
  });

  /* --- журнал групи: хто що здав, хто що винен --- */
  var jrG = '', jrItems = {};
  function jrGroup() {
    if (me.groups.indexOf(jrG) < 0) {
      var st = '';
      try { st = localStorage.getItem('jrG') || ''; } catch (err) {}
      jrG = me.groups.indexOf(st) >= 0 ? st : defGroup();
    }
    return jrG;
  }
  // усі матеріали групи (як їх бачить викладач), з датами відкриття
  var grpAll = {}, grpWait = {};
  /* ----- статистика для викладача: входи, здані роботи, де помиляються ----- */
  function stOn() { return !!(me && me.stats && jOn()); }
  var stData = null, stBusy = null, stG = '';
  function stLoad(force) {
    if (!stOn()) return;
    if (!jr) loadJournal();
    else if (!ck) ckLoad();
    if (stData && !force) { renderStats(); return; }
    $('#st-box').innerHTML = '<p class="muted">Рахую статистику…</p>';
    if (stBusy) return;
    stBusy = api('admin_stats', null, true).then(function (r) { stData = r; stBusy = null; renderStats(); }, function (err) {
      stBusy = null;
      $('#st-box').innerHTML = '<p class="msg error">Не вдалося порахувати статистику. Спробуйте ще раз пізніше.</p>';
      if (err && err.message === 'AUTH') fail(err);
    });
  }
  function stPct(a, b) { return b ? Math.round(100 * a / b) : 0; }
  function stNum(x) { return String(Math.round(x * 10) / 10).replace('.', ','); }
  // зведення по групі: хто заходив, скільки здано, середня оцінка
  function stGroup(g) {
    var studs = activeIn(g), v = stData.visits || {}, now = Date.now();
    var d7 = 0, d30 = 0;
    studs.forEach(function (st) {
      var x = v[String(st.email).toLowerCase()];
      if (!x) return;
      var t = new Date(x.last).getTime();
      if (now - t <= 7 * 864e5) d7++;
      if (now - t <= 30 * 864e5) d30++;
    });
    var r = { studs: studs, d7: d7, d30: d30, need: 0, ok: 0, sum: 0, nn: 0, ready: !!(grpAll[g] && ck && jr) };
    if (r.ready) {
      ckWorks(g).filter(function (w) { return w.k !== 'hand'; }).forEach(function (w) {
        studs.forEach(function (st) {
          var c = ckCell(st, w);
          r.need++;
          if (c.st === 'ok') {
            r.ok++;
            var gv = String(c.grade || '').trim().replace(',', '.');
            if (w.k === 'auto' && /^[1-5](\.\d+)?$/.test(gv)) { r.sum += +gv; r.nn++; }
          }
        });
      });
    }
    return r;
  }
  function renderStats() {
    if (!stData) return;
    var groups = me.groups || [];
    var g = groups.indexOf(stG) >= 0 ? stG : defGroup();
    stG = g;
    setSel($('#st-group'), gOpts(false), g, g);
    var wait = groups.filter(function (x) { return !grpAll[x]; });
    if (wait.length) Promise.all(wait.map(grpLoad)).then(function () { if (admTab === 'stats') renderStats(); });
    // 1) усі групи
    var h = '<h3>Усі групи</h3><div class="table-wrap"><table class="adm-table st-table"><thead><tr><th>Група</th><th>Студентів</th><th>Заходили за 7 днів</th><th>За 30 днів</th><th>Здано робіт</th><th>Середня оцінка за практичні</th></tr></thead><tbody>' +
      groups.map(function (x) {
        var r = stGroup(x);
        return '<tr' + (x === g ? ' class="on"' : '') + '><td><button type="button" class="ck-name" data-stg="' + esc(x) + '">' + esc(x) + '</button></td><td>' + r.studs.length + '</td>' +
          '<td>' + r.d7 + '</td><td>' + r.d30 + '</td>' +
          '<td>' + (r.ready ? (r.need ? r.ok + ' з ' + r.need + ' (' + stPct(r.ok, r.need) + '%)' : '—') : '…') + '</td>' +
          '<td>' + (r.ready ? (r.nn ? stNum(r.sum / r.nn) : '—') : '…') + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<p class="muted">Здано робіт: практичні з автоперевіркою й тести, які вже відкриті групі, на кожного активного студента.</p>';
    // 2) обрана група: хто давно не заходив
    var r = stGroup(g), v = stData.visits || {}, now = Date.now();
    h += '<h3>Група ' + esc(g) + '</h3>';
    h += '<div class="my-sum"><div><b>' + r.d7 + ' з ' + r.studs.length + '</b><span>заходили за 7 днів</span></div>' +
      '<div><b>' + (r.ready && r.need ? stPct(r.ok, r.need) + '%' : '—') + '</b><span>робіт здано</span></div>' +
      '<div><b>' + (r.nn ? stNum(r.sum / r.nn) : '—') + '</b><span>середня оцінка за практичні</span></div></div>';
    var away = r.studs.map(function (st) {
      var x = v[String(st.email).toLowerCase()];
      return { name: st.name, t: x ? new Date(x.last).getTime() : 0, n30: x ? x.days30 : 0 };
    }).filter(function (x) { return !x.t || now - x.t > 7 * 864e5; }).sort(function (a, b) { return a.t - b.t; });
    h += '<p class="my-kind">Не заходили більше тижня' + (away.length ? ' (' + away.length + ')' : '') + '</p>';
    h += away.length ? '<ul class="st-away">' + away.map(function (x) {
      return '<li><b>' + esc(x.name) + '</b> <span class="muted">' + (x.t ? 'останній раз ' + esc(fmtDate(new Date(x.t).toISOString())) : 'жодного разу') + '</span></li>';
    }).join('') + '</ul>' : '<p class="muted">Усі заходили цього тижня.</p>';
    // 3) де найчастіше помиляються
    var inG = {};
    r.studs.forEach(function (st) { inG[String(st.email).toLowerCase()] = 1; });
    var titles = {};
    (grpAll[g] || []).forEach(function (i) { titles[i.id] = i.title; });
    var sAgg = {};
    (stData.steps || []).forEach(function (x) {
      if (!inG[x.email]) return;
      String(x.r).split('').forEach(function (c, i) {
        var k = x.id + '|' + i, a = sAgg[k] = sAgg[k] || { id: x.id, i: i, n: 0, bad: 0 };
        a.n++; if (c !== '1') a.bad++;
      });
    });
    var sTop = Object.keys(sAgg).map(function (k) { return sAgg[k]; }).filter(function (a) { return a.bad > 0; })
      .sort(function (a, b) { return (b.bad / b.n - a.bad / a.n) || (b.bad - a.bad); }).slice(0, 8);
    h += '<h3>Де найчастіше помиляються</h3><p class="my-kind">Кроки практичних</p>';
    h += sTop.length ? '<ol class="st-err">' + sTop.map(function (a) {
      var nm = ((stData.stepNames || {})[a.id] || [])[a.i] || ('крок ' + (a.i + 1));
      return '<li><span class="st-bar"><i style="width:' + stPct(a.bad, a.n) + '%"></i></span><b>' + stPct(a.bad, a.n) + '%</b> ' +
        esc(titles[a.id] || 'Практична') + ', крок ' + (a.i + 1) + ': ' + auSub(nm) + ' <span class="muted">(помилились ' + a.bad + ' з ' + a.n + ')</span></li>';
    }).join('') + '</ol>' : '<p class="muted">Помилок у практичних поки немає, або студенти групи ще їх не здавали.</p>';
    var tAgg = {};
    (stData.tests || []).forEach(function (x) {
      if (!inG[x.email]) return;
      String(x.r).split(',').forEach(function (p) {
        var m = /^(\d+):([01])$/.exec(p);
        if (!m) return;
        var k = x.id + '|' + x.v + '|' + m[1], a = tAgg[k] = tAgg[k] || { id: x.id, v: x.v, q: +m[1], n: 0, bad: 0 };
        a.n++; if (m[2] !== '1') a.bad++;
      });
    });
    var tTop = Object.keys(tAgg).map(function (k) { return tAgg[k]; }).filter(function (a) { return a.bad > 0; })
      .sort(function (a, b) { return (b.bad / b.n - a.bad / a.n) || (b.bad - a.bad); }).slice(0, 8);
    h += '<p class="my-kind">Питання тестів</p>';
    h += tTop.length ? '<ol class="st-err">' + tTop.map(function (a) {
      var qs = (stData.qtext || {})[a.id + '|' + a.v] || [], q = qs.filter(function (z) { return z.n === a.q; })[0];
      return '<li><span class="st-bar"><i style="width:' + stPct(a.bad, a.n) + '%"></i></span><b>' + stPct(a.bad, a.n) + '%</b> ' +
        esc(titles[a.id] || 'Тест') + ', варіант ' + esc(a.v) + ', питання ' + a.q + (q ? ': ' + esc(q.t) : '') + ' <span class="muted">(помилились ' + a.bad + ' з ' + a.n + ')</span></li>';
    }).join('') + '</ol>' : '<p class="muted">Відповіді на питання тестів сайт збирає з цього оновлення. Дані з’являться, коли студенти пройдуть нові тести.</p>';
    $('#st-box').innerHTML = h;
  }
  if ($('#st-group')) $('#st-group').addEventListener('change', function () { stG = this.value; renderStats(); });
  if ($('#st-box')) $('#st-box').addEventListener('click', function (e) {
    var b = e.target.closest('[data-stg]');
    if (b) { stG = b.getAttribute('data-stg'); renderStats(); }
  });
  if ($('#st-refresh')) $('#st-refresh').addEventListener('click', function () { stLoad(true); });

  function grpLoad(g) {
    if (grpAll[g]) return Promise.resolve(grpAll[g]);
    if (grpWait[g]) return grpWait[g];
    grpWait[g] = api('lectures', { group: g }, true).then(function (r) {
      var list = JSON.parse(JSON.stringify((r && r.items) || [])), keep = viewGroup;
      viewGroup = g;
      try { prepItems(list); } finally { viewGroup = keep; }
      list.forEach(function (i, n) { i.n = n; i.section = i.section || 'lec'; i.open = i.open || ''; });
      delete grpWait[g];
      grpAll[g] = list;
      return list;
    }).catch(function (err) {
      delete grpWait[g];
      if (err && err.message === 'AUTH') fail(err);
      return null;
    });
    return grpWait[g];
  }
  // роботи, які вже відкриті студентам: практичні, зошити, тести
  function jrLoadItems(g) {
    if (!g || jrItems[g]) return Promise.resolve(jrItems[g] || null);
    return grpLoad(g).then(function (list) {
      // зошит лише для навчання: у журналі його немає й боргом він не рахується
      jrItems[g] = (list || []).filter(function (i) { return i.section === 'prac' || i.section === 'test'; })
        .map(function (i) { return { tid: i.section === 'test' ? 'test|' + i.id : (i.auto ? 'auto|' + i.id : ''), kind: i.section, title: i.title, subj: i.subject || '', n: i.n, open: i.open || '' }; });
      return jrItems[g];
    });
  }
  function jrRenderGroups() {
    var g = jrGroup();
    vedSync();
    $('#jr-groups').innerHTML = me.groups.map(function (x) {
      return '<button type="button" data-jg="' + esc(x) + '"' + (x === g ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + '>' +
        esc(x) + ' <span class="muted">' + activeIn(x).length + '</span></button>';
    }).join('');
  }
  function journalRows() {
    var g = jrGroup(), sb = $('#jr-fsubj').value, kd = $('#jr-fkind').value;
    return jr.grades.filter(function (x) { return x.group === g && (!sb || same(x.subject, sb)) && (!kd || gKind(x) === kd); });
  }
  // таблиця групи: стовпці — роботи, рядки — студенти
  function matrixFor(g, sb, kd) {
    var its = (jrItems[g] || []).filter(function (i) { return (!sb || same(i.subj, sb)) && (!kd || i.kind === kd); });
    var cols = its.map(function (i) { return { key: 'i' + i.n, tid: i.tid, kind: i.kind, title: i.title, subj: i.subj, need: openNow(i.open), n: i.n }; });
    function colOf(x) {
      var k = gKind(x), w = String(x.work || ''), t = w.replace(/^Тест:\s*/i, ''), c, i;
      for (i = 0; i < cols.length; i++) {
        c = cols[i];
        if (c.tid && x.id && x.id.indexOf(c.tid) === 0) return c;
        if (same(c.subj, x.subject) && (same(c.title, w) || (c.kind === 'test' && same(c.title, t)))) return c;
      }
      if (kd && k !== kd) return null;
      c = { key: 'x' + cols.length, tid: '', kind: k, title: k === 'test' ? t : w, subj: x.subject || '', need: false, n: 1e6, d: new Date(x.date) };
      cols.push(c);
      return c;
    }
    var cells = {}, wait = {};
    jr.grades.forEach(function (x) {
      if (x.group !== g || (sb && !same(x.subject, sb))) return;
      var c = colOf(x);
      if (c) (cells[x.email + '|' + c.key] = cells[x.email + '|' + c.key] || []).push(x);
    });
    jr.works.forEach(function (w) {
      if (w.group !== g || w.state === 'перевірено' || (sb && !same(w.subject, sb))) return;
      for (var i = 0; i < cols.length; i++) if (!cols[i].tid && same(cols[i].subj, w.subject) && same(cols[i].title, w.work)) { wait[w.email + '|' + cols[i].key] = w; return; }
    });
    // ще не відкриті студентам роботи без жодної оцінки в таблицю не йдуть
    cols = cols.filter(function (c) {
      if (c.need) return true;
      return Object.keys(cells).concat(Object.keys(wait)).some(function (k) { return k.slice(k.lastIndexOf('|') + 1) === c.key; });
    });
    cols.sort(function (a, b) { return kindIdx(a.kind) - kindIdx(b.kind) || a.n - b.n || (a.d || 0) - (b.d || 0); });
    var known = {}, studs = activeIn(g).map(function (s) { known[s.email] = 1; return { email: s.email, name: s.name }; });
    jr.grades.forEach(function (x) { if (x.group === g && !known[x.email] && (!sb || same(x.subject, sb))) { known[x.email] = 1; studs.push({ email: x.email, name: x.name, gone: true }); } });
    studs.sort(function (a, b) { return a.name.localeCompare(b.name, 'uk'); });
    studs.forEach(function (s) {
      s.debt = []; s.wait = 0;
      cols.forEach(function (c) {
        var k = s.email + '|' + c.key;
        if (cells[k]) return;
        if (wait[k]) s.wait++;
        else if (c.need && !s.gone) s.debt.push(c);
      });
    });
    cols.forEach(function (c) {
      c.done = 0; c.miss = [];
      studs.forEach(function (s) {
        if (s.gone) return;
        var k = s.email + '|' + c.key;
        if (cells[k] || wait[k]) c.done++; else if (c.need) c.miss.push(s.name);
      });
    });
    return { g: g, sb: sb, cols: cols, cells: cells, wait: wait, studs: studs, n: studs.filter(function (s) { return !s.gone; }).length };
  }
  function colName(c, m) { return (m.sb ? '' : (c.subj ? c.subj + ': ' : '')) + c.title; }
  function cellVal(m, s, c) {
    var k = s.email + '|' + c.key, v = m.cells[k];
    if (v) return { t: v.map(function (x) { return x.grade; }).join(', '), cls: 'ok', v: v };
    if (m.wait[k]) return { t: 'здано', cls: 'wait' };
    if (c.need && !s.gone) return { t: '—', cls: 'miss' };
    return { t: '', cls: '' };
  }
  function plural(n, one, few, many) {
    var a = n % 10, b = n % 100;
    return n + ' ' + (a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many);
  }
  var jrWho = '';
  function renderJournalView() {
    if (!jr) return;
    jrRenderGroups();
    var g = jrGroup(), mode = $('#jr-mode').value;
    $('#jr-grid-view').hidden = mode !== 'grid';
    $('#jr-list-view').hidden = mode !== 'list';
    $('#jr-stud-view').hidden = mode !== 'stud';
    $('#jr-paper-view').hidden = mode !== 'paper';
    $('#jr-debt').parentNode.hidden = mode !== 'grid';
    $('#jr-search').parentNode.hidden = mode === 'stud';
    var q = ($('#jr-search').value || '').trim().toLowerCase();
    if (mode === 'list') {
      $('#jr-sum').textContent = ''; $('#jr-who').hidden = true;
      var lr = journalRows().filter(function (x) { return !q || (x.name + ' ' + x.work).toLowerCase().indexOf(q) >= 0; }).slice().reverse();
      $('#jr-empty').textContent = 'Оцінок поки немає.';
      $('#jr-empty').hidden = lr.length > 0;
      $('#jr-body').innerHTML = lr.map(function (x) {
        var isTest = x.id.indexOf('test|') === 0;
        return '<tr><td>' + esc(x.name) + '</td><td>' + esc(x.subject) + '</td><td>' + esc(x.work) +
          '</td><td><b>' + esc(x.grade) + '</b></td><td>' + esc(x.comment) + '</td><td>' + esc(fmtDate(x.date)) +
          '</td><td><button type="button" data-row="' + x.row + '" data-id="' + esc(x.id) + '" data-email="' + esc(x.email) + '" data-test="' + (isTest ? 1 : 0) + '">' +
          (isTest ? 'Дозволити пройти знову' : 'Видалити') + '</button></td></tr>';
      }).join('');
      return;
    }
    if (mode === 'paper') {
      $('#jr-sum').textContent = ''; $('#jr-who').hidden = true; $('#jr-empty').hidden = true;
      renderPaper(g, q);
      return;
    }
    if (!jrItems[g]) {
      $('#jr-sum').textContent = 'Завантажую список робіт групи…';
      $('#jr-matrix').innerHTML = '';
      jrLoadItems(g).then(function () { if (jrGroup() === g) { jrSubjFilter(); renderJournalView(); } });
      return;
    }
    var m = matrixFor(g, $('#jr-fsubj').value, $('#jr-fkind').value);
    if (mode === 'stud') { $('#jr-who').hidden = true; renderStud(m); return; }
    var debtors = m.studs.filter(function (s) { return s.debt.length; }).length;
    var waitN = m.studs.reduce(function (a, s) { return a + s.wait; }, 0);
    var need = m.cols.filter(function (c) { return c.need; }).length;
    $('#jr-sum').innerHTML = '<b>' + esc(g) + '</b>: ' + plural(m.n, 'студент', 'студенти', 'студентів') + ' · ' + plural(need, 'робота відкрита', 'роботи відкриті', 'робіт відкрито') + ' студентам' +
      (need ? ' · <span class="' + (debtors ? 'jr-c-miss' : 'jr-c-ok') + '">' + (debtors ? 'мають борги: ' + debtors : 'боргів немає') + '</span>' : '') +
      (waitN ? ' · <span class="jr-c-wait">чекають перевірки: ' + waitN + '</span>' : '');
    var studs = m.studs.filter(function (s) {
      return (!q || s.name.toLowerCase().indexOf(q) >= 0) && (!$('#jr-debt').checked || s.debt.length);
    });
    $('#jr-empty').textContent = !m.cols.length && !m.studs.length ? 'У групі поки немає студентів і робіт.' :
      !studs.length ? ($('#jr-debt').checked && !q ? 'Боргів немає: усі здали все.' : 'Нікого не знайдено.') : '';
    $('#jr-empty').hidden = !!studs.length;
    $('#jr-grid-view').hidden = !studs.length;
    var spans = [];
    m.cols.forEach(function (c) { var l = spans[spans.length - 1]; if (l && l.k === c.kind) l.n++; else spans.push({ k: c.kind, n: 1 }); });
    $('#jr-matrix').innerHTML = '<thead><tr class="jr-kinds"><th class="jr-st"></th>' +
      spans.map(function (sp) { return '<th colspan="' + sp.n + '" class="jr-kind">' + esc(kindName(sp.k)) + '</th>'; }).join('') +
      '<th colspan="2" class="jr-kind">Підсумок</th></tr>' +
      '<tr><th class="jr-st">Студент</th>' +
      m.cols.map(function (c) {
        return '<th class="jr-col"><button type="button" class="jr-h" data-col="' + c.key + '" title="Хто не здав: ' + esc(colName(c, m)) + '">' + esc(colName(c, m)) + '</button></th>';
      }).join('') + '<th class="jr-sumh">Борги</th><th class="jr-sumh">На перевірці</th></tr></thead><tbody>' +
      studs.map(function (s) {
        return '<tr' + (s.debt.length ? ' class="jr-debtor"' : '') + '><td class="jr-st"><button type="button" class="jr-name" data-st="' + esc(s.email) + '" title="Усі оцінки студента">' + esc(s.name) + '</button>' + (s.gone ? ' <span class="muted">(не в списку)</span>' : '') + '</td>' +
          m.cols.map(function (c) {
            var v = cellVal(m, s, c);
            if (v.cls === 'wait') return '<td class="jr-c jr-c-wait"><button type="button" class="jr-go" title="Відкрити роботу на перевірку">здано</button></td>';
            var tip = v.v ? v.v.map(function (x) { return x.grade + ' · ' + fmtDate(x.date) + (x.comment ? ' · ' + x.comment : ''); }).join('\n') : (v.cls === 'miss' ? 'Не здано: ' + c.title : '');
            return '<td class="jr-c' + (v.cls ? ' jr-c-' + v.cls : '') + (v.v && v.v.some(function (x) { return x.comment; }) ? ' has-c' : '') + '"' + (tip ? ' title="' + esc(tip) + '"' : '') + '>' + esc(v.t) + '</td>';
          }).join('') +
          '<td class="jr-num' + (s.debt.length ? ' jr-c-miss' : '') + '"' + (s.debt.length ? ' title="' + esc(s.debt.map(function (c) { return c.title; }).join('\n')) + '"' : '') + '>' + (s.debt.length || '') + '</td>' +
          '<td class="jr-num">' + (s.wait || '') + '</td></tr>';
      }).join('') + '</tbody><tfoot><tr><td class="jr-st">Здали</td>' +
      m.cols.map(function (c) { return '<td class="jr-num">' + (c.need ? c.done + ' з ' + m.n : '') + '</td>'; }).join('') + '<td></td><td></td></tr></tfoot>';
    jrShowWho(m);
  }
  function jrShowWho(m) {
    var box = $('#jr-who'), c = null;
    m.cols.forEach(function (x) { if (x.key === jrWho) c = x; });
    if (!c) { box.hidden = true; return; }
    box.innerHTML = '<button type="button" class="jr-who-x" aria-label="Закрити">×</button><b>' + esc(colName(c, m)) + '</b>: ' +
      (c.need ? (c.miss.length ? 'не здали ' + c.miss.length + ' з ' + m.n + ': ' + esc(c.miss.join(', ')) : 'здали всі ' + m.n + '.') :
        'здали ' + c.done + ' з ' + m.n + '. Ця робота ще не відкрита студентам або її немає на сайті, тому відсутні оцінки не рахуються як борги.');
    box.hidden = false;
  }
  /* --- журнал як паперовий: рядки — студенти, стовпці — дати, у клітинках оцінки --- */
  // оцінка як число у вибраній шкалі: «9 з 10» переводимо за відсотком, звичайні числа лишаємо, текст не рахуємо
  function jpGrade(raw, scale) {
    var t = String(raw == null ? '' : raw).trim().replace(',', '.'), m = /^(\d+(?:\.\d+)?)\s*з\s*(\d+(?:\.\d+)?)$/.exec(t), k, n;
    if (m) {
      if (!(+m[2] > 0)) return { t: String(raw), n: null };
      k = +m[1] / +m[2];
      n = scale === 12 ? Math.max(1, Math.round(k * 12)) : (k >= 0.9 ? 5 : k >= 0.75 ? 4 : k >= 0.6 ? 3 : 2);
      return { t: String(n), n: n, tip: String(raw) };
    }
    if (/^\d+(?:\.\d+)?$/.test(t)) return { t: t.replace('.', ','), n: +t };
    return { t: String(raw), n: null };
  }
  function jpDay(v) {
    var d = new Date(v);
    if (isNaN(d)) return null;
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return { key: d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()), label: p(d.getDate()) + '.' + p(d.getMonth() + 1), ts: new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() };
  }
  function jpSurname(n) { var w = String(n || '').trim().split(/\s+/); return (w[w.length - 1] || '') + ' ' + (w[0] || ''); }
  function renderPaper(g, q) {
    var scale = +$('#jr-pscale').value === 12 ? 12 : 5;
    var rows = journalRows(), days = {}, cells = {};
    rows.forEach(function (x) {
      var d = jpDay(x.date);
      if (!d) return;
      days[d.key] = d;
      var k = x.email + '|' + d.key, v = jpGrade(x.grade, scale);
      (cells[k] = cells[k] || []).push({ g: v, w: x.work, c: x.comment });
    });
    var cols = Object.keys(days).map(function (k) { return days[k]; }).sort(function (a, b) { return a.ts - b.ts; });
    var known = {}, studs = activeIn(g).map(function (s) { known[s.email] = 1; return { email: s.email, name: s.name }; });
    rows.forEach(function (x) { if (!known[x.email]) { known[x.email] = 1; studs.push({ email: x.email, name: x.name, gone: true }); } });
    studs.sort(function (a, b) { return jpSurname(a.name).localeCompare(jpSurname(b.name), 'uk'); });
    if (q) studs = studs.filter(function (s) { return s.name.toLowerCase().indexOf(q) >= 0; });
    $('#jp-subj').textContent = $('#jr-fsubj').value || SUBJ_DEFAULT[g] || 'усі предмети';
    $('#jp-grp').textContent = 'Група ' + g;
    var head = '<thead><tr><th class="jp-n">№ з/п</th><th class="jp-name">Прізвище та ім’я студента</th>' +
      cols.map(function (c) { return '<th class="jp-d" title="' + esc(c.label) + '"><span>' + esc(c.label) + '</span></th>'; }).join('') +
      '<th class="jp-sum" title="Середнє арифметичне всіх числових оцінок"><span>Середній бал</span></th><th class="jp-sum" title="Середній бал, округлений"><span>Підсумкова</span></th></tr></thead>';
    var body = studs.map(function (s, i) {
      var all = [];
      var tds = cols.map(function (c) {
        var list = cells[s.email + '|' + c.key];
        if (!list) return '<td></td>';
        list.forEach(function (x) { if (x.g.n != null) all.push(x.g.n); });
        var tip = list.map(function (x) { return (x.w || '') + ': ' + (x.g.tip || x.g.t) + (x.c ? ' · ' + x.c : ''); }).join('\n');
        return '<td title="' + esc(tip) + '">' + list.map(function (x) { return esc(x.g.t); }).join(', ') + '</td>';
      }).join('');
      var avg = all.length ? all.reduce(function (a, b) { return a + b; }, 0) / all.length : null;
      return '<tr' + (s.gone ? ' class="jp-gone"' : '') + '><td class="jp-n">' + (i + 1) + '</td><td class="jp-name">' + esc(s.name) + (s.gone ? ' <span class="muted">(не в списку)</span>' : '') + '</td>' + tds +
        '<td class="jp-sum">' + (avg == null ? '' : String(Math.round(avg * 10) / 10).replace('.', ',')) + '</td><td class="jp-sum"><b>' + (avg == null ? '' : Math.round(avg)) + '</b></td></tr>';
    }).join('');
    $('#jr-paper').innerHTML = head + '<tbody>' + (body || '<tr><td colspan="' + (cols.length + 4) + '" class="muted">Студентів або оцінок поки немає.</td></tr>') + '</tbody>';
  }
  $('#jr-pscale').addEventListener('change', renderJournalView);

  $('#jr-groups').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-jg]');
    if (!b) return;
    jrG = b.getAttribute('data-jg'); jrWho = '';
    try { localStorage.setItem('jrG', jrG); } catch (err) {}
    jrSubjFilter(true); renderJournalView();
  });
  $('#jr-matrix').addEventListener('click', function (e) {
    var h = e.target.closest('button[data-col]');
    if (h) { jrWho = jrWho === h.getAttribute('data-col') ? '' : h.getAttribute('data-col'); renderJournalView(); return; }
    var st = e.target.closest('button[data-st]');
    if (st) { jrStud = st.getAttribute('data-st'); $('#jr-mode').value = 'stud'; renderJournalView(); $('#jr-stud-view').scrollIntoView && $('#jr-stud-view').scrollIntoView({ block: 'nearest' }); return; }
    if (e.target.closest('.jr-go')) { $('#jr-wgroup').value = jrGroup(); ckG = jrGroup(); renderWorks(); setAdmTab('check'); }
  });
  $('#jr-who').addEventListener('click', function (e) { if (e.target.closest('.jr-who-x')) { jrWho = ''; $('#jr-who').hidden = true; } });
  $('#jr-fsubj').addEventListener('change', function () { jrWho = ''; renderJournalView(); });
  $('#jr-fkind').addEventListener('change', function () { jrWho = ''; renderJournalView(); });
  $('#jr-search').addEventListener('input', renderJournalView);
  function jrCsvLabels() {
    var d = $('#jr-debt').checked;
    $('#jr-csv').textContent = d ? 'Скачати боржників групи' : 'Скачати журнал групи';
    $('#jr-csv-all').textContent = d ? 'Скачати боржників усіх груп' : 'Скачати всі групи';
  }
  $('#jr-debt').addEventListener('change', function () { jrCsvLabels(); renderJournalView(); });
  $('#jr-mode').addEventListener('change', function () {
    try { localStorage.setItem('jrMode', $('#jr-mode').value); } catch (err) {}
    renderJournalView();
  });

  /* --- усі оцінки одного студента --- */
  var jrStud = '';
  function studRows(m, s) {
    var rows = [];
    m.cols.forEach(function (c) {
      var k = s.email + '|' + c.key, v = m.cells[k];
      if (v) v.forEach(function (x) { rows.push({ c: c, st: 'ok', grade: x.grade, date: x.date, comment: x.comment }); });
      else if (m.wait[k]) rows.push({ c: c, st: 'wait', grade: 'здано', date: m.wait[k].date, comment: 'чекає перевірки' });
      else if (c.need && !s.gone) rows.push({ c: c, st: 'miss', grade: '—', date: '', comment: 'не здано' });
    });
    return rows;
  }
  function renderStud(m) {
    var sel = $('#jr-stud');
    setSel(sel, m.studs.map(function (s) { return '<option value="' + esc(s.email) + '">' + esc(s.name) + (s.gone ? ' (не в списку)' : '') + '</option>'; }).join(''), jrStud, '');
    jrStud = sel.value;
    var s = null;
    m.studs.forEach(function (x) { if (x.email === jrStud) s = x; });
    $('#jr-sum').innerHTML = '<b>' + esc(m.g) + '</b>' + (m.sb ? ' · ' + esc(m.sb) : '') + ': усі оцінки одного студента';
    if (!s) {
      $('#jr-stud-sum').innerHTML = ''; $('#jr-stud-body').innerHTML = '';
      $('#jr-empty').textContent = 'У групі поки немає студентів.'; $('#jr-empty').hidden = false;
      $('#jr-stud-view').hidden = true;
      return;
    }
    $('#jr-empty').hidden = true;
    var rows = studRows(m, s);
    var nOk = rows.filter(function (r) { return r.st === 'ok'; }).length;
    $('#jr-stud-sum').innerHTML = '<div><b>' + nOk + '</b><span>' + plural(nOk, 'оцінка', 'оцінки', 'оцінок').replace(/^\d+ /, '') + '</span></div>' +
      '<div' + (s.debt.length ? ' class="jr-tile-miss"' : '') + '><b>' + s.debt.length + '</b><span>' + (s.debt.length ? 'не здано' : 'боргів немає') + '</span></div>' +
      '<div><b>' + s.wait + '</b><span>на перевірці</span></div>';
    var last = '';
    $('#jr-stud-body').innerHTML = rows.length ? rows.map(function (r) {
      var kn = r.c.kind !== last ? kindName(r.c.kind) : '';
      last = r.c.kind;
      return '<tr' + (kn ? ' class="jr-kind-start"' : '') + '><td>' + esc(kn) + '</td><td>' + esc(r.c.subj) + '</td><td>' + esc(r.c.title) + '</td>' +
        '<td class="jr-c jr-c-' + r.st + '">' + esc(r.grade) + '</td><td>' + esc(r.date ? fmtDate(r.date) : '') + '</td><td>' + esc(r.comment || '') + '</td></tr>';
    }).join('') : '<tr><td colspan="6" class="muted">Оцінок і відкритих робіт поки немає.</td></tr>';
  }
  $('#jr-stud').addEventListener('change', function () { jrStud = $('#jr-stud').value; renderJournalView(); });
  $('#jr-stud-csv').addEventListener('click', function () {
    if (!jr) return;
    var g = jrGroup(), sb = $('#jr-fsubj').value, kd = $('#jr-fkind').value;
    jrLoadItems(g).then(function () {
      var m = matrixFor(g, sb, kd), s = null;
      m.studs.forEach(function (x) { if (x.email === jrStud) s = x; });
      if (!s) return;
      var lines = [csvCell('Оцінки: ' + s.name + ', ' + g + (sb ? ', ' + sb : '') + ', станом на ' + today()),
        ['Вид', 'Предмет', 'Робота', 'Оцінка', 'Дата', 'Коментар'].map(csvCell).join(';')];
      studRows(m, s).forEach(function (r) {
        lines.push([kindName(r.c.kind), r.c.subj, r.c.title, r.grade, r.date ? fmtDate(r.date) : '', r.comment || ''].map(csvCell).join(';'));
      });
      lines.push('', [csvCell('Борги'), s.debt.length, csvCell('На перевірці'), s.wait].join(';'));
      saveCsv('Оцінки ' + s.name + ' ' + g + ' ' + today() + '.csv', lines);
    });
  });

  /* --- вивантаження журналу в таблицю --- */
  function csvCell(v) { v = String(v == null ? '' : v); return /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function csvGroup(m, debtOnly) {
    var studs = debtOnly ? m.studs.filter(function (s) { return s.debt.length; }) : m.studs;
    var extra = debtOnly ? ['Що не здано'] : [];
    var lines = [['', ''].concat(m.cols.map(function (c, i) { return i && m.cols[i - 1].kind === c.kind ? '' : kindName(c.kind); }), ['Підсумок', ''], extra.map(function () { return ''; }))];
    lines.push(['№', 'Студент'].concat(m.cols.map(function (c) { return colName(c, m); }), ['Борги', 'На перевірці'], extra));
    studs.forEach(function (s, i) {
      lines.push([i + 1, s.name + (s.gone ? ' (не в списку)' : '')].concat(m.cols.map(function (c) { return cellVal(m, s, c).t; }), [s.debt.length, s.wait],
        debtOnly ? [s.debt.map(function (c) { return colName(c, m); }).join(', ')] : []));
    });
    if (debtOnly && !studs.length) lines.push(['', 'Боргів немає']);
    if (!debtOnly) lines.push(['', 'Здали'].concat(m.cols.map(function (c) { return c.need ? c.done + ' з ' + m.n : ''; }), ['', '']));
    return lines.map(function (l) { return l.map(csvCell).join(';'); });
  }
  function today() { return fmtDate(new Date()); }
  function saveCsv(name, lines) {
    if (!window.URL || !URL.createObjectURL) { say('Цей браузер не вміє зберігати файл.', true); return; }
    var url = URL.createObjectURL(new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    var a = document.createElement('a');
    a.href = url; a.download = name.replace(/[\\/:*?"<>|]+/g, ' ');
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  $('#jr-csv').addEventListener('click', function () {
    if (!jr) return;
    var g = jrGroup(), sb = $('#jr-fsubj').value, kd = $('#jr-fkind').value;
    jrLoadItems(g).then(function () {
      var m = matrixFor(g, sb, kd), dOnly = $('#jr-debt').checked;
      saveCsv((dOnly ? 'Борги ' : 'Журнал ') + g + (sb ? ' ' + sb : '') + (kd ? ' ' + kindName(kd) : '') + ' ' + today() + '.csv',
        [csvCell((dOnly ? 'Боржники: ' : 'Журнал: ') + g + (sb ? ', ' + sb : '') + ', станом на ' + today())].concat(csvGroup(m, dOnly)));
    });
  });
  $('#jr-csv-all').addEventListener('click', function () {
    if (!jr) return;
    var kd = $('#jr-fkind').value, dOnly = $('#jr-debt').checked;
    Promise.all(me.groups.map(jrLoadItems)).then(function () {
      var lines = [];
      me.groups.forEach(function (g) {
        var sb = SUBJ_DEFAULT[g] || '';
        var m = matrixFor(g, sb, kd);
        if (lines.length) lines.push('', '');
        lines.push(csvCell((dOnly ? 'Боржники: ' : 'Журнал: ') + g + (sb ? ', ' + sb : '') + ', станом на ' + today()));
        lines = lines.concat(csvGroup(m, dOnly));
      });
      saveCsv((dOnly ? 'Борги усі групи' : 'Журнал усі групи') + (kd ? ' ' + kindName(kd) : '') + ' ' + today() + '.csv', lines);
    });
  });

  /* --- відомість для класного керівника: один рядок на студента, файл Excel (.xlsx) --- */
  function gradeShare(x, scale) {
    var g = String(x.grade == null ? '' : x.grade).trim().replace(/,/g, '.');
    var m = /^(\d+(?:\.\d+)?)\s*(?:з|\/)\s*(\d+(?:\.\d+)?)$/i.exec(g);
    if (m) return Number(m[2]) > 0 ? Math.min(1, Number(m[1]) / Number(m[2])) : null;
    if (!/^\d+(?:\.\d+)?$/.test(g)) return null;
    var n = Number(g);
    if (String(x.id || '').indexOf('auto|') === 0 || x.source === 'авто') return n <= 5 ? n / 5 : null;
    if (n <= scale) return n / scale;
    return n <= 12 ? n / 12 : null;
  }
  function vedRows(m, scale) {
    return m.studs.filter(function (s) { return !s.gone; }).map(function (s) {
      var sh = [];
      m.cols.forEach(function (c) {
        var v = m.cells[s.email + '|' + c.key];
        if (!v) return;
        var last = null;
        v.forEach(function (x) { var r = gradeShare(x, scale); if (r !== null && (!last || new Date(x.date) >= new Date(last.date))) last = { date: x.date, r: r }; });
        if (last) sh.push(last.r);
      });
      var grade = '';
      if (sh.length) {
        var avg = sh.reduce(function (a, b) { return a + b; }, 0) / sh.length;
        grade = Math.max(scale === 5 ? 2 : 1, Math.round(avg * scale + 1e-9));
      }
      return { name: s.name, grade: grade, debt: s.debt.map(function (c) { return colName(c, m); }).join(', ') };
    });
  }
  // найпростіший запис .xlsx без бібліотек: zip без стиснення
  var CRC_T = null;
  function crc32(b) {
    if (!CRC_T) { CRC_T = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c >>> 0; } }
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < b.length; i++) crc = CRC_T[(crc ^ b[i]) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }
  function zipStore(files) {
    var enc = new TextEncoder(), parts = [], cd = [], off = 0;
    function u16(v) { return [v & 255, (v >>> 8) & 255]; }
    function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }
    files.forEach(function (f) {
      var name = enc.encode(f[0]), data = enc.encode(f[1]), crc = crc32(data);
      var head = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0));
      parts.push(new Uint8Array(head), name, data);
      cd.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(off))), name);
      off += head.length + name.length + data.length;
    });
    var cdLen = cd.reduce(function (a, b) { return a + b.length; }, 0);
    return new Blob(parts.concat(cd, [new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(cdLen), u32(off), u16(0)))]),
      { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  function xmlEsc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  // rows: [[{v, s}...]], s — номер стилю; cols — ширини; merges — ['A1:D1']
  function xlsxBlob(sheetName, cols, rows, merges) {
    var L = 'ABCDEFGHIJ';
    var sd = rows.map(function (r, i) {
      if (!r) return '';
      return '<row r="' + (i + 1) + '"' + (r.h ? ' ht="' + r.h + '" customHeight="1"' : '') + '>' + r.cells.map(function (c, j) {
        if (!c) return '';
        var ref = L[j] + (i + 1), st = c.s ? ' s="' + c.s + '"' : '';
        if (c.v === '' || c.v == null) return '<c r="' + ref + '"' + st + '/>';
        if (typeof c.v === 'number') return '<c r="' + ref + '"' + st + '><v>' + c.v + '</v></c>';
        return '<c r="' + ref + '"' + st + ' t="inlineStr"><is><t xml:space="preserve">' + xmlEsc(c.v) + '</t></is></c>';
      }).join('') + '</row>';
    }).join('');
    var X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
    var sheet = X + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>' +
      '<cols>' + cols.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols>' +
      '<sheetData>' + sd + '</sheetData>' +
      (merges.length ? '<mergeCells count="' + merges.length + '">' + merges.map(function (m) { return '<mergeCell ref="' + m + '"/>'; }).join('') + '</mergeCells>' : '') +
      '<pageMargins left="0.6" right="0.4" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/></worksheet>';
    var bd = '<border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/><diagonal/></border>';
    var styles = X + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<fonts count="4"><font><sz val="12"/><name val="Times New Roman"/></font><font><b/><sz val="14"/><name val="Times New Roman"/></font><font><b/><sz val="12"/><name val="Times New Roman"/></font><font><i/><sz val="11"/><name val="Times New Roman"/></font></fonts>' +
      '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE7ECF3"/><bgColor indexed="64"/></patternFill></fill></fills>' +
      '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' + bd + '</borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7">' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center"/></xf>' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center"/></xf>' +
      '<xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
      '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
      '<xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>' +
      '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>' +
      '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    return zipStore([
      ['[Content_Types].xml', X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
      ['_rels/.rels', X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', X + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + xmlEsc(sheetName.replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31)) + '" sheetId="1" r:id="rId1"/></sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
      ['xl/styles.xml', styles],
      ['xl/worksheets/sheet1.xml', sheet]
    ]);
  }
  function saveBlob(name, blob) {
    if (!window.URL || !URL.createObjectURL || !window.TextEncoder) { say('Цей браузер не вміє зберігати файл.', true); return; }
    var url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name.replace(/[\\/:*?"<>|]+/g, ' ');
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  function vedScale(g) { var v = ''; try { v = localStorage.getItem('vedScale|' + g) || ''; } catch (e) {} return v === '12' ? 12 : 5; }
  function vedSync() { if ($('#jr-ved-scale')) $('#jr-ved-scale').value = String(vedScale(jrGroup())); }
  $('#jr-ved-scale').addEventListener('change', function () { try { localStorage.setItem('vedScale|' + jrGroup(), $('#jr-ved-scale').value); } catch (e) {} });
  $('#jr-ved').addEventListener('click', function () {
    if (!jr) return;
    var g = jrGroup(), sb = $('#jr-fsubj').value, kd = $('#jr-fkind').value, scale = Number($('#jr-ved-scale').value) === 12 ? 12 : 5;
    jrLoadItems(g).then(function () {
      var m = matrixFor(g, sb, kd), rows = vedRows(m, scale);
      var C = function (v, s) { return { v: v, s: s }; };
      var out = [
        { cells: [C('Відомість успішності, група ' + g, 1), C('', 1), C('', 1), C('', 1)], h: 22 },
        { cells: [C((sb || 'Усі предмети') + (kd ? ', ' + kindName(kd).toLowerCase() : '') + ', станом на ' + today(), 2), C('', 2), C('', 2), C('', 2)] },
        null,
        { cells: [C('№', 3), C('Прізвище та ім\u2019я', 3), C('Оцінка', 3), C('Що доздати', 3)], h: 20 }
      ];
      rows.forEach(function (r, i) { out.push({ cells: [C(i + 1, 5), C(r.name, 4), C(r.grade, 5), C(r.debt || '—', 4)] }); });
      if (!rows.length) out.push({ cells: [C('', 4), C('У групі немає студентів', 4), C('', 5), C('', 4)] });
      var end = out.length + 1;
      out.push(null, { cells: [C('Оцінка: середнє за зданими роботами за ' + scale + '-бальною шкалою. Її можна виправити в цьому файлі.', 6), C('', 6), C('', 6), C('', 6)], h: 32 },
        null, { cells: [C(''), C('Викладач ______________________')] });
      saveBlob('Відомість ' + g + (sb ? ' ' + sb : '') + (kd ? ' ' + kindName(kd) : '') + ' ' + today() + '.xlsx',
        xlsxBlob('Відомість ' + g, [6, 34, 10, 60], out, ['A1:D1', 'A2:D2', 'A' + (end + 1) + ':D' + (end + 1)]));
    });
  });

  /* --- відкриття матеріалів за датою --- */
  function oOn() { return !!(me && me.opening); }
  function isoDay(d) { var p = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  function fmtDay(v) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v || ''); return m ? m[3] + '.' + m[2] + '.' + m[1] : String(v || ''); }
  function openNow(v) { return !v || (v !== 'закрито' && v <= isoDay(new Date())); }
  function openText(v) { return !v ? 'відкрито' : v === 'закрито' ? 'закрито' : openNow(v) ? 'відкрито з ' + fmtDay(v) : 'відкриється ' + fmtDay(v); }
  function openCls(v) { return openNow(v) ? 'op-open' : v === 'закрито' ? 'op-closed' : 'op-wait'; }
  var SEC_ORDER = ['lec', 'prac', 'zosh', 'test', 'extra'];
  var SEC_ONE = { lec: 'Лекція', prac: 'Практична', zosh: 'Зошит', test: 'Тест', extra: 'Додатково' };
  var opG = '', opDirty = {};
  function opGroup() { if (me.groups.indexOf(opG) < 0) opG = jrGroup(); return opG; }
  function opVal(g, i) { var k = g + '|' + i.id; return opDirty.hasOwnProperty(k) ? opDirty[k] : (i.open || ''); }
  function opRows(g) {
    var sb = $('#op-subj').value, sc = $('#op-sec').value;
    return (grpAll[g] || []).filter(function (i) { return (!sb || (i.subject || '') === sb) && (!sc || i.section === sc); })
      .sort(function (a, b) { return SEC_ORDER.indexOf(a.section) - SEC_ORDER.indexOf(b.section) || a.n - b.n; });
  }
  function opInfo() {
    var n = Object.keys(opDirty).length;
    $('#op-save').textContent = n ? 'Зберегти зміни (' + n + ')' : 'Зберегти';
    if (n) $('#op-info').textContent = 'Зміни ще не збережені.';
  }
  function renderOpen() {
    if (!oOn()) return;
    var g = opGroup();
    $('#op-groups').innerHTML = me.groups.map(function (x) {
      return '<button type="button" data-og="' + esc(x) + '"' + (x === g ? ' class="on" aria-pressed="true"' : ' aria-pressed="false"') + '>' + esc(x) + '</button>';
    }).join('');
    if (!grpAll[g]) {
      $('#op-body').innerHTML = ''; $('#op-empty').hidden = true;
      $('#op-info').textContent = 'Завантажую матеріали групи…';
      grpLoad(g).then(function (l) {
        if (opGroup() !== g || admTab !== 'open') return;
        if (!l) { $('#op-info').textContent = 'Не вдалося завантажити матеріали. Спробуйте ще раз.'; return; }
        $('#op-info').textContent = ''; renderOpen();
      });
      return;
    }
    var subs = {};
    grpAll[g].forEach(function (i) { subs[i.subject || ''] = 1; });
    var sl = Object.keys(subs).sort(function (a, b) { return a.localeCompare(b, 'uk'); });
    setSel($('#op-subj'), (sl.length > 1 ? '<option value="">Усі предмети</option>' : '') +
      sl.map(function (s) { return '<option value="' + esc(s) + '">' + esc(s || 'Без предмета') + '</option>'; }).join(''),
      $('#op-subj').value, SUBJ_DEFAULT[g] || sl[0] || '');
    var rows = opRows(g);
    $('#op-empty').hidden = rows.length > 0;
    $('#op-body').innerHTML = rows.map(function (i) {
      var v = opVal(g, i), dirty = opDirty.hasOwnProperty(g + '|' + i.id);
      return '<tr data-id="' + esc(i.id) + '"' + (dirty ? ' class="op-changed"' : '') + '><td><span class="op-kind">' + esc(SEC_ONE[i.section] || '') + '</span> ' + esc(i.title) + '</td>' +
        '<td class="op-st ' + openCls(v) + '">' + esc(openText(v)) + '</td>' +
        '<td><input class="op-d" type="date" value="' + (/^\d{4}-/.test(v) ? v : '') + '" aria-label="Відкрити з: ' + esc(i.title) + '"></td>' +
        '<td class="op-act"><button type="button" data-op="now">Відкрити зараз</button> <button type="button" data-op="close">Закрити</button></td></tr>';
    }).join('');
    var fromKeep = $('#op-from').value;
    setSel($('#op-from'), rows.map(function (i, n) { return '<option value="' + n + '">' + esc((SEC_ONE[i.section] || '') + ': ' + i.title) + '</option>'; }).join(''), fromKeep, '0');
    if (!$('#op-start').value) $('#op-start').value = isoDay(new Date());
    opInfo();
  }
  function opSet(id, v) {
    var g = opGroup(), it = null;
    (grpAll[g] || []).forEach(function (i) { if (i.id === id) it = i; });
    if (!it) return;
    var k = g + '|' + id;
    if (v === (it.open || '')) delete opDirty[k]; else opDirty[k] = v;
  }
  $('#op-groups').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-og]');
    if (!b) return;
    opG = b.getAttribute('data-og');
    $('#op-subj').innerHTML = ''; $('#op-from').innerHTML = '';
    renderOpen();
  });
  $('#op-subj').addEventListener('change', function () { $('#op-from').innerHTML = ''; renderOpen(); });
  $('#op-sec').addEventListener('change', function () { $('#op-from').innerHTML = ''; renderOpen(); });
  $('#op-body').addEventListener('change', function (e) {
    var inp = e.target.closest('.op-d');
    if (!inp) return;
    opSet(inp.closest('tr').getAttribute('data-id'), inp.value || '');
    renderOpen();
  });
  $('#op-body').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-op]');
    if (!b) return;
    opSet(b.closest('tr').getAttribute('data-id'), b.getAttribute('data-op') === 'close' ? 'закрито' : '');
    renderOpen();
  });
  $('#op-fill').addEventListener('click', function () {
    var g = opGroup(), rows = opRows(g), from = +$('#op-from').value || 0;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec($('#op-start').value || '');
    if (!m) { say('Вкажіть першу дату.', true); return; }
    var step = Math.max(1, Math.min(60, parseInt($('#op-step').value, 10) || 7));
    var per = Math.max(1, Math.min(20, parseInt($('#op-per').value, 10) || 1));
    var n = 0;
    rows.slice(from).forEach(function (i, j) {
      var d = new Date(+m[1], +m[2] - 1, +m[3] + Math.floor(j / per) * step);
      opSet(i.id, isoDay(d)); n++;
    });
    renderOpen();
    $('#op-info').textContent = 'Дати розставлено: ' + n + '. Перевірте й натисніть «Зберегти».';
  });
  $('#op-save').addEventListener('click', function () {
    var by = {};
    Object.keys(opDirty).forEach(function (k) {
      var i = k.indexOf('|'), g = k.slice(0, i), id = k.slice(i + 1), t = '';
      (grpAll[g] || []).forEach(function (x) { if (x.id === id) t = x.title; });
      (by[g] = by[g] || []).push({ id: id, open: opDirty[k], title: t });
    });
    var gs = Object.keys(by);
    if (!gs.length) { $('#op-info').textContent = 'Змін немає.'; return; }
    var total = 0, gcN = 0, gcE = '';
    gs.reduce(function (p, g) {
      return p.then(function () {
        return api('admin_open', { group: g, list: by[g] }).then(function (r) {
          var om = (r && r.open) || {};
          (grpAll[g] || []).forEach(function (x) { x.open = om[x.id] || ''; });
          delete jrItems[g];
          if (viewGroup === g && items && items.length) { items.forEach(function (x) { if (om.hasOwnProperty(x.id) || x.open) x.open = om[x.id] || ''; }); cacheSave(); if (curView === 'v-home') renderHome(); }
          by[g].forEach(function (x) { delete opDirty[g + '|' + x.id]; });
          total += by[g].length;
          gcN += (r && r.gclass) || 0;
          if (r && r.gclassErr) gcE = r.gclassErr;
        });
      });
    }, Promise.resolve()).then(function () {
      renderOpen();
      var gcT = gcN ? ' У Google Клас додано завдань: ' + gcN + '.' : (gcE ? ' Google Клас не прийняв завдання, подробиці у вкладці «Google Клас».' : '');
      $('#op-info').textContent = 'Збережено: ' + total + '. Студенти бачать матеріали за новими датами.' + gcT;
      say('Дати відкриття збережено: ' + total + '.' + gcT);
    }).catch(function (err) { renderOpen(); fail(err); });
  });

  $('#jr-body').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-row]');
    if (!b) return;
    var isTest = b.getAttribute('data-test') === '1';
    var q = isTest ? 'Видалити результат тесту? Студент зможе пройти цей тест ще раз.' : 'Видалити цю оцінку?';
    if (!window.confirm(q)) return;
    api('admin_grade_del', { row: +b.getAttribute('data-row'), id: b.getAttribute('data-id'), email: b.getAttribute('data-email') }).then(function () {
      say(isTest ? 'Результат тесту видалено. Студент може пройти тест знову.' : 'Оцінку видалено.');
      loadJournal();
    }).catch(function (err) {
      if (err && err.message === 'NOT_FOUND') { say('Журнал змінився. Оновлюю список.', true); loadJournal(); } else fail(err);
    });
  });

  /* ---------- меню ---------- */
  $('#nav-home').addEventListener('click', function (e) { e.preventDefault(); loadLectures(); });
  $('#nav-admin').addEventListener('click', function (e) { e.preventDefault(); showAdmin(); });
  $('#nav-logout').addEventListener('click', function (e) { e.preventDefault(); logout(''); });

  /* ---------- Google Клас ----------
     Вкладка видна, коли сервер каже me.gclass (служба Класу ввімкнена). */
  function gOn() { return !!(me && me.gclass); }
  var gc = null;
  function loadGclass() {
    if (!gOn()) return;
    $('#gc-state').className = 'gc-state muted';
    $('#gc-state').textContent = 'Завантажую ваші класи з Google Класу…';
    api('admin_class', null, true).then(function (r) { gc = r; renderGclass(); })
      .catch(function (err) { $('#gc-state').textContent = 'Не вдалося отримати дані. Спробуйте ще раз.'; fail(err); });
  }
  function gcWhen(v) {
    var d = new Date(v);
    if (!v || isNaN(d)) return '';
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return fmtDate(v) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function renderGclass() {
    var r = gc, st = $('#gc-state'), view = !!me.isExpert || !!(r && r.test);
    if (!r) return;
    $('#gc-wrap').hidden = $('#gc-savebar').hidden = !r.ready;
    if (view) $('#gc-savebar').hidden = true;
    if (!r.on || !r.ready) {
      st.className = 'gc-state gc-warn';
      st.textContent = !r.on ? 'Служба Google Класу на сервері ще не ввімкнена.'
        : 'Сайт ще не має дозволу на ваш Google Клас. Дозвіл дається один раз у редакторі скрипта: функція classSetup.';
    } else if (r.paused) {
      st.className = 'gc-state gc-warn';
      st.textContent = 'Зв\'язок із Google Класом вимкнено: сайт нічого не публікує в Клас і не передає оцінки. Класи груп збережено. Щоб увімкнути, один раз виконайте classSetup у редакторі скрипта.';
    } else {
      var every = r.often ? 'кожні 15 хвилин' : 'щогодини';
      var parts = [r.test ? 'Пробний режим: зв\'язок працює лише для групи ' + r.test.group + ' з класом «' + String(r.test.name || '').trim() + '». Інші групи й справжні класи вимкнені. Вимкнути пробний режим: classTestOff у редакторі скрипта.' : 'Підключено.'];
      parts.push('Відкриті вами вручну роботи йдуть у Клас одразу, а відкриті за датою сайт публікує ' + every + ' з 7:00 до 22:00.');
      if (r.often) parts.push('Оцінки за практичні й тести сайт передає в Клас ' + every + ' і повертає роботу студенту.');
      if (!r.trigger) parts.push('Перевірка за розкладом ще не налаштована: один раз виконайте classSetup у редакторі скрипта.');
      if (r.err && r.err.msg) parts.push('Остання помилка ' + gcWhen(r.err.at) + (r.err.group ? ', ' + r.err.group : '') + (r.err.title ? ', «' + r.err.title + '»' : '') + ': ' + r.err.msg + '. Сайт спробує ще раз.');
      st.className = 'gc-state' + (r.trigger && !(r.err && r.err.msg) ? '' : ' gc-warn');
      st.textContent = parts.join(' ');
    }
    var opts = function (sel) {
      return '<option value="">Не публікувати</option>' + (r.courses || []).map(function (c) {
        return '<option value="' + esc(c.id) + '"' + (c.id === sel ? ' selected' : '') + '>' + esc(c.name + (c.section ? ' · ' + c.section : '')) + '</option>';
      }).join('');
    };
    $('#gc-body').innerHTML = (r.groups || []).map(function (g) {
      var m = (r.map || {})[g], sel = m ? m.id : '';
      return '<tr data-g="' + esc(g) + '"' + (m && m.guess ? ' class="gc-guess"' : '') + '><td>' + esc(g) + '</td><td><select aria-label="Клас для групи ' + esc(g) + '"' + (view ? ' disabled' : '') + '>' + opts(sel) + '</select>' +
        (m && m.guess ? '<span class="gc-hint">Знайдено за назвою. Натисніть «Зберегти», щоб підключити.</span>' : '') + '</td></tr>';
    }).join('');
    var anyGuess = (r.groups || []).some(function (g) { var m = (r.map || {})[g]; return m && m.guess; });
    $('#gc-info').textContent = anyGuess ? 'Є не збережені зміни.' : '';
    var gr = r.grades || {}, gl = [];
    if (gr.sent) gl.push('Оцінок передано в Клас: ' + gr.sent + '.');
    if (gr.missing) gl.push('Не знайдено в класі студентів: ' + gr.missing + ' (у Класі інша пошта або студент ще не приєднався; сайт пробує знову раз на добу).');
    if (gr.failed) gl.push('Не вдалося передати: ' + gr.failed + ', сайт спробує ще раз.');
    $('#gc-grades').textContent = gl.join(' ');
    $('#gc-grades').hidden = !gl.length;
    var log = r.log || [];
    $('#gc-log-h').hidden = !log.length;
    $('#gc-log').innerHTML = log.map(function (x) {
      return '<li><span class="gc-when">' + esc(gcWhen(x.at)) + '</span>' + esc(x.group) + ': ' + esc(x.title) +
        (x.topic ? ' <span class="gc-topic">' + esc(x.topic) + '</span>' : '') +
        (/^https:\/\/classroom\.google\.com\//.test(x.link) ? ' · <a href="' + esc(x.link) + '" target="_blank" rel="noopener">у Класі</a>' : '') + '</li>';
    }).join('');
  }
  $('#gc-body').addEventListener('change', function (e) {
    var tr = e.target.closest('tr');
    if (tr) tr.classList.remove('gc-guess');
    $('#gc-info').textContent = 'Є не збережені зміни.';
  });
  $('#gc-save').addEventListener('click', function () {
    var list = Array.prototype.map.call($('#gc-body').querySelectorAll('tr[data-g]'), function (tr) {
      return { group: tr.getAttribute('data-g'), id: tr.querySelector('select').value };
    });
    api('admin_class_set', { list: list }).then(function (r) {
      gc = r; renderGclass();
      $('#gc-info').textContent = 'Збережено. Нові відкриті роботи підуть у вибрані класи.';
      say('Класи для груп збережено.');
    }).catch(fail);
  });

  /* ---------- сповіщення на телефон ----------
     Показуємо, лише коли сервер каже me.push (викладач уже налаштував ключ). */
  function pOn() { return !!(me && me.push); }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, String(v)); } catch (e) {} }
  var pushChecked = false;

  function pushBox() {
    var el = $('#push-box');
    if (!el || !me) return;
    var P = window.MechPush;
    if (!pOn() || !P || me.isExpert || (!me.isOwner && !me.student)) { el.hidden = true; return; }
    var st = P.state();
    var what = me.isOwner ? 'коли студент здасть роботу' : 'про нові лекції, практичні та оцінки';
    if (st === 'ok' && Notification.permission === 'granted' && lsGet('pushOn') === '1') {
      el.className = 'push-box pb-on';
      el.innerHTML = 'Сповіщення увімкнено · <button type="button" class="pb-link" data-pb="off">Вимкнути</button>';
      el.hidden = false;
      pushRefresh();
      return;
    }
    var later = +(lsGet('pushLater') || 0);
    if (st === 'no' || (later && Date.now() - later < 14 * 864e5)) { el.hidden = true; return; }
    var btns;
    el.className = 'push-box';
    if (st === 'ios-install') {
      btns = '<button type="button" class="btn" data-pb="install">Як встановити</button>';
      el.innerHTML = '<p>Щоб отримувати сповіщення ' + what + ' на iPhone, спершу встановіть сайт як застосунок.</p>';
    } else if (st === 'denied') {
      btns = '';
      el.innerHTML = '<p>Сповіщення для цього сайту заборонені в налаштуваннях браузера. Дозвольте їх там і оновіть сторінку.</p>';
    } else {
      btns = '<button type="button" class="btn" data-pb="on">Увімкнути сповіщення</button>';
      el.innerHTML = '<p>Увімкніть сповіщення, і телефон підкаже ' + what + '.</p>';
    }
    el.innerHTML += '<div class="pb-row">' + btns + '<button type="button" class="btn btn-ghost" data-pb="later">' + (btns ? 'Не зараз' : 'Зрозуміло') + '</button></div>';
    el.hidden = false;
  }

  // Раз за відкриття сторінки: якщо адреса пристрою змінилася або давно не оновлювали, тихо повідомляємо сервер
  function pushRefresh() {
    if (pushChecked || !token) return;
    pushChecked = true;
    window.MechPush.getToken(false).then(function (tok) {
      if (tok === lsGet('pushTok') && Date.now() - (+(lsGet('pushSent') || 0)) < 7 * 864e5) return;
      return api('push_sub', { pushToken: tok, device: window.MechPush.device() }, true).then(function () {
        lsSet('pushTok', tok); lsSet('pushSent', Date.now());
      });
    }).catch(function () {});
  }

  function pushEnable(btn) {
    var P = window.MechPush;
    if (btn) btn.disabled = true;
    P.getToken(true).then(function (tok) {
      return api('push_sub', { pushToken: tok, device: P.device() }).then(function () {
        lsSet('pushTok', tok); lsSet('pushSent', Date.now()); lsSet('pushOn', '1'); lsSet('pushLater', null);
        pushChecked = true;
        pushBox();
        if (window.MechApp) window.MechApp.toast('Сповіщення увімкнено');
      });
    }).catch(function (err) {
      var m = err && err.message;
      if (btn) btn.disabled = false;
      if (m === 'PUSH_LATER') return;
      if (m === 'PUSH_DENIED') { pushBox(); return; }
      if (m === 'AUTH') { fail(err); return; }
      say(ERR[m] || ERR.PUSH_NO_TOKEN, true);
    });
  }

  function pushDisable() {
    var tok = lsGet('pushTok');
    lsSet('pushOn', null); lsSet('pushTok', null); lsSet('pushSent', null);
    lsSet('pushLater', Date.now());
    pushBox();
    (tok ? api('push_unsub', { pushToken: tok }, true) : Promise.resolve()).catch(function () {}).then(function () {
      if (window.MechPush) window.MechPush.dropToken();
    });
    if (window.MechApp) window.MechApp.toast('Сповіщення вимкнено');
  }

  // Під час виходу: цей пристрій більше не отримує сповіщень для цього облікового запису
  function pushForget() {
    var tok = lsGet('pushTok');
    if (!tok || !token) return;
    lsSet('pushOn', null); lsSet('pushTok', null); lsSet('pushSent', null);
    pushChecked = false;
    api('push_unsub', { pushToken: tok }, true).catch(function () {}).then(function () {
      if (window.MechPush) window.MechPush.dropToken();
    });
  }

  $('#push-box').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-pb]');
    if (!b) return;
    var a = b.getAttribute('data-pb');
    if (a === 'on') pushEnable(b);
    else if (a === 'off') pushDisable();
    else if (a === 'install' && window.MechApp) window.MechApp.install();
    else if (a === 'later') { lsSet('pushLater', Date.now()); pushBox(); }
  });
  // app.js підвантажується трохи пізніше за цей файл
  document.addEventListener('DOMContentLoaded', function () { if (me && !$('#v-home').hidden) pushBox(); });

  /* вкладка викладача «Сповіщення» */
  function loadPushInfo() {
    $('#pu-info').textContent = '';
    $('#pu-send').disabled = !!(me && me.isExpert);
    api('admin_push_info', null, true).then(function (r) {
      var subs = r.subs || {}, total = r.total || {};
      $('#pu-groups').innerHTML = (r.groups || me.groups || []).map(function (g) {
        return '<label><input type="checkbox" value="' + esc(g) + '"> ' + esc(g) +
          ' <span class="muted">(увімкнули ' + (subs[g] || 0) + ' з ' + (total[g] || 0) + ')</span></label>';
      }).join('');
      $('#pu-me').textContent = r.teacherDevices
        ? 'Ваших пристроїв зі сповіщеннями про здані роботи: ' + r.teacherDevices + '.'
        : 'Щоб отримувати сповіщення про здані роботи, увімкніть їх на своєму телефоні на головній сторінці кабінету.';
    }).catch(function (err) { if (err && err.message === 'AUTH') fail(err); else $('#pu-info').textContent = ERR[err.message] || ('Помилка: ' + err.message); });
  }

  $('#pu-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var groups = [].map.call(document.querySelectorAll('#pu-groups input:checked'), function (i) { return i.value; });
    var text = ($('#pu-text').value || '').trim();
    var info = $('#pu-info');
    if (!groups.length) { info.textContent = 'Оберіть хоча б одну групу.'; return; }
    if (text.length < 2) { info.textContent = ERR.BAD_TEXT; return; }
    $('#pu-send').disabled = true;
    info.textContent = 'Надсилаємо…';
    api('admin_push', { groups: groups, text: text }, true).then(function (r) {
      info.textContent = r.people ? 'Надіслано ' + r.people + ' студентам.' : 'Ніхто з вибраних груп ще не увімкнув сповіщення.';
      if (r.people) $('#pu-text').value = '';
    }).catch(function (err) {
      if (err && err.message === 'AUTH') { fail(err); return; }
      info.textContent = ERR[err.message] || ('Помилка: ' + err.message);
    }).then(function () { $('#pu-send').disabled = !!(me && me.isExpert); });
  });

  /* ---------- запуск ---------- */
  if (/[?&]demo=loader/.test(location.search)) {
    var dl = 0;
    (function tick() {
      lastLoader = -1; var ico = $('#loader-ico'); ico.innerHTML = LOADERS[dl % LOADERS.length](); dl++;
      $('#loader').hidden = false; setTimeout(tick, 2500);
    })();
    show('v-login');
  } else if (/[?&]demo=task/.test(location.search)) {
    demoTask();
  } else if (/[?&]demo=rating/.test(location.search)) {
    demoRating();
  } else if (token) {
    boot();
    initGoogle();
  } else {
    show('v-login');
    initGoogle();
  }

  // поля зі списком підказок: при вході показуємо весь список, а не лише збіги з уже вписаним
  (function () {
    [].forEach.call(document.querySelectorAll('input[list]'), function (inp) {
      var keep = '';
      inp.addEventListener('focus', function () { keep = inp.value; if (keep) { inp.value = ''; } });
      inp.addEventListener('blur', function () { if (!inp.value && keep) { inp.value = keep; } keep = ''; });
      inp.addEventListener('input', function () { keep = ''; });
    });
  })();
})();
