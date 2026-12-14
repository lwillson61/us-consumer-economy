// US Consumer Economy data app - forecasts. For each series and each horizon h (1..12 months) a direct
// regression predicts the change over the next h months from: the series' own 6-month momentum, its
// distance from the long-run average, and one or two leading signals from the other indicators.
// Fit live in the browser on the query result (COVID months excluded). Bands are the 10/25/75/90th
// percentiles of the model's historical misses at that horizon.
(function () {
  'use strict';

  var F = window.FRED, isNum = F.isNum;
  var FX = window.FREDX = {};
  FX.MAX_MONTHS = 12;

  // Signals use the latest reading at or up to 2 months before month i, because the series are
  // published on different lags (e.g. core PCE trails payrolls by a month).
  var at = function (f, i) {
    for (var k = 0; k <= 2; k++) { var v = F.at(f, i - k); if (isNum(v)) { return v; } }
    return null;
  };
  var diff = function (f, i, n) { var a = at(f, i), b = at(f, i - n); return isNum(a) && isNum(b) ? a - b : null; };
  var own = function (f, i, n) { var a = F.at(f, i), b = F.at(f, i - n); return isNum(a) && isNum(b) ? a - b : null; };

  // Which series each card projects, how it is labelled, and the leading signals it uses.
  FX.SPEC = {
    unemp: { field: 'unemp', label: 'The unemployment rate', short: 'unemployment',
      signals: [{ label: 'Hiring pace', f: function (i) { return at('payChg3', i); } }] },
    payrolls: { field: 'payChg3', label: 'The hiring pace (3-month average)', short: 'hiring', fmt: 'jobs', suffix: ' jobs / month',
      signals: [{ label: 'Unemployment trend (6 mo)', f: function (i) { return diff('unemp', i, 6); } }] },
    wages: { field: 'aheYoy', label: 'Annual wage growth', short: 'wage growth', fmt: 'pct', suffix: ' wage growth',
      signals: [{ label: 'Labor-market slack', f: function (i) { return at('unemp', i); } }, { label: 'Core inflation', f: function (i) { return at('pceYoy', i); } }] },
    retail: { field: 'retailYoy', label: 'Annual retail sales growth', short: 'retail sales growth', fmt: 'pct', suffix: ' sales growth',
      signals: [{ label: 'Sentiment trend (12 mo)', f: function (i) { return diff('umich', i, 12); } }, { label: 'Real wage growth', f: function (i) { return at('realWage', i); } }] },
    pce: { field: 'pceYoy', label: 'Core PCE inflation', short: 'core inflation',
      signals: [{ label: 'Recent price momentum', f: function (i) { var a = at('pce3m', i), b = at('pceYoy', i); return isNum(a) && isNum(b) ? a - b : null; } },
                { label: 'Wage growth', f: function (i) { return at('aheYoy', i); } }] },
    saving: { field: 'saving', label: 'The saving rate', short: 'the saving rate',
      signals: [{ label: 'Sentiment trend (12 mo)', f: function (i) { return diff('umich', i, 12); } }, { label: 'Real wage growth', f: function (i) { return at('realWage', i); } }] },
    dsr: { field: 'dsr', label: 'The debt service ratio', short: 'the debt service ratio', quarterly: true, signals: [] },
    umich: { field: 'umich', label: 'Consumer sentiment', short: 'sentiment', fmt: 'index',
      signals: [{ label: 'Inflation trend (6 mo)', f: function (i) { return diff('pceYoy', i, 6); } }, { label: 'Unemployment trend (12 mo)', f: function (i) { return diff('unemp', i, 12); } }] }
  };

  var cache = {};

  // Solve (A) x = b by Gaussian elimination with partial pivoting.
  function solve(A, b) {
    var n = b.length, M = A.map(function (row, i) { return row.concat([b[i]]); });
    for (var c = 0; c < n; c++) {
      var p = c;
      for (var r = c + 1; r < n; r++) { if (Math.abs(M[r][c]) > Math.abs(M[p][c])) { p = r; } }
      var tmp = M[c]; M[c] = M[p]; M[p] = tmp;
      if (Math.abs(M[c][c]) < 1e-12) { return null; }
      for (var r2 = c + 1; r2 < n; r2++) {
        var k = M[r2][c] / M[c][c];
        for (var c2 = c; c2 <= n; c2++) { M[r2][c2] -= k * M[c][c2]; }
      }
    }
    var x = new Array(n);
    for (var i = n - 1; i >= 0; i--) {
      var s = M[i][n];
      for (var j = i + 1; j < n; j++) { s -= M[i][j] * x[j]; }
      x[i] = s / M[i][i];
    }
    return x;
  }

  // Ridge-regularized least squares on standardized features; returns coefficients + scaling.
  function regress(X, y, lambda) {
    var p = X[0].length, n = X.length;
    var mu = [], sd = [];
    for (var j = 0; j < p; j++) {
      var col = X.map(function (r) { return r[j]; });
      mu.push(F.mean(col)); sd.push(F.std(col) || 1);
    }
    var Z = X.map(function (r) { return [1].concat(r.map(function (v, j) { return (v - mu[j]) / sd[j]; })); });
    var q = p + 1, A = [], bv = [];
    for (var a = 0; a < q; a++) {
      A.push([]);
      for (var c = 0; c < q; c++) {
        var s = 0;
        for (var k = 0; k < n; k++) { s += Z[k][a] * Z[k][c]; }
        A[a].push(s + (a === c && a > 0 ? lambda : 0));
      }
      var t = 0;
      for (var k2 = 0; k2 < n; k2++) { t += Z[k2][a] * y[k2]; }
      bv.push(t);
    }
    var beta = solve(A, bv);
    if (!beta) { return null; }
    return {
      beta: beta, mu: mu, sd: sd,
      predict: function (x) { var s = beta[0]; x.forEach(function (v, j) { s += beta[j + 1] * (v - mu[j]) / sd[j]; }); return s; },
      contrib: function (x) { return x.map(function (v, j) { return beta[j + 1] * (v - mu[j]) / sd[j]; }); }
    };
  }

  FX.forecast = function (ind) {
    if (cache[ind.id] !== undefined) { return cache[ind.id]; }
    var spec = FX.SPEC[ind.id];
    if (!spec) { cache[ind.id] = null; return null; }
    var f = spec.field, step = spec.quarterly ? 3 : 1, H = FX.MAX_MONTHS / step;
    var last = F.last(f);
    if (spec.quarterly) { while (last && F.rows[last.i].d.getMonth() % 3 !== 0) { last = { i: last.i - 1, d: F.rows[last.i - 1].d, v: F.at(f, last.i - 1) }; } }
    if (!last) { cache[ind.id] = null; return null; }

    var mean = F.mean(F.rows.filter(function (r) { return !r.covid; }).map(function (r) { return r[f]; }));
    var names = ['Momentum (last 6 months)', 'Pull to long-run average'].concat(spec.signals.map(function (s) { return s.label; }));
    var features = function (i) {
      var x = [own(f, i, 6), isNum(F.at(f, i)) ? F.at(f, i) - mean : null];
      spec.signals.forEach(function (s) { x.push(s.f(i)); });
      return x.every(isNum) ? x : null;
    };
    var covidNear = function (i, h) {
      for (var k = i - 12; k <= i + h; k++) { if (F.rows[k] && F.rows[k].covid) { return true; } }
      return false;
    };

    var xNow = features(last.i);
    if (!xNow) { cache[ind.id] = null; return null; }
    var models = [];
    for (var s = 1; s <= H; s++) {
      var h = s * step, X = [], Y = [];
      for (var i = 12; i + h < F.rows.length; i++) {
        if (spec.quarterly && F.rows[i].d.getMonth() % 3 !== 0) { continue; }
        if (covidNear(i, h)) { continue; }
        var x = features(i), y0 = F.at(f, i), y1 = F.at(f, i + h);
        if (x && isNum(y0) && isNum(y1)) { X.push(x); Y.push(y1 - y0); }
      }
      if (X.length < 30) { cache[ind.id] = null; return null; }
      var m = regress(X, Y, 2);
      if (!m) { cache[ind.id] = null; return null; }
      var resid = X.map(function (x2, k) { return Y[k] - m.predict(x2); });
      models.push({ h: h, m: m, Y: Y, resid: resid,
        fit: { h: h, n: X.length, modelErr: F.quantile(resid.map(Math.abs), 0.5), naiveErr: F.quantile(Y.map(Math.abs), 0.5) } });
    }
    // No skill over "no change" on average across horizons -> project no change, banded by typical past moves.
    var ratio = F.mean(models.map(function (o) { return o.fit.naiveErr ? o.fit.modelErr / o.fit.naiveErr : 1; }));
    var naive = ratio >= 0.97;
    var points = [], fits = [];
    models.forEach(function (o) {
      var spread = naive ? o.Y : o.resid, v = last.v + (naive ? 0 : o.m.predict(xNow));
      points.push({
        d: new Date(last.d.getFullYear(), last.d.getMonth() + o.h, 1), h: o.h, v: v, naive: naive,
        lo80: v + F.quantile(spread, 0.1), hi80: v + F.quantile(spread, 0.9),
        lo50: v + F.quantile(spread, 0.25), hi50: v + F.quantile(spread, 0.75),
        drift: naive ? 0 : o.m.beta[0], contrib: naive ? xNow.map(function () { return 0; }) : o.m.contrib(xNow)
      });
      o.fit.naive = naive;
      fits.push(o.fit);
    });
    var fH = fits[fits.length - 1];
    var res = {
      spec: spec, step: step, last: last, points: points, names: names, mean: mean, xNow: xNow,
      modelErr: fH.modelErr, naiveErr: fH.naiveErr, sample: fH.n,
      at: function (months) { return points.filter(function (p) { return p.h === months; })[0] || points[points.length - 1]; },
      fitAt: function (months) { return fits.filter(function (x) { return x.h === months; })[0] || fH; }
    };
    cache[ind.id] = res;
    return res;
  };

  // Direction of the projected move, relative to how much the series typically moves over the horizon.
  FX.direction = function (fc, months) {
    var p = fc.at(months), chg = p.v - fc.last.v;
    var typical = fc.fitAt(months).naiveErr || 0;
    var z = typical ? chg / typical : 0;
    return { chg: chg, z: z, dir: Math.abs(z) < 0.3 ? 'flat' : chg > 0 ? 'up' : 'down', strength: Math.abs(z) >= 0.9 ? 'sharp' : Math.abs(z) >= 0.3 ? 'moderate' : 'flat' };
  };

  // Signed contributions to the projected change at a horizon: typical drift + each driver.
  FX.drivers = function (fc, months) {
    var p = fc.at(months);
    var out = [{ label: 'Typical drift', v: p.drift }];
    p.contrib.forEach(function (c, j) { out.push({ label: fc.names[j], v: c }); });
    return out;
  };

  // What has historically followed months like this one: mean change in `target` over the next h
  // months across past months where `cond` held (COVID months excluded).
  F.conditional = function (cond, target, h) {
    var ch = [];
    F.rows.forEach(function (r, i) {
      var nx = F.rows[i + h];
      if (!nx || r.covid || nx.covid || !cond(r, i)) { return; }
      if (isNum(r[target]) && isNum(nx[target])) { ch.push(nx[target] - r[target]); }
    });
    return { mean: F.mean(ch), n: ch.length, up: ch.length ? ch.filter(function (x) { return x > 0; }).length / ch.length : null };
  };

  var B = function (s) { return '**' + s + '**'; };
  var P = function (v, o) { return F.fmt('pct', v, o); };
  var J = function (v, o) { return F.fmt('jobs', v, o); };
  var chg = function (f, n, i) { return own(f, i, n); };

  function precedent(conditionText, res, kind, targetText) {
    if (!res || res.n < 12 || !isNum(res.mean)) { return null; }
    var txt = kind === 'jobs' ? J(res.mean, { sign: true }) : kind === 'index' ? F.fmt('index', res.mean, { sign: true }) + ' points' : F.fmt('pts', res.mean, { sign: true });
    return 'Precedent: in ' + res.n + ' past months when ' + conditionText + ', ' + targetText + ' moved ' + B(txt) +
      ' on average over the next year (' + (res.mean >= 0 ? 'rising' : 'falling') + ' ' + Math.round((res.mean >= 0 ? res.up : 1 - res.up) * 100) + '% of the time).';
  }

  // Context bullets: today's reading of each driver plus a historical precedent.
  FX.why = function (ind) {
    var out = [], L = F.L;
    try {
      switch (ind.id) {
        case 'unemp': {
          var p3 = L('payChg3');
          out.push('Hiring is running at ' + B(J(p3, { sign: true }) + '/month') + ' (3-month average), ' + (p3 < F.ago('payChg3', 12) ? 'slower' : 'faster') + ' than a year ago.');
          out.push(p3 < 100
            ? precedent('hiring ran below +100K/month', F.conditional(function (r) { return r.payChg3 < 100; }, 'unemp', 12), 'pct', 'unemployment')
            : precedent('hiring ran above +100K/month', F.conditional(function (r) { return r.payChg3 >= 100; }, 'unemp', 12), 'pct', 'unemployment'));
          var s = F.sahm();
          if (s) { out.push('Sahm-rule gauge at ' + B(s.v.toFixed(2) + ' pts') + (s.v >= 0.5 ? ': already at recession-signal levels.' : ' (0.50 signals recession): no recession signal yet.')); }
          break;
        }
        case 'payrolls': {
          var du = chg('unemp', 6, F.last('unemp').i);
          out.push('Unemployment has moved ' + B(F.fmt('pts', du, { sign: true })) + ' over 6 months.');
          out.push(du > 0.1
            ? precedent('unemployment had risen over the prior 6 months', F.conditional(function (r, i) { var c = chg('unemp', 6, i); return c !== null && c > 0.1; }, 'payChg3', 12), 'jobs', 'the hiring pace')
            : precedent('unemployment was flat or falling over the prior 6 months', F.conditional(function (r, i) { var c = chg('unemp', 6, i); return c !== null && c <= 0.1; }, 'payChg3', 12), 'jobs', 'the hiring pace'));
          break;
        }
        case 'wages': {
          var du2 = chg('unemp', 12, F.last('unemp').i);
          out.push('Unemployment is ' + B(P(L('unemp'))) + ' (' + F.fmt('pts', du2, { sign: true }) + ' YoY): ' + (du2 > 0.1 ? 'a looser job market usually slows pay growth.' : du2 < -0.1 ? 'a tighter job market supports pay growth.' : 'labor-market slack is stable.'));
          out.push(precedent('core inflation had fallen over the prior year', F.conditional(function (r, i) { var c = chg('pceYoy', 12, i); return c !== null && c < 0; }, 'aheYoy', 12), 'pct', 'wage growth'));
          break;
        }
        case 'retail': {
          var ds = chg('umich', 12, F.last('umich').i);
          out.push('Sentiment is ' + B(F.fmt('index', ds, { sign: true }) + ' points') + ' YoY and real wage growth is ' + B(F.fmt('pts', L('realWage'), { sign: true })) + '.');
          out.push(ds < 0
            ? precedent('sentiment had fallen over the prior year', F.conditional(function (r, i) { var c = chg('umich', 12, i); return c !== null && c < 0; }, 'retailYoy', 12), 'pct', 'retail sales growth')
            : precedent('sentiment had risen over the prior year', F.conditional(function (r, i) { var c = chg('umich', 12, i); return c !== null && c >= 0; }, 'retailYoy', 12), 'pct', 'retail sales growth'));
          break;
        }
        case 'pce': {
          var m3 = L('pce3m'), y = L('pceYoy');
          out.push('The 3-month annualized pace is ' + B(P(m3)) + ' vs ' + P(y) + ' over 12 months, which ' + (m3 < y - 0.3 ? 'points lower.' : m3 > y + 0.3 ? 'points higher.' : 'points to little change.'));
          out.push(m3 < y - 0.3
            ? precedent('the 3-month pace ran 0.3+ pts below the 12-month rate', F.conditional(function (r) { return isNum(r.pce3m) && isNum(r.pceYoy) && r.pce3m < r.pceYoy - 0.3; }, 'pceYoy', 12), 'pct', 'core inflation')
            : m3 > y + 0.3
              ? precedent('the 3-month pace ran 0.3+ pts above the 12-month rate', F.conditional(function (r) { return isNum(r.pce3m) && isNum(r.pceYoy) && r.pce3m > r.pceYoy + 0.3; }, 'pceYoy', 12), 'pct', 'core inflation')
              : precedent('the 3-month pace was close to the 12-month rate', F.conditional(function (r) { return isNum(r.pce3m) && isNum(r.pceYoy) && Math.abs(r.pce3m - r.pceYoy) <= 0.3; }, 'pceYoy', 12), 'pct', 'core inflation'));
          break;
        }
        case 'saving': {
          var ds2 = chg('umich', 12, F.last('umich').i);
          out.push(ds2 < 0
            ? precedent('sentiment had fallen over the prior year', F.conditional(function (r, i) { var c = chg('umich', 12, i); return c !== null && c < 0; }, 'saving', 12), 'pct', 'the saving rate')
            : precedent('sentiment had risen over the prior year', F.conditional(function (r, i) { var c = chg('umich', 12, i); return c !== null && c >= 0; }, 'saving', 12), 'pct', 'the saving rate'));
          var pre = F.avgYears('saving', 2015, 2019);
          out.push('The rate is ' + B(F.fmt('pts', Math.abs(L('saving') - pre))) + ' ' + (L('saving') < pre ? 'below' : 'above') + ' its 2015\u20132019 average.');
          break;
        }
        case 'dsr': {
          out.push('Debt payments adjust slowly as loans reprice, so this series rarely turns quickly; the model leans on its own momentum and long-run average.');
          out.push(precedent('the ratio had risen over the prior year', F.conditional(function (r, i) { var c = chg('dsr', 12, i); return c !== null && c > 0; }, 'dsr', 12), 'pct', 'the ratio'));
          break;
        }
        case 'umich': {
          var pc2 = chg('pceYoy', 6, F.last('pceYoy').i);
          out.push('Core inflation moved ' + B(F.fmt('pts', pc2, { sign: true })) + ' over 6 months; price pressure is the biggest swing factor for sentiment.');
          out.push(pc2 < 0
            ? precedent('core inflation had fallen over the prior 6 months', F.conditional(function (r, i) { var c = chg('pceYoy', 6, i); return c !== null && c < 0; }, 'umich', 12), 'index', 'sentiment')
            : precedent('core inflation had risen over the prior 6 months', F.conditional(function (r, i) { var c = chg('pceYoy', 6, i); return c !== null && c >= 0; }, 'umich', 12), 'index', 'sentiment'));
          break;
        }
      }
    } catch (e) { /* a missing series just drops its bullets */ }
    return out.filter(Boolean);
  };

  function fmtErr(v, kind) { return '\u00b1' + (kind === 'jobs' ? J(v) : kind === 'index' ? F.fmt('index', v) + ' pts' : F.fmt('pts', v)); }
  FX.fmtErr = fmtErr;

  FX.modelNote = function (fc, months) {
    var kind = fc.spec.fmt || 'pct', fit = fc.fitAt(months);
    var skill = fit.naiveErr ? (1 - fit.modelErr / fit.naiveErr) * 100 : null;
    if (fit.naive) {
      return 'Model: the ' + months + '-month regression (' + fit.n + ' months since 2000) did not beat a simple no-change forecast (typical miss ' + fmtErr(fit.modelErr, kind) +
        ' vs ' + fmtErr(fit.naiveErr, kind) + '), so this card projects no change and the band shows how far the series has typically moved over ' + months + ' months.';
    }
    return 'Model: direct ' + months + '-month regression on momentum, distance from the long-run average' + (fc.spec.signals.length ? ' and ' + fc.spec.signals.map(function (s) { return s.label.toLowerCase(); }).join(' and ') : '') +
      ', fit on ' + fit.n + ' months since 2000 (COVID excluded). Typical in-sample miss ' + B(fmtErr(fit.modelErr, kind)) +
      (skill === null ? '.' : ', ' + (skill >= 0 ? Math.round(skill) + '% smaller than' : Math.round(-skill) + '% larger than') + ' assuming no change.');
  };
})();
