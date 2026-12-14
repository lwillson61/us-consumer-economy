// US Consumer Economy data app - UI: branded shell, Indicator trends tab, Relationships tab.
(function () {
  'use strict';

  var F = window.FRED, C = window.FC, el = C.el;
  var root = document.getElementById('app');
  var refs = {};
  var S = {
    tab: 'trends',
    range: '5Y',
    range2: 'ALL',
    fRange: '5Y',
    horizon: 12,
    covid: 'exclude',
    pair: ['unemp', 'pceYoy']
  };
  var RANGES = [{ id: '2Y', label: '2Y', n: 24 }, { id: '5Y', label: '5Y', n: 60 }, { id: '10Y', label: '10Y', n: 120 }, { id: 'ALL', label: 'Since 2000', n: 9999 }];
  var RANGES2 = RANGES.slice(1);

  var VARS = [
    { id: 'unemp', label: 'Unemployment rate', short: 'Unemployment', phrase: 'the unemployment rate', fmt: 'pct', better: 'down' },
    { id: 'payChg3', label: 'Payroll growth (3-mo avg)', short: 'Payrolls', phrase: 'payroll growth', fmt: 'jobs', better: 'up' },
    { id: 'aheYoy', label: 'Wage growth (YoY)', short: 'Wages', phrase: 'wage growth', fmt: 'pct', better: 'up' },
    { id: 'retailYoy', label: 'Retail sales growth (YoY)', short: 'Retail sales', phrase: 'retail sales growth', fmt: 'pct', better: 'up' },
    { id: 'pceYoy', label: 'Core PCE inflation (YoY)', short: 'Core PCE', phrase: 'core PCE inflation', fmt: 'pct', better: 'down' },
    { id: 'saving', label: 'Personal saving rate', short: 'Saving rate', phrase: 'the saving rate', fmt: 'pct', better: 'up' },
    { id: 'dsr', label: 'Debt service ratio', short: 'Debt service', phrase: 'the debt service ratio', fmt: 'pct', better: 'down' },
    { id: 'umich', label: 'Consumer sentiment', short: 'Sentiment', phrase: 'consumer sentiment', fmt: 'index', better: 'up' }
  ];
  function ordinal(n) {
    var s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
    return n + s;
  }
  var VAR = {};
  VARS.forEach(function (v) { VAR[v.id] = v; });
  var PRESETS = [
    { label: 'Phillips curve', pair: ['unemp', 'pceYoy'] },
    { label: 'Mood vs prices', pair: ['pceYoy', 'umich'] },
    { label: 'Jobs vs pay', pair: ['unemp', 'aheYoy'] },
    { label: 'Mood vs spending', pair: ['umich', 'retailYoy'] },
    { label: 'Saving vs mood', pair: ['umich', 'saving'] }
  ];

  var fmtV = function (id) { return function (v) { return F.fmt(VAR[id] ? VAR[id].fmt : 'pct', v, VAR[id] && VAR[id].fmt === 'jobs' ? { sign: true } : undefined); }; };
  var catColor = function (cat) { return C.css('--cat-' + cat); };

  // **bold** markup -> <strong> via DOM nodes (never innerHTML).
  function rich(parent, str) {
    String(str).split('**').forEach(function (part, i) {
      if (!part) { return; }
      if (i % 2) { el('strong', null, part, parent); } else { parent.appendChild(document.createTextNode(part)); }
    });
    return parent;
  }
  function arrow(dir) { return dir === 'up' ? '\u25B2' : dir === 'down' ? '\u25BC' : '\u25CF'; }

  function segmented(items, active, onPick, label) {
    var wrap = el('div', 'segmented');
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', label);
    items.forEach(function (it) {
      var b = el('button', it.id === active ? 'is-active' : '', it.label, wrap);
      b.type = 'button';
      b.setAttribute('aria-pressed', it.id === active ? 'true' : 'false');
      b.addEventListener('click', function () { if (it.id !== active) { onPick(it.id); } });
    });
    return wrap;
  }

  function card(cls, title, sub, parent) {
    var node = el('section', 'card ' + (cls || ''), null, parent);
    var head = el('div', 'card-head', null, node);
    var t = el('div', null, null, head);
    el('h2', null, title, t);
    if (sub) { el('p', 'card-sub', sub, t); }
    var tools = el('div', 'card-controls', null, head);
    var body = el('div', 'chart', null, node);
    return { node: node, head: head, tools: tools, body: body };
  }

  // -------------------------------------------------------------------------------------------
  // Shell
  // -------------------------------------------------------------------------------------------

  function logo() {
    var s = C.svg('svg', { width: 36, height: 36, viewBox: '0 0 36 36', class: 'brand-mark', 'aria-hidden': 'true' });
    C.svg('rect', { x: 0, y: 0, width: 36, height: 36, rx: 10, class: 'brand-mark-bg' }, s);
    C.svg('path', { d: 'M7 25 L13 18 L18 21 L24 12 L29 15', fill: 'none', stroke: '#ffffff', 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, s);
    C.svg('circle', { cx: 29, cy: 15, r: 2.6, fill: '#ffffff' }, s);
    return s;
  }

  function shieldIcon() {
    var s = C.svg('svg', { width: 14, height: 14, viewBox: '0 0 24 24', 'aria-hidden': 'true' });
    C.svg('path', { d: 'M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3Z', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linejoin': 'round' }, s);
    C.svg('path', { d: 'm8.5 12 2.5 2.5 4.5-5', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, s);
    return s;
  }

  function buildShell() {
    root.textContent = '';
    root.classList.add('viz-root');
    var header = el('header', 'brand', null, root);
    var top = el('div', 'brand-top', null, header);
    var left = el('div', 'brand-left', null, top);
    left.appendChild(logo());
    var titles = el('div', 'brand-titles', null, left);
    var eyebrow = el('div', 'eyebrow', null, titles);
    el('span', 'badge', 'Data App', eyebrow);
    el('span', 'eyebrow-text', 'Macro \u00b7 Federal Reserve Economic Data', eyebrow);
    el('h1', null, 'US Consumer Economy', titles);
    el('p', 'tagline', 'How American households are working, earning, spending and feeling, and why it is changing', titles);
    var right = el('div', 'brand-right', null, top);
    var live = el('div', 'live-pill', null, right);
    el('span', 'live-dot', null, live);
    refs.liveText = el('span', null, 'Connecting\u2026', live);
    var theme = el('button', 'icon-btn', '\u25D0', right);
    theme.type = 'button';
    theme.title = 'Toggle light / dark';
    theme.setAttribute('aria-label', 'Toggle light or dark theme');
    theme.addEventListener('click', function () {
      var html = document.documentElement;
      var dark = html.getAttribute('data-theme') === 'dark' || (!html.getAttribute('data-theme') && window.matchMedia('(prefers-color-scheme: dark)').matches);
      html.setAttribute('data-theme', dark ? 'light' : 'dark');
      render();
    });

    refs.tabs = el('nav', 'tabs', null, header);
    refs.tabs.setAttribute('role', 'tablist');
    [{ id: 'trends', label: 'Indicator trends' }, { id: 'forecast', label: 'Forecasts' }, { id: 'links', label: 'Relationships & correlations' }].forEach(function (t) {
      var b = el('button', 'tab', t.label, refs.tabs);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.dataset.tab = t.id;
      b.addEventListener('click', function () { if (S.tab !== t.id) { S.tab = t.id; render(); window.scrollTo(0, 0); } });
    });

    refs.main = el('main', 'main', null, root);
    var foot = el('footer', 'footer', null, root);
    var gov = el('div', 'governance', null, foot);
    gov.appendChild(shieldIcon());
    el('span', null, 'Standalone web copy of the US Consumer Economy Tableau Data App, running on a snapshot of the FRED data.', gov);
    refs.footSrc = el('div', 'foot-src', null, foot);
  }

  function updateChrome() {
    Array.prototype.forEach.call(refs.tabs.children, function (b) {
      var on = b.dataset.tab === S.tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var q = F.stats.queries;
    refs.liveText.textContent = 'Snapshot \u00b7 ' + q + ' quer' + (q === 1 ? 'y' : 'ies') + ' \u00b7 ' + Math.round(F.stats.ms / Math.max(1, q)) + ' ms';
    var l = F.rows.length ? F.rows[F.rows.length - 1].d : null;
    refs.footSrc.textContent = 'Source: Federal Reserve Bank of St. Louis (FRED) \u00b7 Recessions: NBER \u00b7 Data through ' + (l ? F.monthLabel(l) : '\u2014');
  }

  function render() {
    C.hideTip();
    updateChrome();
    refs.main.textContent = '';
    if (S.tab === 'trends') { renderTrends(); } else if (S.tab === 'forecast') { renderForecast(); } else { renderLinks(); }
  }

  function jumpTo(id) {
    var c = document.getElementById(id);
    if (c) { c.scrollIntoView({ behavior: 'smooth', block: 'start' }); c.classList.add('is-flash'); setTimeout(function () { c.classList.remove('is-flash'); }, 1200); }
  }

  // -------------------------------------------------------------------------------------------
  // Tab 1: Indicator trends
  // -------------------------------------------------------------------------------------------

  function renderTrends() {
    var sums = F.INDICATORS.map(function (ind) { return F.summarize(ind); }).filter(Boolean);
    var active = sums.filter(function (s) { return !s.ind.discontinued; });

    var hero = el('section', 'hero', null, refs.main);
    var hl = el('div', 'hero-main', null, hero);
    var asOf = F.rows.length ? F.monthLabel(F.rows[F.rows.length - 1].d) : '';
    el('div', 'hero-eyebrow', 'Consumer economy pulse \u00b7 as of ' + asOf, hl);
    rich(el('p', 'hero-headline', null, hl), F.headline());
    var board = el('div', 'scoreboard', null, hl);
    active.forEach(function (s) {
      var b = el('button', 'score-pill tone-bg-' + s.tone, null, board);
      b.type = 'button';
      el('span', 'score-icon', arrow(s.dir), b);
      el('span', null, s.ind.name.replace(/ \(.*\)$/, ''), b);
      b.title = 'Jump to ' + s.ind.name;
      b.addEventListener('click', function () { jumpTo('card-' + s.ind.id); });
    });
    var counts = { good: 0, bad: 0, neutral: 0 };
    active.forEach(function (s) { counts[s.tone] += 1; });
    var tally = el('div', 'hero-tally', null, hero);
    [['good', 'Improving', '\u25B2'], ['bad', 'Deteriorating', '\u25BC'], ['neutral', 'Steady', '\u25CF']].forEach(function (t) {
      var box = el('div', 'tally tally-' + t[0], null, tally);
      el('div', 'tally-num', String(counts[t[0]]), box);
      el('div', 'tally-label', t[2] + ' ' + t[1], box);
    });
    el('div', 'tally-note', 'Direction of each indicator over the last 6 months', tally);

    var bar = el('div', 'toolbar', null, refs.main);
    var tool = el('div', 'tool', null, bar);
    el('span', 'tool-label', 'Chart range', tool);
    tool.appendChild(segmented(RANGES, S.range, function (id) { S.range = id; render(); }, 'Chart range'));
    var legend = el('div', 'legend', null, bar);
    var li = el('span', 'legend-item', null, legend);
    el('span', 'swatch-band', null, li);
    el('span', null, 'NBER recession', li);
    var li2 = el('span', 'legend-item', null, legend);
    el('span', 'swatch-line is-dashed', null, li2);
    el('span', null, 'Reference level', li2);
    var li3 = el('span', 'legend-item', null, legend);
    el('span', 'swatch-gauge', null, li3);
    el('span', null, 'Gauge: latest vs. full-history range (tick = average)', li3);

    var grid = el('div', 'ind-grid', null, refs.main);
    sums.forEach(function (s) { renderIndicator(grid, s); });
  }

  function renderIndicator(grid, s) {
    var ind = s.ind, color = catColor(ind.cat);
    var node = el('section', 'ind-card cat-' + ind.cat + (ind.discontinued ? ' is-discontinued' : ''), null, grid);
    node.id = 'card-' + ind.id;

    var head = el('div', 'ind-head', null, node);
    var tw = el('div', 'ind-title', null, head);
    var dot = el('span', 'status-dot tone-bg-' + s.tone, arrow(s.dir), tw);
    dot.setAttribute('aria-label', s.tone === 'good' ? 'Improving' : s.tone === 'bad' ? 'Deteriorating' : 'Steady');
    el('h2', null, ind.name, tw);
    el('span', 'cat-chip', F.CATEGORIES[ind.cat], head);

    var vr = el('div', 'ind-value-row', null, node);
    var vb = el('div', 'ind-value-block', null, vr);
    var vl = el('div', 'ind-value', null, vb);
    el('span', null, F.fmt(ind.fmt, s.last.v, ind.fmt === 'jobs' ? { sign: true } : undefined), vl);
    if (ind.headlineSuffix) { el('span', 'ind-suffix', ind.headlineSuffix, vl); }
    var subBits = [(ind.quarterly ? F.quarterLabel(s.last.d) : F.monthLabel(s.last.d)) + (ind.discontinued ? ' \u00b7 final reading' : '')];
    if (ind.subValue) { subBits.push(ind.subValue()); }
    el('div', 'ind-sub', subBits.join(' \u00b7 '), vb);

    var all = F.values(ind.field), avg = F.mean(all);
    if (all.length > 12) {
      var gw = el('div', 'gauge-wrap', null, vr);
      el('div', 'gauge-title', 'Since ' + s.first.d.getFullYear() + ' \u00b7 ' + Math.round((s.pct || 0) * 100) + 'th pct', gw);
      var kf = function (v) { return F.fmt(ind.fmt, v, ind.fmt === 'jobs' ? { sign: true } : { dp: ind.fmt === 'usdM' ? 0 : undefined }); };
      C.gauge(gw, { width: 150, min: Math.min.apply(null, all), max: Math.max.apply(null, all), v: s.last.v, avg: avg, color: color,
        minLabel: kf(Math.min.apply(null, all)), maxLabel: kf(Math.max.apply(null, all)), aria: 'Latest value within its historical range' });
    }

    var stats = el('div', 'ind-stats', null, node);
    s.stats.forEach(function (st) {
      var chip = el('div', 'stat-chip', null, stats);
      el('span', 'stat-label', st.label, chip);
      var v = el('span', 'stat-value tone-' + (st.tone || 'neutral'), null, chip);
      if (st.dir) { el('span', 'delta-icon', arrow(st.dir) + ' ', v); }
      v.appendChild(document.createTextNode(st.text));
    });

    el('div', 'ind-chart-label', ind.chartLabel, node);
    var host = el('div', 'chart ind-chart', null, node);
    var range = RANGES.filter(function (r) { return r.id === S.range; })[0];
    var cf = ind.chartField || ind.field;
    var cfmt = ind.chartFmt || ind.fmt;
    var lc = F.last(cf), fc = F.first(cf);
    var from = Math.max(fc.i, lc.i - range.n + 1);
    var axisFmt = function (v, step) {
      var dp = step < 1 ? 1 : 0;
      return cfmt === 'pct' ? v.toFixed(dp) + '%' : cfmt === 'jobs' ? F.fmt('jobs', v) : cfmt === 'index' ? v.toFixed(dp) : F.fmt(cfmt, v);
    };
    var valFmt = function (v) { return F.fmt(cfmt, v, cfmt === 'jobs' ? { sign: true } : undefined); };
    var opts = {
      width: 0, height: 178, x0: F.rows[from].d, x1: lc.d, recessions: F.recessions, ref: ind.ref, zero: ind.zero,
      axisFmt: axisFmt, quarterly: ind.quarterly, ariaLabel: ind.name + ' trend',
      series: []
    };
    if (ind.chartType === 'bars') {
      opts.bars = { points: F.points(cf, from, lc.i), color: color, negColor: C.css('--bad'), label: 'Monthly change', fmt: valFmt };
      if (ind.overlay) { opts.series.push({ points: F.points(ind.overlay, from, lc.i), color: C.css('--text-primary'), label: ind.overlayLabel, fmt: valFmt, width: 2 }); }
    } else {
      opts.series.push({ points: F.points(cf, from, lc.i), color: color, area: true, label: ind.name, fmt: valFmt });
    }
    requestAnimationFrame(function () {
      opts.width = host.clientWidth;
      var res = C.timeChart(host, opts);
      if (res.clipped) { el('div', 'clip-note', 'Axis trimmed to keep the 2020 shock from flattening the chart; hover for exact values.', host); }
    });

    var reading = F.reading(s);
    var rd = el('div', 'reading', null, node);
    var p1 = el('p', null, null, rd);
    el('strong', 'reading-key', 'Reading ', p1);
    rich(p1, reading.text);
    var p2 = el('p', 'interpretation', null, rd);
    el('strong', 'reading-key', 'What it means ', p2);
    p2.appendChild(document.createTextNode(reading.meaning));

    var why = [];
    try { why = ind.why() || []; } catch (e) { why = []; }
    if (why.length) {
      var wp = el('div', 'why', null, node);
      el('h3', null, 'Why it\u2019s moving', wp);
      var ul = el('ul', null, null, wp);
      why.forEach(function (w) { rich(el('li', null, null, ul), w); });
    }
    el('div', 'ind-source', (ind.quarterly ? 'Quarterly' : 'Monthly') + ', seasonally adjusted \u00b7 FRED series ' + ind.sid, node);
  }

  // -------------------------------------------------------------------------------------------
  // Tab 2: Forecasts (same layout as the trends tab, projected forward)
  // -------------------------------------------------------------------------------------------

  var FX = window.FREDX;
  var FC_VERB = {
    up: { sharp: 'rising to', moderate: 'edging up to' },
    down: { sharp: 'falling to', moderate: 'easing to' },
    flat: { flat: 'holding near' }
  };

  function fcView(ind) {
    var fc = FX.forecast(ind);
    if (!fc) { return null; }
    var kind = fc.spec.fmt || ind.fmt;
    var dir = FX.direction(fc, S.horizon), p = fc.at(S.horizon);
    return {
      ind: ind, fc: fc, kind: kind, dir: dir, p: p,
      tone: F.tone(ind.better, dir.dir, fc.last.v, p.v, ind.target),
      fmt: function (v, o) { return F.fmt(kind, v, o || (kind === 'jobs' ? { sign: true } : undefined)); },
      when: function (d) { return fc.spec.quarterly ? F.quarterLabel(d) : F.monthLabel(d); }
    };
  }

  function outlookText(views) {
    var pick = ['unemp', 'pce', 'wages', 'retail', 'umich'], bits = [];
    pick.forEach(function (id) {
      var v = views.filter(function (x) { return x.ind.id === id; })[0];
      if (!v) { return; }
      var verb = (FC_VERB[v.dir.dir] || FC_VERB.flat)[v.dir.strength] || 'holding near';
      bits.push(v.fc.spec.short + ' ' + verb + ' **' + v.fmt(v.p.v) + '**');
    });
    if (!bits.length) { return ''; }
    var last = bits.pop();
    return 'Over the next ' + S.horizon + ' months the models project ' + (bits.length ? bits.join(', ') + ', and ' + last : last) + '.';
  }

  function renderForecast() {
    var views = F.INDICATORS.filter(function (i) { return !i.discontinued; }).map(fcView).filter(Boolean);

    var hero = el('section', 'hero hero-forecast', null, refs.main);
    var hl = el('div', 'hero-main', null, hero);
    el('div', 'hero-eyebrow', S.horizon + '-month outlook \u00b7 from data through ' + F.monthLabel(F.rows[F.rows.length - 1].d), hl);
    rich(el('p', 'hero-headline', null, hl), outlookText(views));
    var board = el('div', 'scoreboard', null, hl);
    views.forEach(function (v) {
      var b = el('button', 'score-pill tone-bg-' + v.tone, null, board);
      b.type = 'button';
      el('span', 'score-icon', arrow(v.dir.dir), b);
      el('span', null, v.ind.name.replace(/ \(.*\)$/, ''), b);
      b.addEventListener('click', function () { jumpTo('fc-' + v.ind.id); });
    });
    var counts = { good: 0, bad: 0, neutral: 0 };
    views.forEach(function (v) { counts[v.tone] += 1; });
    var tally = el('div', 'hero-tally', null, hero);
    [['good', 'Improving', '\u25B2'], ['bad', 'Deteriorating', '\u25BC'], ['neutral', 'Steady', '\u25CF']].forEach(function (t) {
      var box = el('div', 'tally tally-' + t[0], null, tally);
      el('div', 'tally-num', String(counts[t[0]]), box);
      el('div', 'tally-label', t[2] + ' ' + t[1], box);
    });
    el('div', 'tally-note', 'Projected direction over the next ' + S.horizon + ' months', tally);

    var method = el('section', 'method-strip', null, refs.main);
    el('span', 'insight-icon', '\u24D8', method);
    rich(el('p', null, null, method), '**How these forecasts work:** for each indicator and each month ahead, a regression learns how the series has typically changed given its recent momentum, its distance from its long-run average, and leading signals from the other indicators. ' +
      'It is refit live on every load (COVID months excluded). Shaded bands show the 50% and 80% range of the model\u2019s historical misses. These are statistical projections; they do not anticipate shocks, policy changes or data revisions. ' +
      'The OECD confidence series is excluded because FRED stopped updating it in 2024.');

    var bar = el('div', 'toolbar', null, refs.main);
    var t1 = el('div', 'tool', null, bar);
    el('span', 'tool-label', 'History shown', t1);
    t1.appendChild(segmented(RANGES, S.fRange, function (id) { S.fRange = id; render(); }, 'History shown'));
    var t2 = el('div', 'tool', null, bar);
    el('span', 'tool-label', 'Forecast horizon', t2);
    t2.appendChild(segmented([{ id: 6, label: '6 months' }, { id: 12, label: '12 months' }], S.horizon, function (id) { S.horizon = id; render(); }, 'Forecast horizon'));
    var legend = el('div', 'legend', null, bar);
    var l1 = el('span', 'legend-item', null, legend);
    el('span', 'swatch-line is-dashed', null, l1);
    el('span', null, 'Forecast', l1);
    var l2 = el('span', 'legend-item', null, legend);
    el('span', 'swatch-band-fc is-50', null, l2);
    el('span', null, '50% range', l2);
    var l3 = el('span', 'legend-item', null, legend);
    el('span', 'swatch-band-fc', null, l3);
    el('span', null, '80% range', l3);

    var grid = el('div', 'ind-grid', null, refs.main);
    views.forEach(function (v) { renderForecastCard(grid, v); });
  }

  // Signed contribution of each driver to the projected change, as a small diverging bar list.
  function renderDrivers(parent, v) {
    if (v.p.naive) {
      el('p', 'drivers-none', 'No reliable driver signal at this horizon: the model did not beat a no-change forecast, so it projects the current level.', parent);
      return;
    }
    var ds = FX.drivers(v.fc, S.horizon);
    var max = Math.max.apply(null, ds.map(function (d) { return Math.abs(d.v); })) || 1;
    var fmtD = function (x) {
      return v.kind === 'jobs' ? F.fmt('jobs', x, { sign: true }) : v.kind === 'index' ? F.fmt('index', x, { sign: true }) : F.fmt('pts', x, { sign: true, dp: 2 });
    };
    var box = el('div', 'drivers', null, parent);
    ds.forEach(function (d) {
      var dir = Math.abs(d.v) < 1e-9 ? 'flat' : d.v > 0 ? 'up' : 'down';
      var tone = v.ind.better !== 'target' ? F.tone(v.ind.better, dir)
        : dir === 'flat' ? 'neutral' : (v.fc.last.v - v.ind.target) * d.v < 0 ? 'good' : 'bad';
      var row = el('div', 'driver', null, box);
      el('span', 'driver-label', d.label, row);
      var track = el('span', 'driver-track', null, row);
      var bar = el('span', 'driver-bar tone-fill-' + tone, null, track);
      var w = Math.abs(d.v) / max * 50;
      bar.style.width = w + '%';
      bar.style.left = (d.v >= 0 ? 50 : 50 - w) + '%';
      el('span', 'driver-value tone-' + tone, fmtD(d.v), row);
    });
    var total = v.p.v - v.fc.last.v;
    var tr = el('div', 'driver driver-total', null, box);
    el('span', 'driver-label', 'Projected change', tr);
    el('span', 'driver-track', null, tr);
    el('span', 'driver-value', fmtD(total), tr);
  }

  function renderForecastCard(grid, v) {
    var ind = v.ind, fc = v.fc, color = catColor(ind.cat);
    var node = el('section', 'ind-card cat-' + ind.cat, null, grid);
    node.id = 'fc-' + ind.id;

    var head = el('div', 'ind-head', null, node);
    var tw = el('div', 'ind-title', null, head);
    var dot = el('span', 'status-dot tone-bg-' + v.tone, arrow(v.dir.dir), tw);
    dot.setAttribute('aria-label', v.tone === 'good' ? 'Projected to improve' : v.tone === 'bad' ? 'Projected to deteriorate' : 'Projected to hold steady');
    el('h2', null, ind.name, tw);
    el('span', 'cat-chip', F.CATEGORIES[ind.cat], head);

    var vr = el('div', 'ind-value-row', null, node);
    var vb = el('div', 'ind-value-block', null, vr);
    var vl = el('div', 'ind-value', null, vb);
    el('span', 'fc-prefix', 'Forecast ', vl);
    el('span', null, v.fmt(v.p.v), vl);
    if (fc.spec.suffix) { el('span', 'ind-suffix', fc.spec.suffix, vl); }
    el('div', 'ind-sub', 'By ' + v.when(v.p.d) + ' \u00b7 now ' + v.fmt(fc.last.v) + ' (' + v.when(fc.last.d) + ')', vb);
    var rb = el('div', 'fc-range', null, vr);
    el('div', 'gauge-title', '80% range', rb);
    el('div', 'fc-range-value', v.fmt(v.p.lo80) + ' \u2013 ' + v.fmt(v.p.hi80), rb);
    el('div', 'fc-range-sub', 'Typical ' + S.horizon + '-mo miss ' + FX.fmtErr(fc.fitAt(S.horizon).modelErr, v.kind), rb);

    var stats = el('div', 'ind-stats', null, node);
    var hs = (S.horizon === 12 ? [3, 6, 12] : fc.step === 3 ? [3, 6] : [1, 3, 6]);
    hs.forEach(function (h) {
      var p = fc.at(h), c = F.change(v.kind === 'jobs' ? 'jobs' : v.kind === 'pct' ? 'pct' : 'rel', p.v, fc.last.v);
      if (v.kind === 'index') { c = { raw: p.v - fc.last.v, text: F.fmt('index', p.v - fc.last.v, { sign: true }) }; }
      var dir = !c || Math.abs(c.raw) < 0.05 ? 'flat' : c.raw > 0 ? 'up' : 'down';
      var chip = el('div', 'stat-chip', null, stats);
      el('span', 'stat-label', 'In ' + h + ' mo \u00b7 ' + v.when(p.d), chip);
      var val = el('span', 'stat-value', null, chip);
      val.appendChild(document.createTextNode(v.fmt(p.v) + ' '));
      var d = el('span', 'stat-delta tone-' + F.tone(ind.better, dir, fc.last.v, p.v, ind.target), null, val);
      el('span', 'delta-icon', arrow(dir) + ' ', d);
      d.appendChild(document.createTextNode(c ? c.text : ''));
    });

    el('div', 'ind-chart-label', ind.chartLabel + ' \u00b7 dashed line = forecast', node);
    var host = el('div', 'chart ind-chart', null, node);
    var range = RANGES.filter(function (r) { return r.id === S.fRange; })[0];
    var cf = fc.spec.field, li = fc.last.i, first = F.first(cf);
    var from = Math.max(first.i, li - range.n + 1);
    var horizonPts = fc.points.filter(function (p) { return p.h <= S.horizon; });
    var valFmt = function (x) { return v.fmt(x); };
    var opts = {
      width: 0, height: 190, x0: F.rows[from].d, x1: horizonPts[horizonPts.length - 1].d, recessions: F.recessions, ref: ind.ref, zero: ind.zero,
      quarterly: fc.spec.quarterly, ariaLabel: ind.name + ' forecast', series: [],
      axisFmt: function (x, step) { var dp = step < 1 ? 1 : 0; return v.kind === 'pct' ? x.toFixed(dp) + '%' : v.kind === 'jobs' ? F.fmt('jobs', x) : x.toFixed(dp); },
      forecast: { points: horizonPts, anchor: fc.last, color: color, fmt: valFmt }
    };
    var hist = F.points(cf, from, li).filter(function (p) { return !fc.spec.quarterly || p.d.getMonth() % 3 === 0; });
    if (ind.id === 'payrolls') {
      opts.bars = { points: F.points('payChg', from, F.last('payChg').i), color: C.mix(C.css('--surface-1'), color, 0.45), negColor: C.css('--bad'), label: 'Monthly change', fmt: valFmt };
      opts.series.push({ points: hist, color: color, label: '3-month average', fmt: valFmt, width: 2.25 });
    } else {
      opts.series.push({ points: hist, color: color, area: true, label: 'Actual', fmt: valFmt });
    }
    requestAnimationFrame(function () {
      opts.width = host.clientWidth;
      var res = C.timeChart(host, opts);
      if (res.clipped) { el('div', 'clip-note', 'Axis trimmed to keep the 2020 shock from flattening the chart; hover for exact values.', host); }
    });

    var verb = { up: { sharp: 'rise sharply', moderate: 'edge up' }, down: { sharp: 'fall sharply', moderate: 'edge down' }, flat: { flat: 'hold broadly steady' } }[v.dir.dir][v.dir.strength] || 'hold broadly steady';
    var rd = el('div', 'reading', null, node);
    var p1 = el('p', null, null, rd);
    el('strong', 'reading-key', 'Projection ', p1);
    if (v.p.naive) {
      rich(p1, 'No confident call: the model has not beaten a simple no-change forecast for ' + fc.spec.short + ' at this horizon, so it holds the current **' + v.fmt(fc.last.v) +
        '**. Historically it has moved anywhere from ' + v.fmt(v.p.lo80 - fc.last.v, { sign: true }) + ' to ' + v.fmt(v.p.hi80 - fc.last.v, { sign: true }) +
        ' over ' + S.horizon + ' months (80% of the time).');
    } else {
      rich(p1, fc.spec.label + ' is projected to ' + verb + ', from ' + v.fmt(fc.last.v) + ' now to **' + v.fmt(v.p.v) + '** by ' + v.when(v.p.d) +
        '. The 80% range runs from ' + v.fmt(v.p.lo80) + ' to ' + v.fmt(v.p.hi80) + (v.p.lo80 < fc.last.v && v.p.hi80 > fc.last.v ? ', so a move in either direction is plausible.' : ', so the direction is fairly clear even though the size is uncertain.'));
    }
    var p2 = el('p', 'interpretation', null, rd);
    el('strong', 'reading-key', 'What it would mean ', p2);
    p2.appendChild(document.createTextNode(ind.meaning[v.tone] || ind.meaning.neutral));

    var wp = el('div', 'why', null, node);
    el('h3', null, 'What\u2019s driving the forecast', wp);
    renderDrivers(wp, v);
    var ul = el('ul', null, null, wp);
    FX.why(ind).forEach(function (w) { rich(el('li', null, null, ul), w); });
    rich(el('li', 'model-note', null, ul), FX.modelNote(fc, S.horizon));
    el('div', 'ind-source', 'Projection of FRED series ' + ind.sid + (fc.spec.field !== ind.field ? ' (' + fc.spec.label.toLowerCase() + ')' : '') + ' \u00b7 refit on every load', node);
  }

  // -------------------------------------------------------------------------------------------
  // Tab 3: Relationships
  // -------------------------------------------------------------------------------------------

  function analysisRows() {
    var n = RANGES2.filter(function (r) { return r.id === S.range2; })[0].n;
    var lastI = F.rows.length - 1;
    return F.rows.filter(function (r) { return r.i > lastI - n && !(S.covid === 'exclude' && r.covid); });
  }
  function strength(r) {
    var a = Math.abs(r);
    return a < 0.2 ? 'little or no' : a < 0.4 ? 'a weak' : a < 0.6 ? 'a moderate' : a < 0.8 ? 'a strong' : 'a very strong';
  }

  function renderLinks() {
    var rows = analysisRows();
    var bar = el('div', 'toolbar', null, refs.main);
    var t1 = el('div', 'tool', null, bar);
    el('span', 'tool-label', 'Analysis window', t1);
    t1.appendChild(segmented(RANGES2, S.range2, function (id) { S.range2 = id; render(); }, 'Analysis window'));
    var t2 = el('div', 'tool', null, bar);
    el('span', 'tool-label', 'COVID months (Mar 2020 \u2013 Dec 2021)', t2);
    t2.appendChild(segmented([{ id: 'exclude', label: 'Exclude' }, { id: 'include', label: 'Include' }], S.covid, function (id) { S.covid = id; render(); }, 'COVID months'));
    if (rows.length) {
      el('span', 'tool-note', rows.length + ' months \u00b7 ' + F.monthLabel(rows[0].d) + ' \u2013 ' + F.monthLabel(rows[rows.length - 1].d), bar);
    }

    // Correlations for every pair.
    var k = VARS.length, R = [], N = [], pairs = [];
    for (var i = 0; i < k; i++) {
      R.push([]); N.push([]);
      for (var j = 0; j < k; j++) {
        var res = F.pearson(rows.map(function (r) { return r[VARS[i].id]; }), rows.map(function (r) { return r[VARS[j].id]; }));
        R[i].push(res.r); N[i].push(res.n);
        if (j < i && res.r !== null) { pairs.push({ i: i, j: j, r: res.r }); }
      }
    }
    pairs.sort(function (a, b) { return Math.abs(b.r) - Math.abs(a.r); });

    var strip = el('section', 'insight-strip', null, refs.main);
    el('span', 'insight-icon', '\u2726', strip);
    var sl = el('div', 'insight-body', null, strip);
    el('div', 'insight-title', 'Strongest relationships in this window', sl);
    var chips = el('div', 'pair-chips', null, sl);
    pairs.slice(0, 4).forEach(function (p) {
      var b = el('button', 'pair-chip', null, chips);
      b.type = 'button';
      el('span', 'pair-r ' + (p.r >= 0 ? 'is-pos' : 'is-neg'), (p.r >= 0 ? '+' : '\u2212') + Math.abs(p.r).toFixed(2), b);
      b.appendChild(document.createTextNode(' ' + VARS[p.i].short + ' & ' + VARS[p.j].short));
      b.addEventListener('click', function () { S.pair = [VARS[p.j].id, VARS[p.i].id]; render(); });
    });

    var g1 = el('div', 'grid g-matrix', null, refs.main);
    var mc = card('', 'Correlation matrix', 'Pearson r between indicators, month by month. Blue = move together, orange = move opposite. Click a cell to plot it.', g1);
    var sc = card('', 'Pair explorer', null, g1);
    buildPairControls(sc.tools);
    var scNote = el('p', 'card-sub pair-sub', null, sc.head.firstChild);
    var scText = el('div', 'chart-note', null, sc.node);

    var g2 = el('div', 'grid g-half', null, refs.main);
    var lc = card('', 'Who moves first?', 'Correlation when one indicator is shifted by up to 12 months', g2);
    var lcText = el('div', 'chart-note', null, lc.node);
    var cc = card('', 'Today vs. past cycles', 'Average in NBER recessions vs. expansions since 2000; \u25BC marks the latest reading', g2);
    var ccText = el('div', 'chart-note', null, cc.node);

    var gc = card('wide', 'Real wage growth: are paychecks beating inflation?', 'Annual wage growth vs. core PCE inflation; green = wages ahead, red = prices ahead', refs.main);
    var gcLegend = el('div', 'legend', null, gc.head);
    var gcText = el('div', 'chart-note', null, gc.node);

    var hc = card('wide', 'Conditions heat strip', 'Each indicator vs. its long-run norm (standard deviations), oriented so blue = better than normal, orange = worse', refs.main);
    var hcText = el('div', 'chart-note', null, hc.node);

    requestAnimationFrame(function () {
      var ai = VARS.findIndex(function (v) { return v.id === S.pair[0]; }), bi = VARS.findIndex(function (v) { return v.id === S.pair[1]; });
      C.matrix(mc.body, { width: mc.body.clientWidth, vars: VARS, r: R, n: N, sel: [ai, bi], onPick: function (i, j) { S.pair = [VARS[j].id, VARS[i].id]; render(); } });
      renderPair(sc.body, scNote, scText, rows);
      renderLag(lc.body, lcText, rows);
      renderCycle(cc.body, ccText);
      renderGap(gc.body, gcLegend, gcText);
      renderHeat(hc.body, hcText);
    });
  }

  function buildPairControls(host) {
    var mk = function (idx) {
      var sel = el('select', 'metric-select', null, host);
      sel.setAttribute('aria-label', idx ? 'Y axis indicator' : 'X axis indicator');
      VARS.forEach(function (v) {
        var o = el('option', null, (idx ? 'Y: ' : 'X: ') + v.label, sel);
        o.value = v.id;
        if (S.pair[idx] === v.id) { o.selected = true; }
      });
      sel.addEventListener('change', function () { S.pair[idx] = sel.value; render(); });
    };
    mk(0); mk(1);
    var pre = el('div', 'presets', null, host);
    PRESETS.forEach(function (p) {
      var b = el('button', 'preset' + (p.pair[0] === S.pair[0] && p.pair[1] === S.pair[1] ? ' is-active' : ''), p.label, pre);
      b.type = 'button';
      b.addEventListener('click', function () { S.pair = p.pair.slice(); render(); });
    });
  }

  function renderPair(host, sub, note, rows) {
    var a = VAR[S.pair[0]], b = VAR[S.pair[1]];
    var pts = rows.filter(function (r) { return F.isNum(r[a.id]) && F.isNum(r[b.id]); })
      .map(function (r) { return { x: r[a.id], y: r[b.id], d: r.d, rec: r.cycle === 'Recession', i: r.i }; });
    var fit = F.pearson(pts.map(function (p) { return p.x; }), pts.map(function (p) { return p.y; }));
    var lastI = F.rows.length - 1;
    var trail = pts.filter(function (p) { return p.i > lastI - 13; });
    sub.textContent = 'Each dot is a month, shaded light \u2192 dark from oldest to newest; hollow red dots are recession months. The line traces the last 12 months.';
    C.scatter(host, { width: host.clientWidth, height: 320, points: pts, trail: trail, fit: fit.r !== null ? fit : null,
      xLabel: a.label, yLabel: b.label, xFmt: fmtV(a.id), yFmt: fmtV(b.id) });
    note.textContent = '';
    if (fit.r === null) { return; }
    var p = el('p', null, null, note);
    rich(p, 'When ' + a.phrase + ' is higher, ' + b.phrase + ' tends to be ' + (fit.r >= 0 ? '**higher**' : '**lower**') +
      ': ' + strength(fit.r) + ' relationship (**r = ' + fit.r.toFixed(2) + '**, R\u00b2 = ' + (fit.r * fit.r).toFixed(2) + ', ' + fit.n + ' months).');
    if (trail.length > 1) {
      var t0 = trail[0], t1 = trail[trail.length - 1];
      rich(el('p', null, null, note), 'Over the last year it moved from ' + fmtV(a.id)(t0.x) + ' / ' + fmtV(b.id)(t0.y) + ' to **' + fmtV(a.id)(t1.x) + ' / ' + fmtV(b.id)(t1.y) + '** (' + C.monthLabel(t1.d) + ').');
    }
    el('p', 'caveat', 'Correlation describes co-movement, not cause and effect.', note);
  }

  function renderLag(host, note, rows) {
    var a = VAR[S.pair[0]], b = VAR[S.pair[1]];
    var inWin = {};
    rows.forEach(function (r) { inWin[r.i] = true; });
    var lags = [];
    for (var k = -12; k <= 12; k++) {
      var xs = [], ys = [];
      rows.forEach(function (r) {
        var o = F.rows[r.i + k];
        if (o && inWin[o.i]) { xs.push(r[a.id]); ys.push(o[b.id]); }
      });
      var res = F.pearson(xs, ys);
      lags.push({ k: k, r: res.r, n: res.n });
    }
    var best = lags.filter(function (l) { return l.r !== null; }).sort(function (x, y) { return Math.abs(y.r) - Math.abs(x.r); })[0];
    var same = lags.filter(function (l) { return l.k === 0; })[0];
    var noLeader = best && same.r !== null && (best.k === 0 || Math.abs(best.r - same.r) < 0.03);
    C.lagBars(host, { width: host.clientWidth, height: 220, lags: lags, best: best ? (noLeader ? 0 : best.k) : null, aLabel: a.short, bLabel: b.short });
    note.textContent = '';
    if (!best || same.r === null) { return; }
    var txt = noLeader
      ? a.short + ' and ' + b.short + ' move **in the same month**, with no clear leader (r = ' + same.r.toFixed(2) + ').'
      : (best.k > 0 ? a.short : b.short) + ' tends to lead ' + (best.k > 0 ? b.short : a.short) + ' by about **' + Math.abs(best.k) + ' months**: the link peaks at r = ' +
        best.r.toFixed(2) + ' vs ' + same.r.toFixed(2) + ' in the same month.';
    rich(el('p', null, null, note), txt);
  }

  function renderCycle(host, note) {
    var rowsC = VARS.map(function (v) {
      var exp = F.mean(F.rows.filter(function (r) { return r.cycle === 'Expansion'; }).map(function (r) { return r[v.id]; }));
      var rec = F.mean(F.rows.filter(function (r) { return r.cycle === 'Recession'; }).map(function (r) { return r[v.id]; }));
      return { label: v.label, exp: exp, rec: rec, now: F.L(v.id), fmt: fmtV(v.id) };
    });
    C.cycleBars(host, { width: host.clientWidth, rows: rowsC });
    var lg = el('div', 'legend cycle-legend', null, host);
    [['--series-1', 'Expansion average'], ['--cycle-rec', 'Recession average']].forEach(function (x) {
      var it = el('span', 'legend-item', null, lg);
      var sw = el('span', 'swatch', null, it);
      sw.style.background = C.css(x[0]); sw.style.borderColor = C.css(x[0]);
      el('span', null, x[1], it);
    });
    var it2 = el('span', 'legend-item', null, lg);
    el('span', null, '\u25BC Latest', it2);
    var expLike = rowsC.filter(function (r) { return r.now !== null && r.exp !== null && r.rec !== null && Math.abs(r.now - r.exp) <= Math.abs(r.now - r.rec); });
    var recLike = rowsC.filter(function (r) { return r.now !== null && r.exp !== null && r.rec !== null && Math.abs(r.now - r.exp) > Math.abs(r.now - r.rec); });
    note.textContent = '';
    rich(el('p', null, null, note), '**' + expLike.length + ' of ' + (expLike.length + recLike.length) + '** indicators sit closer to their expansion average than their recession average.' +
      (recLike.length ? ' Recession-like readings: ' + recLike.map(function (r) { return r.label; }).join(', ') + '.' : ''));
  }

  function renderGap(host, legend, note) {
    var n = RANGES2.filter(function (r) { return r.id === S.range2; })[0].n, lastI = F.rows.length - 1;
    var pts = F.rows.filter(function (r) { return r.i > lastI - n && F.isNum(r.aheYoy) && F.isNum(r.pceYoy); })
      .map(function (r) { return { d: r.d, a: r.aheYoy, b: r.pceYoy }; });
    var ca = C.css('--cat-labor'), cb = C.css('--cat-prices');
    legend.textContent = '';
    [[ca, 'Wage growth'], [cb, 'Core PCE inflation']].forEach(function (x) {
      var it = el('span', 'legend-item', null, legend);
      var sw = el('span', 'swatch-line', null, it);
      sw.style.borderColor = x[0];
      el('span', null, x[1], it);
    });
    C.gapChart(host, { width: host.clientWidth, height: 250, points: pts, recessions: F.recessions, colorA: ca, colorB: cb,
      posColor: C.css('--good'), negColor: C.css('--bad'), labelA: 'Wage growth', labelB: 'Core PCE inflation', gapLabel: 'Real wage growth',
      fmt: function (v) { return v.toFixed(1) + '%'; }, ariaLabel: 'Wage growth vs core inflation' });
    note.textContent = '';
    if (!pts.length) { return; }
    var last = pts[pts.length - 1], gap = last.a - last.b, run = 0;
    for (var i = pts.length - 1; i >= 0 && (pts[i].a - pts[i].b >= 0) === (gap >= 0); i--) { run += 1; }
    var neg = pts.filter(function (p) { return p.a < p.b; });
    rich(el('p', null, null, note), 'Wages are growing **' + F.fmt('pts', Math.abs(gap)) + (gap >= 0 ? ' faster' : ' slower') + '** than core prices (' + C.monthLabel(last.d) + '), ' +
      (gap >= 0 ? 'the ' + ordinal(run) + ' straight month' : 'for ' + run + ' month' + (run === 1 ? '' : 's') + ' running') + ' that paychecks have ' + (gap >= 0 ? 'beaten' : 'trailed') + ' inflation.' +
      (neg.length ? ' In this window prices outpaced wages in ' + neg.length + ' of ' + pts.length + ' months, mostly ' + peakSpan(neg) + '.' : ''));
  }
  function peakSpan(list) {
    var by = {};
    list.forEach(function (p) { by[p.d.getFullYear()] = (by[p.d.getFullYear()] || 0) + 1; });
    var ys = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; }).slice(0, 2).sort();
    return 'in ' + ys.join(' and ');
  }

  function renderHeat(host, note) {
    var n = RANGES2.filter(function (r) { return r.id === S.range2; })[0].n, lastI = F.rows.length - 1;
    var rows = F.rows.filter(function (r) { return r.i > lastI - n; });
    var norm = {};
    VARS.forEach(function (v) {
      var vals = F.rows.filter(function (r) { return !r.covid; }).map(function (r) { return r[v.id]; });
      norm[v.id] = { m: F.mean(vals), s: F.std(vals) };
    });
    var data = VARS.map(function (v) {
      var nm = norm[v.id], sign = v.better === 'down' ? -1 : 1;
      return {
        label: v.label, fmt: fmtV(v.id),
        cells: rows.map(function (r) { return F.isNum(r[v.id]) && nm.s ? { v: r[v.id], z: Math.max(-3, Math.min(3, sign * (r[v.id] - nm.m) / nm.s)) } : null; })
      };
    });
    C.heatStrip(host, { width: host.clientWidth, months: rows.map(function (r) { return r.d; }), rows: data, recessions: F.recessions });
    var latest = data.map(function (d) {
      for (var i = d.cells.length - 1; i >= 0; i--) { if (d.cells[i]) { return { label: d.label, z: d.cells[i].z }; } }
      return null;
    }).filter(Boolean);
    var better = latest.filter(function (x) { return x.z >= 0.5; }), worse = latest.filter(function (x) { return x.z <= -0.5; });
    note.textContent = '';
    rich(el('p', null, null, note), 'Latest readings: **' + better.length + ' better than normal**' + (better.length ? ' (' + better.map(function (x) { return x.label; }).join(', ') + ')' : '') +
      ', **' + worse.length + ' worse than normal**' + (worse.length ? ' (' + worse.map(function (x) { return x.label; }).join(', ') + ')' : '') +
      '. Norms exclude the COVID months; for inflation, debt service and unemployment lower counts as better.');
  }

  // -------------------------------------------------------------------------------------------
  // Boot
  // -------------------------------------------------------------------------------------------

  function fatal(msg) {
    root.textContent = '';
    root.classList.add('viz-root');
    var box = el('div', 'fatal', null, root);
    el('span', 'badge', 'Data App', box);
    el('h1', null, 'US Consumer Economy', box);
    el('p', 'error', msg, box);
  }

  function getDataSources() {
    var wb = tableau.extensions.workbook;
    if (wb && typeof wb.getAllDataSourcesAsync === 'function') { return wb.getAllDataSourcesAsync(); }
    var wc = tableau.extensions.worksheetContent;
    if (wc && wc.worksheet && typeof wc.worksheet.getDataSourcesAsync === 'function') { return wc.worksheet.getDataSourcesAsync(); }
    return Promise.resolve([]);
  }

  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { if (F.rows.length) { render(); } }, 180);
  });

  function boot() {
    if (!window.tableau || !tableau.extensions) { fatal('Extensions API not loaded.'); return; }
    root.classList.add('viz-root');
    tableau.extensions.initializeAsync().then(getDataSources).then(function (list) {
      var ds = (list || []).filter(function (d) { return d.name === F.DATASOURCE; })[0] || (list || [])[0];
      if (!ds) { fatal('No data source found in the workbook.'); return; }
      if (typeof ds.queryAsync !== 'function') { fatal('This Tableau version does not support datasource.queryAsync.'); return; }
      buildShell();
      return F.load(ds).then(function () {
        if (!F.rows.length) { fatal('The data source returned no rows.'); return; }
        render();
      });
    }).catch(function (err) { fatal('Live query unavailable: ' + ((err && (err.message || err.errorCode)) || String(err))); });
  }

  boot();
})();
