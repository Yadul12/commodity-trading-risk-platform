(() => {
  'use strict';

  const COLORS = {
    amber: '#f59e0b',
    sky: '#38bdf8',
    emerald: '#10b981',
    rose: '#f43f5e',
    violet: '#a78bfa',
    slate: '#64748b',
  };

  Chart.defaults.color = '#94a3b8';
  Chart.defaults.borderColor = 'rgba(30, 41, 59, 0.7)';
  Chart.defaults.font.family = "'Inter', -apple-system, sans-serif";
  Chart.defaults.font.size = 11;

  const state = {
    data: {},
    charts: {},
    filters: { sector: 'ALL', commodity: 'ALL', counterparty: 'ALL', status: 'ALL' },
    shocks: { Oil: 0, 'Natural Gas': 0, Electricity: 0 },
    excSev: 'ALL',
    excRule: 'ALL',
    triageOverrides: {},
    activeSqlId: '01',
    sorts: {
      'table-positions': { key: 'parametric_var_95_1d', dir: 'desc' },
      'table-counterparties': { key: 'gross_exposure', dir: 'desc' },
      'table-invoices': { key: 'days_to_due', dir: 'asc' },
      'table-blotter': { key: 'trade_date', dir: 'desc' },
      'table-exceptions': { key: 'id', dir: 'asc' },
    },
  };

  const esc = (v) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const fmtUsd = (n, decimals = 0) => {
    const val = Number(n ?? 0);
    const sign = val < 0 ? '-' : '';
    return `${sign}$${Math.abs(val).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
  };
  const fmtSignedUsd = (n, decimals = 0) => {
    const val = Number(n ?? 0);
    const prefix = val > 0 ? '+' : '';
    return `${prefix}${fmtUsd(val, decimals)}`;
  };
  const fmtNum = (n, decimals = 0) =>
    Number(n ?? 0).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  const fmtPct = (n, decimals = 1) => `${Number(n ?? 0).toFixed(decimals)}%`;

  function makeChart(id, cfg) {
    const canvas = document.getElementById(id);
    if (!canvas) return;
    if (state.charts[id]) {
      state.charts[id].destroy();
    }
    const baseOpts = {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 180 },
      plugins: {
        legend: { labels: { color: '#cbd5e1', boxWidth: 11, padding: 12 } },
      },
    };
    state.charts[id] = new Chart(canvas, {
      ...cfg,
      options: mergeDeep(baseOpts, cfg.options || {}),
    });
  }

  function mergeDeep(target, source) {
    const out = { ...target };
    Object.keys(source).forEach((k) => {
      if (source[k] && typeof source[k] === 'object' && !Array.isArray(source[k])) {
        out[k] = mergeDeep(target[k] || {}, source[k]);
      } else {
        out[k] = source[k];
      }
    });
    return out;
  }

  function statusPill(st) {
    const map = {
      SETTLED: 'pill-ok',
      PAID: 'pill-ok',
      NORMAL: 'pill-ok',
      RESOLVED: 'pill-ok',
      DELIVERED: 'pill-info',
      CONFIRMED: 'pill-info',
      INVOICED: 'pill-warn',
      WARNING: 'pill-warn',
      MEDIUM: 'pill-warn',
      INVESTIGATING: 'pill-warn',
      EXECUTED: 'pill-muted',
      NEW: 'pill-info',
      CANCELLED: 'pill-muted',
      BREACHED: 'pill-crit',
      CRITICAL: 'pill-crit',
      HIGH: 'pill-warn',
      BUY: 'pill-ok',
      SELL: 'pill-info',
    };
    return `<span class="pill ${map[st] || 'pill-muted'}">${esc(st)}</span>`;
  }

  function applySort(tableId, rows) {
    const s = state.sorts[tableId];
    if (!s) return rows;
    return [...rows].sort((a, b) => {
      const va = a[s.key];
      const vb = b[s.key];
      if (typeof va === 'number' && typeof vb === 'number') {
        return s.dir === 'asc' ? va - vb : vb - va;
      }
      return s.dir === 'asc'
        ? String(va ?? '').localeCompare(String(vb ?? ''))
        : String(vb ?? '').localeCompare(String(va ?? ''));
    });
  }

  function updateSortHeaders(tableId) {
    const s = state.sorts[tableId];
    document.querySelectorAll(`#${tableId} thead th[data-sort]`).forEach((th) => {
      th.classList.remove('sorted-asc', 'sorted-desc');
      if (s && th.dataset.sort === s.key) {
        th.classList.add(s.dir === 'asc' ? 'sorted-asc' : 'sorted-desc');
      }
    });
  }

  function getGlobalFilteredTrades(includeCancelled = false) {
    const f = state.filters;
    return state.data.trade_blotter.trades.filter((t) => {
      if (!includeCancelled && t.status === 'CANCELLED') return false;
      if (f.sector !== 'ALL' && t.sector !== f.sector) return false;
      if (f.commodity !== 'ALL' && t.commodity_code !== f.commodity) return false;
      if (f.counterparty !== 'ALL' && t.counterparty_code !== f.counterparty) return false;
      if (f.status !== 'ALL' && t.status !== f.status) return false;
      return true;
    });
  }

  function hasGlobalFilter() {
    const f = state.filters;
    return f.sector !== 'ALL' || f.commodity !== 'ALL' || f.counterparty !== 'ALL' || f.status !== 'ALL';
  }

  function computeFilteredCounterparties(shocks = state.shocks) {
    const f = state.filters;
    const baseCps = state.data.risk_counterparty.counterparties;
    const mp = state.data.risk_counterparty.market_prices;
    const trades = getGlobalFilteredTrades(false);

    const posMtm = {};
    const netMtm = {};
    const openCounts = {};
    trades.forEach((t) => {
      if (t.status === 'SETTLED' || t.status === 'CANCELLED') return;
      const basePx = mp[t.commodity_code] ?? t.price;
      const shockMult = 1 + (shocks[t.sector] || 0) / 100;
      const effPx = basePx * shockMult;
      const mtm = t.buy_sell === 'BUY' ? t.quantity * (effPx - t.price) : t.quantity * (t.price - effPx);
      openCounts[t.counterparty_code] = (openCounts[t.counterparty_code] || 0) + 1;
      netMtm[t.counterparty_code] = (netMtm[t.counterparty_code] || 0) + mtm;
      if (mtm > 0) posMtm[t.counterparty_code] = (posMtm[t.counterparty_code] || 0) + mtm;
    });

    const filteredCps = baseCps
      .filter((cp) => f.counterparty === 'ALL' || cp.counterparty_code === f.counterparty)
      .map((cp) => {
        const useBaseAr = !hasGlobalFilter();
        const ar = useBaseAr ? cp.outstanding_receivables : cp.outstanding_receivables;
        const pMtm = Math.round((posMtm[cp.counterparty_code] || 0) * 100) / 100;
        const nMtm = Math.round((netMtm[cp.counterparty_code] || 0) * 100) / 100;
        const gross = Math.round((pMtm + ar) * 100) / 100;
        const util = cp.credit_limit > 0 ? Math.round((gross / cp.credit_limit) * 10000) / 100 : 0;
        const status = util >= 100 ? 'BREACHED' : util >= 80 ? 'WARNING' : 'NORMAL';
        return {
          ...cp,
          positive_mtm_exposure: pMtm,
          net_mtm_exposure: nMtm,
          outstanding_receivables: ar,
          gross_exposure: gross,
          credit_utilization_pct: util,
          remaining_headroom: Math.round((cp.credit_limit - gross) * 100) / 100,
          risk_status: status,
          open_trades_count: openCounts[cp.counterparty_code] || 0,
        };
      });

    filteredCps.sort((a, b) => b.gross_exposure - a.gross_exposure);
    filteredCps.forEach((cp, idx) => {
      cp.exposure_rank = idx + 1;
    });
    return filteredCps;
  }

  function renderKpis() {
    const baseKpis = state.data.overview_pnl.kpis;
    const filtered = getGlobalFilteredTrades(false);
    const activeTradeIds = new Set(filtered.map((t) => t.trade_id));

    let activeCount, notional, realized, unrealized, grossExp, settlePct, settledCount, excCount;
    if (!hasGlobalFilter()) {
      activeCount = baseKpis.active_trades_count;
      notional = baseKpis.total_traded_notional;
      realized = baseKpis.realized_pnl;
      unrealized = baseKpis.unrealized_pnl;
      grossExp = baseKpis.gross_credit_exposure;
      settlePct = baseKpis.settlement_completion_rate_pct;
      settledCount = baseKpis.settled_trade_count;
      excCount = baseKpis.active_exceptions_count;
    } else {
      activeCount = filtered.length;
      notional = filtered.reduce((s, t) => s + t.notional_value, 0);
      realized = filtered.reduce((s, t) => s + t.realized_pnl, 0);
      unrealized = filtered.reduce((s, t) => s + t.mtm_pnl, 0);
      settledCount = filtered.filter((t) => t.status === 'SETTLED').length;
      const cps = computeFilteredCounterparties({ Oil: 0, 'Natural Gas': 0, Electricity: 0 });
      grossExp = cps.reduce((s, c) => s + c.gross_exposure, 0);
      settlePct = baseKpis.settlement_completion_rate_pct;
      excCount = state.data.surveillance_sql.exceptions.filter((e) => {
        if (e.entity_type === 'TRADE' || e.entity_type === 'DELIVERY') return activeTradeIds.has(e.entity_id);
        return true;
      }).length;
    }

    const combined = realized + unrealized;
    document.getElementById('kpi-active-trades').textContent = fmtNum(activeCount);
    document.getElementById('kpi-active-sub').textContent = hasGlobalFilter()
      ? `Filtered from ${baseKpis.active_trades_count} active`
      : `${baseKpis.total_trades_count} total incl. 1 cancelled`;
    document.getElementById('kpi-notional').textContent = fmtUsd(notional);
    document.getElementById('kpi-realized').textContent = fmtUsd(realized);
    document.getElementById('kpi-realized-sub').textContent = `${settledCount} settled contracts`;
    document.getElementById('kpi-unrealized').textContent = fmtUsd(unrealized);
    document.getElementById('kpi-combined').textContent = fmtUsd(combined);
    document.getElementById('kpi-exposure').textContent = fmtUsd(grossExp);
    document.getElementById('kpi-settlement').textContent = fmtPct(settlePct, 1);
    document.getElementById('kpi-exceptions').textContent = fmtNum(excCount);
    document.getElementById('kpi-exceptions-sub').textContent = hasGlobalFilter()
      ? 'Matching active slice'
      : `${baseKpis.critical_exceptions_count} CRITICAL · Analyst triage`;
    document.getElementById('gf-summary').textContent = `Showing ${activeCount} / ${baseKpis.active_trades_count} active trades`;
  }

  // --- TAB A: P&L & MARKET CURVES ---
  function renderPnlTab() {
    const trades = getGlobalFilteredTrades(false);
    const baseCmds = state.data.overview_pnl.commodities;

    // Daily series from filtered trades
    const dailyMap = {};
    trades.forEach((t) => {
      if (!dailyMap[t.trade_date]) dailyMap[t.trade_date] = { notional: 0, count: 0 };
      dailyMap[t.trade_date].notional += t.notional_value;
      dailyMap[t.trade_date].count += 1;
    });
    const dates = Object.keys(dailyMap).sort();
    makeChart('chart-daily-notional', {
      type: 'bar',
      data: {
        labels: dates,
        datasets: [
          {
            label: 'Notional ($)',
            data: dates.map((d) => dailyMap[d].notional),
            backgroundColor: 'rgba(56, 189, 248, 0.72)',
            borderRadius: 3,
            yAxisID: 'y',
          },
          {
            label: 'Trade Count',
            type: 'line',
            data: dates.map((d) => dailyMap[d].count),
            borderColor: COLORS.amber,
            backgroundColor: COLORS.amber,
            tension: 0.25,
            pointRadius: 2.5,
            yAxisID: 'y1',
          },
        ],
      },
      options: {
        layout: { padding: { left: 10, right: 6 } },
        scales: {
          x: { ticks: { maxTicksLimit: 10 } },
          y: { ticks: { callback: (v) => `$${(v / 1e6).toFixed(1)}M` } },
          y1: { position: 'right', grid: { drawOnChartArea: false }, ticks: { stepSize: 1 } },
        },
      },
    });

    // Commodity P&L + Position Matrix filtered
    const f = state.filters;
    let cmdRows = baseCmds.filter((c) => {
      if (f.sector !== 'ALL' && c.sector !== f.sector) return false;
      if (f.commodity !== 'ALL' && c.code !== f.commodity) return false;
      return true;
    });
    if (f.counterparty !== 'ALL' || f.status !== 'ALL') {
      const byC = {};
      trades.forEach((t) => {
        if (!byC[t.commodity_code]) byC[t.commodity_code] = { buy: 0, sell: 0, open: 0, real: 0, unr: 0, bn: 0, sn: 0 };
        const x = byC[t.commodity_code];
        if (t.buy_sell === 'BUY') { x.buy += t.quantity; x.bn += t.notional_value; }
        else { x.sell += t.quantity; x.sn += t.notional_value; }
        if (t.status !== 'SETTLED') x.open += t.buy_sell === 'BUY' ? t.quantity : -t.quantity;
        x.real += t.realized_pnl;
        x.unr += t.mtm_pnl;
      });
      cmdRows = cmdRows.map((c) => {
        const x = byC[c.code] || { buy: 0, sell: 0, open: 0, real: 0, unr: 0, bn: 0, sn: 0 };
        const openNot = Math.abs(x.open) * c.benchmark_price;
        const var95 = Math.round(openNot * (c.volatility / Math.sqrt(252)) * 1.64485 * 100) / 100;
        return {
          ...c,
          buy_volume: x.buy,
          sell_volume: x.sell,
          open_volume: x.open,
          vwap_buy: x.buy > 0 ? x.bn / x.buy : 0,
          vwap_sell: x.sell > 0 ? x.sn / x.sell : 0,
          realized_pnl: x.real,
          unrealized_pnl: x.unr,
          notional_traded: x.bn + x.sn,
          parametric_var_95_1d: var95,
        };
      });
    }

    makeChart('chart-cmd-pnl', {
      type: 'bar',
      data: {
        labels: cmdRows.map((c) => c.code),
        datasets: [
          { label: 'Realized P&L ($)', data: cmdRows.map((c) => c.realized_pnl), backgroundColor: COLORS.emerald, borderRadius: 3 },
          { label: 'Unrealized MtM ($)', data: cmdRows.map((c) => c.unrealized_pnl), backgroundColor: COLORS.sky, borderRadius: 3 },
        ],
      },
      options: { scales: { y: { ticks: { callback: (v) => fmtUsd(v) } } } },
    });

    makeChart('chart-curves-vol', {
      type: 'bar',
      data: {
        labels: cmdRows.map((c) => c.code),
        datasets: [
          { label: 'Benchmark Price ($)', data: cmdRows.map((c) => c.benchmark_price), backgroundColor: 'rgba(245, 158, 11, 0.78)', borderRadius: 3, yAxisID: 'y' },
          { label: '30d Annualized Vol (%)', type: 'line', data: cmdRows.map((c) => c.volatility * 100), borderColor: COLORS.rose, backgroundColor: COLORS.rose, tension: 0.25, yAxisID: 'y1' },
        ],
      },
      options: {
        scales: {
          y: { ticks: { callback: (v) => `$${v}` } },
          y1: { position: 'right', grid: { drawOnChartArea: false }, ticks: { callback: (v) => `${v}%` } },
        },
      },
    });

    const secMap = {};
    cmdRows.forEach((c) => {
      secMap[c.sector] = (secMap[c.sector] || 0) + c.notional_traded;
    });
    makeChart('chart-sector-share', {
      type: 'doughnut',
      data: {
        labels: Object.keys(secMap),
        datasets: [{ data: Object.values(secMap), backgroundColor: [COLORS.amber, COLORS.sky, COLORS.violet], borderColor: '#0f172a', borderWidth: 2 }],
      },
      options: { cutout: '56%' },
    });

    updateSortHeaders('table-positions');
    const sorted = applySort('table-positions', cmdRows);
    document.querySelector('#table-positions tbody').innerHTML = sorted
      .map(
        (c) => `<tr>
          <td><strong>${esc(c.code)}</strong><div style="font-size:10.5px;color:var(--text-muted)">${esc(c.unit_of_measure)}</div></td>
          <td>${esc(c.sector)}</td>
          <td class="num">${fmtUsd(c.benchmark_price, 2)}</td>
          <td class="num">${fmtPct(c.volatility * 100, 0)}</td>
          <td class="num">${fmtNum(c.buy_volume)}</td>
          <td class="num">${fmtNum(c.sell_volume)}</td>
          <td class="num" style="color:${c.open_volume >= 0 ? '#6ee7b7' : '#fda4af'}">${fmtNum(c.open_volume)}</td>
          <td class="num">${fmtUsd(c.vwap_buy, 2)}</td>
          <td class="num">${fmtUsd(c.vwap_sell, 2)}</td>
          <td class="num" style="color:#6ee7b7">${fmtUsd(c.realized_pnl)}</td>
          <td class="num" style="color:${c.unrealized_pnl >= 0 ? '#7dd3fc' : '#fda4af'}">${fmtUsd(c.unrealized_pnl)}</td>
          <td class="num" style="color:#fcd34d">${fmtUsd(c.parametric_var_95_1d)}</td>
        </tr>`
      )
      .join('');
  }

  // --- TAB B: RISK & STRESS TESTING ---
  function computeStressedByCommodity(shocks) {
    const mp = state.data.risk_counterparty.market_prices;
    const trades = getGlobalFilteredTrades(false);
    const out = {};
    trades.forEach((t) => {
      if (t.status === 'SETTLED' || t.status === 'CANCELLED') return;
      const basePx = mp[t.commodity_code] ?? t.price;
      const effPx = basePx * (1 + (shocks[t.sector] || 0) / 100);
      const mtm = t.buy_sell === 'BUY' ? t.quantity * (effPx - t.price) : t.quantity * (t.price - effPx);
      out[t.commodity_code] = (out[t.commodity_code] || 0) + mtm;
    });
    return out;
  }

  function updateStressOutputs() {
    const { Oil, 'Natural Gas': Gas, Electricity } = state.shocks;
    const setVal = (id, v) => {
      const el = document.getElementById(id);
      el.textContent = `${v >= 0 ? '+' : ''}${v}%`;
      el.style.color = v > 0 ? '#6ee7b7' : v < 0 ? '#fda4af' : '#f1f5f9';
    };
    setVal('shock-oil-val', Oil);
    setVal('shock-gas-val', Gas);
    setVal('shock-power-val', Electricity);

    const baseByCmd = computeStressedByCommodity({ Oil: 0, 'Natural Gas': 0, Electricity: 0 });
    const stressByCmd = computeStressedByCommodity(state.shocks);
    const baseTotal = Object.values(baseByCmd).reduce((a, b) => a + b, 0);
    const stressTotal = Object.values(stressByCmd).reduce((a, b) => a + b, 0);
    const delta = stressTotal - baseTotal;

    const cps = computeFilteredCounterparties(state.shocks);
    const grossSum = cps.reduce((s, c) => s + c.gross_exposure, 0);

    document.getElementById('st-base-mtm').textContent = fmtUsd(baseTotal);
    document.getElementById('st-stressed-mtm').textContent = fmtUsd(stressTotal);
    const dEl = document.getElementById('st-delta-pnl');
    dEl.textContent = fmtSignedUsd(delta);
    dEl.style.color = delta > 0 ? '#6ee7b7' : delta < 0 ? '#fda4af' : '#f1f5f9';
    document.getElementById('st-gross-exp').textContent = fmtUsd(grossSum);

    const cmdLabels = state.data.overview_pnl.commodities
      .filter((c) => (state.filters.sector === 'ALL' || c.sector === state.filters.sector) && (state.filters.commodity === 'ALL' || c.code === state.filters.commodity))
      .map((c) => c.code);

    makeChart('chart-stress-cmd', {
      type: 'bar',
      data: {
        labels: cmdLabels,
        datasets: [
          { label: 'Baseline MtM ($)', data: cmdLabels.map((l) => Math.round(baseByCmd[l] || 0)), backgroundColor: 'rgba(148, 163, 184, 0.55)', borderRadius: 3 },
          { label: 'Stressed MtM ($)', data: cmdLabels.map((l) => Math.round(stressByCmd[l] || 0)), backgroundColor: COLORS.amber, borderRadius: 3 },
        ],
      },
      options: { scales: { y: { ticks: { callback: (v) => fmtUsd(v) } } } },
    });

    makeChart('chart-cp-stack', {
      type: 'bar',
      data: {
        labels: cps.map((c) => c.counterparty_code),
        datasets: [
          { label: 'Positive MtM Exp. ($)', data: cps.map((c) => c.positive_mtm_exposure), backgroundColor: COLORS.sky, stack: 'exp' },
          { label: 'Unpaid AR ($)', data: cps.map((c) => c.outstanding_receivables), backgroundColor: COLORS.amber, stack: 'exp' },
        ],
      },
      options: { scales: { y: { stacked: true, ticks: { callback: (v) => `$${(v / 1e6).toFixed(1)}M` } }, x: { stacked: true } } },
    });

    updateSortHeaders('table-counterparties');
    const sorted = applySort('table-counterparties', cps);
    document.querySelector('#table-counterparties tbody').innerHTML = sorted
      .map((cp) => {
        const barCol = cp.credit_utilization_pct >= 100 ? COLORS.rose : cp.credit_utilization_pct >= 80 ? COLORS.amber : COLORS.emerald;
        return `<tr>
          <td><strong>#${cp.exposure_rank}</strong></td>
          <td><strong>${esc(cp.counterparty_code)}</strong><div style="font-size:10.5px;color:var(--text-muted)">${esc(cp.counterparty_name)}</div></td>
          <td><span class="pill pill-muted">${esc(cp.credit_rating)}</span></td>
          <td>${esc(cp.country)}</td>
          <td class="num">${fmtUsd(cp.credit_limit)}</td>
          <td class="num" style="color:#7dd3fc">${fmtUsd(cp.positive_mtm_exposure)}</td>
          <td class="num" style="color:#fcd34d">${fmtUsd(cp.outstanding_receivables)}</td>
          <td class="num"><strong>${fmtUsd(cp.gross_exposure)}</strong></td>
          <td class="num"><span class="util-cell"><span class="util-bar"><span class="util-fill" style="width:${Math.min(100, cp.credit_utilization_pct)}%;background:${barCol}"></span></span>${fmtPct(cp.credit_utilization_pct, 1)}</span></td>
          <td class="num" style="color:${cp.remaining_headroom >= 0 ? '#6ee7b7' : '#fda4af'}">${fmtUsd(cp.remaining_headroom)}</td>
          <td>${statusPill(cp.risk_status)}</td>
        </tr>`;
      })
      .join('');
  }

  function initStressPresets() {
    const row = document.getElementById('stress-presets');
    row.innerHTML = state.data.risk_counterparty.stress_presets
      .map((p) => `<button type="button" class="pill-btn" data-preset="${esc(p.id)}">${esc(p.label)}</button>`)
      .join('');
    row.querySelectorAll('.pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = state.data.risk_counterparty.stress_presets.find((p) => p.id === btn.dataset.preset);
        if (!preset) return;
        state.shocks = { ...preset.shocks };
        document.getElementById('shock-oil').value = state.shocks.Oil;
        document.getElementById('shock-gas').value = state.shocks['Natural Gas'];
        document.getElementById('shock-power').value = state.shocks.Electricity;
        row.querySelectorAll('.pill-btn').forEach((b) => b.classList.toggle('active', b === btn));
        updateStressOutputs();
      });
    });
  }

  // --- TAB C: LIFECYCLE & SETTLEMENT ---
  function renderReconTab() {
    const ls = state.data.lifecycle_settlement;
    const rec = ls.reconciliation;

    document.getElementById('recon-funnel').innerHTML = `
      <div class="funnel-step"><div class="funnel-stage">1. Executed Book</div><div class="funnel-val">${fmtUsd(rec.total_traded_notional)}</div><div class="funnel-sub">${rec.active_trades_count} active trades</div></div>
      <div class="funnel-step"><div class="funnel-stage">2. Physical Delivered</div><div class="funnel-val">${fmtNum(rec.total_delivered_quantity)} units</div><div class="funnel-sub">Net meter variance: ${fmtNum(rec.total_delivery_variance, 2)} units</div></div>
      <div class="funnel-step"><div class="funnel-stage">3. Commercial Invoiced</div><div class="funnel-val">${fmtUsd(rec.total_invoiced_amount)}</div><div class="funnel-sub">AR ${fmtUsd(rec.total_invoiced_receivables)} &middot; AP ${fmtUsd(rec.total_invoiced_payables)}</div></div>
      <div class="funnel-step"><div class="funnel-stage">4. Settled Cash</div><div class="funnel-val accent-emerald">${fmtUsd(rec.total_settled_cash)}</div><div class="funnel-sub">${fmtPct(rec.settlement_completion_rate_pct, 2)} completion rate</div></div>`;

    const stDist = rec.status_distribution;
    makeChart('chart-status-donut', {
      type: 'doughnut',
      data: {
        labels: Object.keys(stDist),
        datasets: [{ data: Object.values(stDist), backgroundColor: [COLORS.sky, COLORS.amber, COLORS.emerald, COLORS.violet, '#6366f1', COLORS.slate], borderColor: '#0f172a', borderWidth: 2 }],
      },
      options: { cutout: '55%' },
    });

    document.getElementById('chip-unpaid-total').textContent = `${ls.aging.unpaid_count} Unpaid · ${fmtUsd(ls.aging.total_outstanding_amount)}`;
    makeChart('chart-due-windows', {
      type: 'bar',
      data: {
        labels: ls.due_window_distribution.map((w) => `${w.window} (${w.count})`),
        datasets: [{ label: 'Outstanding ($)', data: ls.due_window_distribution.map((w) => w.amount), backgroundColor: [COLORS.rose, COLORS.amber, COLORS.sky, COLORS.emerald], borderRadius: 4 }],
      },
      options: { scales: { y: { ticks: { callback: (v) => `$${(v / 1e6).toFixed(1)}M` } } } },
    });

    makeChart('chart-meter-var', {
      type: 'bar',
      data: {
        labels: ls.delivery_summary_by_commodity.map((d) => d.commodity_code),
        datasets: [{
          label: 'Net Meter Variance (units)',
          data: ls.delivery_summary_by_commodity.map((d) => d.net_variance_quantity),
          backgroundColor: ls.delivery_summary_by_commodity.map((d) => (d.net_variance_quantity >= 0 ? COLORS.emerald : COLORS.rose)),
          borderRadius: 3,
        }],
      },
    });

    const b = ls.aging.buckets;
    document.getElementById('aging-buckets-grid').innerHTML = `
      <div class="aging-box"><div class="aging-label">0–30 Days (Current / Near Due)</div><div class="aging-val accent-emerald">${fmtUsd(b.current_0_30)}</div></div>
      <div class="aging-box"><div class="aging-label">31–60 Days Past Due</div><div class="aging-val accent-amber">${fmtUsd(b.past_due_31_60)}</div></div>
      <div class="aging-box"><div class="aging-label">61–90 Days Past Due</div><div class="aging-val">${fmtUsd(b.past_due_61_90)}</div></div>
      <div class="aging-box"><div class="aging-label">90+ Days Past Due</div><div class="aging-val accent-rose">${fmtUsd(b.past_due_90_plus)}</div></div>`;

    const invRows = ls.aging.invoices.filter(
      (inv) => state.filters.counterparty === 'ALL' || inv.counterparty_code === state.filters.counterparty
    );
    updateSortHeaders('table-invoices');
    const sortedInv = applySort('table-invoices', invRows);
    document.querySelector('#table-invoices tbody').innerHTML = sortedInv
      .map(
        (i) => `<tr>
          <td><code>${esc(i.invoice_number)}</code></td>
          <td><strong>${esc(i.counterparty_code)}</strong></td>
          <td>${statusPill(i.invoice_type === 'RECEIVABLE' ? 'BUY' : 'SELL').replace('BUY', 'AR').replace('SELL', 'AP')}</td>
          <td style="font-family:var(--font-mono)">${esc(i.due_date)}</td>
          <td class="num" style="color:${i.days_to_due < 0 ? '#fda4af' : '#cbd5e1'}">${i.days_to_due}d</td>
          <td><span class="pill ${i.due_window === 'Overdue' ? 'pill-crit' : 'pill-info'}">${esc(i.due_window)}</span></td>
          <td>${esc(i.bucket)}</td>
          <td class="num"><strong>${fmtUsd(i.outstanding_amount, 2)}</strong></td>
        </tr>`
      )
      .join('');
  }

  // --- TAB D: TRADE BLOTTER ---
  function getBlotterRows() {
    const q = (document.getElementById('bl-search').value || '').trim().toLowerCase();
    const side = document.getElementById('bl-side').value;
    const typ = document.getElementById('bl-type').value;
    return getGlobalFilteredTrades(true).filter((t) => {
      if (side !== 'ALL' && t.buy_sell !== side) return false;
      if (typ !== 'ALL' && t.trade_type !== typ) return false;
      if (q && !`${t.trade_id} ${t.counterparty_code} ${t.counterparty_name} ${t.commodity_code} ${t.trader_id} ${t.delivery_location}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  function renderBlotterTab() {
    updateSortHeaders('table-blotter');
    const rows = applySort('table-blotter', getBlotterRows());
    document.getElementById('bl-count').textContent = `${rows.length} tickets`;
    document.querySelector('#table-blotter tbody').innerHTML = rows
      .map(
        (t) => `<tr class="clickable-row" data-tid="${esc(t.trade_id)}">
          <td><code>${esc(t.trade_id)}</code></td>
          <td style="font-family:var(--font-mono)">${esc(t.trade_date)}</td>
          <td><strong>${esc(t.counterparty_code)}</strong></td>
          <td>${esc(t.commodity_code)}</td>
          <td>${statusPill(t.buy_sell)}</td>
          <td><span class="pill pill-muted">${esc(t.trade_type)}</span></td>
          <td class="num">${fmtNum(t.quantity)}</td>
          <td class="num">${fmtUsd(t.price, 2)}</td>
          <td class="num">${fmtUsd(t.notional_value)}</td>
          <td class="num" style="color:${t.mtm_pnl > 0 ? '#6ee7b7' : t.mtm_pnl < 0 ? '#fda4af' : '#94a3b8'}">${fmtUsd(t.mtm_pnl)}</td>
          <td style="font-family:var(--font-mono);font-size:11px">${esc(t.trader_id)}</td>
          <td>${statusPill(t.status)}</td>
        </tr>`
      )
      .join('');

    document.querySelectorAll('#table-blotter tbody tr.clickable-row').forEach((tr) => {
      tr.addEventListener('click', () => openTradeModal(tr.dataset.tid));
    });
  }

  function openTradeModal(tradeId) {
    const t = state.data.trade_blotter.trades.find((x) => x.trade_id === tradeId);
    if (!t) return;
    document.getElementById('modal-trade-title').textContent = `Trade Lifecycle Audit — ${t.trade_id}`;
    document.getElementById('modal-trade-meta').innerHTML = [
      ['Counterparty', `${t.counterparty_code} (${t.counterparty_name})`],
      ['Commodity / Sector', `${t.commodity_code} (${t.sector})`],
      ['Side / Contract Type', `${t.buy_sell} · ${t.trade_type}`],
      ['Quantity & Unit', `${fmtNum(t.quantity)} ${t.unit}`],
      ['Execution vs Benchmark', `${fmtUsd(t.price, 2)} vs ${fmtUsd(t.benchmark_price, 2)}`],
      ['Notional Value', fmtUsd(t.notional_value, 2)],
      ['MtM / Realized P&L', `${fmtUsd(t.mtm_pnl, 2)} / ${fmtUsd(t.realized_pnl, 2)}`],
      ['Delivery Window', `${t.delivery_start_date} → ${t.delivery_end_date}`],
      ['Delivery Location', t.delivery_location],
      ['Trader / Book / Status', `${t.trader_id} · ${t.book} · ${t.status}`],
    ]
      .map(([k, v]) => `<div class="trade-meta-item"><span class="lbl">${esc(k)}</span><span class="val">${esc(v)}</span></div>`)
      .join('');

    const evHtml = t.events.length
      ? t.events
          .map(
            (e) => `<div class="event-item"><div class="ev-top"><strong>${esc(e.event_type)} &rarr; ${esc(e.to_status)}</strong><span>${esc(e.timestamp)} &middot; ${esc(e.performed_by)}</span></div><p>${esc(e.comments)}</p></div>`
          )
          .join('')
      : '<p style="color:var(--text-muted)">No lifecycle transition events recorded (duplicate injected ticket).</p>';
    document.getElementById('modal-trade-events').innerHTML = evHtml;
    document.getElementById('modal-trade').hidden = false;
  }

  // --- TAB E: SURVEILLANCE & TRIAGE ---
  function renderSurveillanceTab() {
    const sur = state.data.surveillance_sql;
    document.getElementById('surveillance-disclosure-text').textContent = sur.triage_disclosure;

    makeChart('chart-exc-rules', {
      type: 'bar',
      data: {
        labels: Object.keys(sur.by_rule),
        datasets: [{ label: 'Signals', data: Object.values(sur.by_rule), backgroundColor: [COLORS.amber, COLORS.sky, COLORS.rose, COLORS.violet, COLORS.emerald], borderRadius: 4 }],
      },
      options: { indexAxis: 'y' },
    });

    makeChart('chart-exc-sev', {
      type: 'bar',
      data: {
        labels: ['CRITICAL', 'HIGH', 'MEDIUM'],
        datasets: [{ label: 'Signals', data: [sur.by_severity.CRITICAL || 0, sur.by_severity.HIGH || 0, sur.by_severity.MEDIUM || 0], backgroundColor: [COLORS.rose, COLORS.amber, COLORS.sky], borderRadius: 4 }],
      },
    });

    const filtered = sur.exceptions.filter((e) => {
      if (state.excSev !== 'ALL' && e.severity !== state.excSev) return false;
      if (state.excRule !== 'ALL' && e.rule_code !== state.excRule) return false;
      return true;
    });
    updateSortHeaders('table-exceptions');
    const sorted = applySort('table-exceptions', filtered);
    document.getElementById('exc-count').textContent = `${sorted.length} / ${sur.exceptions.length} signals`;

    document.querySelector('#table-exceptions tbody').innerHTML = sorted
      .map((e) => {
        const curSt = state.triageOverrides[e.id] || e.status;
        return `<tr>
          <td><code>${esc(e.id)}</code></td>
          <td>${statusPill(e.severity)}</td>
          <td><code>${esc(e.rule_code)}</code></td>
          <td><code>${esc(e.entity_id)}</code></td>
          <td>${esc(e.description)}</td>
          <td style="color:var(--text-secondary)">${esc(e.suggested_action)}</td>
          <td>
            <select class="triage-select" data-eid="${esc(e.id)}" aria-label="Local triage status for ${esc(e.id)}">
              <option value="NEW" ${curSt === 'NEW' ? 'selected' : ''}>NEW</option>
              <option value="INVESTIGATING" ${curSt === 'INVESTIGATING' ? 'selected' : ''}>INVESTIGATING</option>
              <option value="RESOLVED" ${curSt === 'RESOLVED' ? 'selected' : ''}>RESOLVED</option>
            </select>
          </td>
        </tr>`;
      })
      .join('');

    document.querySelectorAll('.triage-select').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        state.triageOverrides[e.target.dataset.eid] = e.target.value;
      });
    });
  }

  // --- TAB F: SQL & ARCHITECTURE ---
  function renderSqlTab() {
    const sur = state.data.surveillance_sql;
    const tabsEl = document.getElementById('sql-script-tabs');
    tabsEl.innerHTML = sur.sql_scripts
      .map((s) => `<button type="button" class="pill-btn ${s.id === state.activeSqlId ? 'active' : ''}" data-sql-id="${esc(s.id)}">${esc(s.id)}. ${esc(s.filename.replace(/^\d+_|\.sql$/g, '').replace(/_/g, ' '))}</button>`)
      .join('');
    tabsEl.querySelectorAll('.pill-btn').forEach((b) => {
      b.addEventListener('click', () => {
        state.activeSqlId = b.dataset.sqlId;
        renderSqlTab();
      });
    });

    const cur = sur.sql_scripts.find((s) => s.id === state.activeSqlId) || sur.sql_scripts[0];
    document.getElementById('sql-script-meta').innerHTML = `
      <h3>${esc(cur.id)} — ${esc(cur.title)}</h3>
      <p><strong>File:</strong> <code>sql/${esc(cur.filename)}</code></p>
      <p><strong>Business Purpose:</strong> ${esc(cur.business_purpose)}</p>
      <p><strong>Decision Supported:</strong> ${esc(cur.business_decision)}</p>
      <p><strong>Techniques:</strong> ${esc(cur.techniques)}</p>`;
    document.getElementById('sql-code-block').textContent = cur.sql_code;

    document.querySelector('#table-schema tbody').innerHTML = sur.schema_lineage
      .map((t) => `<tr><td><code>${esc(t.table)}</code></td><td class="num">${fmtNum(t.row_count)}</td><td><code>${esc(t.key_indexes)}</code></td><td style="color:var(--text-secondary)">${esc(t.purpose)}</td></tr>`)
      .join('');

    document.getElementById('explain-cards').innerHTML = sur.explain_benchmarks
      .map(
        (b) => `<div class="explain-item">
          <h4>${esc(b.scenario)}</h4>
          <p><strong>Baseline:</strong> ${esc(b.baseline_plan)}${b.baseline_time_ms ? ` (${b.baseline_time_ms} ms, ${b.baseline_buffers} buffers)` : ''}</p>
          <p><strong>Optimized:</strong> ${esc(b.optimized_plan)}${b.optimized_time_ms ? ` (${b.optimized_time_ms} ms, ${b.optimized_buffers} buffers)` : ''}</p>
          <p style="color:#6ee7b7"><strong>Impact:</strong> ${esc(b.improvement)}</p>
          <code class="explain-ddl">${esc(b.index_ddl)}</code>
        </div>`
      )
      .join('');

    document.getElementById('governance-caveats').innerHTML = [
      state.data.metadata.synthetic_disclosure,
      state.data.metadata.static_architecture_disclosure,
      ...state.data.metadata.modeling_caveats,
    ]
      .map((c) => `<li>${esc(c)}</li>`)
      .join('');
  }

  // --- Exports ---
  function downloadBlob(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function toCsv(rows, cols) {
    const header = cols.join(',');
    const body = rows.map((r) => cols.map((c) => `"${String(r[c] ?? '').replace(/"/g, '""')}"`).join(','));
    return [header, ...body].join('\n');
  }
  function exportBlotterCsv() {
    const rows = getBlotterRows();
    const cols = ['trade_id', 'trade_date', 'counterparty_code', 'commodity_code', 'sector', 'buy_sell', 'trade_type', 'quantity', 'unit', 'price', 'notional_value', 'mtm_pnl', 'realized_pnl', 'trader_id', 'status'];
    downloadBlob(toCsv(rows, cols), 'ctrm_trade_blotter.csv', 'text/csv;charset=utf-8');
  }
  function exportCpCsv() {
    const rows = computeFilteredCounterparties(state.shocks);
    const cols = ['exposure_rank', 'counterparty_code', 'counterparty_name', 'credit_rating', 'country', 'credit_limit', 'positive_mtm_exposure', 'outstanding_receivables', 'gross_exposure', 'credit_utilization_pct', 'remaining_headroom', 'risk_status'];
    downloadBlob(toCsv(rows, cols), 'ctrm_counterparty_exposure.csv', 'text/csv;charset=utf-8');
  }
  function exportExcCsv() {
    const rows = state.data.surveillance_sql.exceptions.map((e) => ({ ...e, local_status: state.triageOverrides[e.id] || e.status }));
    const cols = ['id', 'severity', 'rule_code', 'entity_type', 'entity_id', 'local_status', 'description', 'suggested_action'];
    downloadBlob(toCsv(rows, cols), 'ctrm_surveillance_exceptions.csv', 'text/csv;charset=utf-8');
  }
  function exportMarkdownReport() {
    const m = state.data.metadata;
    const k = state.data.overview_pnl.kpis;
    const lines = [
      `# ${m.project_name}`,
      `- As of Date: ${m.as_of_date}`,
      `- Built UTC: ${m.built_at_utc}`,
      `- Repository: ${m.repository}`,
      '',
      '## Executive Snapshot KPIs',
      `- Active Trades: ${k.active_trades_count} (${k.total_trades_count} incl. cancelled)`,
      `- Total Traded Notional: ${fmtUsd(k.total_traded_notional, 2)}`,
      `- Realized P&L (Modeled): ${fmtUsd(k.realized_pnl, 2)}`,
      `- Unrealized MtM P&L: ${fmtUsd(k.unrealized_pnl, 2)}`,
      `- Gross Credit Exposure: ${fmtUsd(k.gross_credit_exposure, 2)}`,
      `- Settlement Completion: ${fmtPct(k.settlement_completion_rate_pct, 2)}`,
      `- Surveillance Signals: ${k.active_exceptions_count} (${k.critical_exceptions_count} critical)`,
      '',
      '## Disclosures & Caveats',
      `- ${m.synthetic_disclosure}`,
      `- ${m.static_architecture_disclosure}`,
      ...m.modeling_caveats.map((c) => `- ${c}`),
    ];
    downloadBlob(lines.join('\n'), 'ctrm_methodology_and_insights.md', 'text/markdown;charset=utf-8');
  }

  function renderAllActive() {
    renderKpis();
    renderPnlTab();
    updateStressOutputs();
    renderReconTab();
    renderBlotterTab();
    renderSurveillanceTab();
  }

  function populateFilterOptions() {
    const cmds = state.data.overview_pnl.commodities;
    const cps = state.data.risk_counterparty.counterparties;
    const statuses = Object.keys(state.data.lifecycle_settlement.reconciliation.status_distribution);
    const rules = Object.keys(state.data.surveillance_sql.by_rule);

    const addOpts = (selId, items) => {
      const sel = document.getElementById(selId);
      items.forEach((it) => {
        const opt = document.createElement('option');
        opt.value = it.val;
        opt.textContent = it.lbl;
        sel.appendChild(opt);
      });
    };
    addOpts('gf-sector', [...new Set(cmds.map((c) => c.sector))].map((s) => ({ val: s, lbl: s })));
    addOpts('gf-commodity', cmds.map((c) => ({ val: c.code, lbl: `${c.code} (${c.sector})` })));
    addOpts('gf-counterparty', cps.map((c) => ({ val: c.counterparty_code, lbl: `${c.counterparty_code} (${c.credit_rating})` })));
    addOpts('gf-status', statuses.map((s) => ({ val: s, lbl: s })));
    addOpts('exc-rule-filter', rules.map((r) => ({ val: r, lbl: r })));
  }

  function populateMethodologyModal() {
    const m = state.data.metadata;
    document.getElementById('modal-formulas-grid').innerHTML = m.formulas
      .map((f) => `<div class="formula-item"><strong>${esc(f.name)}</strong><span>${esc(f.expression)}</span></div>`)
      .join('');
    document.getElementById('modal-caveats-list').innerHTML = m.modeling_caveats.map((c) => `<li>${esc(c)}</li>`).join('');
  }

  function wireEvents() {
    // Tabs
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach((b) => {
          const on = b === btn;
          b.classList.toggle('active', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === btn.dataset.tab));
      });
    });

    // Global filters
    ['sector', 'commodity', 'counterparty', 'status'].forEach((k) => {
      document.getElementById(`gf-${k}`).addEventListener('change', (e) => {
        state.filters[k] = e.target.value;
        renderAllActive();
      });
    });
    document.getElementById('gf-reset').addEventListener('click', () => {
      state.filters = { sector: 'ALL', commodity: 'ALL', counterparty: 'ALL', status: 'ALL' };
      ['sector', 'commodity', 'counterparty', 'status'].forEach((k) => { document.getElementById(`gf-${k}`).value = 'ALL'; });
      renderAllActive();
    });

    // Stress sliders (permanently attached in DOM; never destroyed on update)
    [
      ['shock-oil', 'Oil'],
      ['shock-gas', 'Natural Gas'],
      ['shock-power', 'Electricity'],
    ].forEach(([id, sec]) => {
      document.getElementById(id).addEventListener('input', (e) => {
        state.shocks[sec] = Number(e.target.value);
        document.querySelectorAll('#stress-presets .pill-btn').forEach((b) => b.classList.remove('active'));
        updateStressOutputs();
      });
    });
    document.getElementById('btn-reset-shocks').addEventListener('click', () => {
      state.shocks = { Oil: 0, 'Natural Gas': 0, Electricity: 0 };
      document.getElementById('shock-oil').value = 0;
      document.getElementById('shock-gas').value = 0;
      document.getElementById('shock-power').value = 0;
      document.querySelectorAll('#stress-presets .pill-btn').forEach((b) => b.classList.toggle('active', b.dataset.preset === 'baseline'));
      updateStressOutputs();
    });

    // Blotter filters
    document.getElementById('bl-search').addEventListener('input', renderBlotterTab);
    document.getElementById('bl-side').addEventListener('change', renderBlotterTab);
    document.getElementById('bl-type').addEventListener('change', renderBlotterTab);

    // Surveillance filters
    document.querySelectorAll('#exc-sev-pills .pill-btn').forEach((b) => {
      b.addEventListener('click', () => {
        state.excSev = b.dataset.sev;
        document.querySelectorAll('#exc-sev-pills .pill-btn').forEach((x) => x.classList.toggle('active', x === b));
        renderSurveillanceTab();
      });
    });
    document.getElementById('exc-rule-filter').addEventListener('change', (e) => {
      state.excRule = e.target.value;
      renderSurveillanceTab();
    });
    document.getElementById('btn-reset-triage').addEventListener('click', () => {
      state.triageOverrides = {};
      renderSurveillanceTab();
    });

    // SQL Copy
    document.getElementById('btn-copy-sql').addEventListener('click', async () => {
      const btn = document.getElementById('btn-copy-sql');
      const cur = state.data.surveillance_sql.sql_scripts.find((s) => s.id === state.activeSqlId);
      if (!cur) return;
      try {
        await navigator.clipboard.writeText(cur.sql_code);
        btn.textContent = 'Copied!';
        setTimeout(() => { btn.textContent = 'Copy SQL'; }, 1500);
      } catch {
        btn.textContent = 'Copy failed';
        setTimeout(() => { btn.textContent = 'Copy SQL'; }, 1500);
      }
    });

    // Sortable headers
    document.querySelectorAll('table.sortable thead th[data-sort]').forEach((th) => {
      th.addEventListener('click', () => {
        const tableId = th.closest('table').id;
        const key = th.dataset.sort;
        const cur = state.sorts[tableId];
        state.sorts[tableId] = cur && cur.key === key
          ? { key, dir: cur.dir === 'asc' ? 'desc' : 'asc' }
          : { key, dir: th.classList.contains('num') ? 'desc' : 'asc' };
        if (tableId === 'table-positions') renderPnlTab();
        else if (tableId === 'table-counterparties') updateStressOutputs();
        else if (tableId === 'table-invoices') renderReconTab();
        else if (tableId === 'table-blotter') renderBlotterTab();
        else if (tableId === 'table-exceptions') renderSurveillanceTab();
      });
    });

    // Exports & dropdown
    const dd = document.getElementById('export-dropdown');
    document.getElementById('btn-export-toggle').addEventListener('click', (e) => {
      e.stopPropagation();
      dd.classList.toggle('open');
    });
    document.addEventListener('click', () => dd.classList.remove('open'));
    document.getElementById('exp-blotter-csv').addEventListener('click', exportBlotterCsv);
    document.getElementById('exp-cp-csv').addEventListener('click', exportCpCsv);
    document.getElementById('exp-exc-csv').addEventListener('click', exportExcCsv);
    document.getElementById('exp-md-report').addEventListener('click', exportMarkdownReport);
    document.getElementById('btn-blotter-csv').addEventListener('click', exportBlotterCsv);
    document.getElementById('btn-exc-csv').addEventListener('click', exportExcCsv);

    // Modals
    document.getElementById('btn-open-methodology').addEventListener('click', () => {
      document.getElementById('modal-methodology').hidden = false;
    });
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById(btn.dataset.closeModal).hidden = true;
      });
    });
    document.querySelectorAll('.modal-backdrop').forEach((bd) => {
      bd.addEventListener('click', (e) => {
        if (e.target === bd) bd.hidden = true;
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop').forEach((bd) => { bd.hidden = true; });
      }
    });
  }

  async function boot() {
    const files = [
      'metadata',
      'overview_pnl',
      'risk_counterparty',
      'lifecycle_settlement',
      'trade_blotter',
      'surveillance_sql',
    ];
    const results = await Promise.all(files.map((f) => fetch(`data/${f}.json`).then((r) => {
      if (!r.ok) throw new Error(`Failed to load data/${f}.json (HTTP ${r.status})`);
      return r.json();
    })));
    files.forEach((f, i) => { state.data[f] = results[i]; });

    const m = state.data.metadata;
    document.getElementById('badge-asof').textContent = `Static Snapshot · As of ${m.as_of_date}`;
    document.getElementById('footer-meta').textContent = `${m.project_name} · As of ${m.as_of_date} · Built ${m.built_at_utc}`;

    populateFilterOptions();
    populateMethodologyModal();
    initStressPresets();
    document.querySelector('#stress-presets .pill-btn[data-preset="baseline"]')?.classList.add('active');
    wireEvents();
    renderAllActive();
    renderSqlTab();
  }

  boot().catch((err) => {
    console.error('CTRM Workbench boot failed:', err);
    document.querySelector('.app-shell').insertAdjacentHTML(
      'afterbegin',
      `<div class="notice-amber"><strong>Workbench Load Error:</strong> ${esc(err.message)}</div>`
    );
  });
})();
