// US Consumer Economy data app - data layer: one live query, derived series, statistics and the
// generated narratives. Every number comes from datasource.queryAsync at view time; only the
// explanatory wording below is static.
(function () {
  'use strict';

  var F = window.FRED = window.FRED || {};
  F.DATASOURCE = 'US Consumer Economy (FRED) Extract';

  var FIELDS = {
    unemp: 'Unemployment Rate',
    payrolls: 'Nonfarm Payrolls',
    payChg: 'Payroll Change MoM',
    ahe: 'Avg Hourly Earnings',
    aheYoy: 'Avg Hourly Earnings YoY',
    retail: 'Retail Sales ex Food Services',
    retailYoy: 'Retail Sales YoY',
    pce: 'Core PCE Price Index',
    pceYoy: 'Core PCE Inflation YoY',
    saving: 'Personal Saving Rate',
    dsr: 'Household Debt Service Ratio',
    oecd: 'Consumer Confidence (OECD)',
    umich: 'Consumer Sentiment (UMich)'
  };
  var FRACTION_FIELDS = ['aheYoy', 'retailYoy', 'pceYoy'];   // stored as 0.03 -> shown as 3.0%
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  F.rows = [];
  F.recessions = [];
  F.stats = { queries: 0, ms: 0 };

  // -------------------------------------------------------------------------------------------
  // Small helpers
  // -------------------------------------------------------------------------------------------

  var isNum = F.isNum = function (v) { return typeof v === 'number' && isFinite(v); };
  function num(v) {
    if (v === null || v === undefined || v === '') { return null; }
    var n = Number(v);
    return isFinite(n) ? n : null;
  }
  F.mean = function (a) { a = a.filter(isNum); return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : null; };
  F.std = function (a) {
    a = a.filter(isNum);
    if (a.length < 2) { return null; }
    var m = F.mean(a);
    return Math.sqrt(a.reduce(function (s, x) { return s + (x - m) * (x - m); }, 0) / (a.length - 1));
  };
  F.quantile = function (a, q) {
    a = a.filter(isNum).sort(function (x, y) { return x - y; });
    if (!a.length) { return null; }
    var p = (a.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p);
    return a[lo] + (a[hi] - a[lo]) * (p - lo);
  };
  F.pearson = function (xs, ys) {
    var x = [], y = [];
    for (var i = 0; i < xs.length; i++) { if (isNum(xs[i]) && isNum(ys[i])) { x.push(xs[i]); y.push(ys[i]); } }
    var n = x.length;
    if (n < 8) { return { r: null, n: n }; }
    var mx = F.mean(x), my = F.mean(y), sxy = 0, sxx = 0, syy = 0;
    for (var j = 0; j < n; j++) { sxy += (x[j] - mx) * (y[j] - my); sxx += (x[j] - mx) * (x[j] - mx); syy += (y[j] - my) * (y[j] - my); }
    if (!sxx || !syy) { return { r: null, n: n }; }
    return { r: sxy / Math.sqrt(sxx * syy), n: n, slope: sxy / sxx, intercept: my - (sxy / sxx) * mx };
  };

  function parseDate(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ''));
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, 1) : null;
  }
  F.monthLabel = function (d) { return d ? MONTHS[d.getMonth()] + ' ' + d.getFullYear() : ''; };
  F.quarterLabel = function (d) { return d ? 'Q' + (Math.floor(d.getMonth() / 3) + 1) + ' ' + d.getFullYear() : ''; };

  // -------------------------------------------------------------------------------------------
  // Formatting. Percent-type series are held in percent units (4.2 = 4.2%), so their changes are
  // percentage points; level series change in relative %.
  // -------------------------------------------------------------------------------------------

  F.fmt = function (kind, v, opts) {
    opts = opts || {};
    if (!isNum(v)) { return '—'; }
    var a = Math.abs(v);
    var dp = opts.dp;
    var shown = { pct: 1, pts: 1, usd: 2, index: 1 }[kind];
    if (shown !== undefined && Number(a.toFixed(dp !== undefined ? dp : shown)) === 0) { v = 0; }
    var sign = opts.sign ? (v > 0 ? '+' : v < 0 ? '−' : '') : (v < 0 ? '−' : '');
    switch (kind) {
      case 'pct': return sign + a.toFixed(dp !== undefined ? dp : 1) + '%';
      case 'pts': return sign + a.toFixed(dp !== undefined ? dp : 1) + ' pts';
      case 'jobs': return sign + (a >= 1000 ? (a / 1000).toFixed(a >= 10000 ? 1 : 2) + 'M' : Math.round(a) + 'K');
      case 'usd': return sign + '$' + a.toFixed(dp !== undefined ? dp : 2);
      case 'usdM': return sign + '$' + (a >= 1e6 ? (a / 1e6).toFixed(2) + 'T' : a >= 1e3 ? (a / 1e3).toFixed(dp !== undefined ? dp : 1) + 'B' : a.toFixed(0) + 'M');
      case 'index': return sign + a.toFixed(dp !== undefined ? dp : 1);
      default: return sign + a.toFixed(1);
    }
  };
  // Change in the units that make sense for the series kind.
  F.change = function (kind, cur, prev) {
    if (!isNum(cur) || !isNum(prev)) { return null; }
    if (kind === 'pct' || kind === 'jobs') { return { raw: cur - prev, text: kind === 'pct' ? F.fmt('pts', cur - prev, { sign: true }) : F.fmt('jobs', cur - prev, { sign: true }) }; }
    if (!prev) { return null; }
    var r = (cur / prev - 1) * 100;
    return { raw: r, text: F.fmt('pct', r, { sign: true }) };
  };

  // -------------------------------------------------------------------------------------------
  // Live load: one query, one row per month.
  // -------------------------------------------------------------------------------------------

  F.load = function (ds) {
    var fields = [
      { fieldCaption: 'Month', function: 'TRUNC_MONTH', fieldAlias: 'month', sortDirection: 'ASC', sortPriority: 1 },
      { fieldCaption: 'Business Cycle', fieldAlias: 'cycle' }
    ];
    Object.keys(FIELDS).forEach(function (a) { fields.push({ fieldCaption: FIELDS[a], function: 'AVG', fieldAlias: a }); });
    var t0 = performance.now();
    return ds.queryAsync({ fields: fields, filters: [] }).then(function (res) {
      F.stats.queries += 1;
      F.stats.ms += performance.now() - t0;
      var data = res && Array.isArray(res.data) ? res.data : [];
      var map = {};
      data.forEach(function (r) {
        var d = parseDate(r.month);
        if (!d) { return; }
        var k = d.getFullYear() * 100 + d.getMonth();
        var row = map[k] || (map[k] = { d: d, k: k, cycle: null });
        if (r.cycle) { row.cycle = r.cycle; }
        Object.keys(FIELDS).forEach(function (a) {
          var v = num(r[a]);
          if (v !== null) { row[a] = FRACTION_FIELDS.indexOf(a) >= 0 ? v * 100 : v; }
        });
      });
      F.rows = Object.keys(map).map(Number).sort(function (a, b) { return a - b; }).map(function (k) { return map[k]; });
      derive();
    });
  };

  function derive() {
    var R = F.rows;
    R.forEach(function (r, i) {
      r.i = i;
      var w = [R[i - 2], R[i - 1], r].map(function (x) { return x && x.payChg; });
      r.payChg3 = w.every(isNum) ? F.mean(w) : null;
      var u = [R[i - 2], R[i - 1], r].map(function (x) { return x && x.unemp; });
      r.unemp3 = u.every(isNum) ? F.mean(u) : null;
      var p3 = R[i - 3];
      r.pce3m = p3 && isNum(r.pce) && isNum(p3.pce) ? (Math.pow(r.pce / p3.pce, 4) - 1) * 100 : null;
      r.realWage = isNum(r.aheYoy) && isNum(r.pceYoy) ? r.aheYoy - r.pceYoy : null;
      r.realRetail = isNum(r.retailYoy) && isNum(r.pceYoy) ? r.retailYoy - r.pceYoy : null;
      r.covid = r.d >= new Date(2020, 2, 1) && r.d <= new Date(2021, 11, 1);
    });
    F.recessions = [];
    var cur = null;
    R.forEach(function (r) {
      if (r.cycle === 'Recession') {
        if (!cur) { cur = { s: r.d, e: r.d, si: r.i, ei: r.i }; F.recessions.push(cur); }
        cur.e = r.d; cur.ei = r.i;
      } else { cur = null; }
    });
  }

  // -------------------------------------------------------------------------------------------
  // Series access
  // -------------------------------------------------------------------------------------------

  F.last = function (f) {
    for (var i = F.rows.length - 1; i >= 0; i--) { if (isNum(F.rows[i][f])) { return { i: i, d: F.rows[i].d, v: F.rows[i][f] }; } }
    return null;
  };
  F.first = function (f) {
    for (var i = 0; i < F.rows.length; i++) { if (isNum(F.rows[i][f])) { return { i: i, d: F.rows[i].d, v: F.rows[i][f] }; } }
    return null;
  };
  F.at = function (f, i) { var r = F.rows[i]; return r && isNum(r[f]) ? r[f] : null; };
  F.L = function (f) { var l = F.last(f); return l ? l.v : null; };
  F.ago = function (f, n) { var l = F.last(f); return l ? F.at(f, l.i - n) : null; };
  F.values = function (f, from, to) {
    var out = [];
    for (var i = Math.max(0, from || 0); i <= Math.min(F.rows.length - 1, to === undefined ? F.rows.length - 1 : to); i++) {
      if (isNum(F.rows[i][f])) { out.push(F.rows[i][f]); }
    }
    return out;
  };
  F.avgYears = function (f, y0, y1) {
    return F.mean(F.rows.filter(function (r) { return r.d.getFullYear() >= y0 && r.d.getFullYear() <= y1; }).map(function (r) { return r[f]; }));
  };
  F.points = function (f, fromIdx, toIdx) {
    var out = [];
    for (var i = Math.max(0, fromIdx); i <= Math.min(F.rows.length - 1, toIdx); i++) {
      if (isNum(F.rows[i][f])) { out.push({ i: i, d: F.rows[i].d, v: F.rows[i][f] }); }
    }
    return out;
  };

  // How far the latest value moved over n months, relative to the series' typical n-month move.
  F.trend = function (f, n) {
    var l = F.last(f), prev = F.ago(f, n);
    if (!l || !isNum(prev)) { return null; }
    var moves = [];
    for (var i = n; i < F.rows.length; i++) {
      var a = F.at(f, i), b = F.at(f, i - n);
      if (isNum(a) && isNum(b)) { moves.push(Math.abs(a - b)); }
    }
    var typical = F.quantile(moves, 0.5) || 0;
    var chg = l.v - prev, z = typical ? chg / typical : 0;
    return {
      chg: chg, z: z, from: prev, to: l.v,
      dir: Math.abs(z) < 0.6 ? 'flat' : chg > 0 ? 'up' : 'down',
      strength: Math.abs(z) >= 2 ? 'sharp' : Math.abs(z) >= 0.6 ? 'moderate' : 'flat'
    };
  };

  // good / bad / neutral for a move, given which direction is better.
  F.tone = function (better, dir, from, to, target) {
    if (dir === 'flat' || !better) { return 'neutral'; }
    if (better === 'target') { return Math.abs(to - target) < Math.abs(from - target) ? 'good' : 'bad'; }
    return (dir === 'up') === (better === 'up') ? 'good' : 'bad';
  };

  // Consecutive moves in the same direction ending at the latest value (step = months per obs).
  F.streak = function (f, step) {
    var l = F.last(f);
    if (!l) { return null; }
    var n = 0, dir = 0;
    for (var i = l.i; i - step >= 0; i -= step) {
      var a = F.at(f, i), b = F.at(f, i - step);
      if (!isNum(a) || !isNum(b) || a === b) { break; }
      var d = a > b ? 1 : -1;
      if (!dir) { dir = d; }
      if (d !== dir) { break; }
      n += 1;
    }
    return { n: n, dir: dir > 0 ? 'up' : 'down' };
  };

  // "highest since <date>" style context for the latest value.
  F.extreme = function (f) {
    var l = F.last(f);
    if (!l) { return null; }
    var hi = null, lo = null;
    for (var i = l.i - 1; i >= 0; i--) {
      var v = F.at(f, i);
      if (!isNum(v)) { continue; }
      if (hi === null && v >= l.v) { hi = i; }
      if (lo === null && v <= l.v) { lo = i; }
      if (hi !== null && lo !== null) { break; }
    }
    var first = F.first(f);
    var span = function (i) { return i === null ? l.i - first.i : l.i - i; };
    if (span(hi) >= 12) { return { kind: 'highest', since: hi === null ? null : F.rows[hi].d, months: span(hi) }; }
    if (span(lo) >= 12) { return { kind: 'lowest', since: lo === null ? null : F.rows[lo].d, months: span(lo) }; }
    return null;
  };

  F.percentile = function (f) {
    var l = F.last(f), all = F.values(f);
    if (!l || !all.length) { return null; }
    return all.filter(function (v) { return v < l.v; }).length / all.length;
  };

  // Sahm-rule gauge: 3-month average unemployment minus its low over the prior 12 months.
  F.sahm = function () {
    var l = F.last('unemp3');
    if (!l) { return null; }
    var prior = F.values('unemp3', l.i - 12, l.i - 1);
    if (prior.length < 12) { return null; }
    return { v: l.v - Math.min.apply(null, prior) };
  };

  // -------------------------------------------------------------------------------------------
  // Indicator definitions. `field` is the headline value, `chartField` what the card plots,
  // `trendField` what the narrative describes.
  // -------------------------------------------------------------------------------------------

  var P = function (v, o) { return F.fmt('pct', v, o); };
  var J = function (v, o) { return F.fmt('jobs', v, o); };
  var B = function (s) { return '**' + s + '**'; };
  function upDown(chg, eps, words) { return chg > eps ? words[0] : chg < -eps ? words[1] : words[2]; }

  F.CATEGORIES = {
    labor: 'Labor market',
    spending: 'Spending',
    prices: 'Prices',
    household: 'Household finances',
    sentiment: 'Sentiment'
  };

  F.INDICATORS = [
    {
      id: 'unemp', name: 'Unemployment Rate', cat: 'labor', sid: 'UNRATE', field: 'unemp', fmt: 'pct', better: 'down',
      chartLabel: 'Share of the labor force out of work, seasonally adjusted',
      trendLabel: 'The jobless rate',
      meaning: {
        good: 'A falling jobless rate supports household incomes and loan performance.',
        bad: 'A rising jobless rate is an early sign of labor-market stress and tends to lead higher delinquencies.',
        neutral: 'A stable jobless rate keeps household incomes on a steady footing.'
      },
      why: function () {
        var out = [];
        var p3 = F.L('payChg3'), p3y = F.ago('payChg3', 12);
        if (isNum(p3) && isNum(p3y)) {
          out.push(upDown(p3 - p3y, 25, ['Hiring has picked up', 'Hiring has slowed', 'Hiring has held steady']) +
            ': payrolls grew ' + B(J(p3, { sign: true }) + '/month') + ' over the last 3 months, vs ' + J(p3y, { sign: true }) + ' a year earlier.');
        }
        var s = F.sahm();
        if (s) {
          out.push('Sahm-rule gauge: the 3-month average jobless rate is ' + B(s.v.toFixed(2) + ' pts') + ' above its 12-month low' +
            (s.v >= 0.5 ? ', past the 0.50 threshold that has historically marked the start of recessions.' : '. A reading of 0.50 has historically marked the start of recessions.'));
        }
        var w = F.L('aheYoy'), wy = F.ago('aheYoy', 12);
        if (isNum(w) && isNum(wy)) {
          out.push('Wage growth is ' + B(P(w)) + ', ' + upDown(w - wy, 0.2, ['up', 'down', 'little changed']) + ' from ' + P(wy) + ' a year ago: ' +
            upDown(w - wy, 0.2, ['employers are still bidding for workers.', 'employers are competing less hard for workers.', 'demand for workers is stable.']));
        }
        return out;
      }
    },
    {
      id: 'payrolls', name: 'Nonfarm Payrolls', cat: 'labor', sid: 'PAYEMS', field: 'payChg', fmt: 'jobs', better: 'up',
      chartField: 'payChg', chartType: 'bars', overlay: 'payChg3', overlayLabel: '3-month average',
      chartLabel: 'Monthly change in jobs, with the 3-month average',
      trendField: 'payChg3', trendLabel: 'The 3-month average pace of hiring',
      headlineSuffix: ' jobs', subValue: function () { return 'Total employment ' + J(F.L('payrolls')); },
      stats: function () {
        var p3 = F.L('payChg3'), p3y = F.ago('payChg3', 12), p12 = F.mean(F.values('payChg', F.last('payChg').i - 11));
        var t = F.change('jobs', p3, p3y);
        return [
          { label: '3-mo avg', text: J(p3, { sign: true }) },
          { label: '12-mo avg', text: J(p12, { sign: true }) },
          { label: 'vs 1Y ago', text: t ? t.text : '—', tone: t ? (t.raw > 0 ? 'good' : t.raw < 0 ? 'bad' : 'neutral') : 'neutral', dir: t && t.raw > 0 ? 'up' : 'down' }
        ];
      },
      meaning: {
        good: 'Faster hiring adds to household income and spending power.',
        bad: 'Slower hiring means less income growth and usually comes before a rise in unemployment.',
        neutral: 'Hiring is running at a steady pace.'
      },
      why: function () {
        var out = [];
        var l = F.last('payChg');
        var last6 = F.values('payChg', l.i - 5, l.i);
        var weak = last6.filter(function (v) { return v < 100; }).length;
        out.push(B(weak + ' of the last ' + last6.length) + ' monthly reports came in below +100K jobs' +
          (weak >= 4 ? ', a soft patch by historical standards.' : weak <= 1 ? ', a solid run of hiring.' : '.'));
        var u = F.L('unemp'), uy = F.ago('unemp', 12);
        if (isNum(u) && isNum(uy)) {
          out.push('Unemployment is ' + B(P(u)) + ', ' + upDown(u - uy, 0.05, ['up ' + F.fmt('pts', u - uy), 'down ' + F.fmt('pts', uy - u), 'unchanged']) +
            ' over 12 months: ' + upDown(u - uy, 0.25, ['consistent with cooling labor demand.', 'consistent with a tightening job market.', 'the labor market is absorbing new workers at a steady rate.']));
        }
        var rr = F.L('realRetail');
        if (isNum(rr)) {
          out.push('Real retail spending is ' + upDown(rr, 0, ['growing', 'shrinking', 'flat']) + ' (' + B(P(rr, { sign: true }) + ' after inflation') + '), ' +
            (rr > 0 ? 'which supports hiring in retail and services.' : 'which tends to weigh on hiring in retail and services.'));
        }
        return out;
      }
    },
    {
      id: 'wages', name: 'Avg Hourly Earnings', cat: 'labor', sid: 'CES0500000003', field: 'ahe', fmt: 'usd', better: 'up',
      chartField: 'aheYoy', chartFmt: 'pct', chartLabel: 'Annual wage growth, total private sector',
      trendField: 'aheYoy', trendFmt: 'pct', trendLabel: 'Annual wage growth', headlineSuffix: ' / hour',
      meaning: {
        good: 'Faster wage growth boosts purchasing power, though it can keep services inflation sticky.',
        bad: 'Cooling wage growth eases inflation pressure but slows income gains.',
        neutral: 'Wage growth is steady, keeping income gains predictable.'
      },
      why: function () {
        var out = [];
        var rw = F.L('realWage'), p = F.L('pceYoy');
        if (isNum(rw)) {
          out.push('After core inflation of ' + B(P(p)) + ', real wage growth is ' + B(F.fmt('pts', rw, { sign: true })) + ': paychecks are ' +
            (rw > 0.25 ? 'gaining ground on prices.' : rw < -0.25 ? 'losing ground to prices.' : 'roughly keeping pace with prices.'));
        }
        var u = F.L('unemp'), uy = F.ago('unemp', 12);
        if (isNum(u) && isNum(uy)) {
          out.push('Unemployment is ' + B(P(u)) + ' (' + F.fmt('pts', u - uy, { sign: true }) + ' over 12 months). A ' +
            upDown(u - uy, 0.1, ['looser job market reduces', 'tighter job market adds', 'stable job market keeps steady']) + ' pressure on employers to raise pay.');
        }
        var p3 = F.L('payChg3');
        if (isNum(p3)) { out.push('Hiring is running at ' + B(J(p3, { sign: true }) + '/month') + ' (3-month average).'); }
        return out;
      }
    },
    {
      id: 'retail', name: 'Retail Sales ex Food Services', cat: 'spending', sid: 'RSXFS', field: 'retail', fmt: 'usdM', better: 'up',
      chartField: 'retailYoy', chartFmt: 'pct', chartLabel: 'Annual growth in monthly retail sales (nominal)', zero: true,
      trendField: 'retailYoy', trendFmt: 'pct', trendLabel: 'Annual sales growth', headlineSuffix: ' / month',
      meaning: {
        good: 'Stronger sales growth signals resilient consumer demand.',
        bad: 'Slowing sales growth suggests consumers are pulling back.',
        neutral: 'Consumer demand is holding at a steady pace.'
      },
      why: function () {
        var out = [];
        var rr = F.L('realRetail'), p = F.L('pceYoy');
        if (isNum(rr)) {
          out.push('Net of core inflation (' + P(p) + '), real growth is roughly ' + B(P(rr, { sign: true })) + ': ' +
            (rr >= 1 ? 'consumers are buying more, not just paying more.' : rr > 0 ? 'much of the gain reflects higher prices rather than more goods.' : 'volumes are shrinking once prices are stripped out.'));
        }
        var s = F.L('umich'), sy = F.ago('umich', 12), ry = F.L('retailYoy');
        if (isNum(s) && isNum(sy)) {
          var sc = (s / sy - 1) * 100;
          out.push((ry > 0 && sc < -3 ? 'Spending is outpacing sentiment: ' : 'Sentiment check: ') + 'UMich sentiment is ' + B(F.fmt('index', s)) + ' (' +
            P(sc, { sign: true }) + ' YoY)' + (ry > 0 && sc < -3 ? ', yet sales keep growing.' : '.'));
        }
        var sv = F.L('saving'), svy = F.ago('saving', 12);
        if (isNum(sv) && isNum(svy)) {
          out.push('The saving rate is ' + B(P(sv)) + ' (' + F.fmt('pts', sv - svy, { sign: true }) + ' YoY)' +
            (sv - svy < -0.2 ? ': households are saving less to keep spending.' : sv - svy > 0.2 ? ': households are rebuilding savings, which can restrain spending.' : '.'));
        }
        return out;
      }
    },
    {
      id: 'pce', name: 'Core PCE Inflation', cat: 'prices', sid: 'PCEPILFE', field: 'pceYoy', fmt: 'pct', better: 'target', target: 2,
      ref: { v: 2, label: 'Fed 2% target' }, chartLabel: 'Prices excluding food and energy, change from a year ago',
      trendLabel: 'Core inflation', subValue: function () { return 'Price index ' + F.fmt('index', F.L('pce')) + ' (2017 = 100)'; },
      meaning: {
        good: 'Inflation moving toward 2% gives the Fed room to ease and relieves household budgets.',
        bad: 'Inflation drifting away from 2% raises the odds that interest rates stay higher for longer.',
        neutral: 'Inflation is stuck at its current pace; the last stretch to 2% is proving slow.'
      },
      why: function () {
        var out = [];
        var v = F.L('pceYoy');
        out.push('Core PCE is ' + B(F.fmt('pts', Math.abs(v - 2))) + ' ' + upDown(v - 2, 0.1, ['above', 'below', 'within reach of']) + ' the Fed\u2019s 2% target.');
        var m3 = F.L('pce3m');
        if (isNum(m3)) {
          out.push('The 3-month annualized pace is ' + B(P(m3)) + ', ' +
            (m3 < v - 0.3 ? 'below the 12-month rate: recent months point to further cooling.' : m3 > v + 0.3 ? 'above the 12-month rate: price pressure has picked up recently.' : 'in line with the 12-month rate: inflation is holding steady.'));
        }
        var w = F.L('aheYoy');
        if (isNum(w)) {
          out.push('Wage growth of ' + B(P(w)) + ' ' + (w > 3.6 ? 'is above' : w < 3 ? 'is below' : 'is close to') +
            ' the 3\u20133.5% pace usually seen as consistent with 2% inflation.');
        }
        return out;
      }
    },
    {
      id: 'saving', name: 'Personal Saving Rate', cat: 'household', sid: 'PSAVERT', field: 'saving', fmt: 'pct', better: 'up',
      chartLabel: 'Share of disposable income households save', trendLabel: 'The saving rate',
      meaning: {
        good: 'A higher saving rate rebuilds household buffers against shocks.',
        bad: 'A falling saving rate leaves households less cushion, even if it supports spending today.',
        neutral: 'Household saving behavior is stable.'
      },
      why: function () {
        var out = [];
        var v = F.L('saving'), pre = F.avgYears('saving', 2015, 2019);
        if (isNum(pre)) {
          out.push('The rate is ' + B(F.fmt('pts', Math.abs(v - pre))) + ' ' + upDown(v - pre, 0.1, ['above', 'below', 'in line with']) +
            ' its 2015\u20132019 pre-pandemic average of ' + P(pre) + '.');
        }
        var rw = F.L('realWage');
        if (isNum(rw)) {
          out.push('Real wage growth is ' + B(F.fmt('pts', rw, { sign: true })) + ': ' +
            (rw > 0.25 ? 'real income gains give households room to save.' : rw < -0.25 ? 'squeezed real incomes make it harder to save.' : 'real incomes are roughly flat, leaving little extra room to save.'));
        }
        var r = F.L('retailYoy'), sc = v - F.ago('saving', 12);
        if (isNum(r) && isNum(sc)) {
          out.push('Retail sales are ' + B(P(r, { sign: true }) + ' YoY') + (sc < -0.2 ? ': lower saving is helping fund spending.' : sc > 0.2 ? ': households are spending more cautiously.' : '.'));
        }
        return out;
      }
    },
    {
      id: 'dsr', name: 'Household Debt Service Ratio', cat: 'household', sid: 'TDSP', field: 'dsr', fmt: 'pct', better: 'down', quarterly: true,
      chartLabel: 'Debt payments as a share of disposable income (quarterly)', trendLabel: 'The debt service ratio',
      lags: [{ n: 3, label: 'QoQ' }, { n: 12, label: '1Y' }, { n: 36, label: '3Y' }],
      meaning: {
        good: 'Lighter debt burdens free up cash flow and lower credit risk.',
        bad: 'Heavier debt payments squeeze budgets and raise credit risk.',
        neutral: 'Debt burdens are stable.'
      },
      why: function () {
        var out = [];
        var l = F.last('dsr'), all = F.points('dsr', 0, l.i);
        var peak = all.reduce(function (m, p) { return !m || p.v > m.v ? p : m; }, null);
        if (peak && peak.i !== l.i) {
          out.push('Payments take ' + B(P(l.v)) + ' of disposable income, well below the ' + F.quarterLabel(peak.d) + ' peak of ' + P(peak.v) + '.');
        }
        var c3 = F.change('pct', l.v, F.ago('dsr', 36));
        if (c3) { out.push('That is ' + B(c3.text) + ' over 3 years as ' + (c3.raw > 0 ? 'higher borrowing costs feed into payments.' : 'incomes have grown faster than debt payments.')); }
        var s = F.L('saving');
        if (isNum(s)) {
          out.push('Paired with a saving rate of ' + B(P(s)) + ', households have a ' + (s < 5 ? 'thin' : s < 8 ? 'moderate' : 'healthy') + ' cash cushion.');
        }
        return out;
      }
    },
    {
      id: 'umich', name: 'Consumer Sentiment (UMich)', cat: 'sentiment', sid: 'UMCSENT', field: 'umich', fmt: 'index', better: 'up',
      chartLabel: 'University of Michigan index (1966 Q1 = 100)', trendLabel: 'Sentiment',
      meaning: {
        good: 'Improving sentiment usually supports discretionary spending.',
        bad: 'Falling sentiment can lead consumers to delay big purchases.',
        neutral: 'Sentiment is stuck in place.'
      },
      why: function () {
        var out = [];
        var v = F.L('umich'), avg = F.mean(F.values('umich'));
        out.push('At ' + B(F.fmt('index', v)) + ', sentiment is ' + F.fmt('index', Math.abs(v - avg)) + ' points ' + (v < avg ? 'below' : 'above') +
          ' its average since ' + F.first('umich').d.getFullYear() + ' (' + F.fmt('index', avg) + ').');
        var p = F.L('pceYoy');
        if (isNum(p)) {
          out.push('Core inflation is ' + B(P(p)) + ': ' + (p > 2.5 ? 'even as inflation cools, high price levels keep weighing on how consumers feel.' : 'cooler inflation removes a key drag on mood.'));
        }
        var u = F.L('unemp'), uy = F.ago('unemp', 12), r = F.L('retailYoy');
        if (isNum(u) && isNum(uy)) {
          out.push('Unemployment is ' + B(P(u)) + ' (' + F.fmt('pts', u - uy, { sign: true }) + ' YoY)' +
            (isNum(r) && r > 0 && v < avg ? ', and retail sales are still up ' + P(r) + ': spending has held up despite gloomy sentiment.' : '.'));
        }
        return out;
      }
    },
    {
      id: 'oecd', name: 'Consumer Confidence (OECD)', cat: 'sentiment', sid: 'CSCICP03USM665S', field: 'oecd', fmt: 'index', better: 'up',
      ref: { v: 100, label: 'Long-run normal (100)' }, chartLabel: 'OECD amplitude-adjusted index (100 = long-run normal)', trendLabel: 'Confidence',
      discontinued: true,
      meaning: {
        good: 'Improving confidence usually supports spending and payment behavior.',
        bad: 'Falling confidence can lead consumers to delay big purchases.',
        neutral: 'Confidence was stable at its last reading.'
      },
      why: function () {
        var out = [];
        var l = F.last('oecd'), um = F.last('umich');
        out.push('FRED stopped updating this series after ' + B(F.monthLabel(l.d)) + '. UMich sentiment (' +
          B(F.fmt('index', um.v)) + ', ' + F.monthLabel(um.d) + ') is the current gauge.');
        out.push('At its last reading confidence was ' + B(F.fmt('index', l.v)) + ', ' + upDown(l.v - 100, 0.2, ['above', 'below', 'at']) + ' the long-run normal of 100.');
        var p = F.at('pceYoy', l.i), py = F.at('pceYoy', l.i - 12);
        if (isNum(p) && isNum(py)) {
          out.push('At the time, core inflation was ' + B(P(p)) + ', ' + upDown(p - py, 0.1, ['up', 'down', 'flat']) + ' from ' + P(py) +
            ' a year earlier' + (p < py ? ', the main driver of the rebound.' : '.'));
        }
        return out;
      }
    }
  ];

  // -------------------------------------------------------------------------------------------
  // Per-indicator summary used by the cards, the scoreboard and the headline.
  // -------------------------------------------------------------------------------------------

  F.summarize = function (ind) {
    var tf = ind.trendField || ind.chartField || ind.field;
    var tk = ind.trendFmt || (ind.chartField && ind.chartField !== ind.field ? ind.chartFmt : ind.fmt) || ind.fmt;
    var l = F.last(ind.field), lt = F.last(tf);
    if (!l || !lt) { return null; }
    var step = ind.quarterly ? 3 : 1;
    var t6 = F.trend(tf, 6), t12 = F.trend(tf, 12);
    var tone = t6 ? F.tone(ind.better, t6.dir, t6.from, t6.to, ind.target) : 'neutral';
    var lags = ind.lags || [{ n: 1, label: '1M' }, { n: 3, label: '3M' }, { n: 12, label: '1Y' }];
    var stats = ind.stats ? ind.stats() : lags.map(function (lg) {
      var prev = F.at(ind.field, l.i - lg.n), c = F.change(ind.fmt, l.v, prev);
      if (!c) { return { label: lg.label, text: '—', tone: 'neutral' }; }
      var dir = c.raw > 0 ? 'up' : c.raw < 0 ? 'down' : 'flat';
      if (Math.abs(c.raw) < 0.05) { dir = 'flat'; }
      return { label: lg.label, text: c.text, dir: dir, tone: F.tone(ind.better, dir, prev, l.v, ind.target) };
    });
    return {
      ind: ind, last: l, lastTrend: lt, trendField: tf, trendFmt: tk, t6: t6, t12: t12, tone: tone, dir: t6 ? t6.dir : 'flat', stats: stats,
      streak: F.streak(tf, step), extreme: F.extreme(tf), pct: F.percentile(ind.field), first: F.first(ind.field)
    };
  };

  var VERB = {
    up: { sharp: 'risen sharply', moderate: 'edged up' },
    down: { sharp: 'fallen sharply', moderate: 'edged down' },
    flat: { flat: 'held broadly steady' }
  };
  var ORD = ['', '', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];

  F.reading = function (s) {
    var ind = s.ind, parts = [];
    var dateLabel = ind.quarterly ? F.quarterLabel(s.last.d) : F.monthLabel(s.last.d);
    var head = F.fmt(ind.fmt, s.last.v, ind.fmt === 'jobs' ? { sign: true } : undefined);
    if (ind.id === 'payrolls') {
      parts.push('Employers added ' + B(head) + ' jobs in ' + dateLabel + '.');
    } else {
      parts.push(ind.name + ' is ' + B(head) + ' as of ' + dateLabel + '.');
    }
    var k = s.trendFmt, fmtT = function (v) { return F.fmt(k, v, k === 'jobs' ? { sign: true } : undefined); };
    if (s.t6) {
      var verb = (VERB[s.t6.dir] || VERB.flat)[s.t6.strength] || 'held broadly steady';
      parts.push(ind.trendLabel + ' has ' + verb + ' over the past 6 months (' + fmtT(s.t6.from) + ' \u2192 ' + fmtT(s.t6.to) + ').');
    }
    var step = ind.quarterly ? 'quarterly' : 'monthly';
    if (s.extreme && s.extreme.months >= 18) {
      parts.push('That is the ' + s.extreme.kind + ' reading ' + (s.extreme.since ? 'since ' + (ind.quarterly ? F.quarterLabel(s.extreme.since) : F.monthLabel(s.extreme.since)) : 'in the data') + '.');
    } else if (s.streak && s.streak.n >= 3 && !ind.overlay) {
      parts.push('This is the ' + (ORD[s.streak.n] || s.streak.n + 'th') + ' straight ' + step + (s.streak.dir === 'up' ? ' increase.' : ' decline.'));
    }
    return { text: parts.join(' '), meaning: ind.meaning[s.tone] || ind.meaning.neutral };
  };

  // One-sentence read across all indicators for the summary banner.
  F.headline = function () {
    var out = [];
    var u = F.L('unemp'), uy = F.ago('unemp', 12), p3 = F.L('payChg3'), p3y = F.ago('payChg3', 12);
    if (isNum(u) && isNum(uy)) {
      var slow = isNum(p3) && p3 < 75;
      var labor = u - uy >= 0.3 || (slow && isNum(p3y) && p3 < p3y) ? 'The labor market is cooling'
        : u - uy <= -0.3 ? 'The labor market is tightening'
        : slow ? 'The labor market is steady but hiring is slow' : 'The labor market is steady';
      out.push(labor + ' (unemployment ' + B(P(u)) + (isNum(p3) ? ', ' + B(J(p3, { sign: true })) + ' jobs/month' : '') + ')');
    }
    var p = F.L('pceYoy'), tp = F.trend('pceYoy', 6);
    if (isNum(p)) {
      out.push('core inflation is ' + B(P(p)) + (p > 2.3 ? ', still above the 2% target' : ', near the 2% target') +
        (tp && tp.dir === 'down' ? ' and easing' : tp && tp.dir === 'up' ? ' and firming' : ''));
    }
    var rr = F.L('realRetail');
    if (isNum(rr)) { out.push('real retail spending is ' + (rr > 0 ? 'growing about ' + B(P(rr)) : 'contracting ' + B(P(rr))) + ' a year'); }
    var s = F.L('umich'), avg = F.mean(F.values('umich'));
    if (isNum(s) && isNum(avg)) {
      out.push('sentiment sits ' + (s < avg * 0.85 ? 'well below' : s < avg * 0.97 ? 'below' : s > avg * 1.03 ? 'above' : 'near') + ' its long-run average');
    }
    if (!out.length) { return ''; }
    var last = out.pop();
    return out.length ? out.join(', ') + ', and ' + last + '.' : last + '.';
  };
})();
