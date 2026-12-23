/* Калькулятори з будівельної механіки: поля вводу, схема, результати. */
(function (root) {
  'use strict';
  var fm = root.BMC.fm;
  function $(id) { return document.getElementById(id); }
  function val(id, d) { var e = $(id); if (!e) return d; var v = parseFloat(String(e.value).replace(',', '.')); return isFinite(v) ? v : d; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }

  /* Редактор рядків: навантаження, опори, вузли тощо.
     cfg: {box, rows, cols:[{f, type:'sel'|'num'|'text', opts:[[v,label]]|fn(row), label:str|fn(row), show:fn(row)}], onChange, numbered} */
  function editor(cfg) {
    function render() {
      var box = $(cfg.box); box.innerHTML = '';
      if (!cfg.rows.length) { box.innerHTML = '<p class="hint">' + (cfg.empty || 'Поки нічого немає. Натисніть кнопку нижче.') + '</p>'; }
      cfg.rows.forEach(function (row, i) {
        var d = document.createElement('div'); d.className = 'lrow';
        var h = cfg.numbered === false ? '' : '<b class="no">' + (cfg.prefix || '') + (i + 1) + '</b>';
        cfg.cols.forEach(function (c) {
          if (c.show && !c.show(row)) return;
          var lab = typeof c.label === 'function' ? c.label(row) : (c.label || '');
          if (lab) h += '<label>' + lab + '</label>';
          if (c.type === 'sel') {
            var opts = typeof c.opts === 'function' ? c.opts(row) : c.opts;
            h += '<select data-i="' + i + '" data-f="' + c.f + '">' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(row[c.f]) === String(o[0]) ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
          } else if (c.type === 'chk') {
            h += '<input type="checkbox" data-i="' + i + '" data-f="' + c.f + '"' + (row[c.f] ? ' checked' : '') + '>';
          } else {
            h += '<input type="' + (c.type === 'text' ? 'text' : 'number') + '" step="any" data-i="' + i + '" data-f="' + c.f + '" value="' + esc(row[c.f] === undefined ? '' : row[c.f]) + '"' + (c.w ? ' style="width:' + c.w + 'px"' : '') + '>';
          }
        });
        if (cfg.del !== false) h += '<button type="button" class="btn-del" data-del="' + i + '" title="Видалити">✕</button>';
        d.innerHTML = h; box.appendChild(d);
      });
      [].forEach.call(box.querySelectorAll('input'), function (e) {
        var ev = e.type === 'checkbox' ? 'change' : 'input';
        e.addEventListener(ev, function () {
          var r = cfg.rows[+e.getAttribute('data-i')], f = e.getAttribute('data-f');
          r[f] = e.type === 'checkbox' ? e.checked : e.type === 'text' ? e.value : parseFloat(String(e.value).replace(',', '.'));
          cfg.onChange();
        });
        if (e.type === 'text') e.addEventListener('change', function () { render(); cfg.onChange(); });
      });
      [].forEach.call(box.querySelectorAll('select'), function (e) {
        e.addEventListener('change', function () {
          var r = cfg.rows[+e.getAttribute('data-i')], f = e.getAttribute('data-f'), v = e.value;
          r[f] = (cfg.numSel && cfg.numSel.indexOf(f) >= 0) ? +v : v;
          if (f === 'ty' && v === 'U' && 'b' in r && !(parseFloat(r.b) > parseFloat(r.a))) r.b = (parseFloat(r.a) || 0) + 2;
          if (cfg.onSel) cfg.onSel(r, f);
          render(); cfg.onChange();
        });
      });
      [].forEach.call(box.querySelectorAll('[data-del]'), function (e) {
        e.addEventListener('click', function () { var i = +e.getAttribute('data-del'); if (cfg.onDel) cfg.onDel(i); else cfg.rows.splice(i, 1); render(); cfg.onChange(); });
      });
    }
    cfg.render = render;
    if (cfg.add) $(cfg.add).addEventListener('click', function () { var r = cfg.make(); if (r) cfg.rows.push(r); render(); cfg.onChange(); });
    render();
    return cfg;
  }

  function bind(ids, fn) { ids.forEach(function (id) { var e = $(id); if (!e) return; e.addEventListener('input', fn); e.addEventListener('change', fn); }); }

  /* Кінцеві результати: картки як у калькуляторі збіжної системи сил */
  function stats(id, items, note) {
    var h = '<div class="stats">' + items.map(function (it) {
      return '<div' + (it.cls ? ' class="' + it.cls + '"' : '') + '><span>' + it.n + '</span><b>' + it.v + '</b>' + (it.s ? '<small>' + it.s + '</small>' : '') + '</div>';
    }).join('') + '</div>';
    if (note) h += '<p class="hint" style="margin-top:12px">' + note + '</p>';
    $(id).innerHTML = h;
  }
  function error(id, msg) { $(id).innerHTML = '<p class="calc-error">' + esc(msg) + '</p>'; }
  function unit(v, u, d) { return fm(v, d) + (u ? ' <small style="display:inline;font-size:15px">' + u + '</small>' : ''); }

  /* ---------- Схема ---------- */
  var INK = '#12284a', LOAD = '#c0392b', UDL = '#1f6fb2', MEM = '#7a5a3a';
  function scene(cv, sc) {
    var x = cv.getContext('2d'), W = cv.width, H = cv.height;
    x.clearRect(0, 0, W, H);
    var P = [];
    (sc.members || []).forEach(function (m) { P.push([m.x1, m.y1], [m.x2, m.y2]); });
    (sc.poly || []).forEach(function (p) { p.pts.forEach(function (q) { P.push(q); }); });
    (sc.sup || []).forEach(function (s) { P.push([s.x, s.y]); });
    if (!P.length) { x.fillStyle = '#556580'; x.font = '15px Arial'; x.textAlign = 'center'; x.fillText('Схема з\u2019явиться тут', W / 2, H / 2); return; }
    var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    P.forEach(function (p) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); });
    var pad = sc.pad || 80, bw = Math.max(x1 - x0, 1e-6), bh = Math.max(y1 - y0, 1e-6);
    var s = Math.min((W - 2 * pad) / bw, (H - 2 * pad) / bh); if (!isFinite(s) || s <= 0) s = 40; if (bw < 1e-5) s = Math.min(s, (H - 2 * pad) / bh); if (bh < 1e-5) s = Math.min(s, (W - 2 * pad) / bw);
    var ox = (W - bw * s) / 2 - x0 * s, oy = (H + bh * s) / 2 + y0 * s + (sc.shiftY || 0);
    function X(v) { return ox + v * s; } function Y(v) { return oy - v * s; }
    function ln(a, b, c, d, col, w, dash) { x.strokeStyle = col; x.lineWidth = w; x.setLineDash(dash || []); x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke(); x.setLineDash([]); }
    function arrow(a, b, c, d, col, w) { ln(a, b, c, d, col, w); var t = Math.atan2(d - b, c - a), h = 8 + w; x.fillStyle = col; x.beginPath(); x.moveTo(c, d); x.lineTo(c - h * Math.cos(t - 0.4), d - h * Math.sin(t - 0.4)); x.lineTo(c - h * Math.cos(t + 0.4), d - h * Math.sin(t + 0.4)); x.closePath(); x.fill(); }
    function text(t, px, py, col, al, font) { x.font = font || 'bold 12px Arial'; x.textAlign = al || 'center'; var w = x.measureText(t).width, l = al === 'left' ? px : al === 'right' ? px - w : px - w / 2; x.fillStyle = 'rgba(255,255,255,0.85)'; x.fillRect(l - 2, py - 12, w + 4, 16); x.fillStyle = col; x.fillText(t, px, py); }
    function dot(px, py, r, col) { x.fillStyle = col; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); }
    (sc.members || []).forEach(function (m) { ln(X(m.x1), Y(m.y1), X(m.x2), Y(m.y2), m.col || MEM, m.w || 7, m.dash ? [10, 7] : null); });
    (sc.poly || []).forEach(function (p) { x.strokeStyle = MEM; x.lineWidth = 7; x.beginPath(); p.pts.forEach(function (q, i) { if (i) x.lineTo(X(q[0]), Y(q[1])); else x.moveTo(X(q[0]), Y(q[1])); }); x.stroke(); });
    (sc.nodes || []).forEach(function (p) { dot(X(p[0]), Y(p[1]), 4, INK); });
    (sc.sup || []).forEach(function (q) {
      var px = X(q.x), py = Y(q.y);
      x.strokeStyle = INK; x.lineWidth = 2; x.fillStyle = '#f4efe3';
      if (q.ty === 'fix') {
        var d = q.dir || 'down';
        if (d === 'down') { ln(px - 24, py, px + 24, py, INK, 4); for (var i = -22; i <= 18; i += 8) ln(px + i, py, px + i - 7, py + 10, INK, 1.5); }
        else { var sg = d === 'left' ? -1 : 1; ln(px, py - 24, px, py + 24, INK, 4); for (var j = -22; j <= 18; j += 8) ln(px, py + j, px + sg * 10, py + j + 7, INK, 1.5); }
        return;
      }
      if (q.ty === 'rollx') { x.beginPath(); x.moveTo(px, py); x.lineTo(px - 18, py - 12); x.lineTo(px - 18, py + 12); x.closePath(); x.fill(); x.stroke(); ln(px - 26, py - 14, px - 26, py + 14, INK, 2); return; }
      x.beginPath(); x.moveTo(px, py); x.lineTo(px - 12, py + 18); x.lineTo(px + 12, py + 18); x.closePath(); x.fill(); x.stroke();
      if (q.ty === 'roll') { ln(px - 18, py + 24, px + 18, py + 24, INK, 2); }
      else { ln(px - 18, py + 18, px + 18, py + 18, INK, 2); for (var k = -16; k <= 12; k += 7) ln(px + k, py + 18, px + k - 6, py + 25, INK, 1.3); }
    });
    (sc.hinges || []).forEach(function (p) { x.fillStyle = '#fff'; x.strokeStyle = INK; x.lineWidth = 2.5; x.beginPath(); x.arc(X(p[0]), Y(p[1]), 6, 0, 7); x.fill(); x.stroke(); });
    (sc.U || []).forEach(function (u) {
      var ax = X(u.x1), ay = Y(u.y1), bx = X(u.x2), by = Y(u.y2), dx = u.dx, dy = -u.dy, L = 34, n = Math.max(2, Math.round(Math.hypot(bx - ax, by - ay) / 22));
      ln(ax - dx * L, ay - dy * L, bx - dx * L, by - dy * L, UDL, 2);
      for (var i = 0; i <= n; i++) { var px = ax + (bx - ax) * i / n, py = ay + (by - ay) * i / n; arrow(px - dx * L, py - dy * L, px - dx * 5, py - dy * 5, UDL, 1.5); }
      if (u.t) text(u.t, (ax + bx) / 2 - dx * (L + 12), (ay + by) / 2 - dy * (L + 12) + 4, UDL);
    });
    (sc.F || []).forEach(function (f) {
      var px = X(f.x), py = Y(f.y), dx = f.dx, dy = -f.dy, L = 52;
      arrow(px - dx * L, py - dy * L, px - dx * 4, py - dy * 4, LOAD, 3);
      text(f.t, px - dx * (L + 6) + (dy !== 0 ? 8 : 0), py - dy * (L + 6) + (dx !== 0 ? -8 : 4), LOAD, dy !== 0 ? 'left' : (dx > 0 ? 'right' : 'left'));
    });
    (sc.Mo || []).forEach(function (m) {
      var px = X(m.x), py = Y(m.y);
      x.strokeStyle = LOAD; x.lineWidth = 2.5; x.beginPath(); x.arc(px, py, 18, Math.PI * 0.2, Math.PI * 1.8, !m.cw); x.stroke();
      var ea = m.cw ? Math.PI * 1.8 : Math.PI * 0.2; dot(px + 18 * Math.cos(ea), py + 18 * Math.sin(ea), 4, LOAD);
      text(m.t, px + 22, py - 20, LOAD, 'left');
    });
    (sc.dims || []).forEach(function (d) {
      var ax = X(d.x1), ay = Y(d.y1), bx = X(d.x2), by = Y(d.y2), col = '#556580';
      if (Math.abs(ay - by) < 1) { var yy = ay + (d.off || 40); ln(ax, yy, bx, yy, col, 1.2); ln(ax, yy - 5, ax, yy + 5, col, 1.2); ln(bx, yy - 5, bx, yy + 5, col, 1.2); text(d.t, (ax + bx) / 2, yy - 5, col, 'center', '12px Arial'); }
      else { var xx = ax + (d.off || -40); ln(xx, ay, xx, by, col, 1.2); ln(xx - 5, ay, xx + 5, ay, col, 1.2); ln(xx - 5, by, xx + 5, by, col, 1.2); x.save(); x.translate(xx - 6, (ay + by) / 2); x.rotate(-Math.PI / 2); text(d.t, 0, 0, col, 'center', '12px Arial'); x.restore(); }
    });
    (sc.txt || []).forEach(function (t) { text(t.t, X(t.x) + (t.dx || 0), Y(t.y) + (t.dy || 0), t.col || INK, t.al || 'center', t.font || 'bold 13px Arial'); });
    return { X: X, Y: Y, s: s };
  }

  /* перетворення навантажень на балці у примітиви схеми (вісь балки y = 0) */
  function beamLoads(sc, loads, map) {
    sc.F = sc.F || []; sc.U = sc.U || []; sc.Mo = sc.Mo || [];
    loads.forEach(function (d) {
      var v = parseFloat(d.v); if (!isFinite(v) || !v) return;
      var m = map(d); if (!m) return;
      var dn = v > 0 ? 1 : -1;
      if (d.ty === 'M') sc.Mo.push({ x: m.a[0], y: m.a[1], cw: v > 0, t: 'M = ' + fm(Math.abs(v), 2) });
      else if (d.ty === 'U') sc.U.push({ x1: m.a[0], y1: m.a[1], x2: m.b[0], y2: m.b[1], dx: m.dir[0] * dn, dy: m.dir[1] * dn, t: (m.uname || 'q') + ' = ' + fm(Math.abs(v), 2) });
      else sc.F.push({ x: m.a[0], y: m.a[1], dx: m.dir[0] * dn, dy: m.dir[1] * dn, t: (m.fname || 'F') + ' = ' + fm(Math.abs(v), 2) });
    });
    return sc;
  }

  root.BMU = { $: $, val: val, esc: esc, editor: editor, bind: bind, stats: stats, error: error, unit: unit, scene: scene, beamLoads: beamLoads, fm: fm };
})(this);
