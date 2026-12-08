/* Завдання-квести: графічна сцена, предмети, на які можна натискати, і таймер.
   Правильну відповідь у цьому файлі не зберігаємо: її перевіряє сервер і він же рахує час. */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var INK = '#12284a';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function mmss(sec) {
    sec = Math.max(0, Math.floor(sec));
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  // Перша хвилина = максимум; далі лінійно до мінімуму на ліміті; після ліміту = 0 (як на сервері)
  function pointsNow(info, sec) {
    if (sec <= 60) return info.max;
    if (sec > info.limit) return 0;
    return Math.round(info.max - (info.max - info.min) * (sec - 60) / Math.max(1, info.limit - 60));
  }

  /* ---------- оболонка: таймер, підписи, результат ---------- */
  function run(box, info, ctx) {
    box.innerHTML =
      '<div class="tk-bar">' +
        '<div><small>Час</small><b class="tk-time">00:00</b></div>' +
        '<div><small>Ліміт</small><b>' + mmss(info.limit) + '</b></div>' +
        '<div><small>Бали зараз</small><b class="tk-pts">' + info.max + '</b></div>' +
      '</div>' +
      '<p class="tk-rule muted">' + (info.owner ? 'Режим викладача: без обмеження часу, бали не записуються. ' : '') + 'Перша хвилина: ' + info.max + ' балів, далі менше, на ліміті ' + info.min + ', після ліміту 0.</p>' +
      '<div class="tk-stage"></div>' +
      '<p class="tk-say" role="status" aria-live="polite"></p>' +
      '<div class="tk-modal" hidden><div class="tk-modal-box"><button type="button" class="tk-x" aria-label="Закрити">×</button><div class="tk-modal-body"></div></div></div>';

    var started = Date.now() - (info.elapsed || 0) * 1000;
    var stopped = false;
    var timeEl = box.querySelector('.tk-time'), ptsEl = box.querySelector('.tk-pts');
    var say = box.querySelector('.tk-say');
    var modal = box.querySelector('.tk-modal'), mbody = box.querySelector('.tk-modal-body');

    function elapsed() { return (Date.now() - started) / 1000; }
    function tick() {
      if (stopped) return;
      var e = elapsed();
      if (e > info.limit && !expiring && !info.owner) { expire(); return; }
      timeEl.textContent = mmss(e);
      ptsEl.textContent = pointsNow(info, e);
      box.classList.toggle('tk-late', e > 60);
    }
    var expiring = false;
    function expire() {
      expiring = true;
      var done = function (r) { api.finish({ seconds: (r && r.seconds) || info.limit, points: 0, expired: true, preview: r && r.preview }); };
      ctx.submit('').then(done).catch(function () { done(null); });
    }
    var timer = setInterval(function () { if (!box.isConnected) { clearInterval(timer); return; } tick(); }, 500);
    tick();

    /* підказка біля предмета, на який натиснули */
    var stageEl = box.querySelector('.tk-stage'), bubble = document.createElement('div'), bubbleTimer = null, lastHit = null;
    bubble.className = 'tk-bubble'; bubble.hidden = true; stageEl.appendChild(bubble);
    stageEl.addEventListener('click', function (e) {
      var t = e.target.closest ? (e.target.closest('[data-id]') || e.target) : e.target;
      var r = t.getBoundingClientRect ? t.getBoundingClientRect() : null, sr = stageEl.getBoundingClientRect();
      if (r && r.width && e.target !== stageEl) lastHit = { x: r.left - sr.left, y: r.top - sr.top, w: r.width, h: r.height, sw: sr.width, sh: sr.height };
      bubble.hidden = true;
    }, true);
    function showBubble(t) {
      clearTimeout(bubbleTimer);
      if (!t || !lastHit) { bubble.hidden = true; return; }
      if (bubble.parentNode !== stageEl) stageEl.appendChild(bubble);
      bubble.textContent = t; bubble.hidden = false;
      var bw = Math.min(260, lastHit.sw - 16);
      bubble.style.width = bw + 'px';
      var bh = bubble.offsetHeight, cx = lastHit.x + lastHit.w / 2;
      var left = Math.max(8, Math.min(lastHit.sw - bw - 8, cx - bw / 2));
      var top = lastHit.y - bh - 12, below = false;
      if (top < 6) { top = lastHit.y + lastHit.h + 12; below = true; }
      if (top + bh > lastHit.sh - 4) top = Math.max(6, lastHit.sh - bh - 4);
      bubble.style.left = left + 'px'; bubble.style.top = top + 'px';
      bubble.className = 'tk-bubble' + (below ? ' tk-below' : '');
      bubble.style.setProperty('--ax', Math.max(14, Math.min(bw - 14, cx - left)) + 'px');
      bubbleTimer = setTimeout(function () { bubble.hidden = true; }, 7000);
    }

    var api = {
      info: info,
      elapsed: elapsed,
      say: function (t) { say.textContent = t || ''; showBubble(t); },
      modal: function (html) { mbody.innerHTML = html; modal.hidden = false; return mbody; },
      close: function () { modal.hidden = true; mbody.innerHTML = ''; },
      stop: function () { stopped = true; clearInterval(timer); },
      stage: box.querySelector('.tk-stage'),
      submit: ctx.submit
    };
    box.querySelector('.tk-x').addEventListener('click', api.close);
    modal.addEventListener('click', function (e) { if (e.target === modal) api.close(); });

    api.finish = function (r) {
      api.stop();
      timeEl.textContent = mmss(r.seconds);
      ptsEl.textContent = r.points;
      var card = api.modal(
        (r.expired ? '<h3>Час вийшов</h3>' : '<h3>Готово!</h3>') +
        '<p class="tk-res">' + (r.expired ? 'Ліміт: ' : 'Ваш час: ') + '<b>' + mmss(r.seconds) + '</b></p>' +
        '<p class="tk-res">Бали: <b>' + r.points + '</b></p>' +
        (r.preview ? '<p class="muted">Це тестовий прохід викладача: бали не записано.</p>' : '<p class="muted">Бали вже в рейтингу. Повторно за цей квест бали не нараховуються.</p>') +
        '<button type="button" class="btn" data-act="list">До списку завдань</button>');
      card.querySelector('[data-act="list"]').addEventListener('click', function () { ctx.back(); });
      box.querySelector('.tk-x').hidden = true;
    };

    var scene = SCENES[info.id];
    if (!scene) { api.stage.innerHTML = '<p class="muted">Це завдання ще готується.</p>'; return api; }
    if (info.done) {
      api.stage.innerHTML = '<p class="muted">Ви вже пройшли це завдання.</p>';
      api.finish({ seconds: info.seconds, points: info.points });
      return api;
    }
    scene(api);
    return api;
  }

  /* ---------- завдання 1: «Майстерня» ---------- */
  var SCENES = {};

  SCENES.z1 = function (g) {
    var lit = false, opened = false, foundLoad = false, hasKey = false, knowsCode = false;
    var h = '<svg viewBox="0 0 800 480" class="tk-svg" role="group" aria-label="Темна майстерня інженера">' +
      '<defs>' +
        '<radialGradient id="glow" cx="50%" cy="22%" r="62%"><stop offset="0" stop-color="#ffd98a" stop-opacity="0.55"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient>' +
        '<linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3c4e52"/><stop offset="1" stop-color="#2a383c"/></linearGradient>' +
      '</defs>' +
      // стіна й підлога
      '<rect width="800" height="480" fill="url(#wall)"/>' +
      '<rect y="360" width="800" height="120" fill="#4a3424"/>' +
      '<g stroke="#2e1f14" stroke-width="2"><line x1="0" y1="392" x2="800" y2="392"/><line x1="0" y1="428" x2="800" y2="428"/><line x1="0" y1="466" x2="800" y2="466"/>' +
      '<line x1="160" y1="360" x2="120" y2="480"/><line x1="360" y1="360" x2="350" y2="480"/><line x1="560" y1="360" x2="580" y2="480"/><line x1="720" y1="360" x2="760" y2="480"/></g>' +
      '<rect y="352" width="800" height="10" fill="#22302f"/>' +

      // вікно
      '<g class="tk-hot" data-id="window"><rect x="470" y="60" width="120" height="130" fill="#0b1830" stroke="#a9b6b0" stroke-width="6"/>' +
        '<line x1="530" y1="60" x2="530" y2="190" stroke="#a9b6b0" stroke-width="4"/><line x1="470" y1="125" x2="590" y2="125" stroke="#a9b6b0" stroke-width="4"/>' +
        '<circle cx="500" cy="95" r="14" fill="#f4eecb"/><circle cx="506" cy="91" r="12" fill="#0b1830"/>' +
        '<circle cx="560" cy="85" r="1.8" fill="#fff"/><circle cx="545" cy="160" r="1.8" fill="#fff"/><circle cx="575" cy="140" r="1.8" fill="#fff"/></g>' +

      // плакат-креслення
      '<g class="tk-hot" data-id="poster"><rect x="60" y="80" width="180" height="125" fill="#1d4e7a" stroke="#d9e6ef" stroke-width="3"/>' +
        '<g stroke="#d9e6ef" stroke-width="2" fill="none"><line x1="82" y1="150" x2="218" y2="150"/><polygon points="82,150 76,166 88,166" fill="#d9e6ef"/><polygon points="218,150 212,166 224,166" fill="#d9e6ef"/>' +
        '<line x1="128" y1="108" x2="128" y2="146"/><polygon points="128,148 123,138 133,138" fill="#d9e6ef"/><line x1="82" y1="182" x2="218" y2="182"/></g>' +
        '<text x="150" y="196" text-anchor="middle" font-size="11" fill="#d9e6ef">креслення</text></g>' +

      // годинник
      '<g class="tk-hot" data-id="clock"><circle cx="330" cy="120" r="36" fill="#e9e1c9" stroke="#5a3a1b" stroke-width="6"/>' +
        '<g stroke="#3a2a14" stroke-width="2"><line x1="330" y1="92" x2="330" y2="98"/><line x1="330" y1="142" x2="330" y2="148"/><line x1="302" y1="120" x2="308" y2="120"/><line x1="352" y1="120" x2="358" y2="120"/></g>' +
        '<line x1="330" y1="120" x2="330" y2="100" stroke="#3a2a14" stroke-width="3" stroke-linecap="round"/><line class="tk-hand" x1="330" y1="120" x2="346" y2="120" stroke="#3a2a14" stroke-width="2" stroke-linecap="round"/>' +
        '<g class="tk-pend"><line x1="330" y1="158" x2="330" y2="190" stroke="#5a3a1b" stroke-width="2"/><circle cx="330" cy="196" r="7" fill="#b88a2a" stroke="#5a3a1b" stroke-width="2"/></g></g>' +

      // шестерні на полиці
      '<g class="tk-hot" data-id="gears"><rect x="180" y="262" width="180" height="8" fill="#6b4a2a"/>' +
        '<circle cx="225" cy="244" r="17" fill="#7d8b8e" stroke="#2c3a3d" stroke-width="3"/><circle cx="225" cy="244" r="5" fill="#2c3a3d"/>' +
        '<circle cx="270" cy="250" r="11" fill="#9aa7a9" stroke="#2c3a3d" stroke-width="3"/><circle cx="270" cy="250" r="3.5" fill="#2c3a3d"/>' +
        '<rect x="300" y="238" width="34" height="24" fill="#8b6a3f" stroke="#3a2a14" stroke-width="2"/></g>' +

      // лампа
      '<g class="tk-lamp-g" data-id="lamp"><line x1="400" y1="0" x2="400" y2="70" stroke="#222" stroke-width="3"/>' +
        '<path d="M376 100 Q400 56 424 100 Z" fill="#6e7d4f" stroke="#222" stroke-width="3"/>' +
        '<circle class="tk-bulb" cx="400" cy="104" r="9" fill="#fff4bd"/></g>' +

      // сейф
      '<g data-id="safe"><rect x="520" y="248" width="150" height="120" fill="#58646a" stroke="#1d272c" stroke-width="4"/>' +
        '<g class="tk-hot" data-id="safe"><g class="tk-safe-door"><rect x="530" y="258" width="130" height="100" fill="#6c7a80" stroke="#1d272c" stroke-width="3"/>' +
        '<rect x="548" y="276" width="46" height="24" fill="#0e1a14" stroke="#1d272c" stroke-width="2"/><text class="tk-led" x="571" y="294" text-anchor="middle" font-size="16" font-family="monospace" fill="#5dff9a">----</text>' +
        '<circle cx="625" cy="320" r="17" fill="#8a989e" stroke="#1d272c" stroke-width="3"/><line x1="625" y1="320" x2="625" y2="305" stroke="#1d272c" stroke-width="4"/>' +
        '<g fill="#aab6bb"><circle cx="556" cy="318" r="4"/><circle cx="570" cy="318" r="4"/><circle cx="584" cy="318" r="4"/><circle cx="556" cy="332" r="4"/><circle cx="570" cy="332" r="4"/><circle cx="584" cy="332" r="4"/></g></g>' +
        '<g class="tk-safe-in" opacity="0"><rect x="532" y="260" width="126" height="96" fill="#151c1f"/>' +
        '<g transform="translate(560 300)" fill="#f5a300" stroke="#8a5a00" stroke-width="2"><circle cx="0" cy="0" r="9" fill="none" stroke-width="5"/><rect x="8" y="-3" width="34" height="6"/><rect x="30" y="3" width="5" height="9"/><rect x="38" y="3" width="5" height="12"/></g></g></g></g>' +

      // ящик з інструментами
      '<g class="tk-hot" data-id="toolbox"><rect x="210" y="392" width="150" height="62" rx="4" fill="#b5392b" stroke="#4e130d" stroke-width="4"/>' +
        '<rect x="205" y="384" width="160" height="14" rx="3" fill="#cf4b3b" stroke="#4e130d" stroke-width="3"/>' +
        '<path d="M255 384 q0 -22 20 -22 h20 q20 0 20 22" fill="none" stroke="#4e130d" stroke-width="5"/></g>' +

      // двері
      '<g class="tk-hot" data-id="door"><rect x="712" y="130" width="86" height="232" fill="#5f4529" stroke="#2c1d0e" stroke-width="5"/>' +
        '<rect class="tk-door-open" x="720" y="138" width="70" height="216" fill="#0b0f12"/>' +
        '<rect x="728" y="150" width="54" height="80" fill="none" stroke="#3a2a14" stroke-width="3"/><rect x="728" y="244" width="54" height="100" fill="none" stroke="#3a2a14" stroke-width="3"/>' +
        '<circle cx="730" cy="248" r="6" fill="#c9a24a" stroke="#4a3510" stroke-width="2"/>' +
        '<text x="755" y="122" text-anchor="middle" font-size="13" fill="#d9e6ef" font-weight="700">ВИХІД</text></g>' +

      // світло
      '<rect class="tk-glow" width="800" height="480" fill="url(#glow)" opacity="0" pointer-events="none"/>' +
      '<rect class="tk-dark" width="800" height="480" fill="#04080c" opacity="0.86" pointer-events="none"/>' +
      '<circle class="tk-lamp-halo" cx="400" cy="104" r="26" fill="#ffd98a" opacity="0.25" pointer-events="none"/>' +
      '</svg>';
    g.stage.innerHTML = h;
    var svg = g.stage.querySelector('svg');
    var dark = svg.querySelector('.tk-dark'), glow = svg.querySelector('.tk-glow'), halo = svg.querySelector('.tk-lamp-halo');
    g.say('Темно. Десь має бути вимикач або лампа. Спробуйте натиснути на предмети.');
    svg.classList.add('tk-off');

    function setLight(on) {
      lit = on;
      svg.classList.toggle('tk-off', !on);
      dark.setAttribute('opacity', on ? '0.08' : '0.86');
      glow.setAttribute('opacity', on ? '1' : '0');
      halo.setAttribute('opacity', on ? '0' : '0.25');
    }

    function beamSvg(showF) {
      return '<svg viewBox="0 0 420 200" class="tk-beam" role="img" aria-label="Балка на двох опорах, довжина 6 м">' +
        '<rect x="60" y="92" width="300" height="10" fill="#cfd9e6" stroke="' + INK + '" stroke-width="2"/>' +
        '<polygon points="60,102 46,128 74,128" fill="#fff" stroke="' + INK + '" stroke-width="2"/><line x1="40" y1="130" x2="80" y2="130" stroke="' + INK + '" stroke-width="3"/>' +
        '<polygon points="360,102 346,124 374,124" fill="#fff" stroke="' + INK + '" stroke-width="2"/><circle cx="360" cy="128" r="4" fill="#fff" stroke="' + INK + '" stroke-width="2"/><line x1="340" y1="134" x2="380" y2="134" stroke="' + INK + '" stroke-width="3"/>' +
        (showF ? '<line x1="160" y1="30" x2="160" y2="88" stroke="#b5392b" stroke-width="4"/><polygon points="160,92 153,76 167,76" fill="#b5392b"/><text x="160" y="22" text-anchor="middle" font-size="15" font-weight="700" fill="#b5392b">F = 12 кН</text>' +
          '<line x1="60" y1="166" x2="160" y2="166" stroke="' + INK + '" stroke-width="1.5"/><line x1="60" y1="160" x2="60" y2="172" stroke="' + INK + '" stroke-width="1.5"/><line x1="160" y1="160" x2="160" y2="172" stroke="' + INK + '" stroke-width="1.5"/><text x="110" y="182" text-anchor="middle" font-size="13" fill="' + INK + '">2 м</text>'
          : '<text x="160" y="60" text-anchor="middle" font-size="22" fill="#9aa5b4">? ? ?</text>') +
        '<text x="60" y="152" text-anchor="middle" font-size="16" font-weight="700" fill="' + INK + '">A</text><text x="360" y="152" text-anchor="middle" font-size="16" font-weight="700" fill="' + INK + '">B</text>' +
        '<line x1="60" y1="190" x2="360" y2="190" stroke="' + INK + '" stroke-width="1.5"/><line x1="60" y1="184" x2="60" y2="196" stroke="' + INK + '" stroke-width="1.5"/><line x1="360" y1="184" x2="360" y2="196" stroke="' + INK + '" stroke-width="1.5"/>' +
        '<text x="210" y="188" text-anchor="middle" font-size="13" fill="' + INK + '" style="paint-order:stroke" stroke="#fff" stroke-width="4">6 м</text></svg>';
    }

    function openKeypad() {
      var code = '';
      var busy = false;
      var body = g.modal(
        '<h3>Кодовий замок</h3>' +
        '<div class="kp-disp" aria-live="polite">----</div>' +
        '<div class="kp-grid">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return '<button type="button" data-k="' + n + '">' + n + '</button>'; }).join('') +
        '<button type="button" data-k="C">C</button><button type="button" data-k="0">0</button><button type="button" data-k="ok" class="kp-ok">OK</button></div>' +
        '<p class="kp-msg muted"></p>');
      var disp = body.querySelector('.kp-disp'), msg = body.querySelector('.kp-msg');
      function show() { disp.textContent = (code + '----').slice(0, 4).replace(/ /g, '-'); }
      body.querySelector('.kp-grid').addEventListener('click', function (e) {
        var b = e.target.closest('button[data-k]');
        if (!b || busy) return;
        var k = b.getAttribute('data-k');
        if (k === 'C') { code = ''; msg.textContent = ''; show(); return; }
        if (k === 'ok') {
          if (!code) { msg.textContent = 'Введіть код.'; return; }
          busy = true; msg.textContent = 'Перевіряємо…';
          g.submit(code).then(function (r) {
            busy = false;
            if (!r.correct) { msg.textContent = 'Замок не відкрився. Перевірте розрахунок.'; code = ''; show(); return; }
            opened = true;
            g.close();
            unlockFinale(r);
          }).catch(function (err) {
            busy = false; msg.textContent = err && err.message === 'NETWORK' ? 'Немає зв’язку. Спробуйте ще раз.' : 'Не вдалося перевірити (' + (err && err.message) + ').';
          });
          return;
        }
        if (code.length < 4) { code += k; show(); }
      });
    }

    function unlockFinale(r) {
      var door = svg.querySelector('.tk-safe-door'), inside = svg.querySelector('.tk-safe-in');
      svg.querySelector('.tk-led').textContent = 'OPEN';
      inside.setAttribute('opacity', '1');
      door.classList.add('tk-swing');
      g.say('Клац! Сейф відкрився, всередині ключ. Ключ підходить до дверей…');
      setTimeout(function () {
        svg.querySelector('.tk-door-open').classList.add('tk-lit');
        g.say('Двері відчинено. Ви вийшли з майстерні!');
      }, 1400);
      setTimeout(function () { g.finish(r); }, 2600);
    }

    var ACT = {
      lamp: function () {
        if (lit) { g.say('Світло вже горить. Огляньте кімнату.'); return; }
        setLight(true);
        g.say('Світло горить. На стіні креслення, годинник, вікно, в кутку ящик, на столі сейф із кодовим замком.');
      },
      window: function () {
        knowsCode = true;
        g.modal('<h3>Вікно</h3><p>На підвіконні щось нашкрябано цвяхом:</p><div class="tk-note"><p><b>«Код сейфа: спочатку реакція в A, потім реакція в B. У кН, цілими, без пробілів».</b></p></div>');
      },
      clock: function () {
        if (foundLoad) { g.say('Годинник іде: ' + mmss(g.elapsed()) + ' з початку завдання. Чим швидше, тим більше балів.'); return; }
        foundLoad = true;
        g.modal('<h3>Годинник</h3><p>За маятником приклеєна записка:</p><div class="tk-note"><p><b>«Навантаження на балку: сила 12 кН, прикладена на відстані 2 м від опори A».</b></p></div>');
      },
      gears: function () {
        if (hasKey) { g.say('Шестерні як шестерні. Ключик ви вже забрали.'); return; }
        hasKey = true;
        g.say('Між шестернями застряг маленький ключик з биркою «ящик». Ви його забрали.');
      },
      poster: function () {
        g.modal('<h3>Креслення на стіні</h3>' + beamSvg(foundLoad) +
          '<p>Балка лежить на двох опорах: A (шарнірно-нерухома) і B (шарнірно-рухома). Довжина балки 6 м.</p>' +
          (foundLoad ? '' : '<p class="muted">Значення сили й де вона прикладена затерті. Хтось, мабуть, записав їх окремо.</p>'));
      },
      toolbox: function () {
        if (!hasKey) { g.say('Ящик з інструментами зачинений на замок. Потрібен ключ.'); return; }
        g.modal('<h3>Ящик з інструментами</h3><p>У ящику лежить записка майстра:</p>' +
          '<div class="tk-note"><p><b>Щоб знайти реакції балки:</b></p>' +
          '<p>1. Візьміть моменти всіх сил відносно точки A. Сума моментів дорівнює нулю: <b>R<sub>B</sub> · L = F · a</b>.</p>' +
          '<p>2. Сума всіх вертикальних сил дорівнює нулю: <b>R<sub>A</sub> + R<sub>B</sub> = F</b>.</p>' +
          '<p>Тут a: відстань від A до сили, L: довжина балки.</p></div>');
      },
      safe: function () {
        if (opened) { g.say('Сейф уже відкритий.'); return; }
        openKeypad();
      },
      door: function () {
        g.say(opened ? 'Двері відчинені.' : 'Двері замкнені. Потрібен ключ. Можливо, він у сейфі.');
      }
    };

    svg.addEventListener('click', function (e) {
      var t = e.target.closest('[data-id]');
      if (!t) return;
      var id = t.getAttribute('data-id');
      if (id === 'lamp') { ACT.lamp(); return; }
      if (!lit) { g.say('Занадто темно, нічого не видно. Спершу потрібне світло.'); return; }
      if (ACT[id]) ACT[id]();
    });
  };


  /* ---------- завдання 2: «Будмайданчик» ---------- */
  SCENES.z2 = function (g) {
    var hasKey = false, opened = false, foundLoad = false, knowsCode = false;
    var h = '<svg viewBox="0 0 800 480" class="tk-svg" role="group" aria-label="Будівельний майданчик">' +
      '<defs><linearGradient id="sky2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fc4ee"/><stop offset="1" stop-color="#dff1fb"/></linearGradient></defs>' +
      '<rect width="800" height="480" fill="url(#sky2)"/>' +
      '<circle cx="90" cy="70" r="30" fill="#ffe27a"/>' +
      '<rect y="360" width="800" height="120" fill="#b49a6b"/><rect y="352" width="800" height="12" fill="#8c7a52"/>' +
      // будинок у будівництві
      '<g><rect x="300" y="190" width="150" height="170" fill="#c9c2b2" stroke="#6b6558" stroke-width="3"/>' +
        '<g fill="#8fb4cc" stroke="#6b6558" stroke-width="2"><rect x="318" y="210" width="30" height="34"/><rect x="368" y="210" width="30" height="34"/><rect x="318" y="270" width="30" height="34"/><rect x="368" y="270" width="30" height="34"/></g>' +
        '<g stroke="#8a5a2a" stroke-width="3"><line x1="290" y1="190" x2="460" y2="190"/></g></g>' +
      // кран
      '<g class="tk-hot" data-id="crane"><rect x="552" y="110" width="12" height="250" fill="#f0a500" stroke="#7a5200" stroke-width="2"/>' +
        '<g stroke="#7a5200" stroke-width="1.5"><line x1="552" y1="150" x2="564" y2="180"/><line x1="564" y1="150" x2="552" y2="180"/><line x1="552" y1="210" x2="564" y2="240"/><line x1="564" y1="210" x2="552" y2="240"/><line x1="552" y1="270" x2="564" y2="300"/><line x1="564" y1="270" x2="552" y2="300"/></g>' +
        '<rect x="410" y="100" width="230" height="10" fill="#f0a500" stroke="#7a5200" stroke-width="2"/>' +
        '<rect x="620" y="94" width="40" height="22" fill="#7a5200"/>' +
        '<line class="tk-cable" x1="440" y1="110" x2="440" y2="190" stroke="#222" stroke-width="2"/><rect class="tk-load" x="425" y="190" width="30" height="22" fill="#6d7b82" stroke="#222" stroke-width="2"/></g>' +
      // щит із кресленням
      '<g class="tk-hot" data-id="board"><rect x="110" y="232" width="170" height="110" fill="#fff" stroke="#6b4a1f" stroke-width="5"/>' +
        '<rect x="140" y="342" width="8" height="18" fill="#6b4a1f"/><rect x="242" y="342" width="8" height="18" fill="#6b4a1f"/>' +
        '<g stroke="#12284a" stroke-width="3" fill="none"><line x1="140" y1="252" x2="140" y2="326"/><line x1="140" y1="326" x2="238" y2="326"/><line x1="140" y1="252" x2="238" y2="326"/></g>' +
        '<g fill="#b5392b"><polygon points="238,326 228,320 228,332"/></g>' +
        '<text x="196" y="246" font-size="10" fill="#12284a" text-anchor="middle">кронштейн</text></g>' +
      // вагончик
      '<g class="tk-hot" data-id="trailer"><rect x="10" y="250" width="86" height="110" fill="#e0a52a" stroke="#6b4a10" stroke-width="3"/>' +
        '<rect x="22" y="268" width="26" height="26" fill="#cde6f2" stroke="#6b4a10" stroke-width="2"/><rect x="58" y="298" width="28" height="62" fill="#8b5d1a" stroke="#6b4a10" stroke-width="2"/>' +
        '<text x="53" y="262" font-size="9" fill="#4a3208" text-anchor="middle">ПРОРАБ</text></g>' +
      // бочка з ключем
      '<g class="tk-hot" data-id="barrel"><ellipse cx="330" cy="400" rx="30" ry="9" fill="#3a5a8a"/><rect x="300" y="400" width="60" height="50" fill="#3f64a0" stroke="#1b2f55" stroke-width="3"/>' +
        '<ellipse cx="330" cy="450" rx="30" ry="9" fill="#3f64a0" stroke="#1b2f55" stroke-width="3"/><ellipse cx="330" cy="400" rx="30" ry="9" fill="#5b82bd" stroke="#1b2f55" stroke-width="3"/>' +
        '<line x1="300" y1="418" x2="360" y2="418" stroke="#1b2f55" stroke-width="2"/><line x1="300" y1="436" x2="360" y2="436" stroke="#1b2f55" stroke-width="2"/></g>' +
      // каска
      '<g class="tk-hot" data-id="helmet"><path d="M150 430 q30 -40 60 0 z" fill="#f5c400" stroke="#7a5f00" stroke-width="3"/><rect x="144" y="428" width="72" height="8" rx="3" fill="#f5c400" stroke="#7a5f00" stroke-width="3"/></g>' +
      // ворота
      '<g class="tk-hot" data-id="gate"><rect x="676" y="220" width="12" height="140" fill="#555"/><rect x="760" y="220" width="12" height="140" fill="#555"/>' +
        '<g class="tk-gate"><rect x="688" y="236" width="72" height="110" fill="#d8dde0" stroke="#555" stroke-width="3"/>' +
        '<g stroke="#e3a21a" stroke-width="8"><line x1="692" y1="340" x2="756" y2="242"/><line x1="692" y1="290" x2="756" y2="242"/></g>' +
        '<rect x="708" y="280" width="32" height="26" rx="3" fill="#2a2f33" stroke="#111" stroke-width="2"/><text class="tk-led" x="724" y="298" text-anchor="middle" font-size="12" font-family="monospace" fill="#5dff9a">----</text></g></g>' +
      '</svg>';
    g.stage.innerHTML = h;
    var svg = g.stage.querySelector('svg');
    g.say('Ви на будмайданчику. Ворота замкнені кодовим замком. Огляньте все навколо.');

    function beam(showF) {
      return '<svg viewBox="0 0 360 230" class="tk-beam" role="img" aria-label="Кронштейн: горизонтальний стержень 4 м, висота 3 м">' +
        '<rect x="30" y="20" width="14" height="190" fill="#9aa7b2"/><line x1="44" y1="40" x2="44" y2="190" stroke="#555" stroke-width="2"/>' +
        '<line x1="44" y1="50" x2="260" y2="50" stroke="' + INK + '" stroke-width="5"/>' +
        '<line x1="44" y1="170" x2="260" y2="50" stroke="' + INK + '" stroke-width="5"/>' +
        '<circle cx="260" cy="50" r="6" fill="#fff" stroke="' + INK + '" stroke-width="2"/>' +
        (showF ? '<line x1="260" y1="56" x2="260" y2="120" stroke="#b5392b" stroke-width="4"/><polygon points="260,124 253,108 267,108" fill="#b5392b"/><text x="272" y="100" font-size="14" font-weight="700" fill="#b5392b">F = 12 кН</text>'
          : '<line x1="260" y1="56" x2="260" y2="120" stroke="#b5392b" stroke-width="4"/><polygon points="260,124 253,108 267,108" fill="#b5392b"/><text x="272" y="100" font-size="16" font-weight="700" fill="#9aa5b4">F = ?</text>') +
        '<text x="150" y="40" text-anchor="middle" font-size="13" font-weight="700" fill="' + INK + '">1 (горизонтальний)</text>' +
        '<text x="165" y="146" text-anchor="middle" font-size="13" font-weight="700" fill="' + INK + '" transform="rotate(-29 165 146)">2 (похилий)</text>' +
        '<line x1="44" y1="205" x2="260" y2="205" stroke="' + INK + '" stroke-width="1.5"/><text x="152" y="222" text-anchor="middle" font-size="13" fill="' + INK + '">4 м</text>' +
        '<line x1="14" y1="50" x2="14" y2="170" stroke="' + INK + '" stroke-width="1.5"/><text x="8" y="115" font-size="13" fill="' + INK + '" transform="rotate(-90 8 115)">3 м</text></svg>';
    }

    function openKeypad() {
      var code = '', busy = false;
      var body = g.modal('<h3>Кодовий замок воріт</h3><div class="kp-disp">----</div>' +
        '<div class="kp-grid">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return '<button type="button" data-k="' + n + '">' + n + '</button>'; }).join('') +
        '<button type="button" data-k="C">C</button><button type="button" data-k="0">0</button><button type="button" data-k="ok" class="kp-ok">OK</button></div><p class="kp-msg muted"></p>');
      var disp = body.querySelector('.kp-disp'), msg = body.querySelector('.kp-msg');
      function showCode() { disp.textContent = (code + '----').slice(0, 4); }
      body.querySelector('.kp-grid').addEventListener('click', function (e) {
        var b = e.target.closest('button[data-k]'); if (!b || busy) return;
        var k = b.getAttribute('data-k');
        if (k === 'C') { code = ''; msg.textContent = ''; showCode(); return; }
        if (k === 'ok') {
          if (code.length < 4) { msg.textContent = 'Код має 4 цифри.'; return; }
          busy = true; msg.textContent = 'Перевіряємо…';
          g.submit(code).then(function (r) {
            busy = false;
            if (r.expired) { return; }
            if (!r.correct) { msg.textContent = 'Замок не відкрився. Перевірте розрахунок.'; code = ''; showCode(); return; }
            opened = true; g.close();
            svg.querySelector('.tk-led').textContent = 'OPEN';
            svg.querySelector('.tk-gate').classList.add('tk-slide');
            g.say('Ворота відчинено. Ви вийшли з майданчика!');
            setTimeout(function () { g.finish(r); }, 1800);
          }).catch(function (err) {
            busy = false; msg.textContent = err && err.message === 'NETWORK' ? 'Немає зв’язку. Спробуйте ще раз.' : 'Не вдалося перевірити (' + (err && err.message) + ').';
          });
          return;
        }
        if (code.length < 4) { code += k; showCode(); }
      });
    }

    var ACT = {
      crane: function () {
        if (foundLoad) { g.say('Кран тримає плиту. Її вага вже відома.'); return; }
        foundLoad = true;
        g.modal('<h3>Кран</h3><p>На плиті, що висить на гаку, бирка:</p><div class="tk-note"><p><b>«Вага вантажу 12 кН»</b></p></div><p>Така сама сила діє на вузол кронштейна на щиті.</p>');
      },
      helmet: function () {
        knowsCode = true;
        g.modal('<h3>Каска</h3><p>Усередині каски записка:</p><div class="tk-note"><p><b>«Код воріт: спочатку зусилля в похилому стержні 2, потім у горизонтальному 1. У кН, цілими, разом 4 цифри без пробілів».</b></p></div>');
      },
      barrel: function () {
        if (hasKey) { g.say('У бочці більше нічого немає.'); return; }
        hasKey = true;
        g.say('У бочці лежить ключ з написом «ПРОРАБ». Він має підходити до вагончика.');
      },
      trailer: function () {
        if (!hasKey) { g.say('Вагончик прораба зачинений. Шукайте ключ.'); return; }
        g.modal('<h3>Вагончик прораба</h3><p>На столі записка:</p><div class="tk-note">' +
          '<p><b>Вузол кронштейна в рівновазі.</b> Сума проекцій усіх сил на горизонталь дорівнює 0 і на вертикаль теж 0.</p>' +
          '<p>Нехай α: кут похилого стержня 2 до горизонталі. Його sin і cos знайдіть із креслення (довжину похилого стержня порахуйте за теоремою Піфагора).</p>' +
          '<p>Вертикаль: <b>N<sub>2</sub> · sin α = F</b>. Горизонталь: <b>N<sub>1</sub> = N<sub>2</sub> · cos α</b>.</p></div>');
      },
      board: function () {
        g.modal('<h3>Щит із кресленням</h3>' + beam(foundLoad) + '<p>Кронштейн: горизонтальний стержень 1 завдовжки 4 м, висота кріплення похилого стержня 2 дорівнює 3 м.</p>' +
          (foundLoad ? '' : '<p class="muted">Сили у вузлі на кресленні не вказано. Хтось має знати вагу вантажу.</p>'));
      },
      gate: function () {
        if (opened) { g.say('Ворота відчинені.'); return; }
        openKeypad();
      }
    };

    svg.addEventListener('click', function (e) {
      var t = e.target.closest('[data-id]'); if (!t) return;
      var id = t.getAttribute('data-id');
      if (ACT[id]) ACT[id]();
    });
  };


  /* ---------- завдання 3: «Лабораторія» (центр ваги плоскої фігури) ---------- */
  SCENES.z3 = function (g) {
    var moved = false, opened = false, hasRuler = false, noteFound = false;
    var h = '<svg viewBox="0 0 800 480" class="tk-svg" role="group" aria-label="Лабораторія будівельної механіки">' +
      '<rect width="800" height="480" fill="#d9e2d3"/>' +
      '<rect y="368" width="800" height="112" fill="#8a8f93"/><rect y="360" width="800" height="10" fill="#6a6f73"/>' +
      '<g stroke="#7a7f83" stroke-width="2"><line x1="0" y1="410" x2="800" y2="410"/><line x1="0" y1="450" x2="800" y2="450"/></g>' +
      // плакат із формулами (закритий коробками)
      '<g class="tk-hot" data-id="poster"><rect x="60" y="70" width="190" height="150" fill="#fff9e3" stroke="#6b4a1f" stroke-width="5"/>' +
        '<g fill="#12284a" font-size="13" font-family="sans-serif"><text x="155" y="98" text-anchor="middle" font-weight="700">ЦЕНТР ВАГИ</text>' +
        '<text x="155" y="130" text-anchor="middle">x<tspan font-size="9" dy="3">c</tspan><tspan dy="-3"> = ΣA·x / ΣA</tspan></text>' +
        '<text x="155" y="160" text-anchor="middle" fill="#8a8f93">y\u2009\u2009 ░░░░░░░░░░</text></g></g>' +
      '<g class="tk-boxes"><g class="tk-hot" data-id="boxes"><rect x="62" y="150" width="90" height="70" fill="#c28b4c" stroke="#5a3a14" stroke-width="3"/><rect x="152" y="130" width="96" height="90" fill="#d49a58" stroke="#5a3a14" stroke-width="3"/>' +
        '<g stroke="#5a3a14" stroke-width="2"><line x1="62" y1="185" x2="152" y2="185"/><line x1="152" y1="175" x2="248" y2="175"/></g></g></g>' +
      // стіл із моделлю пластини
      '<g class="tk-hot" data-id="model"><rect x="300" y="300" width="190" height="14" fill="#6b4a1f"/><rect x="310" y="314" width="10" height="46" fill="#6b4a1f"/><rect x="470" y="314" width="10" height="46" fill="#6b4a1f"/>' +
        '<polygon points="330,300 450,300 450,278 360,278 360,236 330,236" fill="#7d8b95" stroke="#2c3a43" stroke-width="3"/></g>' +
      // лінійка на гачку
      '<g class="tk-hot" data-id="ruler"><circle cx="556" cy="104" r="4" fill="#555"/><rect x="544" y="110" width="24" height="200" fill="#f2c94c" stroke="#7a5f00" stroke-width="2"/>' +
        '<g stroke="#7a5f00" stroke-width="1.5"><line x1="544" y1="130" x2="556" y2="130"/><line x1="544" y1="150" x2="556" y2="150"/><line x1="544" y1="170" x2="556" y2="170"/><line x1="544" y1="190" x2="556" y2="190"/><line x1="544" y1="210" x2="556" y2="210"/><line x1="544" y1="230" x2="556" y2="230"/><line x1="544" y1="250" x2="556" y2="250"/><line x1="544" y1="270" x2="556" y2="270"/><line x1="544" y1="290" x2="556" y2="290"/></g></g>' +
      // креслення пластини
      '<g class="tk-hot" data-id="draw"><rect x="320" y="70" width="190" height="150" fill="#1d4e7a" stroke="#d9e6ef" stroke-width="4"/>' +
        '<polygon points="350,190 470,190 470,160 380,160 380,100 350,100" fill="none" stroke="#d9e6ef" stroke-width="3"/>' +
        '<g stroke="#d9e6ef" stroke-width="1" stroke-dasharray="3 3"><line x1="350" y1="190" x2="350" y2="205"/><line x1="470" y1="190" x2="470" y2="205"/></g>' +
        '<text x="415" y="82" text-anchor="middle" font-size="11" fill="#d9e6ef">пластина (без розмірів)</text></g>' +
      // шафа
      '<g class="tk-hot" data-id="locker"><rect x="600" y="140" width="130" height="220" fill="#4d5b66" stroke="#1c262e" stroke-width="4"/>' +
        '<g class="tk-locker-door"><rect x="608" y="148" width="114" height="204" fill="#5d6d79" stroke="#1c262e" stroke-width="3"/>' +
        '<rect x="636" y="180" width="58" height="26" fill="#0e1a14" stroke="#1c262e" stroke-width="2"/><text class="tk-led" x="665" y="199" text-anchor="middle" font-size="16" font-family="monospace" fill="#5dff9a">----</text>' +
        '<circle cx="705" cy="260" r="6" fill="#aab6bb"/></g>' +
        '<g class="tk-locker-in" opacity="0"><rect x="610" y="150" width="110" height="200" fill="#151c1f"/><text x="665" y="255" text-anchor="middle" font-size="40">🏁</text></g></g>' +
      // інструмент
      '<g class="tk-hot" data-id="tools"><rect x="170" y="420" width="120" height="26" rx="4" fill="#b5392b" stroke="#4e130d" stroke-width="3"/><circle cx="200" cy="430" r="5" fill="#f2c94c"/></g>' +
      '</svg>';
    g.stage.innerHTML = h;
    var svg = g.stage.querySelector('svg');
    g.say('Лабораторія. Шафа з кодовим замком не відкривається. Огляньте все.');

    function plateSvg() {
      return '<svg viewBox="0 0 300 190" class="tk-beam" role="img" aria-label="Г-подібна пластина без розмірів">' +
        '<g transform="translate(50 15)"><polygon points="0,150 200,150 200,100 50,100 50,0 0,0" fill="#cfd9e6" stroke="' + INK + '" stroke-width="3"/>' +
        '<circle cx="0" cy="150" r="3.5" fill="#b5392b"/><text x="-8" y="164" font-size="12" font-weight="700" fill="#b5392b" text-anchor="end">0</text>' +
        '<text x="100" y="128" text-anchor="middle" font-size="12" fill="' + INK + '">1</text><text x="25" y="55" text-anchor="middle" font-size="12" fill="' + INK + '">2</text></g></svg>';
    }

    function openKeypad() {
      var code = '', busy = false;
      var body = g.modal('<h3>Кодовий замок шафи</h3><p class="muted">На наклейці: «x<sub>c</sub> і y<sub>c</sub> у дециметрах, по дві цифри кожне, від лівого нижнього кута, без пробілів». Наприклад, 7 і 5 дають код 0705.</p><div class="kp-disp">----</div>' +
        '<div class="kp-grid">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return '<button type="button" data-k="' + n + '">' + n + '</button>'; }).join('') +
        '<button type="button" data-k="C">C</button><button type="button" data-k="0">0</button><button type="button" data-k="ok" class="kp-ok">OK</button></div><p class="kp-msg muted"></p>');
      var disp = body.querySelector('.kp-disp'), msg = body.querySelector('.kp-msg');
      function showCode() { disp.textContent = (code + '----').slice(0, 4); }
      body.querySelector('.kp-grid').addEventListener('click', function (e) {
        var b = e.target.closest('button[data-k]'); if (!b || busy) return;
        var k = b.getAttribute('data-k');
        if (k === 'C') { code = ''; msg.textContent = ''; showCode(); return; }
        if (k === 'ok') {
          if (code.length < 4) { msg.textContent = 'Код має 4 цифри.'; return; }
          busy = true; msg.textContent = 'Перевіряємо…';
          g.submit(code).then(function (r) {
            busy = false;
            if (r.expired) { return; }
            if (!r.correct) { msg.textContent = 'Замок не відкрився. Перевірте розрахунок.'; code = ''; showCode(); return; }
            opened = true; g.close();
            svg.querySelector('.tk-led').textContent = 'OPEN';
            svg.querySelector('.tk-locker-in').setAttribute('opacity', '1');
            svg.querySelector('.tk-locker-door').classList.add('tk-swing');
            g.say('Шафа відчинилась. Центр ваги знайдено!');
            setTimeout(function () { g.finish(r); }, 1800);
          }).catch(function (err) {
            busy = false; msg.textContent = err && err.message === 'NETWORK' ? 'Немає зв’язку. Спробуйте ще раз.' : 'Не вдалося перевірити (' + (err && err.message) + ').';
          });
          return;
        }
        if (code.length < 4) { code += k; showCode(); }
      });
    }

    var ACT = {
      boxes: function () {
        if (moved) { g.say('Коробки вже відсунуті.'); return; }
        moved = true;
        svg.querySelector('.tk-boxes').setAttribute('transform', 'translate(-140 40)');
        g.say('Коробки відсунули. За ними висить плакат.');
      },
      poster: function () {
        if (!moved) { g.say('Щось висить за коробками. Їх можна відсунути.'); return; }
        g.modal('<h3>Плакат: центр ваги складеної фігури</h3><p>Складну фігуру розбивають на прості (прямокутники). Для кожної знаходять площу A і координати її центра, які відлічують від лівого нижнього кута. Центр прямокутника лежить на половині його ширини й половині висоти.</p>' +
          '<div class="tk-note"><p><b>x<sub>c</sub> = (A<sub>1</sub>·x<sub>1</sub> + A<sub>2</sub>·x<sub>2</sub>) / (A<sub>1</sub> + A<sub>2</sub>)</b></p>' +
          (noteFound ? '<p><b>y<sub>c</sub> = (A<sub>1</sub>·y<sub>1</sub> + A<sub>2</sub>·y<sub>2</sub>) / (A<sub>1</sub> + A<sub>2</sub>)</b></p>' : '<p class="muted">Другий рядок із формулою для y<sub>c</sub> стертий. Подивіться, чи не лишив хтось записку.</p>') + '</div>');
      },
      draw: function () {
        g.modal('<h3>Креслення пластини</h3>' + plateSvg() +
          '<p>Г-подібна пластина складається з двох прямокутників: 1 (нижній, довгий) і 2 (вертикальний, на лівому краю). Початок координат у лівому нижньому куті.</p>' +
          '<p>Розмірів на кресленні немає. Їх треба виміряти на моделі, яка лежить на столі.</p>');
      },
      ruler: function () {
        if (hasRuler) { g.say('Лінійка вже у вас.'); return; }
        hasRuler = true;
        svg.querySelector('[data-id="ruler"]').setAttribute('opacity', '0.25');
        g.say('Ви взяли лінійку (1 поділка = 1 дм). Нею можна міряти.');
      },
      model: function () {
        if (!hasRuler) { g.say('Це модель пластини. Розміри на око не визначити, потрібна лінійка.'); return; }
        g.modal('<h3>Вимірювання моделі</h3><p>Ви приклали лінійку до моделі й записали:</p><div class="tk-note">' +
          '<p>Частина 1 (нижня): довжина <b>8 дм</b>, висота <b>2 дм</b>.</p>' +
          '<p>Частина 2 (вертикальна): ширина <b>2 дм</b>, висота <b>4 дм</b>. Вона стоїть на частині 1 біля лівого краю.</p></div>');
      },
      tools: function () {
        if (noteFound) { g.say('Під ящиком більше нічого немає.'); return; }
        noteFound = true;
        g.modal('<h3>Під ящиком з інструментом</h3><p>Там лежить зім’ята записка:</p><div class="tk-note"><p>Для висоти все так само, тільки замість x беріть y:</p>' +
          '<p><b>y<sub>c</sub> = (A<sub>1</sub>·y<sub>1</sub> + A<sub>2</sub>·y<sub>2</sub>) / (A<sub>1</sub> + A<sub>2</sub>)</b></p></div>');
      },
      locker: function () {
        if (opened) { g.say('Шафа відчинена.'); return; }
        openKeypad();
      }
    };

    svg.addEventListener('click', function (e) {
      var t = e.target.closest('[data-id]'); if (!t) return;
      var id = t.getAttribute('data-id');
      if (ACT[id]) ACT[id]();
    });
  };


  /* ---------- завдання 4: «Склад» (розтяг стержня: напруження і подовження) ---------- */
  SCENES.z4 = function (g) {
    var opened = false, hasCaliper = false, knowsMass = false, knowsCode = false, hasFormulas = false, hasE = false, drawerOpen = false;
    var h = '<svg viewBox="0 0 800 480" class="tk-svg" role="group" aria-label="Склад із підвішеним вантажем">' +
      '<rect width="800" height="480" fill="#c9cfd2"/>' +
      '<rect y="372" width="800" height="108" fill="#7d7f80"/><rect y="364" width="800" height="10" fill="#5e6061"/>' +
      '<g stroke="#9aa0a3" stroke-width="2"><line x1="0" y1="120" x2="800" y2="120"/><line x1="0" y1="240" x2="800" y2="240"/></g>' +
      // балка під стелею
      '<rect x="280" y="20" width="240" height="26" fill="#566570" stroke="#26323a" stroke-width="3"/>' +
      // стержень
      '<g class="tk-hot" data-id="rod"><rect class="tk-rod" x="394" y="46" width="12" height="166" fill="#9fb0ba" stroke="#26323a" stroke-width="2"/><rect x="388" y="46" width="24" height="8" fill="#6c7d88" stroke="#26323a" stroke-width="2"/></g>' +
      // ящик
      '<g class="tk-lift"><g class="tk-hot" data-id="crate"><rect x="340" y="212" width="120" height="110" fill="#c28b4c" stroke="#5a3a14" stroke-width="4"/>' +
        '<g stroke="#5a3a14" stroke-width="3"><line x1="340" y1="212" x2="460" y2="322"/><line x1="460" y1="212" x2="340" y2="322"/></g>' +
        '<rect x="372" y="248" width="56" height="26" fill="#fff9e3" stroke="#5a3a14" stroke-width="2"/><text x="400" y="266" text-anchor="middle" font-size="11" fill="#5a3a14">бирка</text></g></g>' +
      '<rect x="320" y="322" width="160" height="14" fill="none"/>' +
      // полиця з книгою
      '<g class="tk-hot" data-id="book"><rect x="40" y="130" width="170" height="10" fill="#6b4a1f"/>' +
        '<rect x="60" y="94" width="26" height="36" fill="#3f64a0" stroke="#1b2f55" stroke-width="2"/><rect x="90" y="100" width="22" height="30" fill="#b5392b" stroke="#4e130d" stroke-width="2"/><rect x="116" y="90" width="30" height="40" fill="#2f7d4f" stroke="#12381f" stroke-width="2"/>' +
        '<text x="131" y="116" text-anchor="middle" font-size="8" fill="#fff">ОМ</text></g>' +
      // таблиця властивостей на стіні
      '<g class="tk-hot" data-id="chart"><rect x="50" y="180" width="160" height="90" fill="#fffbe8" stroke="#6b4a1f" stroke-width="4"/>' +
        '<g stroke="#9a8a5a" stroke-width="1"><line x1="50" y1="206" x2="210" y2="206"/><line x1="50" y1="232" x2="210" y2="232"/><line x1="120" y1="180" x2="120" y2="270"/></g>' +
        '<text x="130" y="198" text-anchor="middle" font-size="10" fill="#12284a">Матеріали</text></g>' +
      // шухляда
      '<g class="tk-hot" data-id="drawer"><rect x="60" y="300" width="130" height="64" fill="#5d6d79" stroke="#1c262e" stroke-width="3"/><rect x="72" y="314" width="106" height="38" fill="#6c7d89" stroke="#1c262e" stroke-width="2"/><rect x="110" y="328" width="30" height="8" rx="3" fill="#c9d4da"/></g>' +
      // планшет із записами
      '<g class="tk-hot" data-id="clip"><rect x="585" y="160" width="62" height="80" fill="#e8d9a8" stroke="#6b4a1f" stroke-width="3"/><rect x="605" y="154" width="22" height="12" fill="#777" stroke="#333" stroke-width="2"/>' +
        '<g stroke="#8a7a4a" stroke-width="2"><line x1="595" y1="186" x2="637" y2="186"/><line x1="595" y1="200" x2="637" y2="200"/><line x1="595" y1="214" x2="620" y2="214"/></g></g>' +
      // пульт
      '<g class="tk-hot" data-id="panel"><rect x="620" y="260" width="130" height="104" fill="#4d5b66" stroke="#1c262e" stroke-width="4"/>' +
        '<rect x="636" y="274" width="98" height="30" fill="#0e1a14" stroke="#1c262e" stroke-width="2"/><text class="tk-led" x="685" y="296" text-anchor="middle" font-size="18" font-family="monospace" fill="#5dff9a">----</text>' +
        '<g fill="#aab6bb"><circle cx="650" cy="325" r="6"/><circle cx="672" cy="325" r="6"/><circle cx="694" cy="325" r="6"/><circle cx="716" cy="325" r="6"/><circle cx="650" cy="347" r="6"/><circle cx="672" cy="347" r="6"/><circle cx="694" cy="347" r="6"/><circle cx="716" cy="347" r="6"/></g></g>' +
      '</svg>';
    g.stage.innerHTML = h;
    var svg = g.stage.querySelector('svg');
    g.say('Склад. На стержні висить ящик, а пульт підйомника заблокований кодом. Огляньте все навколо.');

    function openKeypad() {
      var code = '', busy = false;
      var body = g.modal('<h3>Пульт підйомника</h3><div class="kp-disp">----</div>' +
        '<div class="kp-grid">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return '<button type="button" data-k="' + n + '">' + n + '</button>'; }).join('') +
        '<button type="button" data-k="C">C</button><button type="button" data-k="0">0</button><button type="button" data-k="ok" class="kp-ok">OK</button></div><p class="kp-msg muted"></p>');
      var disp = body.querySelector('.kp-disp'), msg = body.querySelector('.kp-msg');
      function showCode() { disp.textContent = (code + '----').slice(0, 4); }
      body.querySelector('.kp-grid').addEventListener('click', function (e) {
        var b = e.target.closest('button[data-k]'); if (!b || busy) return;
        var k = b.getAttribute('data-k');
        if (k === 'C') { code = ''; msg.textContent = ''; showCode(); return; }
        if (k === 'ok') {
          if (code.length < 4) { msg.textContent = 'Код має 4 цифри.'; return; }
          busy = true; msg.textContent = 'Перевіряємо…';
          g.submit(code).then(function (r) {
            busy = false;
            if (r.expired) { return; }
            if (!r.correct) { msg.textContent = 'Пульт не відповідає. Перевірте розрахунок.'; code = ''; showCode(); return; }
            opened = true; g.close();
            svg.querySelector('.tk-led').textContent = 'OK';
            svg.querySelector('.tk-lift').classList.add('tk-up');
            g.say('Підйомник запрацював, ящик плавно піднявся. Стержень витримав!');
            setTimeout(function () { g.finish(r); }, 2200);
          }).catch(function (err) {
            busy = false; msg.textContent = err && err.message === 'NETWORK' ? 'Немає зв’язку. Спробуйте ще раз.' : 'Не вдалося перевірити (' + (err && err.message) + ').';
          });
          return;
        }
        if (code.length < 4) { code += k; showCode(); }
      });
    }

    var ACT = {
      crate: function () {
        knowsMass = true;
        g.modal('<h3>Ящик</h3><p>На бирці написано:</p><div class="tk-note"><p><b>«Маса 4 т»</b></p></div>');
      },
      rod: function () {
        if (!hasCaliper) { g.say('Сталевий стержень, на якому висить ящик. Розміри перерізу на око не визначити, потрібен штангенциркуль.'); return; }
        g.modal('<h3>Вимірювання стержня</h3><p>Ви виміряли стержень штангенциркулем і рулеткою:</p><div class="tk-note"><p>Переріз квадратний, сторона <b>20 мм</b>.</p><p>Довжина стержня <b>2 м</b>.</p></div>');
      },
      drawer: function () {
        if (drawerOpen) { g.say(hasCaliper ? 'Шухляда порожня. Штангенциркуль вже у вас.' : 'Шухляда відчинена.'); return; }
        drawerOpen = true; hasCaliper = true;
        svg.querySelector('[data-id="drawer"]').setAttribute('opacity', '0.6');
        g.say('У шухляді лежить штангенциркуль. Ви його забрали.');
      },
      book: function () {
        hasFormulas = true;
        g.modal('<h3>Підручник «Опір матеріалів»</h3><p>На закладці:</p><div class="tk-note">' +
          '<p><b>Розтяг стержня.</b> Сила, що розтягує, дорівнює вазі вантажу: <b>N = m · g</b>, беріть <b>g = 10 м/с²</b>.</p>' +
          '<p>Нормальне напруження: <b>σ = N / A</b>. Подовження за законом Гука: <b>Δl = σ · l / E</b>.</p>' +
          '<p>Підказка до одиниць: 1 Н/мм² = 1 МПа.</p></div>');
      },
      chart: function () {
        hasE = true;
        g.modal('<h3>Таблиця матеріалів</h3><div class="tk-note"><p>Сталь: модуль пружності <b>E = 2·10<sup>5</sup> МПа</b>.</p><p>Алюміній: E = 0,7·10<sup>5</sup> МПа.</p><p>Мідь: E = 1,2·10<sup>5</sup> МПа.</p></div><p class="muted">Стержень на складі сталевий.</p>');
      },
      clip: function () {
        knowsCode = true;
        g.modal('<h3>Планшет оператора</h3><p>Запис від руки:</p><div class="tk-note"><p><b>«Код пульта: напруження σ у МПа (три цифри), потім подовження Δl у міліметрах (одна цифра). Разом чотири цифри без пробілів».</b></p></div>');
      },
      panel: function () {
        if (opened) { g.say('Підйомник уже працює.'); return; }
        openKeypad();
      }
    };

    svg.addEventListener('click', function (e) {
      var t = e.target.closest('[data-id]'); if (!t) return;
      var id = t.getAttribute('data-id');
      if (ACT[id]) ACT[id]();
    });
  };


  /* ---------- завдання 7 (Б-31): «Доброчесність. Акт прийняття» ---------- */
  SCENES.z7 = function (g) {
    var opened = false, seen = {}, drawerDone = false;
    var h = '<svg viewBox="0 0 800 480" class="tk-svg" role="group" aria-label="Вагончик технічного нагляду">' +
      '<rect width="800" height="480" fill="#e9e1cf"/>' +
      '<rect y="340" width="800" height="140" fill="#9b8b6e"/><rect y="332" width="800" height="10" fill="#6f6249"/>' +
      '<g stroke="#d8cfb8" stroke-width="2"><line x1="0" y1="110" x2="800" y2="110"/><line x1="0" y1="230" x2="800" y2="230"/></g>' +
      // вікно з термометром
      '<g class="tk-hot" data-id="window"><rect x="50" y="60" width="190" height="170" fill="#bcd4e6" stroke="#4a3a1d" stroke-width="8"/>' +
        '<line x1="145" y1="60" x2="145" y2="230" stroke="#4a3a1d" stroke-width="6"/><line x1="50" y1="145" x2="240" y2="145" stroke="#4a3a1d" stroke-width="6"/>' +
        '<g fill="#fff" opacity=".85"><circle cx="85" cy="100" r="3"/><circle cx="120" cy="180" r="3"/><circle cx="190" cy="110" r="3"/><circle cx="215" cy="195" r="3"/><circle cx="170" cy="170" r="3"/><circle cx="75" cy="205" r="3"/></g>' +
        '<rect x="196" y="82" width="26" height="62" rx="4" fill="#fffbe8" stroke="#4a3a1d" stroke-width="3"/><rect x="206" y="90" width="6" height="40" fill="#d8d0b8"/><rect x="206" y="116" width="6" height="14" fill="#c43c2e"/>' +
        '<text x="209" y="157" text-anchor="middle" font-size="11" font-weight="700" fill="#12284a">?</text></g>' +
      // плакат
      '<g class="tk-hot" data-id="poster"><rect x="300" y="36" width="190" height="130" fill="#fffbea" stroke="#7a2e1c" stroke-width="5"/>' +
        '<line x1="395" y1="62" x2="395" y2="118" stroke="#7a2e1c" stroke-width="4"/><line x1="360" y1="76" x2="430" y2="76" stroke="#7a2e1c" stroke-width="4"/>' +
        '<path d="M360 76 L348 100 L372 100Z M430 76 L418 100 L442 100Z" fill="none" stroke="#7a2e1c" stroke-width="3"/><rect x="380" y="118" width="30" height="6" fill="#7a2e1c"/>' +
        '<text x="395" y="146" text-anchor="middle" font-size="13" font-weight="800" fill="#7a2e1c">ДОБРОЧЕСНІСТЬ</text><text x="395" y="159" text-anchor="middle" font-size="8" fill="#5a3a14">кодекс будівельника</text></g>' +
      // журнал КПП (планшет на стіні)
      '<g class="tk-hot" data-id="kpp"><rect x="560" y="70" width="86" height="110" fill="#e8d9a8" stroke="#6b4a1f" stroke-width="3"/><rect x="590" y="62" width="26" height="14" fill="#777" stroke="#333" stroke-width="2"/>' +
        '<g stroke="#8a7a4a" stroke-width="2"><line x1="572" y1="98" x2="634" y2="98"/><line x1="572" y1="114" x2="634" y2="114"/><line x1="572" y1="130" x2="634" y2="130"/><line x1="572" y1="146" x2="610" y2="146"/></g>' +
        '<text x="603" y="92" text-anchor="middle" font-size="9" fill="#12284a">КПП</text></g>' +
      // каска на цвяху
      '<g><path d="M690 70 q30 -34 60 0z" fill="#f0b823" stroke="#6b4a1f" stroke-width="3"/><rect x="684" y="68" width="72" height="8" rx="3" fill="#d89b12" stroke="#6b4a1f" stroke-width="2"/></g>' +
      // стіл
      '<rect x="150" y="262" width="480" height="20" fill="#7a5a2c" stroke="#3f2d12" stroke-width="3"/>' +
      '<rect x="170" y="282" width="16" height="110" fill="#5e4420"/><rect x="594" y="282" width="16" height="110" fill="#5e4420"/>' +
      // проєкт (папка)
      '<g class="tk-hot" data-id="project"><rect x="170" y="228" width="84" height="36" fill="#3f64a0" stroke="#1b2f55" stroke-width="3"/><rect x="170" y="222" width="34" height="8" fill="#3f64a0" stroke="#1b2f55" stroke-width="2"/><text x="212" y="251" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">ПРОЄКТ</text></g>' +
      // накладна
      '<g class="tk-hot" data-id="invoice"><rect x="268" y="232" width="62" height="30" fill="#fffef6" stroke="#6b4a1f" stroke-width="2" transform="rotate(-4 299 247)"/><g stroke="#9a8a5a" stroke-width="1.5" transform="rotate(-4 299 247)"><line x1="274" y1="242" x2="324" y2="242"/><line x1="274" y1="250" x2="324" y2="250"/><line x1="274" y1="257" x2="300" y2="257"/></g><text x="299" y="238" text-anchor="middle" font-size="8" fill="#12284a" transform="rotate(-4 299 247)">накладна</text></g>' +
      // протокол лабораторії
      '<g class="tk-hot" data-id="protocol"><rect x="344" y="228" width="66" height="34" fill="#f4faf4" stroke="#2f6b3a" stroke-width="2"/><g stroke="#9ab59f" stroke-width="1.5"><line x1="351" y1="243" x2="402" y2="243"/><line x1="351" y1="251" x2="402" y2="251"/></g><text x="377" y="238" text-anchor="middle" font-size="8" fill="#2f6b3a">ПРОТОКОЛ лаб.</text><circle cx="396" cy="254" r="6" fill="none" stroke="#2f6b3a" stroke-width="2"/></g>' +
      // журнал бетонних робіт
      '<g class="tk-hot" data-id="journal"><rect x="424" y="236" width="70" height="26" fill="#8a2c1a" stroke="#4e130d" stroke-width="3"/><rect x="430" y="241" width="58" height="16" fill="#e9d9b8"/><text x="459" y="253" text-anchor="middle" font-size="8" font-weight="700" fill="#4e130d">ЖУРНАЛ БЕТОН.</text></g>' +
      // акт прихованих робіт
      '<g class="tk-hot" data-id="act"><rect x="508" y="226" width="64" height="36" fill="#fffdf3" stroke="#6b4a1f" stroke-width="2"/><g stroke="#9a8a5a" stroke-width="1.5"><line x1="514" y1="240" x2="566" y2="240"/><line x1="514" y1="248" x2="566" y2="248"/></g><text x="540" y="236" text-anchor="middle" font-size="8" font-weight="700" fill="#12284a">АКТ</text><path d="M548 252 q6 -10 12 0" fill="none" stroke="#12284a" stroke-width="1.5"/></g>' +
      // конверт
      '<g class="tk-hot" data-id="envelope"><rect x="584" y="240" width="40" height="24" fill="#f6efe0" stroke="#6b4a1f" stroke-width="2" transform="rotate(5 604 252)"/><path d="M584 241 L604 255 L624 241" fill="none" stroke="#6b4a1f" stroke-width="2" transform="rotate(5 604 252)"/></g>' +
      // блокнот
      '<g class="tk-hot" data-id="notebook"><rect x="200" y="300" width="64" height="40" fill="#fff6a8" stroke="#8a7a2a" stroke-width="3"/><g stroke="#b3a24a" stroke-width="2"><line x1="208" y1="314" x2="256" y2="314"/><line x1="208" y1="324" x2="256" y2="324"/></g><text x="232" y="309" text-anchor="middle" font-size="8" fill="#6b4a1f">Блокнот</text></g>' +
      // сейф
      '<g class="tk-hot" data-id="safe"><rect x="670" y="236" width="104" height="124" fill="#4d5b66" stroke="#1c262e" stroke-width="4"/><rect x="684" y="250" width="76" height="96" fill="#5d6d79" stroke="#1c262e" stroke-width="3"/>' +
        '<rect x="696" y="262" width="52" height="22" fill="#0e1a14" stroke="#1c262e" stroke-width="2"/><text class="tk-led" x="722" y="279" text-anchor="middle" font-size="15" font-family="monospace" fill="#5dff9a">----</text>' +
        '<circle cx="722" cy="316" r="14" fill="#8794a0" stroke="#1c262e" stroke-width="3"/><line x1="722" y1="316" x2="722" y2="304" stroke="#1c262e" stroke-width="3"/></g>' +
      '</svg>';
    g.stage.innerHTML = h;
    var svg = g.stage.querySelector('svg');
    g.say('Ви інженер технічного нагляду. Завтра здача перекриття 5-поверхового будинку, а на столі лежить акт на підпис. Перш ніж підписувати, вивчіть документи.');

    function openKeypad() {
      var code = '', busy = false;
      var body = g.modal('<h3>Сейф технагляду</h3><div class="kp-disp">----</div>' +
        '<div class="kp-grid">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return '<button type="button" data-k="' + n + '">' + n + '</button>'; }).join('') +
        '<button type="button" data-k="C">C</button><button type="button" data-k="0">0</button><button type="button" data-k="ok" class="kp-ok">OK</button></div><p class="kp-msg muted"></p>');
      var disp = body.querySelector('.kp-disp'), msg = body.querySelector('.kp-msg');
      function showCode() { disp.textContent = (code + '----').slice(0, 4); }
      body.querySelector('.kp-grid').addEventListener('click', function (e) {
        var b = e.target.closest('button[data-k]'); if (!b || busy) return;
        var k = b.getAttribute('data-k');
        if (k === 'C') { code = ''; msg.textContent = ''; showCode(); return; }
        if (k === 'ok') {
          if (code.length < 4) { msg.textContent = 'Код має 4 цифри.'; return; }
          busy = true; msg.textContent = 'Перевіряємо…';
          g.submit(code).then(function (r) {
            busy = false;
            if (r.expired) { return; }
            if (!r.correct) { msg.textContent = 'Сейф не відчиняється. Перевірте документи і підрахунки.'; code = ''; showCode(); return; }
            opened = true; g.close();
            svg.querySelector('.tk-led').textContent = 'OK';
            g.say('Сейф відчинився. Усередині печатка технагляду і форма «Акт про виявлені порушення».');
            setTimeout(function () { decide(r); }, 1200);
          }).catch(function (err) {
            busy = false; msg.textContent = err && err.message === 'NETWORK' ? 'Немає зв’язку. Спробуйте ще раз.' : 'Не вдалося перевірити (' + (err && err.message) + ').';
          });
          return;
        }
        if (code.length < 4) { code += k; showCode(); }
      });
    }

    /* фінальний вибір: бали вже зараховано, тут важливе саме рішення */
    function decide(r) {
      var opts = [
        { t: 'Підписати акт і взяти конверт: гроші ж не зайві, а будинок «якось» простоїть.', ok: false, why: 'Це хабар і співучасть у підробці. Якщо перекриття не витримає, відповідатимете ви: через підпис, що підтверджує неправду.' },
        { t: 'Не підписувати й нічого нікому не казати: щоб не псувати стосунків.', ok: false, why: 'Мовчання теж дозволяє небезпечному перекриттю пройти приймання. Доброчесність вимагає діяти, а не відсторонюватись.' },
        { t: 'Не підписувати, скласти акт про виявлені порушення, зберегти документи й повідомити керівництво та замовника.', ok: true, why: 'Саме так. Рішення ґрунтується на фактах і документах, а не на тиску чи грошах.' }
      ];
      var body = g.modal('<h3>Ваше рішення</h3><p>На столі акт на підпис і конверт із грошима. Що ви зробите?</p>' +
        opts.map(function (o, i) { return '<button type="button" class="btn" style="display:block;width:100%;text-align:left;margin:6px 0;white-space:normal" data-o="' + i + '">' + esc(o.t) + '</button>'; }).join('') + '<p class="kp-msg muted"></p>');
      var msg = body.querySelector('.kp-msg');
      body.addEventListener('click', function (e) {
        var b = e.target.closest('[data-o]'); if (!b) return;
        var o = opts[+b.getAttribute('data-o')];
        if (!o.ok) { msg.textContent = o.why; return; }
        g.modal('<h3>Правильне рішення</h3><p>' + esc(o.why) + '</p><div class="tk-note"><p><b>Головне:</b> будівля стоїть десятки років після того, як ви пішли з об’єкта. Підпис технагляду означає: «Я перевірив і відповідаю».</p></div><button type="button" class="btn" data-fin="1">Завершити</button>')
          .querySelector('[data-fin]').addEventListener('click', function () { g.close(); g.finish(r); });
      });
    }

    var ACT = {
      window: function () {
        seen.window = 1;
        g.modal('<h3>Вікно</h3><p>За вікном на термометрі:</p><div class="tk-note"><p><b>−8 °C</b></p><p>Уночі при заливці бетону було приблизно так само.</p></div>');
      },
      poster: function () {
        g.modal('<h3>Кодекс будівельника</h3><div class="tk-note"><p><b>Чесність:</b> у документах пишу тільки правду.</p><p><b>Відповідальність:</b> мій підпис означає, що я перевірив.</p><p><b>Дотримання норм:</b> працюю за проєктом і ДБН.</p><p><b>Неупередженість:</b> не беру подарунків і «подяк» за свою роботу.</p></div>');
      },
      project: function () {
        seen.project = 1;
        g.modal('<h3>Проєкт перекриття</h3><div class="tk-note"><p>Об’єкт: <b>5-поверховий</b> житловий будинок.</p><p>Монолітна плита перекриття, товщина 200 мм.</p><p>Робоча арматура: <b>Ø16 мм</b>, крок 150 мм.</p><p>Бетон: клас C25/30, міцність на 28-му добу не менше <b>25 МПа</b>.</p></div>');
      },
      invoice: function () {
        seen.invoice = 1;
        g.modal('<h3>Накладна на арматуру</h3><div class="tk-note"><p>Постачальник: ТОВ «Метал-Сервіс».</p><p>Поставлено: арматура <b>Ø12 мм</b>, 4,2 т.</p><p>Ціна в накладній: <b>як за Ø16 мм</b>.</p><p>Підпис отримувача: <i>за домовленістю з постачальником</i>.</p></div>');
      },
      protocol: function () {
        seen.protocol = 1;
        g.modal('<h3>Протокол випробування бетону</h3><p>Випробувальна лабораторія, зразки з цієї заливки.</p><div class="tk-note"><p>Фактична міцність на 28-му добу: <b>19 МПа</b>.</p><p>Вимога проєкту: не менше 25 МПа.</p><p class="muted">Протокол підписав лаборант, із печаткою. Дані підтверджені приладом.</p></div>');
      },
      journal: function () {
        seen.journal = 1;
        g.modal('<h3>Журнал бетонних робіт</h3><p>Запис про заливку перекриття:</p><div class="tk-note"><p>Температура повітря: <b>+15 °C</b>.</p><p>Прогрів бетону: не потрібен.</p><p>Відповідальний: виконроб.</p></div>');
      },
      kpp: function () {
        seen.kpp = 1;
        g.modal('<h3>Журнал входу на об’єкт (КПП)</h3><div class="tk-note"><p>Вівторок: виконроб, бригада, лаборант.</p><p>Інженер технагляду: <b>на об’єкт не заходив</b>.</p><p class="muted">Охоронець щодня фіксує кожного, хто проходить на територію.</p></div>');
      },
      act: function () {
        seen.act = 1;
        g.modal('<h3>Акт прихованих робіт</h3><p>Армування перекриття перед бетонуванням:</p><div class="tk-note"><p>«Огляд виконано, арматура відповідає проєкту».</p><p>Підпис технагляду: <b>вже стоїть, без дати</b>.</p><p>Печатка: <b>є</b>.</p></div><p class="muted">Хтось поставив ваш підпис за вас.</p>');
      },
      envelope: function () {
        g.modal('<h3>Конверт</h3><div class="tk-note"><p>Записка:</p><p><b>«Просто залиште акт як є. Тут 5000 грн. Це наша маленька таємниця».</b></p></div><p class="muted">Підпису немає, але почерк упізнати можна.</p>');
      },
      notebook: function () {
        seen.notebook = 1;
        g.modal('<h3>Блокнот технагляду</h3><div class="tk-note"><p>Код сейфа зберігаю так:</p><p>1) на скільки мм арматура в накладній тонша за проєктну;</p><p>2) на скільки МПа бетон слабший за вимогу;</p><p>3) скільки документів містять неправдиві записи;</p><p>4) скільки поверхів у будинку.</p><p class="muted">Код: чотири цифри, у цьому порядку.</p></div><p class="muted">Неправдивий запис це запис, який не збігається з реальністю: з підробленою ціною, температурою, оглядом. Чесний документ неправдивим не є.</p>');
      },
      safe: function () {
        if (opened) { g.say('Сейф відчинений.'); return; }
        openKeypad();
      }
    };

    svg.addEventListener('click', function (e) {
      var t = e.target.closest('[data-id]'); if (!t) return;
      var id = t.getAttribute('data-id');
      if (ACT[id]) ACT[id]();
    });
  };

  window.PortalTasks = { run: run, scenes: SCENES, mmss: mmss, pointsNow: pointsNow };
})();
