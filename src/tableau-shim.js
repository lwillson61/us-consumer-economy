// Standalone web copy only: stands in for the Tableau Extensions API and answers the FRED app's one query
// (one row per month) from snapshot.js.
(function () {
  'use strict';

  var rows = window.FRED_FIXTURE || [];
  function query(q) {
    return rows.map(function (r) {
      var out = {};
      q.fields.forEach(function (f) {
        var key = f.fieldAlias || f.fieldCaption;
        if (f.function === 'TRUNC_MONTH') { out[key] = r[f.fieldCaption] + 'T00:00:00'; } else { out[key] = r[f.fieldCaption] === '' ? null : r[f.fieldCaption]; }
      });
      return out;
    });
  }
  var ds = {
    name: 'US Consumer Economy (FRED) Extract',
    queryAsync: function (q) { return Promise.resolve({ data: query(q) }); }
  };
  window.tableau = {
    extensions: {
      initializeAsync: function () { return Promise.resolve(); },
      workbook: { getAllDataSourcesAsync: function () { return Promise.resolve([ds]); } }
    }
  };
})();
