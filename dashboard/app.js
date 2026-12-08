// Launch Radar page: board, detail and filtered views over window.RADAR.
// No network: every figure comes from data.js, written by main.ts from the
// same board. Views are chosen by URL parameter so each can be screenshotted:
//   ?view=board                  the full ranked board (default)
//   ?view=detail&slug=<slug>     one protocol: facts, value maths, farm plan
//   ?view=filter&category=<c>    the board narrowed by category (and &status=)

(function () {
  'use strict';
  var R = window.RADAR;
  if (!R || !R.rows) {
    document.getElementById('app').innerHTML = '<p>No radar data loaded.</p>';
    return;
  }
  var params = new URLSearchParams(window.location.search);
  var view = params.get('view') || 'board';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function usd(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  }
  function usdFull(n) {
    return '$' + Math.round(n).toLocaleString('en-US');
  }
  function pct(x) {
    if (x === null || x === undefined) return '—';
    var s = (x > 0 ? '+' : '') + x.toFixed(1) + '%';
    return s;
  }
  function pctClass(x) {
    if (x === null || x === undefined) return '';
    return x > 0 ? 'pos' : x < 0 ? 'neg' : '';
  }
  function ageText(days) {
    if (days === null || days === undefined) return '—';
    if (days < 365) return Math.round(days / 30.4) + ' mo';
    return (days / 365).toFixed(1) + ' yr';
  }

  // ---- masthead + footer -------------------------------------------------
  var wl = R.rows.filter(function (r) { return r.watchlist; }).length;
  var top = R.rows[0];
  document.getElementById('masthead-stats').innerHTML =
    '<div class="stat"><b>' + R.rows.length + '</b><span>ranked</span></div>' +
    '<div class="stat"><b>' + wl + '</b><span>watchlist</span></div>' +
    '<div class="stat"><b>' + usd(top ? top.implied_value_usd : 0) + '</b><span>top implied</span></div>';
  document.getElementById('as-of').textContent = R.meta.as_of;
  document.getElementById('method').textContent = 'How a value is priced: ' + R.meta.method;

  // ---- launched yardstick -------------------------------------------------
  document.getElementById('launched-body').innerHTML = R.launched.map(function (p) {
    return '<tr><td>' + esc(p.name) + '</td><td>' + esc(p.category || '—') + '</td>' +
      '<td class="num">' + usd(p.tvl_usd) + '</td>' +
      '<td class="num">' + usd(p.mcap_usd) + '</td>' +
      '<td class="num">' + p.ratio.toFixed(2) + '×</td></tr>';
  }).join('');

  // ---- category filter options --------------------------------------------
  var cats = [];
  R.rows.forEach(function (r) {
    if (r.category && cats.indexOf(r.category) === -1) cats.push(r.category);
  });
  cats.sort();
  var catSel = document.getElementById('category');
  cats.forEach(function (c) {
    var o = document.createElement('option');
    o.value = c; o.textContent = c;
    catSel.appendChild(o);
  });

  // ---- board ---------------------------------------------------------------
  var sortKey = 'value';
  function sortedRows(rows) {
    var out = rows.slice();
    var key = sortKey;
    out.sort(function (a, b) {
      if (key === 'tvl') return b.tvl_usd - a.tvl_usd;
      if (key === 'change') return (b.change_7d === null ? -1e9 : b.change_7d) - (a.change_7d === null ? -1e9 : a.change_7d);
      if (key === 'age') return (b.age_days === null ? -1 : b.age_days) - (a.age_days === null ? -1 : a.age_days);
      if (key === 'name') return a.name.localeCompare(b.name);
      if (key === 'rank') return a.rank - b.rank;
      return b.implied_value_usd - a.implied_value_usd;
    });
    return out;
  }
  function renderBoard() {
    var q = (document.getElementById('search').value || '').toLowerCase();
    var cat = catSel.value;
    var status = document.getElementById('status').value;
    var rows = R.rows.filter(function (r) {
      if (q && (r.name + ' ' + r.slug).toLowerCase().indexOf(q) === -1) return false;
      if (cat && r.category !== cat) return false;
      if (status === 'watchlist' && !r.watchlist) return false;
      if (status === 'early' && r.watchlist) return false;
      return true;
    });
    var body = document.getElementById('board-body');
    body.innerHTML = sortedRows(rows).map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '">' +
        '<td>' + r.rank + '</td>' +
        '<td><b>' + esc(r.name) + '</b><br><span class="muted">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td>' + esc(r.chains.slice(0, 2).map(esc).join(', ')) + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') + '</td>' +
        '<td class="num">' + usd(r.tvl_usd) + '</td>' +
        '<td class="num ' + pctClass(r.change_7d) + '">' + pct(r.change_7d) + '</td>' +
        '<td class="num"><b>' + usd(r.implied_value_usd) + '</b></td>' +
        '<td>' + (r.watchlist ? '<span class="badge">Watchlist</span>' : '<span class="badge early">Early</span>') + '</td>' +
        '</tr>';
    }).join('');
    document.getElementById('count').textContent =
      rows.length + ' of ' + R.rows.length + ' ranked protocols shown';
    body.querySelectorAll('tr').forEach(function (tr) {
      tr.addEventListener('click', function () {
        window.location.search = '?view=detail&slug=' + encodeURIComponent(tr.getAttribute('data-slug'));
      });
    });
  }
  ['search', 'category', 'status', 'sort'].forEach(function (id) {
    document.getElementById(id).addEventListener(id === 'search' ? 'input' : 'change', function (e) {
      if (id === 'sort') sortKey = e.target.value;
      renderBoard();
    });
  });
  document.querySelectorAll('#board th[data-sort]').forEach(function (th) {
    th.addEventListener('click', function () {
      var k = th.getAttribute('data-sort');
      sortKey = k === 'rank' || k === 'value' ? 'value' : k;
      document.getElementById('sort').value = sortKey;
      renderBoard();
    });
  });

  // ---- detail ---------------------------------------------------------------
  function renderDetail(slug) {
    var r = null;
    for (var i = 0; i < R.rows.length; i++) if (R.rows[i].slug === slug) { r = R.rows[i]; break; }
    var box = document.getElementById('detail');
    if (!r) {
      box.innerHTML = '<h2>Not on the board</h2><p class="muted">No ranked protocol has the slug ' + esc(slug) + '.</p>';
      return;
    }
    var peers = R.launched.filter(function (p) { return r.category && p.category === r.category; }).slice(0, 5);
    box.innerHTML =
      '<h2>' + esc(r.name) + '</h2>' +
      '<p class="muted">Rank #' + r.rank + ' · ' + esc(r.slug) + ' · ' + esc(r.category || 'Uncategorised') +
      ' · ' + esc(r.chains.join(', ')) + ' · ' + (r.watchlist ? 'on the watchlist' : 'below the watchlist floor') + '</p>' +
      '<div class="facts">' +
      '<div class="fact"><span>Implied value</span><b>' + usdFull(r.implied_value_usd) + '</b></div>' +
      '<div class="fact"><span>TVL</span><b>' + usdFull(r.tvl_usd) + '</b></div>' +
      '<div class="fact"><span>7-day change</span><b class="' + pctClass(r.change_7d) + '">' + pct(r.change_7d) + '</b></div>' +
      '<div class="fact"><span>Listed</span><b>' + esc(r.listed_at || '—') + '</b></div>' +
      '<div class="fact"><span>Time without a token</span><b>' + ageText(r.age_days) + '</b></div>' +
      '</div>' +
      '<div class="math"><b>How the value is priced.</b><br>' +
      'TVL ' + usdFull(r.tvl_usd) + ' × category benchmark ' + r.benchmark.toFixed(3) + '× (median market-cap/TVL of launched ' + esc(r.category || 'uncategorised') + ' protocols, shrunk toward the overall median ' + R.meta.overall_benchmark.toFixed(3) + '×)' +
      ' × growth ' + r.growth_mult.toFixed(3) + '× (7-day TVL change ' + pct(r.change_7d) + ')' +
      ' × tenure ' + r.age_mult.toFixed(3) + '× (' + ageText(r.age_days) + ' with no token)' +
      ' = <code>' + usdFull(r.implied_value_usd) + '</code></div>' +
      '<h2>How to farm it</h2>' +
      '<ol class="farm">' + r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
      (peers.length ? '<div class="compare"><h2>Launched peers in ' + esc(r.category) + '</h2>' +
      '<div class="table-wrap"><table><thead><tr><th>Protocol</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">Mcap / TVL</th></tr></thead><tbody>' +
      peers.map(function (p) {
        return '<tr><td>' + esc(p.name) + '</td><td class="num">' + usd(p.tvl_usd) + '</td><td class="num">' + usd(p.mcap_usd) + '</td><td class="num">' + p.ratio.toFixed(2) + '×</td></tr>';
      }).join('') + '</tbody></table></div></div>' : '');
  }

  // ---- view switch ------------------------------------------------------------
  if (view === 'detail') {
    document.getElementById('board-view').hidden = true;
    document.getElementById('detail-view').hidden = false;
    renderDetail(params.get('slug') || '');
  } else {
    if (view === 'filter') {
      var fc = params.get('category');
      var fs = params.get('status');
      if (fc) catSel.value = fc;
      if (fs) document.getElementById('status').value = fs;
      var bits = [];
      if (fc) bits.push('category ' + fc);
      if (fs === 'watchlist') bits.push('watchlist only');
      if (fs === 'early') bits.push('below the floor only');
      document.getElementById('filter-note').textContent =
        bits.length ? 'Filtered view: ' + bits.join(' · ') + '.' : 'Filtered view: use the controls to narrow the board.';
    }
    renderBoard();
  }
})();
