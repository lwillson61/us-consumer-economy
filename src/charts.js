// US Consumer Economy data app - SVG charts (no libraries, so it runs in the extension sandbox).
(function () {
  'use strict';

  var C = window.FC = {};
  var NS = 'http://www.w3.org/2000/svg';
  var uid = 0;
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  C.svg = function (tag, attrs, parent) {
    var n = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { if (attrs[k] !== null && attrs[k] !== undefined) { n.setAttribute(k, attrs[k]); } });
    if (parent) { parent.appendChild(n); }
    return n;
  };
  C.el = function (tag, cls, text, parent) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text !== undefined && text !== null) { n.textContent = text; }
    if (parent) { parent.appendChild(n); }
    return n;
  };
  C.text = function (parent, x, y, str, cls, anchor) {
    var t = C.svg('text', { x: x, y: y, class: cls, 'text-anchor': anchor || 'start' }, parent);
    t.textContent = str;
    return t;
  };
  C.css = function (name) { return getComputedStyle(document.getElementById('app')).getPropertyValue(name).trim(); };

  // Colors ----------------------------------------------------------------------------------------
  function hexRgb(h) {
    h = h.replace('#', '');
    if (h.length === 3) { h = h.split('').map(function (c) { return c + c; }).join(''); }
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  C.mix = function (a, b, t) {
    var x = hexRgb(a), y = hexRgb(b);
    return 'rgb(' + x.map(function (v, i) { return Math.round(v + (y[i] - v) * t); }).join(',') + ')';
  };
  C.luma = function (a, b, t) {
    var x = hexRgb(a), y = hexRgb(b);
    var c = x.map(function (v, i) { return v + (y[i] - v) * t; });
    return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
  };
  // Diverging scale: t in [-1, 1] -> negative color .. surface .. positive color.
  C.diverging = function (t, neg, pos) {
    var base = C.css('--surface-1');
    t = Math.max(-1, Math.min(1, t));
    var end = t >= 0 ? pos : neg, a = Math.abs(t);
    return { fill: C.mix(base, end, a), dark: C.luma(base, end, a) < 0.55 };
  };

  // Tooltip ---------------------------------------------------------------------------------------
  var tip = null;
  C.showTip = function (ev, title, rows, note) {
    if (!tip || !tip.isConnected) { tip = C.el('div', 'tooltip', null, document.getElementById('app')); }
    tip.textContent = '';
    tip.style.display = 'block';
    C.el('div', 'tip-title', title, tip);
    (rows || []).forEach(function (r) {
      var row = C.el('div', 'tip-row', null, tip);
      if (r.color) {
        var sw = C.el('span', 'swatch' + (r.dashed ? ' swatch-dashed' : ''), null, row);
        sw.style.borderColor = r.color;
        if (!r.dashed) { sw.style.background = r.color; }
      }
      C.el('span', 'tip-label', r.label, row);
      C.el('span', 'tip-value' + (r.tone ? ' tone-' + r.tone : ''), r.value, row);
    });
    if (note) { C.el('div', 'tip-note', note, tip); }
    var w = tip.offsetWidth, h = tip.offsetHeight;
    var x = ev.clientX + 14, y = ev.clientY + 14;
    if (x + w > window.innerWidth - 8) { x = ev.clientX - w - 14; }
    if (y + h > window.innerHeight - 8) { y = ev.clientY - h - 14; }
    tip.style.left = Math.max(8, x) + 'px';
    tip.style.top = Math.max(8, y) + 'px';
  };
  C.hideTip = function () { if (tip) { tip.style.display = 'none'; } };

  // Scales ----------------------------------------------------------------------------------------
  C.linear = function (d0, d1, r0, r1) {
    return function (v) { return d1 === d0 ? (r0 + r1) / 2 : r0 + (v - d0) / (d1 - d0) * (r1 - r0); };
  };
  C.ticks = function (min, max, count) {
    if (min === max) { return [min]; }
    var range = max - min, step = Math.pow(10, Math.floor(Math.log10(range / count)));
    var err = count / range * step;
    if (err <= 0.15) { step *= 10; } else if (err <= 0.35) { step *= 5; } else if (err <= 0.75) { step *= 2; }
    var out = [];
    for (var v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) { out.push(Math.round(v / step) * step); }
    return out;
  };
  function monthsBetween(a, b) { return (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth(); }
  function dateTicks(d0, d1, maxTicks) {
    var span = monthsBetween(d0, d1), out = [];
    if (span <= 36) {
      var step = [3, 6, 12].filter(function (s) { return span / s <= maxTicks; })[0] || 12;
      var d = new Date(d0.getFullYear(), Math.ceil(d0.getMonth() / step) * step, 1);
      for (; d <= d1; d = new Date(d.getFullYear(), d.getMonth() + step, 1)) { out.push({ d: d, label: MONTHS[d.getMonth()] + ' \u2019' + String(d.getFullYear()).slice(2) }); }
    } else {
      var ys = [1, 2, 5, 10].filter(function (s) { return span / 12 / s <= maxTicks; })[0] || 10;
      for (var y = Math.ceil(d0.getFullYear() / ys) * ys; y <= d1.getFullYear(); y += ys) {
        var dd = new Date(y, 0, 1);
        if (dd >= d0) { out.push({ d: dd, label: String(y) }); }
      }
    }
    return out;
  }
  C.monthLabel = function (d) { return MONTHS[d.getMonth()] + ' ' + d.getFullYear(); };

  // Clamp the axis when a few extreme points (e.g. the 2020 shock) would flatten everything else.
  function robustDomain(vals) {
    var s = vals.slice().sort(function (a, b) { return a - b; });
    var min = s[0], max = s[s.length - 1];
    if (s.length < 24) { return { min: min, max: max, clipped: false }; }
    var q = function (p) { var i = (s.length - 1) * p, lo = Math.floor(i); return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo); };
    var lo = q(0.03), hi = q(0.97), span = hi - lo || 1;
    var clipHi = max > hi + 0.8 * span, clipLo = min < lo - 0.8 * span;
    return { min: clipLo ? lo - 0.25 * span : min, max: clipHi ? hi + 0.25 * span : max, clipped: clipHi || clipLo };
  }

  // -------------------------------------------------------------------------------------------
  // Time chart: area/line series, optional bars, recession bands, reference line, hover.
  // opts: { width, height, x0, x1, series:[{points,color,label,area,dashed,fmt}], bars:{points,color,negColor,label,fmt},
  //         recessions, ref:{v,label}, zero, axisFmt, robust }
  // -------------------------------------------------------------------------------------------
  C.timeChart = function (host, o) {
    host.textContent = '';
    var W = Math.max(260, o.width), H = o.height || 180;
    var m = { l: 46, r: o.endLabels === false ? 12 : 54, t: 12, b: 24 };
    var pw = W - m.l - m.r, ph = H - m.t - m.b;
    var svg = C.svg('svg', { width: W, height: H, role: 'img', 'aria-label': o.ariaLabel || 'Trend chart' }, host);
    var id = 'fc' + (++uid);

    var vals = [];
    o.series.forEach(function (s) { s.points.forEach(function (p) { vals.push(p.v); }); });
    if (o.bars) { o.bars.points.forEach(function (p) { vals.push(p.v); }); }
    if (o.forecast) { o.forecast.points.forEach(function (p) { vals.push(p.v, p.lo80, p.hi80); }); }
    if (!vals.length) { C.el('p', 'empty', 'No data in this range.', host); svg.remove(); return { clipped: false }; }
    var dom = o.robust === false ? { min: Math.min.apply(null, vals), max: Math.max.apply(null, vals), clipped: false } : robustDomain(vals);
    var lo = dom.min, hi = dom.max;
    if (o.ref) { lo = Math.min(lo, o.ref.v); hi = Math.max(hi, o.ref.v); }
    if (o.bars || o.zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    var pad = (hi - lo || Math.abs(hi) || 1) * 0.1;
    lo -= (o.bars && lo === 0) ? 0 : pad; hi += pad;
    var ticks = C.ticks(lo, hi, Math.max(3, Math.round(ph / 38)));
    lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);

    var x0 = o.x0.getTime(), x1 = o.x1.getTime();
    var X = C.linear(x0, x1, m.l, m.l + pw), Y = C.linear(lo, hi, m.t + ph, m.t);

    var defs = C.svg('defs', {}, svg);
    var clip = C.svg('clipPath', { id: id + 'c' }, defs);
    C.svg('rect', { x: m.l, y: m.t, width: pw, height: ph }, clip);

    (o.recessions || []).forEach(function (r) {
      var a = Math.max(x0, r.s.getTime()), b = Math.min(x1, new Date(r.e.getFullYear(), r.e.getMonth() + 1, 1).getTime());
      if (b <= a) { return; }
      C.svg('rect', { x: X(a), y: m.t, width: Math.max(2, X(b) - X(a)), height: ph, class: 'rec-band' }, svg);
    });

    var step = ticks.length > 1 ? ticks[1] - ticks[0] : 1;
    ticks.forEach(function (t) {
      C.svg('line', { x1: m.l, x2: m.l + pw, y1: Y(t), y2: Y(t), class: t === 0 && (o.bars || o.zero) ? 'zero-line' : 'grid-line' }, svg);
      C.text(svg, m.l - 7, Y(t) + 3.5, o.axisFmt(t, step), 'axis-text', 'end');
    });
    dateTicks(o.x0, o.x1, Math.max(2, Math.floor(pw / 70))).forEach(function (t) {
      var x = X(t.d.getTime());
      C.svg('line', { x1: x, x2: x, y1: m.t + ph, y2: m.t + ph + 4, class: 'axis-line' }, svg);
      C.text(svg, x, H - 6, t.label, 'axis-text', 'middle');
    });
    C.svg('line', { x1: m.l, x2: m.l + pw, y1: m.t + ph, y2: m.t + ph, class: 'axis-line' }, svg);

    var plot = C.svg('g', { 'clip-path': 'url(#' + id + 'c)' }, svg);

    if (o.ref) {
      C.svg('line', { x1: m.l, x2: m.l + pw, y1: Y(o.ref.v), y2: Y(o.ref.v), class: 'ref-line' }, svg);
      var rl = C.text(svg, m.l + 6, Y(o.ref.v) - 5, o.ref.label, 'ref-label');
      if (Y(o.ref.v) - m.t < 16) { rl.setAttribute('y', Y(o.ref.v) + 13); }
    }

    var barW = 0;
    if (o.bars) {
      var n = Math.max(1, monthsBetween(o.x0, o.x1) + 1);
      barW = Math.max(1, pw / n * 0.72);
      o.bars.points.forEach(function (p) {
        var v = Math.max(lo, Math.min(hi, p.v));
        var y = Y(Math.max(0, v)), h = Math.abs(Y(v) - Y(0));
        C.svg('rect', { x: X(p.d.getTime()) - barW / 2, y: y, width: barW, height: Math.max(1, h), rx: Math.min(2, barW / 3),
          fill: p.v >= 0 ? o.bars.color : o.bars.negColor, class: 'col-bar' + (p.v > hi || p.v < lo ? ' is-clipped' : '') }, plot);
      });
    }

    o.series.forEach(function (s, si) {
      if (!s.points.length) { return; }
      var d = '', segs = [], cur = [];
      s.points.forEach(function (p, k) {
        var prev = s.points[k - 1];
        if (prev && monthsBetween(prev.d, p.d) > 4) { segs.push(cur); cur = []; }
        cur.push(p);
      });
      segs.push(cur);
      segs.forEach(function (seg) {
        if (!seg.length) { return; }
        var path = seg.map(function (p, k) { return (k ? 'L' : 'M') + X(p.d.getTime()).toFixed(1) + ',' + Y(p.v).toFixed(1); }).join('');
        d += path;
        if (s.area) {
          var gid = id + 'g' + si;
          if (!defs.querySelector('#' + gid)) {
            var g = C.svg('linearGradient', { id: gid, x1: 0, x2: 0, y1: 0, y2: 1 }, defs);
            C.svg('stop', { offset: '0%', 'stop-color': s.color, 'stop-opacity': 0.32 }, g);
            C.svg('stop', { offset: '100%', 'stop-color': s.color, 'stop-opacity': 0.02 }, g);
          }
          var base = Y(Math.max(lo, Math.min(hi, o.zero ? 0 : lo)));
          C.svg('path', { d: path + 'L' + X(seg[seg.length - 1].d.getTime()).toFixed(1) + ',' + base + 'L' + X(seg[0].d.getTime()).toFixed(1) + ',' + base + 'Z',
            fill: 'url(#' + gid + ')', stroke: 'none' }, plot);
        }
      });
      C.svg('path', { d: d, fill: 'none', stroke: s.color, 'stroke-width': s.width || 2.25, 'stroke-linejoin': 'round', 'stroke-linecap': 'round',
        'stroke-dasharray': s.dashed ? '5 4' : null }, plot);
    });

    var fc = o.forecast;
    if (fc && fc.points.length) {
      var anc = fc.anchor, xa = X(anc.d.getTime());
      var seq = [{ d: anc.d, v: anc.v, lo80: anc.v, hi80: anc.v, lo50: anc.v, hi50: anc.v }].concat(fc.points);
      C.svg('rect', { x: xa, y: m.t, width: m.l + pw - xa, height: ph, class: 'fc-zone' }, svg);
      var band = function (lk, hk, op) {
        var top = seq.map(function (p) { return X(p.d.getTime()).toFixed(1) + ',' + Y(p[hk]).toFixed(1); });
        var bot = seq.slice().reverse().map(function (p) { return X(p.d.getTime()).toFixed(1) + ',' + Y(p[lk]).toFixed(1); });
        C.svg('polygon', { points: top.concat(bot).join(' '), fill: fc.color, opacity: op }, plot);
      };
      band('lo80', 'hi80', 0.12);
      band('lo50', 'hi50', 0.22);
      C.svg('path', { d: seq.map(function (p, k) { return (k ? 'L' : 'M') + X(p.d.getTime()).toFixed(1) + ',' + Y(p.v).toFixed(1); }).join(''),
        fill: 'none', stroke: fc.color, 'stroke-width': 2.25, 'stroke-dasharray': '6 4', 'stroke-linecap': 'round' }, plot);
      C.svg('line', { x1: xa, x2: xa, y1: m.t, y2: m.t + ph, class: 'fc-divider' }, svg);
      C.text(svg, xa + 5, m.t + 10, 'Forecast \u2192', 'fc-tag');
      var fe = fc.points[fc.points.length - 1], fx = X(fe.d.getTime()), fy = Y(Math.max(lo, Math.min(hi, fe.v)));
      C.svg('circle', { cx: fx, cy: fy, r: 4, fill: C.css('--surface-1'), stroke: fc.color, 'stroke-width': 2.2 }, svg);
      var fl = C.text(svg, fx + 8, fy + 4, fc.fmt(fe.v), 'end-label');
      fl.setAttribute('fill', fc.color);
    }

    // End marker + label on the primary series (or bars).
    var primary = o.series.length ? o.series[0] : null;
    var endPts = primary && primary.points.length ? primary.points : (o.bars ? o.bars.points : []);
    if (endPts.length && fc) {
      var ae = endPts[endPts.length - 1];
      if (primary && primary.points.length) { C.svg('circle', { cx: X(ae.d.getTime()), cy: Y(Math.max(lo, Math.min(hi, ae.v))), r: 4, fill: primary.color, class: 'end-dot' }, svg); }
    } else if (endPts.length && o.endLabels !== false) {
      var e = endPts[endPts.length - 1];
      var ey = Y(Math.max(lo, Math.min(hi, e.v))), ex = X(e.d.getTime());
      if (primary && primary.points.length) {
        C.svg('circle', { cx: ex, cy: ey, r: 7, fill: primary.color, opacity: 0.18, class: 'end-halo' }, svg);
        C.svg('circle', { cx: ex, cy: ey, r: 4, fill: primary.color, class: 'end-dot' }, svg);
      }
      var lab = C.text(svg, ex + 9, ey + 4, (primary && primary.fmt || o.bars.fmt)(e.v), 'end-label');
      lab.setAttribute('fill', primary ? primary.color : o.bars.color);
    }

    // Hover: nearest month across all series.
    var layer = C.svg('g', { class: 'hover-layer' }, svg);
    var hit = C.svg('rect', { x: m.l, y: m.t, width: pw, height: ph, fill: 'transparent' }, svg);
    var all = [];
    o.series.forEach(function (s) { s.points.forEach(function (p) { all.push(p.d.getTime()); }); });
    if (o.bars) { o.bars.points.forEach(function (p) { all.push(p.d.getTime()); }); }
    if (fc) { fc.points.forEach(function (p) { all.push(p.d.getTime()); }); }
    all = all.filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
    function valueAt(points, t) { for (var i = 0; i < points.length; i++) { if (points[i].d.getTime() === t) { return points[i]; } } return null; }
    hit.addEventListener('mousemove', function (ev) {
      var r = svg.getBoundingClientRect(), mx = ev.clientX - r.left;
      var t = x0 + (mx - m.l) / pw * (x1 - x0), best = null;
      all.forEach(function (v) { if (best === null || Math.abs(v - t) < Math.abs(best - t)) { best = v; } });
      if (best === null) { return; }
      layer.textContent = '';
      var x = X(best);
      C.svg('line', { x1: x, x2: x, y1: m.t, y2: m.t + ph, class: 'crosshair' }, layer);
      var rows = [];
      if (o.bars) {
        var bp = valueAt(o.bars.points, best);
        if (bp) { rows.push({ label: o.bars.label, value: o.bars.fmt(bp.v), color: bp.v >= 0 ? o.bars.color : o.bars.negColor }); }
      }
      o.series.forEach(function (s) {
        var p = valueAt(s.points, best);
        if (!p) { return; }
        C.svg('circle', { cx: x, cy: Y(Math.max(lo, Math.min(hi, p.v))), r: 4, fill: s.color, class: 'hover-dot' }, layer);
        rows.push({ label: s.label, value: s.fmt(p.v), color: s.color, dashed: s.dashed });
      });
      var fp = fc ? valueAt(fc.points, best) : null;
      if (fp) {
        C.svg('circle', { cx: x, cy: Y(Math.max(lo, Math.min(hi, fp.v))), r: 4, fill: fc.color, class: 'hover-dot' }, layer);
        rows.push({ label: 'Forecast', value: fc.fmt(fp.v), color: fc.color, dashed: true });
        rows.push({ label: '50% range', value: fc.fmt(fp.lo50) + ' \u2013 ' + fc.fmt(fp.hi50) });
        rows.push({ label: '80% range', value: fc.fmt(fp.lo80) + ' \u2013 ' + fc.fmt(fp.hi80) });
      }
      var d = new Date(best), rec = (o.recessions || []).some(function (rr) { return d >= rr.s && d <= rr.e; });
      C.showTip(ev, o.quarterly ? 'Q' + (Math.floor(d.getMonth() / 3) + 1) + ' ' + d.getFullYear() : C.monthLabel(d), rows, rec ? 'NBER recession' : null);
    });
    hit.addEventListener('mouseleave', function () { layer.textContent = ''; C.hideTip(); });
    return { clipped: dom.clipped };
  };

  // -------------------------------------------------------------------------------------------
  // Gap chart: two lines with the area between them filled by sign (A above B = positive).
  // -------------------------------------------------------------------------------------------
  C.gapChart = function (host, o) {
    host.textContent = '';
    var W = Math.max(280, o.width), H = o.height || 240;
    var m = { l: 44, r: 14, t: 12, b: 24 }, pw = W - m.l - m.r, ph = H - m.t - m.b;
    var svg = C.svg('svg', { width: W, height: H, role: 'img', 'aria-label': o.ariaLabel }, host);
    var pts = o.points;   // [{d, a, b}]
    if (pts.length < 2) { C.el('p', 'empty', 'Not enough data in this range.', host); svg.remove(); return; }
    var vals = []; pts.forEach(function (p) { vals.push(p.a, p.b); });
    var dom = robustDomain(vals), lo = Math.min(0, dom.min), hi = dom.max, pad = (hi - lo) * 0.08;
    lo -= pad; hi += pad;
    var ticks = C.ticks(lo, hi, 5);
    lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]);
    var x0 = pts[0].d.getTime(), x1 = pts[pts.length - 1].d.getTime();
    var X = C.linear(x0, x1, m.l, m.l + pw), Y = C.linear(lo, hi, m.t + ph, m.t);
    var id = 'fc' + (++uid);
    var clip = C.svg('clipPath', { id: id + 'c' }, C.svg('defs', {}, svg));
    C.svg('rect', { x: m.l, y: m.t, width: pw, height: ph }, clip);
    (o.recessions || []).forEach(function (r) {
      var a = Math.max(x0, r.s.getTime()), b = Math.min(x1, new Date(r.e.getFullYear(), r.e.getMonth() + 1, 1).getTime());
      if (b > a) { C.svg('rect', { x: X(a), y: m.t, width: Math.max(2, X(b) - X(a)), height: ph, class: 'rec-band' }, svg); }
    });
    ticks.forEach(function (t) {
      C.svg('line', { x1: m.l, x2: m.l + pw, y1: Y(t), y2: Y(t), class: t === 0 ? 'zero-line' : 'grid-line' }, svg);
      C.text(svg, m.l - 7, Y(t) + 3.5, o.fmt(t), 'axis-text', 'end');
    });
    dateTicks(pts[0].d, pts[pts.length - 1].d, Math.floor(pw / 70)).forEach(function (t) {
      C.text(svg, X(t.d.getTime()), H - 6, t.label, 'axis-text', 'middle');
    });
    var plot = C.svg('g', { 'clip-path': 'url(#' + id + 'c)' }, svg);
    for (var i = 1; i < pts.length; i++) {
      var p0 = pts[i - 1], p1 = pts[i];
      var xa = X(p0.d.getTime()), xb = X(p1.d.getTime());
      var d0 = p0.a - p0.b, d1 = p1.a - p1.b;
      var poly = function (xs, ya, yb, pos) {
        C.svg('polygon', { points: xs.map(function (x, k) { return x.toFixed(1) + ',' + Y(ya[k]).toFixed(1); }).concat(
          xs.slice().reverse().map(function (x, k) { return x.toFixed(1) + ',' + Y(yb[xs.length - 1 - k]).toFixed(1); })).join(' '),
          fill: pos ? o.posColor : o.negColor, opacity: 0.28 }, plot);
      };
      if ((d0 >= 0) === (d1 >= 0)) {
        poly([xa, xb], [p0.a, p1.a], [p0.b, p1.b], d0 + d1 >= 0);
      } else {
        var t = d0 / (d0 - d1), xc = xa + t * (xb - xa), yc = p0.a + t * (p1.a - p0.a);
        poly([xa, xc], [p0.a, yc], [p0.b, yc], d0 >= 0);
        poly([xc, xb], [yc, p1.a], [yc, p1.b], d1 >= 0);
      }
    }
    [['a', o.colorA], ['b', o.colorB]].forEach(function (s) {
      C.svg('path', { d: pts.map(function (p, k) { return (k ? 'L' : 'M') + X(p.d.getTime()).toFixed(1) + ',' + Y(p[s[0]]).toFixed(1); }).join(''),
        fill: 'none', stroke: s[1], 'stroke-width': 2.25, 'stroke-linejoin': 'round' }, plot);
    });
    var layer = C.svg('g', {}, svg);
    var hit = C.svg('rect', { x: m.l, y: m.t, width: pw, height: ph, fill: 'transparent' }, svg);
    hit.addEventListener('mousemove', function (ev) {
      var r = svg.getBoundingClientRect(), t = x0 + (ev.clientX - r.left - m.l) / pw * (x1 - x0), best = pts[0];
      pts.forEach(function (p) { if (Math.abs(p.d.getTime() - t) < Math.abs(best.d.getTime() - t)) { best = p; } });
      layer.textContent = '';
      var x = X(best.d.getTime());
      C.svg('line', { x1: x, x2: x, y1: m.t, y2: m.t + ph, class: 'crosshair' }, layer);
      C.svg('circle', { cx: x, cy: Y(best.a), r: 4, fill: o.colorA, class: 'hover-dot' }, layer);
      C.svg('circle', { cx: x, cy: Y(best.b), r: 4, fill: o.colorB, class: 'hover-dot' }, layer);
      var g = best.a - best.b;
      C.showTip(ev, C.monthLabel(best.d), [
        { label: o.labelA, value: o.fmt(best.a), color: o.colorA },
        { label: o.labelB, value: o.fmt(best.b), color: o.colorB },
        { label: o.gapLabel, value: (g >= 0 ? '+' : '−') + Math.abs(g).toFixed(1) + ' pts', tone: g >= 0 ? 'good' : 'bad' }
      ]);
    });
    hit.addEventListener('mouseleave', function () { layer.textContent = ''; C.hideTip(); });
  };

  // -------------------------------------------------------------------------------------------
  // Correlation matrix (lower triangle). opts: { vars:[{label,short}], r:[[...]], n:[[...]], sel:[i,j], onPick }
  // -------------------------------------------------------------------------------------------
  C.matrix = function (host, o) {
    host.textContent = '';
    var k = o.vars.length, labW = 118;
    var cell = Math.max(30, Math.min(58, Math.floor((o.width - labW - 8) / k)));
    var W = labW + cell * k + 8, H = cell * k + 64;
    var svg = C.svg('svg', { width: W, height: H, role: 'img', 'aria-label': 'Correlation matrix' }, host);
    var pos = C.css('--corr-pos'), neg = C.css('--corr-neg');
    for (var i = 0; i < k; i++) {
      C.text(svg, labW - 8, i * cell + cell / 2 + 4, o.vars[i].label, 'matrix-label', 'end');
      for (var j = 0; j <= i; j++) {
        (function (i, j) {
          var x = labW + j * cell, y = i * cell;
          if (i === j) {
            C.svg('rect', { x: x + 1, y: y + 1, width: cell - 2, height: cell - 2, rx: 6, class: 'matrix-diag' }, svg);
            return;
          }
          var r = o.r[i][j], c = r === null ? null : C.diverging(r, neg, pos);
          var sel = o.sel && ((o.sel[0] === i && o.sel[1] === j) || (o.sel[0] === j && o.sel[1] === i));
          var g = C.svg('g', { class: 'matrix-cell' + (sel ? ' is-selected' : ''), tabindex: 0, role: 'button',
            'aria-label': o.vars[i].label + ' vs ' + o.vars[j].label + ': r = ' + (r === null ? 'n/a' : r.toFixed(2)) }, svg);
          C.svg('rect', { x: x + 1, y: y + 1, width: cell - 2, height: cell - 2, rx: 6, fill: c ? c.fill : C.css('--surface-2') }, g);
          var t = C.text(g, x + cell / 2, y + cell / 2 + 4, r === null ? '–' : r.toFixed(2).replace('-', '−').replace(/^(−?)0\./, '$1.'), 'matrix-value', 'middle');
          t.setAttribute('fill', c && c.dark ? '#ffffff' : C.css('--text-primary'));
          g.addEventListener('click', function () { o.onPick(i, j); });
          g.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); o.onPick(i, j); } });
          g.addEventListener('mousemove', function (ev) {
            C.showTip(ev, o.vars[i].label + ' vs ' + o.vars[j].label, [
              { label: 'Correlation (r)', value: r === null ? 'n/a' : r.toFixed(2) },
              { label: 'Months compared', value: String(o.n[i][j]) }
            ], 'Click to plot this pair');
          });
          g.addEventListener('mouseleave', C.hideTip);
        })(i, j);
      }
    }
    for (var c2 = 0; c2 < k; c2++) {
      var tx = labW + c2 * cell + cell / 2, ty = k * cell + 12;
      var t2 = C.text(svg, tx, ty, o.vars[c2].short, 'matrix-label', 'end');
      t2.setAttribute('transform', 'rotate(-38 ' + tx + ' ' + ty + ')');
    }
  };

  // -------------------------------------------------------------------------------------------
  // Scatter with fit line, time-colored points and a trail for the most recent 12 months.
  // -------------------------------------------------------------------------------------------
  C.scatter = function (host, o) {
    host.textContent = '';
    var W = Math.max(280, o.width), H = o.height || 300;
    var m = { l: 52, r: 16, t: 14, b: 40 }, pw = W - m.l - m.r, ph = H - m.t - m.b;
    var svg = C.svg('svg', { width: W, height: H, role: 'img', 'aria-label': o.xLabel + ' vs ' + o.yLabel }, host);
    var pts = o.points;
    if (pts.length < 3) { C.el('p', 'empty', 'Not enough overlapping data for this pair.', host); svg.remove(); return; }
    var xd = robustDomain(pts.map(function (p) { return p.x; })), yd = robustDomain(pts.map(function (p) { return p.y; }));
    var xp = (xd.max - xd.min || 1) * 0.06, yp = (yd.max - yd.min || 1) * 0.08;
    var xt = C.ticks(xd.min - xp, xd.max + xp, Math.max(3, Math.floor(pw / 80))), yt = C.ticks(yd.min - yp, yd.max + yp, 5);
    var xl = Math.min(xd.min - xp, xt[0]), xh = Math.max(xd.max + xp, xt[xt.length - 1]);
    var yl = Math.min(yd.min - yp, yt[0]), yh = Math.max(yd.max + yp, yt[yt.length - 1]);
    var X = C.linear(xl, xh, m.l, m.l + pw), Y = C.linear(yl, yh, m.t + ph, m.t);
    var id = 'fc' + (++uid);
    var clip = C.svg('clipPath', { id: id + 'c' }, C.svg('defs', {}, svg));
    C.svg('rect', { x: m.l, y: m.t, width: pw, height: ph }, clip);
    yt.forEach(function (t) {
      C.svg('line', { x1: m.l, x2: m.l + pw, y1: Y(t), y2: Y(t), class: 'grid-line' }, svg);
      C.text(svg, m.l - 7, Y(t) + 3.5, o.yFmt(t), 'axis-text', 'end');
    });
    xt.forEach(function (t) {
      C.svg('line', { x1: X(t), x2: X(t), y1: m.t, y2: m.t + ph, class: 'grid-line' }, svg);
      C.text(svg, X(t), m.t + ph + 15, o.xFmt(t), 'axis-text', 'middle');
    });
    C.text(svg, m.l + pw / 2, H - 4, o.xLabel + ' \u2192', 'axis-title', 'middle');
    var yTitle = C.text(svg, 12, m.t + ph / 2, o.yLabel + ' \u2192', 'axis-title', 'middle');
    yTitle.setAttribute('transform', 'rotate(-90 12 ' + (m.t + ph / 2) + ')');
    var plot = C.svg('g', { 'clip-path': 'url(#' + id + 'c)' }, svg);
    if (o.fit) {
      C.svg('line', { x1: X(xl), y1: Y(o.fit.intercept + o.fit.slope * xl), x2: X(xh), y2: Y(o.fit.intercept + o.fit.slope * xh), class: 'fit-line' }, plot);
    }
    var t0 = pts[0].d.getTime(), t1 = pts[pts.length - 1].d.getTime();
    var light = C.css('--ramp-0'), dark = C.css('--ramp-1');
    pts.forEach(function (p) {
      var t = t1 === t0 ? 1 : (p.d.getTime() - t0) / (t1 - t0);
      C.svg('circle', { cx: X(p.x), cy: Y(p.y), r: p.rec ? 3.6 : 3.2, fill: p.rec ? 'none' : C.mix(light, dark, t),
        stroke: p.rec ? C.css('--bad') : 'none', 'stroke-width': 1.4, opacity: 0.85 }, plot);
    });
    var trail = o.trail || [];
    if (trail.length > 1) {
      C.svg('path', { d: trail.map(function (p, k) { return (k ? 'L' : 'M') + X(p.x).toFixed(1) + ',' + Y(p.y).toFixed(1); }).join(''), class: 'trail' }, plot);
      trail.forEach(function (p, k) { C.svg('circle', { cx: X(p.x), cy: Y(p.y), r: k === trail.length - 1 ? 6 : 3.4, class: k === trail.length - 1 ? 'trail-end' : 'trail-dot' }, plot); });
      var e = trail[trail.length - 1];
      var lt = C.text(svg, X(e.x) + 9, Y(e.y) - 8, C.monthLabel(e.d), 'end-label');
      if (X(e.x) > m.l + pw - 70) { lt.setAttribute('text-anchor', 'end'); lt.setAttribute('x', X(e.x) - 9); }
    }
    var hit = C.svg('rect', { x: m.l, y: m.t, width: pw, height: ph, fill: 'transparent' }, svg);
    var layer = C.svg('g', {}, svg);
    hit.addEventListener('mousemove', function (ev) {
      var r = svg.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top, best = null, bd = Infinity;
      pts.forEach(function (p) { var dx = X(p.x) - mx, dy = Y(p.y) - my, dd = dx * dx + dy * dy; if (dd < bd) { bd = dd; best = p; } });
      layer.textContent = '';
      if (!best || bd > 400) { C.hideTip(); return; }
      C.svg('circle', { cx: X(best.x), cy: Y(best.y), r: 6, class: 'scatter-hover' }, layer);
      C.showTip(ev, C.monthLabel(best.d), [{ label: o.xLabel, value: o.xFmt(best.x) }, { label: o.yLabel, value: o.yFmt(best.y) }], best.rec ? 'NBER recession' : null);
    });
    hit.addEventListener('mouseleave', function () { layer.textContent = ''; C.hideTip(); });
  };

  // -------------------------------------------------------------------------------------------
  // Lead/lag: correlation at each monthly offset.
  // -------------------------------------------------------------------------------------------
  C.lagBars = function (host, o) {
    host.textContent = '';
    var W = Math.max(280, o.width), H = o.height || 220;
    var m = { l: 40, r: 12, t: 16, b: 34 }, pw = W - m.l - m.r, ph = H - m.t - m.b;
    var svg = C.svg('svg', { width: W, height: H, role: 'img', 'aria-label': 'Lead-lag correlation' }, host);
    var lags = o.lags, n = lags.length;
    var X = function (i) { return m.l + (i + 0.5) * pw / n; }, Y = C.linear(-1, 1, m.t + ph, m.t);
    [-1, -0.5, 0, 0.5, 1].forEach(function (t) {
      C.svg('line', { x1: m.l, x2: m.l + pw, y1: Y(t), y2: Y(t), class: t === 0 ? 'zero-line' : 'grid-line' }, svg);
      C.text(svg, m.l - 6, Y(t) + 3.5, t.toFixed(1).replace('-', '−'), 'axis-text', 'end');
    });
    var bw = pw / n * 0.7, pos = C.css('--corr-pos'), neg = C.css('--corr-neg');
    lags.forEach(function (l, i) {
      if (l.r === null) { return; }
      var best = l.k === o.best;
      var rect = C.svg('rect', { x: X(i) - bw / 2, y: Y(Math.max(0, l.r)), width: bw, height: Math.max(1, Math.abs(Y(l.r) - Y(0))), rx: 2,
        fill: l.r >= 0 ? pos : neg, opacity: best ? 1 : 0.45, class: 'lag-bar' }, svg);
      rect.addEventListener('mousemove', function (ev) {
        C.showTip(ev, l.k === 0 ? 'Same month' : (l.k > 0 ? o.aLabel + ' leads by ' + l.k + ' mo' : o.bLabel + ' leads by ' + (-l.k) + ' mo'),
          [{ label: 'Correlation (r)', value: l.r.toFixed(2) }, { label: 'Months compared', value: String(l.n) }]);
      });
      rect.addEventListener('mouseleave', C.hideTip);
      if (best) { C.text(svg, X(i), l.r >= 0 ? Y(l.r) - 5 : Y(l.r) + 13, l.r.toFixed(2).replace('-', '−'), 'bar-value', 'middle'); }
      if (l.k % 6 === 0) { C.text(svg, X(i), m.t + ph + 15, (l.k > 0 ? '+' : l.k < 0 ? '−' : '') + Math.abs(l.k), 'axis-text', 'middle'); }
    });
    C.text(svg, m.l, H - 3, '\u2190 ' + o.bLabel + ' leads', 'axis-title', 'start');
    C.text(svg, m.l + pw, H - 3, o.aLabel + ' leads \u2192', 'axis-title', 'end');
  };

  // -------------------------------------------------------------------------------------------
  // Recession vs expansion: per-indicator mini bars with a "today" marker.
  // -------------------------------------------------------------------------------------------
  C.cycleBars = function (host, o) {
    host.textContent = '';
    var W = Math.max(300, o.width), rowH = 44, labW = 150, valW = 60;
    var H = o.rows.length * rowH + 30;
    var svg = C.svg('svg', { width: W, height: H, role: 'img', 'aria-label': 'Indicators in recessions vs expansions' }, host);
    var pw = W - labW - valW - 16, recC = C.css('--cycle-rec'), expC = C.css('--series-1'), nowC = C.css('--text-primary');
    o.rows.forEach(function (r, i) {
      var y = i * rowH + 6;
      C.text(svg, 0, y + 17, r.label, 'cycle-label');
      var vals = [r.exp, r.rec, r.now, 0].filter(function (v) { return v !== null; });
      var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals), pad = (hi - lo || 1) * 0.08;
      var X = C.linear(lo - (lo < 0 ? pad : 0), hi + pad, labW, labW + pw);
      [['Expansion', r.exp, expC, 0], ['Recession', r.rec, recC, 15]].forEach(function (b) {
        if (b[1] === null) { return; }
        var x = Math.min(X(0), X(b[1])), w = Math.max(1.5, Math.abs(X(b[1]) - X(0)));
        var rect = C.svg('rect', { x: x, y: y + b[3] + 4, width: w, height: 11, rx: 3, fill: b[2], opacity: 0.9 }, svg);
        rect.addEventListener('mousemove', function (ev) { C.showTip(ev, r.label, [{ label: b[0] + ' average', value: r.fmt(b[1]), color: b[2] }, { label: 'Latest', value: r.fmt(r.now) }]); });
        rect.addEventListener('mouseleave', C.hideTip);
        C.text(svg, labW + pw + 8, y + b[3] + 13, r.fmt(b[1]), 'cycle-value');
      });
      if (r.now !== null) {
        var nx = X(r.now);
        C.svg('line', { x1: nx, x2: nx, y1: y + 1, y2: y + 33, stroke: nowC, 'stroke-width': 2 }, svg);
        C.svg('path', { d: 'M' + (nx - 4.5) + ',' + (y - 3) + 'L' + (nx + 4.5) + ',' + (y - 3) + 'L' + nx + ',' + (y + 3) + 'Z', fill: nowC }, svg);
      }
      if (lo < 0) { C.svg('line', { x1: X(0), x2: X(0), y1: y + 2, y2: y + 32, class: 'axis-line' }, svg); }
    });
  };

  // -------------------------------------------------------------------------------------------
  // Heat strip: indicators x months, colored by how far each sits from its norm (good vs bad).
  // -------------------------------------------------------------------------------------------
  C.heatStrip = function (host, o) {
    host.textContent = '';
    var W = Math.max(320, o.width), labW = 140, rowH = 24, top = 18;
    var n = o.months.length, H = top + o.rows.length * rowH + 26;
    var pw = W - labW - 8, cw = pw / n;
    var svg = C.svg('svg', { width: W, height: H, role: 'img', 'aria-label': 'Indicator conditions over time' }, host);
    var good = C.css('--heat-good'), bad = C.css('--heat-bad'), empty = C.css('--surface-2');
    (o.recessions || []).forEach(function (r) {
      var a = o.months.findIndex(function (d) { return d >= r.s; }), b = -1;
      for (var q = n - 1; q >= 0; q--) { if (o.months[q] <= r.e) { b = q; break; } }
      if (a < 0 || b < a) { return; }
      C.svg('rect', { x: labW + a * cw, y: 4, width: Math.max(2, (b - a + 1) * cw), height: 8, rx: 2, fill: C.css('--recession'), opacity: 0.75 }, svg);
    });
    C.text(svg, labW - 8, 12, 'Recessions', 'matrix-label', 'end');
    o.rows.forEach(function (r, ri) {
      var y = top + ri * rowH;
      C.text(svg, labW - 8, y + rowH / 2 + 4, r.label, 'matrix-label', 'end');
      r.cells.forEach(function (c, ci) {
        var col = c === null ? { fill: empty } : C.diverging(c.z / 2.5, bad, good);
        C.svg('rect', { x: labW + ci * cw, y: y + 1, width: Math.max(0.6, cw + 0.4), height: rowH - 2, fill: col.fill }, svg);
      });
    });
    dateTicks(o.months[0], o.months[n - 1], Math.floor(pw / 60)).forEach(function (t) {
      var i = o.months.findIndex(function (d) { return d.getTime() === t.d.getTime(); });
      if (i >= 0) { C.text(svg, labW + (i + 0.5) * cw, H - 6, t.label, 'axis-text', 'middle'); }
    });
    var hit = C.svg('rect', { x: labW, y: top, width: pw, height: o.rows.length * rowH, fill: 'transparent' }, svg);
    var layer = C.svg('g', {}, svg);
    hit.addEventListener('mousemove', function (ev) {
      var rr = svg.getBoundingClientRect();
      var ci = Math.floor((ev.clientX - rr.left - labW) / cw), ri = Math.floor((ev.clientY - rr.top - top) / rowH);
      var row = o.rows[ri], c = row && row.cells[ci];
      layer.textContent = '';
      if (!row || ci < 0 || ci >= n) { C.hideTip(); return; }
      C.svg('rect', { x: labW + ci * cw, y: top + ri * rowH + 1, width: Math.max(2, cw), height: rowH - 2, class: 'heat-hover' }, layer);
      C.showTip(ev, row.label + ' \u00b7 ' + C.monthLabel(o.months[ci]), c ? [
        { label: 'Value', value: row.fmt(c.v) },
        { label: 'vs long-run norm', value: (c.z >= 0 ? '+' : '−') + Math.abs(c.z).toFixed(1) + ' sd ' + (c.z >= 0 ? 'better' : 'worse'), tone: c.z >= 0.5 ? 'good' : c.z <= -0.5 ? 'bad' : 'neutral' }
      ] : [{ label: 'Value', value: 'No data' }]);
    });
    hit.addEventListener('mouseleave', function () { layer.textContent = ''; C.hideTip(); });
  };

  // Range gauge: where the latest value sits between its historical low and high.
  C.gauge = function (host, o) {
    var W = o.width || 150, H = 30;
    var svg = C.svg('svg', { width: W, height: H, class: 'gauge', role: 'img', 'aria-label': o.aria }, host);
    var X = C.linear(o.min, o.max, 4, W - 4);
    C.svg('rect', { x: 4, y: 9, width: W - 8, height: 6, rx: 3, class: 'gauge-track' }, svg);
    if (o.avg !== null && o.avg !== undefined) { C.svg('line', { x1: X(o.avg), x2: X(o.avg), y1: 6, y2: 18, class: 'gauge-avg' }, svg); }
    C.svg('circle', { cx: X(o.v), cy: 12, r: 6, fill: o.color, class: 'gauge-dot' }, svg);
    C.text(svg, 4, 28, o.minLabel, 'gauge-text', 'start');
    C.text(svg, W - 4, 28, o.maxLabel, 'gauge-text', 'end');
  };
})();
