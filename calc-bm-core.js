/* Калькулятори з будівельної механіки: спільні розрахунки.
   Тут лише математика, без сторінки. Кожен калькулятор показує тільки кінцеву відповідь. */
(function (root) {
  'use strict';

  function fm(v, d) {
    d = d === undefined ? 2 : d;
    var p = Math.pow(10, d), r = Math.round(v * p + (v >= 0 ? 1e-7 : -1e-7)) / p;
    if (!isFinite(r)) return '—';
    if (Math.abs(r) < 1e-9) r = 0;
    return String(r).replace('.', ',').replace('-', '\u2212');
  }

  function gauss(A, b) {
    var n = b.length, i, j, k, mx = 0;
    for (i = 0; i < n; i++) for (j = 0; j < n; j++) mx = Math.max(mx, Math.abs(A[i][j]));
    var tol = 1e-10 * (mx || 1);
    for (i = 0; i < n; i++) {
      var p = i;
      for (j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
      var t = A[i]; A[i] = A[p]; A[p] = t; var tb = b[i]; b[i] = b[p]; b[p] = tb;
      if (Math.abs(A[i][i]) < tol) return null;
      for (j = i + 1; j < n; j++) {
        var f = A[j][i] / A[i][i];
        for (k = i; k < n; k++) A[j][k] -= f * A[i][k];
        b[j] -= f * b[i];
      }
    }
    var x = new Array(n);
    for (i = n - 1; i >= 0; i--) { var s = b[i]; for (j = i + 1; j < n; j++) s -= A[i][j] * x[j]; x[i] = s / A[i][i]; }
    return x;
  }
  function fin(v, d) { v = parseFloat(v); return isFinite(v) ? v : d; }

  /* ---------- 1. Ступінь вільності ---------- */
  function wsys(o) {
    var W = o.mode === 'truss' ? 2 * o.V - o.S - o.S0 : 3 * o.D - 2 * o.Sh - o.S0;
    return { W: W };
  }

  /* ---------- 2. Шарнірна (Гербера) балка ----------
     sup: [{x, ty:'pin'|'fix'}], hinges: [x], loads: [{ty:'F'|'U'|'M', a, b, v}]
     F і q додатні вниз, момент додатний за годинниковою стрілкою. */
  function gerber(o) {
    var L = Math.max(0.01, fin(o.L, 0)), sup = o.sup.slice(), hn = o.hinges.slice(), ld = [];
    o.loads.forEach(function (d) {
      var v = fin(d.v, 0); if (!v) return;
      var a = Math.min(L, Math.max(0, fin(d.a, 0))), b = Math.min(L, Math.max(0, fin(d.b, a)));
      if (d.ty === 'U') { var s1 = Math.min(a, b), s2 = Math.max(a, b); if (s2 - s1 > 1e-9) ld.push({ ty: 'U', a: s1, b: s2, v: v }); }
      else ld.push({ ty: d.ty, a: a, v: v });
    });
    var unk = [];
    sup.forEach(function (s, i) { var x = Math.min(L, Math.max(0, fin(s.x, 0))); unk.push({ k: 'V', x: x, s: i }); if (s.ty === 'fix') unk.push({ k: 'M', x: x, s: i }); });
    var nh = hn.length;
    if (unk.length !== 2 + nh) return { err: 'Опорних в\u2019язей має бути на 2 більше, ніж шарнірів. Зараз в\u2019язей ' + unk.length + ', шарнірів ' + nh + ' (опора дає 1 в\u2019язь, защемлення 2).' };
    function lM(x) { var r = 0; ld.forEach(function (d) { if (d.ty === 'F') { if (d.a < x) r -= d.v * (x - d.a); } else if (d.ty === 'M') { if (d.a < x) r += d.v; } else { var up = Math.min(d.b, x); if (up > d.a) r -= d.v * (up - d.a) * (x - (d.a + up) / 2); } }); return r; }
    function lQ(x) { var r = 0; ld.forEach(function (d) { if (d.ty === 'F') { if (d.a < x) r -= d.v; } else if (d.ty === 'U') { var up = Math.min(d.b, x); if (up > d.a) r -= d.v * (up - d.a); } }); return r; }
    function uM(u, x) { if (!(u.x < x)) return 0; return u.k === 'V' ? (x - u.x) : 1; }
    function uQ(u, x) { return (u.k === 'V' && u.x < x) ? 1 : 0; }
    var xe = L + 1, A = [], b = [];
    A.push(unk.map(function (u) { return uQ(u, xe); })); b.push(-lQ(xe));
    A.push(unk.map(function (u) { return uM(u, xe); })); b.push(-lM(xe));
    hn.forEach(function (h) { h = fin(h, 0); A.push(unk.map(function (u) { return uM(u, h); })); b.push(-lM(h)); });
    var X = gauss(A, b);
    if (!X) return { err: 'Схема змінювана: шарніри й опори розставлені так, що частина балки може рухатись. Змініть розташування опор або шарнірів.' };
    function M(x) { var r = lM(x); unk.forEach(function (u, i) { r += X[i] * uM(u, x); }); return r; }
    function Q(x) { var r = lQ(x); unk.forEach(function (u, i) { r += X[i] * uQ(u, x); }); return r; }
    var xs = [], i, n = 1200; for (i = 0; i <= n; i++) xs.push(L * i / n);
    var br = [0, L]; unk.forEach(function (u) { br.push(u.x); }); ld.forEach(function (d) { br.push(d.a); if (d.ty === 'U') br.push(d.b); });
    br.forEach(function (t) { xs.push(t - 1e-7, t + 1e-7); });
    var mx = -1e18, mn = 1e18, qa = 0;
    xs.forEach(function (x) { if (x < 0 || x > L) return; var m = M(x), q = Q(x); if (m > mx) mx = m; if (m < mn) mn = m; if (Math.abs(q) > Math.abs(qa)) qa = q; });
    var R = sup.map(function () { return { V: 0, M: null }; });
    unk.forEach(function (u, k) { if (u.k === 'V') R[u.s].V = X[k]; else R[u.s].M = X[k]; });
    return { R: R, Mmax: mx, Mmin: mn, Qmax: qa, M: M, Q: Q, L: L, ld: ld };
  }

  /* ---------- 3. Рами (шлях від A по лівій стійці, ригелю, правій стійці) ---------- */
  function fGeom(h, l, c) { return { h: Math.max(0.1, h), l: Math.max(0.1, l), c: c }; }
  function fPt(g, t) { if (t <= g.h) return [0, t]; if (t <= g.h + g.l) return [t - g.h, g.h]; return [g.l, g.h - (t - g.h - g.l)]; }
  function fEt(g, t) { if (t < g.h) return [0, 1]; if (t < g.h + g.l) return [1, 0]; return [0, -1]; }
  function fT(g, el, pos) { var lim = el === 'b' ? g.l : g.h; pos = Math.min(lim, Math.max(0, pos)); return el === 'L' ? pos : el === 'b' ? g.h + pos : 2 * g.h + g.l - pos; }
  function fLoads(g, L) {
    var out = [];
    L.forEach(function (ld) {
      var v = fin(ld.v, 0); if (!v) return; var a = fin(ld.a, 0), b = fin(ld.b, a);
      if (ld.ty === 'M') { out.push({ k: 'M', t: fT(g, ld.el, a), m: -v }); return; }
      var tr = ld.ty === 'F' || ld.ty === 'U', F;
      if (ld.el === 'b') F = tr ? [0, -v] : [v, 0]; else F = tr ? [v, 0] : [0, -v];
      if (ld.ty === 'U') { var t1 = fT(g, ld.el, a), t2 = fT(g, ld.el, b); if (t1 > t2) { var q = t1; t1 = t2; t2 = q; } if (t2 - t1 < 1e-9) return; out.push({ k: 'U', t1: t1, t2: t2, w: F }); }
      else out.push({ k: 'F', t: fT(g, ld.el, a), F: F });
    });
    return out;
  }
  function fAcc(g, ls, tl, S) {
    var fx = 0, fy = 0, mm = 0;
    ls.forEach(function (o) {
      if (o.k === 'M') { if (o.t < tl) mm += o.m; }
      else if (o.k === 'F') { if (o.t < tl) { var p = fPt(g, o.t); fx += o.F[0]; fy += o.F[1]; mm += (p[0] - S[0]) * o.F[1] - (p[1] - S[1]) * o.F[0]; } }
      else { var up = Math.min(o.t2, tl); if (up > o.t1) { var len = up - o.t1, p2 = fPt(g, (o.t1 + up) / 2), Fx = o.w[0] * len, Fy = o.w[1] * len; fx += Fx; fy += Fy; mm += (p2[0] - S[0]) * Fy - (p2[1] - S[1]) * Fx; } }
    });
    return { fx: fx, fy: fy, mm: mm };
  }
  function fSec(g, ls, R, t) {
    var S = fPt(g, t), r = fAcc(g, ls, t, S), fx = r.fx + R.HA, fy = r.fy + R.VA, mm = r.mm + (0 - S[0]) * R.VA - (0 - S[1]) * R.HA;
    var et = fEt(g, t), n = [et[1], -et[0]];
    return { N: -(fx * et[0] + fy * et[1]), Q: -(fx * n[0] + fy * n[1]), M: mm };
  }
  function frame3(o) {
    var g = fGeom(fin(o.h, 4), fin(o.l, 12), 0); g.c = Math.min(g.l - 0.01, Math.max(0.01, fin(o.c, g.l / 2)));
    var ls = fLoads(g, o.loads), big = 1e9, TA = fAcc(g, ls, big, [0, 0]), TB = fAcc(g, ls, big, [g.l, 0]), LC = fAcc(g, ls, g.h + g.c, [g.c, g.h]);
    var VB = -TA.mm / g.l, VA = TB.mm / g.l, HA = (g.c * VA - LC.mm) / g.h, HB = -TA.fx - HA, R = { VA: VA, VB: VB, HA: HA, HB: HB }, e = 1e-7;
    return { R: R, M1: fSec(g, ls, R, g.h - e).M, M2: fSec(g, ls, R, g.h + g.l - e).M, g: g };
  }

  /* Портальна рама з шарнірними опорами: метод сил (зайва невідома - H у B) */
  function frameForce(o) {
    var g = fGeom(fin(o.h, 3), fin(o.l, 6), 0); g.c = g.l / 2; g.k = Math.max(0.01, fin(o.k, 1));
    var ls = fLoads(g, o.loads);
    function reac(ls2) { var big = 1e9, TA = fAcc(g, ls2, big, [0, 0]), TB = fAcc(g, ls2, big, [g.l, 0]); return { VA: TB.mm / g.l, VB: -TA.mm / g.l, HA: -TA.fx, HB: 0 }; }
    var NI = 3000;
    function integ(la, Ra, lb, Rb) {
      var tot = 2 * g.h + g.l, s = 0;
      [[0, g.h, 1], [g.h, g.h + g.l, 1 / g.k], [g.h + g.l, tot, 1]].forEach(function (rg) {
        var dt = (rg[1] - rg[0]) / NI, i, t;
        for (i = 0; i < NI; i++) { t = rg[0] + dt * (i + 0.5); s += fSec(g, la, Ra, t).M * fSec(g, lb, Rb, t).M * dt * rg[2]; }
      });
      return s;
    }
    var tEnd = 2 * g.h + g.l, ls1 = [{ k: 'F', t: tEnd, F: [1, 0] }], R0 = reac(ls), R1 = reac(ls1);
    var d11 = integ(ls1, R1, ls1, R1), D1F = integ(ls1, R1, ls, R0), X1 = -D1F / d11;
    var R = { VA: R0.VA, VB: R0.VB, HA: R0.HA - X1, HB: X1 }, e = 1e-7;
    return { X1: X1, R: R, MC: fSec(g, ls, R, g.h - e).M, MD: fSec(g, ls, R, g.h + g.l + e).M, Mmid: fSec(g, ls, R, g.h + g.l / 2).M };
  }

  /* ---------- Консольна Г-подібна рама (від вільного кінця B) ---------- */
  function cframe(o) {
    var g = { h: Math.max(0.1, fin(o.h, 6)), l: Math.max(0.1, fin(o.l, 4)), sg: o.sg === -1 ? -1 : 1 };
    function pt(t) { return t <= g.l ? [g.sg * (g.l - t), g.h] : [0, g.h - (t - g.l)]; }
    function tOf(el, pos) { return el === 'b' ? g.l - Math.min(g.l, Math.max(0, pos)) : g.l + (g.h - Math.min(g.h, Math.max(0, pos))); }
    var ls = [];
    o.loads.forEach(function (ld) {
      var v = fin(ld.v, 0); if (!v) return; var a = fin(ld.a, 0), b = fin(ld.b, a);
      if (ld.ty === 'M') { ls.push({ k: 'M', t: tOf(ld.el, a), m: -v }); return; }
      var F; if (ld.el === 'b') F = ld.ty === 'F' || ld.ty === 'U' ? [0, -v] : [v, 0]; else F = ld.ty === 'F' || ld.ty === 'U' ? [v, 0] : [0, -v];
      if (ld.ty === 'U') { var t1 = tOf(ld.el, a), t2 = tOf(ld.el, b); if (t1 > t2) { var q = t1; t1 = t2; t2 = q; } if (t2 - t1 < 1e-9) return; ls.push({ k: 'U', t1: t1, t2: t2, w: F }); }
      else ls.push({ k: 'F', t: tOf(ld.el, a), F: F });
    });
    function sec(t) {
      var fx = 0, fy = 0, mm = 0, S = pt(t);
      ls.forEach(function (o2) {
        if (o2.k === 'M') { if (o2.t < t) mm += o2.m; }
        else if (o2.k === 'F') { if (o2.t < t) { var p = pt(o2.t); fx += o2.F[0]; fy += o2.F[1]; mm += (p[0] - S[0]) * o2.F[1] - (p[1] - S[1]) * o2.F[0]; } }
        else { var up = Math.min(o2.t2, t); if (up > o2.t1) { var len = up - o2.t1, p2 = pt((o2.t1 + up) / 2), Fx = o2.w[0] * len, Fy = o2.w[1] * len; fx += Fx; fy += Fy; mm += (p2[0] - S[0]) * Fy - (p2[1] - S[1]) * Fx; } }
      });
      return { M: mm };
    }
    var fx = 0, fy = 0, mm = 0;
    ls.forEach(function (o2) {
      if (o2.k === 'M') mm += o2.m;
      else if (o2.k === 'F') { var p = pt(o2.t); fx += o2.F[0]; fy += o2.F[1]; mm += p[0] * o2.F[1] - p[1] * o2.F[0]; }
      else { var len = o2.t2 - o2.t1, p2 = pt((o2.t1 + o2.t2) / 2), Fx = o2.w[0] * len, Fy = o2.w[1] * len; fx += Fx; fy += Fy; mm += p2[0] * Fy - p2[1] * Fx; }
    });
    var R = { HA: -fx, VA: -fy, MA: -mm };
    return { R: R, MC: sec(g.l - 1e-7).M, MAs: sec(g.l + g.h).M };
  }

  /* ---------- Метод переміщень: стійка AC защемлена в A, ригель CD шарнірно опертий у D ---------- */
  function frameDisp(o) {
    var g = { h: Math.max(0.1, fin(o.h, 4)), l: Math.max(0.1, fin(o.l, 6)), ec: Math.max(0.01, fin(o.ec, 1)), eb: Math.max(0.01, fin(o.eb, 1)) };
    function mlen(m) { return m === 'c' ? g.h : g.l; }
    var lc = { c: [], b: [] };
    o.loads.forEach(function (ld) {
      var v = fin(ld.v, 0); if (!v) return; var m = ld.el, len = mlen(m), a = Math.min(len, Math.max(0, fin(ld.a, 0))), b = Math.min(len, Math.max(0, fin(ld.b, a)));
      var sa = m === 'c' ? len - a : a, sb = m === 'c' ? len - b : b, sgn = m === 'c' ? -1 : 1;
      if (ld.ty === 'M') lc[m].push({ k: 'M', s: sa, m: v });
      else if (ld.ty === 'F') lc[m].push({ k: 'F', s: sa, f: sgn * v });
      else if (ld.ty === 'N') lc[m].push({ k: 'A', s: sa, f: v });
      else { var s1 = Math.min(sa, sb), s2 = Math.max(sa, sb); if (s2 - s1 > 1e-9) lc[m].push({ k: 'U', s1: s1, s2: s2, w: sgn * v }); }
    });
    function uNear(len, type, s) { return type === 'fixed' ? s * (len - s) * (len - s) / (len * len) : s * (len - s) * (2 * len - s) / (2 * len * len); }
    function dNear(len, type, s) { return type === 'fixed' ? (len - s) * (len - 3 * s) / (len * len) : (2 * len * len - 6 * len * s + 3 * s * s) / (2 * len * len); }
    function uFar(len, s) { return s * s * (s - len) / (len * len); }
    function dFar(len, s) { return (3 * s * s - 2 * len * s) / (len * len); }
    function fem(len, ls, near, type) {
      var tot = 0, N = 2000, i;
      var u = near ? function (s) { return uNear(len, type, s); } : function (s) { return uFar(len, s); };
      var d = near ? function (s) { return dNear(len, type, s); } : function (s) { return dFar(len, s); };
      ls.forEach(function (q) { if (q.k === 'F') tot += q.f * u(q.s); else if (q.k === 'M') tot += q.m * d(q.s); else if (q.k === 'U') { var ds = (q.s2 - q.s1) / N; for (i = 0; i < N; i++) tot += q.w * u(q.s1 + ds * (i + 0.5)) * ds; } });
      return -tot;
    }
    function memberS(len, ls, Mn, Mf, A) {
      function SL(s) { var r = 0; ls.forEach(function (q) { if (q.k === 'F') { if (q.s < s) r += q.f * (s - q.s); } else if (q.k === 'M') { if (q.s < s) r += -q.m; } else if (q.k === 'U') { var up = Math.min(q.s2, s); if (up > q.s1) { var l2 = up - q.s1; r += q.w * l2 * (s - (q.s1 + up) / 2); } } }); return r; }
      function FS(s) { var r = 0; ls.forEach(function (q) { if (q.k === 'F') { if (q.s < s) r += q.f; } else if (q.k === 'U') { var up = Math.min(q.s2, s); if (up > q.s1) r += q.w * (up - q.s1); } }); return r; }
      function AS(s) { var r = 0; ls.forEach(function (q) { if (q.k === 'A' && q.s < s) r += q.f; }); return r; }
      var Vn = (Mf + Mn - SL(len)) / len;
      return { Vn: Vn, Vf: -(Vn + FS(len + 1e-9)), Nf: -(A + AS(len + 1e-9)), M: function (s) { return -Mn + Vn * s + SL(s); } };
    }
    var i1 = g.ec / g.h, i2 = g.eb / g.l;
    var FCA = fem(g.h, lc.c, true, 'fixed'), FAC = fem(g.h, lc.c, false), FCD = fem(g.l, lc.b, true, 'pinned');
    var r11 = 4 * i1 + 3 * i2, R1F = FCA + FCD, Z = -R1F / r11;
    var MCA = FCA + 4 * i1 * Z, MAC = FAC + 2 * i1 * Z, MCD = FCD + 3 * i2 * Z;
    var sbTmp = memberS(g.l, lc.b, MCD, 0, 0), sc = memberS(g.h, lc.c, MCA, MAC, -sbTmp.Vn), sb = memberS(g.l, lc.b, MCD, 0, sc.Vn);
    return { Z: Z, MAC: MAC, MCA: MCA, MCD: MCD, R: { HA: -sc.Vf, VA: -sc.Nf, MA: MAC, HD: sb.Nf, VD: -sb.Vf }, Mmid: sb.M(g.l / 2) };
  }

  /* ---------- Тришарнірна арка (парабола) ---------- */
  function archLoads(l, L) {
    var out = [];
    L.forEach(function (ld) {
      var v = fin(ld.v, 0); if (!v) return; var a = Math.min(l, Math.max(0, fin(ld.a, 0))), b = Math.min(l, Math.max(0, fin(ld.b, a)));
      if (ld.ty === 'U') { var s1 = Math.min(a, b), s2 = Math.max(a, b); if (s2 - s1 > 1e-9) out.push({ ty: 'U', a: s1, b: s2, v: v }); }
      else out.push({ ty: ld.ty, a: a, b: a, v: v });
    });
    return out;
  }
  function arch3(o) {
    var g = { l: Math.max(0.5, fin(o.l, 12)), f: Math.max(0.1, fin(o.f, 4)) };
    g.xk = Math.min(g.l, Math.max(0, fin(o.xk, 0)));
    function yAt(x) { return 4 * g.f * x * (g.l - x) / (g.l * g.l); }
    function pt(x) { return [x, yAt(x)]; }
    var ls = [];
    archLoads(g.l, o.loads).forEach(function (d) {
      if (d.ty === 'M') ls.push({ k: 'M', t: d.a, m: -d.v });
      else if (d.ty === 'V') ls.push({ k: 'F', t: d.a, F: [0, -d.v] });
      else if (d.ty === 'H') ls.push({ k: 'F', t: d.a, F: [d.v, 0] });
      else ls.push({ k: 'U', t1: d.a, t2: d.b, w: [0, -d.v] });
    });
    function acc(tl, S) {
      var fx = 0, fy = 0, mm = 0;
      ls.forEach(function (q) {
        if (q.k === 'M') { if (q.t < tl) mm += q.m; }
        else if (q.k === 'F') { if (q.t < tl) { var p = pt(q.t); fx += q.F[0]; fy += q.F[1]; mm += (p[0] - S[0]) * q.F[1] - (p[1] - S[1]) * q.F[0]; } }
        else { var up = Math.min(q.t2, tl); if (up > q.t1) { var len = up - q.t1, p2 = pt((q.t1 + up) / 2), Fx = q.w[0] * len, Fy = q.w[1] * len; fx += Fx; fy += Fy; mm += (p2[0] - S[0]) * Fy - (p2[1] - S[1]) * Fx; } }
      });
      return { fx: fx, fy: fy, mm: mm };
    }
    var big = 1e9, TA = acc(big, [0, 0]), TB = acc(big, [g.l, 0]), LC = acc(g.l / 2, [g.l / 2, g.f]);
    var VB = -TA.mm / g.l, VA = TB.mm / g.l, HA = (VA * g.l / 2 - LC.mm) / g.f, HB = -TA.fx - HA, R = { VA: VA, VB: VB, HA: HA, HB: HB };
    var x = Math.min(g.l - 1e-9, Math.max(1e-9, g.xk)), S = pt(x), r = acc(x, S), fx = r.fx + R.HA, fy = r.fy + R.VA, mm = r.mm + (0 - S[0]) * R.VA - (0 - S[1]) * R.HA;
    var t = 4 * g.f * (g.l - 2 * x) / (g.l * g.l), c = 1 / Math.sqrt(1 + t * t), s = t * c;
    return { R: R, y: yAt(g.xk), phi: Math.atan(t) * 180 / Math.PI, M: -mm, Q: -(fx * s - fy * c), N: -(fx * c + fy * s) };
  }

  /* ---------- Двошарнірна арка (парабола), розпір методом сил ---------- */
  function arch2(o) {
    var P = { l: Math.max(1, fin(o.l, 12)), f: Math.max(0.1, fin(o.f, 3)) }; P.xk = Math.min(P.l, Math.max(0, fin(o.xk, 0)));
    function yy(x) { return 4 * P.f * x * (P.l - x) / (P.l * P.l); }
    function tg(x) { return 4 * P.f * (P.l - 2 * x) / (P.l * P.l); }
    var I = archLoads(P.l, o.loads);
    function rest(x, all) { var r = 0; I.forEach(function (d) { if (d.ty === 'U') { var up = all ? d.b : Math.min(d.b, x); if (up > d.a) r -= d.v * (up - d.a) * (x - (d.a + up) / 2); } else if (all || d.a < x) { if (d.ty === 'V') r -= d.v * (x - d.a); else if (d.ty === 'H') r += (yy(d.a) - yy(x)) * d.v; else r += d.v; } }); return r; }
    var rl = rest(P.l, true), VA = -rl / P.l, sv = 0, sh = 0;
    I.forEach(function (d) { if (d.ty === 'V') sv += d.v; else if (d.ty === 'U') sv += d.v * (d.b - d.a); else if (d.ty === 'H') sh += d.v; });
    var R = { VA: VA, VB: sv - VA, HA0: -sh };
    function M0(x) { return R.VA * x - yy(x) * R.HA0 + rest(x, false); }
    var n = 2000, dx = P.l / n, i, d11 = 0, d1F = 0;
    for (i = 0; i < n; i++) { var xx = dx * (i + 0.5), tt = tg(xx), ds = dx * Math.sqrt(1 + tt * tt), y = yy(xx); d11 += y * y * ds; d1F += y * M0(xx) * ds; }
    var X = d1F / d11, x = P.xk, t = tg(x), c = 1 / Math.sqrt(1 + t * t), s = t * c, Fx = R.HA0 + X, Fy = R.VA;
    I.forEach(function (d) { if (d.ty === 'U') { var up = Math.min(d.b, x); if (up > d.a) Fy -= d.v * (up - d.a); } else if (d.a < x) { if (d.ty === 'V') Fy -= d.v; else if (d.ty === 'H') Fx += d.v; } });
    var M = M0(x) - X * yy(x);
    return { VA: R.VA, VB: R.VB, H: X, HA: R.HA0 + X, HB: R.HA0 + X + sh, y: yy(x), phi: Math.atan(t) * 180 / Math.PI, M: M, Q: Fy * c - Fx * s, N: -(Fx * c + Fy * s) };
  }

  /* ---------- Нерозрізна балка (рівняння трьох моментів) ----------
     o: {spans:[{l,ei}], le:'pin'|'fixed', re, ol, or, loads:[{sp:1..m|'L'|'R', ty:'U'|'F'|'M', a,b,v}]} */
  function cbeam(o) {
    var m = o.spans.length;
    var C = { m: m, l: o.spans.map(function (s) { return Math.max(0.1, fin(s.l, 6)); }), ei: o.spans.map(function (s) { return Math.max(0.01, fin(s.ei, 1)); }), ol: Math.max(0, fin(o.ol, 0)), or: Math.max(0, fin(o.or, 0)), le: o.le, re: o.re };
    function loadsOf(sp) { return o.loads.filter(function (d) { return String(d.sp) === String(sp) && isFinite(parseFloat(d.v)) && parseFloat(d.v) !== 0; }); }
    function clampA(d, len) { var a = Math.min(len, Math.max(0, fin(d.a, 0))), b = Math.min(len, Math.max(0, fin(d.b, a))); return [a, b]; }
    function simple(ls, len) {
      var F = [], U = [], Mo = [];
      ls.forEach(function (d) { var ab = clampA(d, len), v = fin(d.v, 0); if (d.ty === 'F') F.push({ a: ab[0], f: v }); else if (d.ty === 'U') { var s1 = Math.min(ab[0], ab[1]), s2 = Math.max(ab[0], ab[1]); if (s2 - s1 > 1e-9) U.push({ s1: s1, s2: s2, w: v }); } else Mo.push({ a: ab[0], m: v }); });
      var nm = 0; F.forEach(function (q) { nm += q.f * (len - q.a); }); U.forEach(function (q) { nm += q.w * (q.s2 - q.s1) * (len - (q.s1 + q.s2) / 2); }); Mo.forEach(function (q) { nm -= q.m; });
      var r0 = nm / len;
      function M0(x) { var r = r0 * x; F.forEach(function (q) { if (q.a < x) r -= q.f * (x - q.a); }); U.forEach(function (q) { var up = Math.min(q.s2, x); if (up > q.s1) r -= q.w * (up - q.s1) * (x - (q.s1 + up) / 2); }); Mo.forEach(function (q) { if (q.a < x) r += q.m; }); return r; }
      function Q0(x) { var r = r0; F.forEach(function (q) { if (q.a < x) r -= q.f; }); U.forEach(function (q) { var up = Math.min(q.s2, x); if (up > q.s1) r -= q.w * (up - q.s1); }); return r; }
      return { M0: M0, Q0: Q0 };
    }
    function cant(ls, c, mirror) {
      var F = [], U = [], Mo = [];
      ls.forEach(function (d) { var ab = clampA(d, c), v = fin(d.v, 0); if (d.ty === 'F') F.push({ a: mirror ? c - ab[0] : ab[0], f: v }); else if (d.ty === 'U') { var s1 = Math.min(ab[0], ab[1]), s2 = Math.max(ab[0], ab[1]); if (s2 - s1 > 1e-9) U.push(mirror ? { s1: c - s2, s2: c - s1, w: v } : { s1: s1, s2: s2, w: v }); } else Mo.push({ a: mirror ? c - ab[0] : ab[0], m: mirror ? -v : v }); });
      function Md(x) { var r = 0; F.forEach(function (q) { if (q.a < x) r -= q.f * (x - q.a); }); U.forEach(function (q) { var up = Math.min(q.s2, x); if (up > q.s1) r -= q.w * (up - q.s1) * (x - (q.s1 + up) / 2); }); Mo.forEach(function (q) { if (q.a < x) r += q.m; }); return r; }
      function Qd(x) { var r = 0; F.forEach(function (q) { if (q.a < x) r -= q.f; }); U.forEach(function (q) { var up = Math.min(q.s2, x); if (up > q.s1) r -= q.w * (up - q.s1); }); return r; }
      return { M: function (x) { return mirror ? Md(c - x) : Md(x); }, Q: function (x) { return mirror ? -Qd(c - x) : Qd(x); }, Mend: Md(c) };
    }
    var i, k, N = 3000, sp = [];
    for (i = 0; i < m; i++) sp.push(simple(loadsOf(i + 1), C.l[i]));
    var al = C.l.map(function (l, j) { return l / C.ei[j]; }), Jr = [], Jl = [];
    for (i = 0; i < m; i++) { var sr = 0, sl = 0, dx = C.l[i] / N; for (k = 0; k < N; k++) { var x = dx * (k + 0.5), mv = sp[i].M0(x); sr += mv * x * dx; sl += mv * (C.l[i] - x) * dx; } Jr.push(sr / (C.l[i] * C.ei[i])); Jl.push(sl / (C.l[i] * C.ei[i])); }
    var oL = C.ol > 0 ? cant(loadsOf('L'), C.ol, false) : null, oR = C.or > 0 ? cant(loadsOf('R'), C.or, true) : null;
    var A = [], b = [];
    for (i = 0; i <= m; i++) { A.push(new Array(m + 1).fill(0)); b.push(0); }
    for (k = 0; k <= m; k++) {
      if (k === 0 && C.le === 'pin') { A[0][0] = 1; b[0] = oL ? oL.Mend : 0; }
      else if (k === m && C.re === 'pin') { A[m][m] = 1; b[m] = oR ? oR.M(0) : 0; }
      else if (k === 0) { A[0][0] = 2 * al[0]; A[0][1] = al[0]; b[0] = -6 * Jl[0]; }
      else if (k === m) { A[m][m - 1] = al[m - 1]; A[m][m] = 2 * al[m - 1]; b[m] = -6 * Jr[m - 1]; }
      else { A[k][k - 1] = al[k - 1]; A[k][k] = 2 * (al[k - 1] + al[k]); A[k][k + 1] = al[k]; b[k] = -6 * (Jr[k - 1] + Jl[k]); }
    }
    var Mk = gauss(A, b); if (!Mk) return { err: 'Система не розв\u2019язується: перевірте опори.' };
    var els = [], x0 = 0;
    if (oL) { els.push({ kind: 'L', x0: 0, l: C.ol, M: oL.M, Q: oL.Q }); x0 = C.ol; }
    var sup = [x0];
    for (i = 0; i < m; i++) { (function (i, xs) { var M1 = Mk[i], M2 = Mk[i + 1], l = C.l[i]; els.push({ kind: 'S', i: i, x0: xs, l: l, M: function (x) { return sp[i].M0(x) + M1 * (1 - x / l) + M2 * x / l; }, Q: function (x) { return sp[i].Q0(x) + (M2 - M1) / l; } }); })(i, x0); x0 += C.l[i]; sup.push(x0); }
    if (oR) els.push({ kind: 'R', x0: x0, l: C.or, M: oR.M, Q: oR.Q });
    var R = [];
    for (k = 0; k <= m; k++) { var rq = 0, lq = 0, eps = 1e-9; els.forEach(function (e) { if (Math.abs(e.x0 - sup[k]) < 1e-9 && (e.kind === 'S' || e.kind === 'R')) rq = e.Q(eps); if (Math.abs(e.x0 + e.l - sup[k]) < 1e-9 && (e.kind === 'S' || e.kind === 'L')) lq = e.Q(e.l - eps); }); R.push(rq - lq); }
    var mm = [];
    els.forEach(function (e) { if (e.kind !== 'S') return; var bb = -1e18, j; for (j = 0; j <= 400; j++) { var v = e.M(e.l * (j + 0.5) / 401); if (v > bb) bb = v; } mm.push(Math.max(0, bb)); });
    return { Mk: Mk, R: R, Mspan: mm, C: C, sup: sup };
  }

  /* ---------- Ферма: метод переміщень (EA однакова). Підходить і для визначних, і для невизначних ферм ----------
     nodes [{nm,x,y}], mem [{a,b}], sup [{n, ty:'pin'|'ry'|'rx'}], ld [{n, fx, fy}] (fx вправо +, fy вниз +) */
  function truss(o) {
    var n = o.nodes.length, i, j;
    var mem = o.mem.filter(function (m) { return m.a !== m.b && o.nodes[m.a] && o.nodes[m.b]; });
    var fixd = {}, r = 0;
    o.sup.forEach(function (s) { if (!o.nodes[s.n]) return; if (s.ty === 'pin') { fixd[2 * s.n] = 1; fixd[2 * s.n + 1] = 1; r += 2; } else if (s.ty === 'ry') { fixd[2 * s.n + 1] = 1; r += 1; } else { fixd[2 * s.n] = 1; r += 1; } });
    var deg = mem.length + r - 2 * n, res = { deg: deg, m: mem.length, r: r, n: n };
    if (n < 2 || !mem.length) { res.err = 'Додайте вузли й стержні.'; return res; }
    if (deg < 0) { res.err = 'Ферма змінювана: стержнів і опорних зв\u2019язків замало (m + r − 2n = ' + deg + ').'; return res; }
    var nd = 2 * n, K = [], F = new Array(nd).fill(0), L = [], E = [];
    for (i = 0; i < nd; i++) K.push(new Array(nd).fill(0));
    var zeroLen = false;
    mem.forEach(function (m, q) {
      var p = o.nodes[m.a], s = o.nodes[m.b], dx = s.x - p.x, dy = s.y - p.y, l = Math.hypot(dx, dy);
      if (l < 1e-9) { zeroLen = true; l = 1; }
      var c = dx / l, sn = dy / l, k = 1 / l, d = [2 * m.a, 2 * m.a + 1, 2 * m.b, 2 * m.b + 1], v = [-c, -sn, c, sn];
      L.push(l); E.push([c, sn]);
      for (i = 0; i < 4; i++) for (j = 0; j < 4; j++) K[d[i]][d[j]] += k * v[i] * v[j];
    });
    if (zeroLen) { res.err = 'Є стержень нульової довжини: два вузли стоять в одній точці.'; return res; }
    o.ld.forEach(function (d) { if (!o.nodes[d.n]) return; F[2 * d.n] += fin(d.fx, 0); F[2 * d.n + 1] -= fin(d.fy, 0); });
    var free = []; for (i = 0; i < nd; i++) if (!fixd[i]) free.push(i);
    var A = free.map(function (a) { return free.map(function (b) { return K[a][b]; }); }), bb = free.map(function (a) { return F[a]; });
    var u = new Array(nd).fill(0);
    if (free.length) { var X = gauss(A, bb); if (!X) { res.err = 'Ферма змінювана або миттєво змінювана: стержні чи опори розставлені так, що вузли можуть рухатися. Додайте стержень або змініть опори.'; return res; } free.forEach(function (a, q) { u[a] = X[q]; }); }
    res.N = mem.map(function (m, q) { var e = E[q]; return ((u[2 * m.b] - u[2 * m.a]) * e[0] + (u[2 * m.b + 1] - u[2 * m.a + 1]) * e[1]) / L[q]; });
    var Rf = new Array(nd).fill(0);
    for (i = 0; i < nd; i++) if (fixd[i]) { var s2 = 0; for (j = 0; j < nd; j++) s2 += K[i][j] * u[j]; Rf[i] = s2 - F[i]; }
    res.R = [];
    o.sup.forEach(function (s) { if (!o.nodes[s.n]) return; var nm = o.nodes[s.n].nm; if (s.ty === 'pin' || s.ty === 'rx') res.R.push({ nm: nm, d: 'x', v: Rf[2 * s.n] }); if (s.ty === 'pin' || s.ty === 'ry') res.R.push({ nm: nm, d: 'y', v: Rf[2 * s.n + 1] }); });
    res.mem = mem;
    return res;
  }

  /* ---------- Переміщення в балці за формулою Мора ----------
     o: {scheme:'simple'|'cant', l, EI (кН·м²), xk, loads [{ty:'F'|'U'|'M', a, b, v}]}  (кантилевер защемлений зліва) */
  function defl(o) {
    var l = Math.max(0.1, fin(o.l, 6)), EI = Math.max(1e-9, fin(o.EI, 1e4)), xk = Math.min(l, Math.max(0, fin(o.xk, l / 2)));
    var ld = []; o.loads.forEach(function (d) { var v = fin(d.v, 0); if (!v) return; var a = Math.min(l, Math.max(0, fin(d.a, 0))), b = Math.min(l, Math.max(0, fin(d.b, a))); if (d.ty === 'U') { var s1 = Math.min(a, b), s2 = Math.max(a, b); if (s2 - s1 > 1e-9) ld.push({ ty: 'U', a: s1, b: s2, v: v }); } else ld.push({ ty: d.ty, a: a, v: v }); });
    function Mof(ls, x) {
      var r = 0;
      if (o.scheme === 'cant') { /* від вільного правого кінця */
        ls.forEach(function (d) { if (d.ty === 'F') { if (d.a > x) r -= d.v * (d.a - x); } else if (d.ty === 'M') { if (d.a > x) r -= d.v; } else { var lo = Math.max(d.a, x); if (d.b > lo) r -= d.v * (d.b - lo) * ((d.b + lo) / 2 - x); } });
        return r;
      }
      var nm = 0; ls.forEach(function (d) { if (d.ty === 'F') nm += d.v * (l - d.a); else if (d.ty === 'U') nm += d.v * (d.b - d.a) * (l - (d.a + d.b) / 2); else nm -= d.v; });
      var r0 = nm / l; r = r0 * x;
      ls.forEach(function (d) { if (d.ty === 'F') { if (d.a < x) r -= d.v * (x - d.a); } else if (d.ty === 'M') { if (d.a < x) r += d.v; } else { var up = Math.min(d.b, x); if (up > d.a) r -= d.v * (up - d.a) * (x - (d.a + up) / 2); } });
      return r;
    }
    var uF = [{ ty: 'F', a: xk, v: 1 }], uM = [{ ty: 'M', a: xk, v: 1 }], n = 6000, dx = l / n, i, y = 0, th = 0;
    for (i = 0; i < n; i++) { var x = dx * (i + 0.5), M = Mof(ld, x); y += M * Mof(uF, x) * dx; th += M * Mof(uM, x) * dx; }
    return { y: y / EI, th: th / EI };
  }

  /* ---------- Підпірна стіна (прямокутна гравітаційна, теорія Ренкіна) ---------- */
  function wall(o) {
    var H = fin(o.H, 3), b = fin(o.b, 1.5), gb = fin(o.gb, 24), g = fin(o.g, 18), phi = fin(o.phi, 30), mu = fin(o.mu, 0.5), q0 = fin(o.q0, 0), Rg = fin(o.R, 0);
    var Ka = Math.pow(Math.tan((45 - phi / 2) * Math.PI / 180), 2);
    var E1 = g * H * H * Ka / 2, E2 = q0 * Ka * H, E = E1 + E2, G = b * H * gb;
    var Mu = G * b / 2, Mp = E1 * H / 3 + E2 * H / 2, kp = Mp > 0 ? Mu / Mp : Infinity, kz = E > 0 ? mu * G / E : Infinity;
    var xr = (Mu - Mp) / G, e = b / 2 - xr, smax = G / b * (1 + 6 * e / b), smin = G / b * (1 - 6 * e / b);
    return { Ka: Ka, E: E, G: G, kp: kp, kz: kz, e: e, smax: smax, smin: smin, okP: kp >= 1.5, okZ: kz >= 1.3, okE: e <= b / 6 + 1e-9, okR: Rg > 0 ? smax <= Rg : null };
  }

  var API = { fm: fm, gauss: gauss, wsys: wsys, gerber: gerber, frame3: frame3, frameForce: frameForce, frameDisp: frameDisp, cframe: cframe, arch3: arch3, arch2: arch2, cbeam: cbeam, truss: truss, defl: defl, wall: wall };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.BMC = API;
})(this);
