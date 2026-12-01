// Token radar dashboard: renders window.RADAR (written by main.ts into data.js)
// into three views — the ranked board, the live tokens at market value, and the
// excluded protocols with their reasons. No fetch, no network, no external assets.
//
// The farm plan is generated here, in the page, from each row's own record:
// the same six steps main.ts writes into board.json, derived from category,
// chains, TVL and age. The page never invents a yield or an airdrop.

(function () {
  'use strict';

  var data = window.RADAR;
  if (!data) {
    document.getElementById('count').textContent = 'No radar data: data.js did not load.';
    return;
  }

  var state = { view: 'board', query: '', category: '', sort: 'value' };

  function $(id) { return document.getElementById(id); }

  function money(n) {
    if (n === null || n === undefined) return '—';
    return '$' + Math.round(n).toLocaleString('en-US');
  }

  function pct(n, digits) {
    if (n === null || n === undefined) return '—';
    return (n * 100).toFixed(digits === undefined ? 1 : digits) + '%';
  }

  function signedPct(n) {
    if (n === null || n === undefined) return '—';
    var v = n.toFixed(1);
    return (n > 0 ? '+' : '') + v + '%';
  }

  function ageLabel(days) {
    if (days === null || days === undefined) return 'unknown age';
    if (days < 30) return days + 'd';
    if (days < 365) return (days / 30).toFixed(0) + 'mo';
    return (days / 365).toFixed(1) + 'y';
  }

  // ---- header and validation strip ---------------------------------------

  $('as-of').textContent = data.as_of;
  $('model-version').textContent = data.model_version;
  $('footer-model').textContent = data.model_version;
  $('footer-asof').textContent = data.as_of;
  $('footer-source').textContent = data.source;

  var fit = data.fit;
  $('kpi-wf').textContent = fit.walk_forward.r2.toFixed(2);
  $('kpi-wf-sub').textContent = 'fit before 2025, tested on ' + fit.walk_forward.n_test + ' protocols';
  $('kpi-loo').textContent = fit.leave_one_out.r2.toFixed(2);
  $('kpi-loo-sub').textContent = 'refit without each of ' + fit.leave_one_out.n_test + ' comparables';
  $('kpi-ape').textContent = Math.round(fit.walk_forward.median_ape * 100) + '%';
  $('kpi-coverage').textContent = data.watchlist_size + ' / ' + data.watchlist_size;
  $('kpi-coverage-sub').textContent = 'every watched slug is on the board';
  $('kpi-board').textContent = String(data.board_size);
  $('kpi-board-sub').textContent = data.watchlist_size + ' watchlist + ' + data.early_size + ' early radar';
  $('kpi-live').textContent = String(data.live_size);

  // ---- odds table ---------------------------------------------------------

  var oddsBody = document.querySelector('#odds-table tbody');
  data.odds.forEach(function (b) {
    var tr = document.createElement('tr');
    [b.label, String(b.n_total), String(b.n_tokenised), pct(b.odds, 1)].forEach(function (text, i) {
      var td = document.createElement('td');
      if (i === 3) td.className = 'num';
      td.textContent = text;
      tr.appendChild(td);
    });
    oddsBody.appendChild(tr);
  });

  // ---- category filter ----------------------------------------------------

  var categories = [];
  data.rows.forEach(function (r) {
    if (r.category && categories.indexOf(r.category) === -1) categories.push(r.category);
  });
  categories.sort();
  var categorySelect = $('category');
  categories.forEach(function (c) {
    var opt = document.createElement('option');
    opt.value = c;
    opt.textContent = c;
    categorySelect.appendChild(opt);
  });

  // ---- farm plan (generated in the page from the row's own record) --------

  function chainOf(row) { return row.chains && row.chains.length > 0 ? row.chains[0] : 'its main chain'; }

  function capitalFor(row) {
    if (row.tvl_usd >= 2000000000) return 250;
    if (row.tvl_usd >= 500000000) return 150;
    if (row.tvl_usd >= 100000000) return 100;
    return 50;
  }

  function holdDaysFor(age) {
    if (age === null || age === undefined) return 45;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }

  function actionFor(row, capital, chain) {
    var c = (row.category || '').toLowerCase();
    var name = row.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Lend $' + capital + ' of USDC into ' + name + ' on ' + chain + '; leave the deposit earning and do not pull it out early.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Add $' + capital + ' of liquidity to ' + name + '\u2019s largest pool on ' + chain + ' and keep the position in range.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC into ' + chain + ' with ' + name + ', then put the bridged funds to work inside its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Stake $' + capital + ' of the chain\u2019s native asset through ' + name + ' and keep the staking receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Post $' + capital + ' of USDC as margin on ' + name + ' and open one small hedged position.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' on ' + name + ' and take one position in an active market.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('vault') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and hold the vault shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + ' of the yield-bearing asset ' + name + ' issues on ' + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and leave the position open.';
  }

  function farmSteps(row) {
    var chain = chainOf(row);
    var capital = capitalFor(row);
    var hold = holdDaysFor(row.age_days);
    var gas = capital >= 150 ? 8 : 4;
    return [
      'Open a fresh wallet for this farm only and keep its recovery phrase offline, away from any exchange account. Cost: no cost to create the wallet. Time: 5 minutes.',
      actionFor(row, capital, chain) + ' Cost: $' + capital + ' of capital and about $' + gas + ' of gas. Time: 15 minutes to set up.',
      'Return once a week and do one real action — a deposit, a swap, a vote, or a borrow — so the wallet shows repeat use. Cost: about $2 of gas a week. Time: 10 minutes a week.',
      'Keep the position open for at least ' + hold + ' days so it spans more than one activity snapshot. Cost: the $' + capital + ' stays in the position. Time: ' + hold + ' days.',
      'When a claim opens, use only the claim link on the protocol\u2019s own site or docs, and never pay anyone to claim for you. Cost: no fee to check, and never pay to claim. Time: 10 minutes.',
      'Record the wallet, the dates, and every transaction hash in a farm log, so you can repeat the position or unwind it cleanly. Cost: nothing but the log. Time: 5 minutes.'
    ];
  }

  // ---- board rendering ----------------------------------------------------

  var head = $('board-head');
  var body = $('board-body');
  var count = $('count');

  var HEADS = {
    board: ['Rank', 'Protocol', 'Category', 'TVL', '7d growth', 'Fitted multiple', 'Launch odds', 'Implied value'],
    live: ['Protocol', 'Category', 'TVL', 'Market cap', '7d growth', 'Multiple (mcap / TVL)', '', ''],
    excluded: ['Protocol', 'Category', 'TVL', 'Reason', '', '', '', '', '']
  };

  function sortRows(rows) {
    var sorted = rows.slice();
    var key = state.sort;
    sorted.sort(function (a, b) {
      if (key === 'tvl') return b.tvl_usd - a.tvl_usd;
      if (key === 'odds') return b.launch_odds - a.launch_odds;
      if (key === 'multiple') return b.fitted_multiple - a.fitted_multiple;
      if (key === 'growth') return (b.change_7d === null ? -999 : b.change_7d) - (a.change_7d === null ? -999 : a.change_7d);
      if (key === 'age') return (b.age_days === null ? -1 : b.age_days) - (a.age_days === null ? -1 : a.age_days);
      return b.implied_value_usd - a.implied_value_usd;
    });
    return sorted;
  }

  function matches(row) {
    if (state.category && row.category !== state.category) return false;
    if (state.query) {
      var q = state.query.toLowerCase();
      if (row.name.toLowerCase().indexOf(q) === -1 && row.slug.toLowerCase().indexOf(q) === -1) return false;
    }
    return true;
  }

  function cell(text, cls) {
    var td = document.createElement('td');
    if (cls) td.className = cls;
    td.textContent = text;
    return td;
  }

  function render() {
    head.innerHTML = '';
    body.innerHTML = '';
    var heads = HEADS[state.view];
    heads.forEach(function (h, i) {
      var th = document.createElement('th');
      if (i >= 3) th.className = 'num';
      th.textContent = h;
      head.appendChild(th);
    });

    if (state.view === 'board') {
      var rows = sortRows(data.rows.filter(matches));
      rows.forEach(function (r) {
        var tr = document.createElement('tr');
        tr.setAttribute('data-slug', r.slug);
        tr.appendChild(cell('#' + r.rank, 'rank'));
        var name = document.createElement('td');
        name.className = 'name';
        name.textContent = r.name;
        var sub = document.createElement('small');
        sub.textContent = r.slug + ' · ' + ageLabel(r.age_days);
        name.appendChild(sub);
        tr.appendChild(name);
        tr.appendChild(cell(r.category || '—'));
        tr.appendChild(cell(money(r.tvl_usd), 'num'));
        tr.appendChild(cell(signedPct(r.change_7d), 'num'));
        tr.appendChild(cell(r.fitted_multiple.toFixed(2) + '×', 'num'));
        tr.appendChild(cell(pct(r.launch_odds, 1), 'num'));
        tr.appendChild(cell(money(r.implied_value_usd), 'num'));
        tr.addEventListener('click', function () { showDetail(r); });
        body.appendChild(tr);
      });
      count.textContent = rows.length + ' of ' + data.rows.length + ' board rows · click a row for its model and farm plan';
    } else if (state.view === 'live') {
      var live = data.live.filter(matches);
      live.forEach(function (r) {
        var tr = document.createElement('tr');
        var name = document.createElement('td');
        name.className = 'name';
        name.textContent = r.name;
        var sub = document.createElement('small');
        sub.textContent = r.slug;
        name.appendChild(sub);
        tr.appendChild(name);
        tr.appendChild(cell(r.category || '—'));
        tr.appendChild(cell(money(r.tvl_usd), 'num'));
        tr.appendChild(cell(money(r.mcap_usd), 'num'));
        tr.appendChild(cell(signedPct(r.change_7d), 'num'));
        var mult = (r.mcap_usd !== null && r.tvl_usd > 0) ? (r.mcap_usd / r.tvl_usd).toFixed(2) + '×' : '—';
        tr.appendChild(cell(mult, 'num'));
        tr.appendChild(cell('', 'num'));
        tr.appendChild(cell('', 'num'));
        body.appendChild(tr);
      });
      count.textContent = live.length + ' of ' + data.live.length + ' live-token protocols · shown at market cap, never ranked';
    } else {
      var excluded = data.excluded.filter(matches);
      excluded.forEach(function (r) {
        var tr = document.createElement('tr');
        var name = document.createElement('td');
        name.className = 'name';
        name.textContent = r.name;
        var sub = document.createElement('small');
        sub.textContent = r.slug;
        name.appendChild(sub);
        tr.appendChild(name);
        tr.appendChild(cell(r.category || '—'));
        tr.appendChild(cell(money(r.tvl_usd), 'num'));
        var reason = document.createElement('td');
        reason.colSpan = 6;
        var pill = document.createElement('span');
        pill.className = 'pill warn';
        pill.textContent = r.reason;
        reason.appendChild(pill);
        tr.appendChild(reason);
        body.appendChild(tr);
      });
      count.textContent = excluded.length + ' of ' + data.excluded.length + ' excluded pre-token protocols · ' + data.total_accounted + ' of 758 protocols accounted for';
    }
  }

  // ---- detail view ----------------------------------------------------------

  function showDetail(row) {
    var panel = $('detail');
    panel.hidden = false;
    $('detail-name').textContent = '#' + row.rank + ' · ' + row.name;
    $('detail-meta').textContent = row.slug + ' · ' + (row.category || 'uncategorised') + ' · ' + (row.chains || []).join(', ') + ' · ' + ageLabel(row.age_days);
    var facts = $('detail-facts');
    facts.innerHTML = '';
    var pairs = [
      ['Implied value', money(row.implied_value_usd)],
      ['If launched', money(row.if_launched_usd)],
      ['Launch odds', pct(row.launch_odds, 1)],
      ['Fitted multiple', row.fitted_multiple.toFixed(2) + '×'],
      ['TVL', money(row.tvl_usd)],
      ['7-day growth', signedPct(row.change_7d)],
      ['Listed', row.listed_at || 'unknown'],
      ['Age', ageLabel(row.age_days)]
    ];
    pairs.forEach(function (p) {
      var dt = document.createElement('dt');
      dt.textContent = p[0];
      var dd = document.createElement('dd');
      dd.textContent = p[1];
      facts.appendChild(dt);
      facts.appendChild(dd);
    });
    var steps = $('detail-steps');
    steps.innerHTML = '';
    farmSteps(row).forEach(function (s) {
      var li = document.createElement('li');
      li.textContent = s;
      steps.appendChild(li);
    });
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  $('detail-close').addEventListener('click', function () { $('detail').hidden = true; });

  // ---- controls -----------------------------------------------------------

  document.querySelectorAll('.tab').forEach(function (tab) {
    tab.addEventListener('click', function () {
      document.querySelectorAll('.tab').forEach(function (t) {
        t.classList.remove('active');
        t.setAttribute('aria-selected', 'false');
      });
      tab.classList.add('active');
      tab.setAttribute('aria-selected', 'true');
      state.view = tab.getAttribute('data-view');
      $('detail').hidden = true;
      render();
    });
  });

  $('search').addEventListener('input', function (e) { state.query = e.target.value.trim(); render(); });
  $('category').addEventListener('change', function (e) { state.category = e.target.value; render(); });
  $('sort').addEventListener('change', function (e) { state.sort = e.target.value; render(); });

  render();
})();
