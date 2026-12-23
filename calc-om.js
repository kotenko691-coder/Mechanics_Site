/* Спільні допоміжні функції калькуляторів з опору матеріалів. */
var OM = (function () {
    function num(el) {
        if (typeof el === 'string') el = document.getElementById(el);
        if (!el) return NaN;
        var v = String(el.value).replace(',', '.').trim();
        if (v === '') return NaN;
        return parseFloat(v);
    }

    // Число з потрібною кількістю знаків, без «-0.00».
    function fmt(v, d) {
        if (!isFinite(v)) return '—';
        if (d === undefined) d = 2;
        var s = v.toFixed(d);
        if (/^-0\.?0*$/.test(s)) s = s.slice(1);
        return s;
    }

    // Найближче більше ціле число, парне або кратне п'яти (як у методичці).
    function roundUpEvenOr5(x) {
        var n = Math.ceil(x - 1e-9);
        while (n % 2 !== 0 && n % 5 !== 0) n++;
        return n;
    }

    function stat(label, value, cls) {
        return '<div' + (cls ? ' class="' + cls + '"' : '') + '><span>' + label + '</span><b>' + value + '</b></div>';
    }

    function error(msg) {
        return '<p class="calc-error">' + msg + '</p>';
    }

    function arrow(ctx, x1, y1, x2, y2, color, head, width) {
        head = head || 8;
        var a = Math.atan2(y2 - y1, x2 - x1);
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = width || 2;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(x2 - head * Math.cos(a - Math.PI / 6), y2 - head * Math.sin(a - Math.PI / 6));
        ctx.lineTo(x2 - head * Math.cos(a + Math.PI / 6), y2 - head * Math.sin(a + Math.PI / 6));
        ctx.closePath();
        ctx.fill();
    }

    // Заштрихована стінка (защемлення): вертикальна лінія з рисками.
    function wall(ctx, x, yTop, yBot, side) {
        side = side || -1; // -1: штрихи ліворуч
        ctx.strokeStyle = '#2c3e50';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x, yTop);
        ctx.lineTo(x, yBot);
        ctx.stroke();
        ctx.lineWidth = 1.5;
        for (var y = yTop + 4; y < yBot; y += 10) {
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + side * 10, y + 10);
            ctx.stroke();
        }
    }

    function navScroll() {
        var n = document.querySelector('nav'), h = document.querySelector('header');
        if (!n || !h) return;
        function f() { n.classList.toggle('solid', window.scrollY > h.offsetHeight - n.offsetHeight - 10); }
        addEventListener('scroll', f, { passive: true });
        addEventListener('resize', f);
        f();
    }

    return { num: num, fmt: fmt, roundUpEvenOr5: roundUpEvenOr5, stat: stat, error: error, arrow: arrow, wall: wall, navScroll: navScroll };
})();
