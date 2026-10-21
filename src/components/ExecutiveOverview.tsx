import React from 'react';
import { TrendingUp, BarChart3, AlertCircle, ArrowUpRight, ArrowDownRight, Layers, DollarSign } from 'lucide-react';
import { PositionMatrixItem, Trade, CounterpartyExposureItem } from '../types/ctrm';

interface ExecutiveOverviewProps {
  commodityPositions: PositionMatrixItem[];
  trades: Trade[];
  counterpartyExposures: CounterpartyExposureItem[];
  onNavigateTab: (tab: string) => void;
  onSelectTrade: (trade: Trade) => void;
}

export const ExecutiveOverview: React.FC<ExecutiveOverviewProps> = ({
  commodityPositions,
  trades,
  counterpartyExposures,
  onNavigateTab,
  onSelectTrade,
}) => {
  // Aggregate daily volume for bar visualization
  const dailyVolumes: Record<string, { notional: number; count: number }> = {};
  trades.forEach((t) => {
    if (!dailyVolumes[t.tradeDate]) {
      dailyVolumes[t.tradeDate] = { notional: 0, count: 0 };
    }
    dailyVolumes[t.tradeDate].notional += t.notionalValue;
    dailyVolumes[t.tradeDate].count += 1;
  });

  const sortedDates = Object.keys(dailyVolumes).sort().slice(-14); // last 14 active days
  const maxNotional = Math.max(...sortedDates.map((d) => dailyVolumes[d].notional), 1);

  // Sector breakdown
  const sectorNotionals: Record<string, number> = { Oil: 0, 'Natural Gas': 0, Electricity: 0 };
  trades.forEach((t) => {
    sectorNotionals[t.sector] = (sectorNotionals[t.sector] || 0) + t.notionalValue;
  });
  const totalNotionalAll = Object.values(sectorNotionals).reduce((a, b) => a + b, 0) || 1;

  return (
    <div className="space-y-6">
      {/* Synthetic Data Disclaimer Banner */}
      <div className="bg-amber-950/20 border border-amber-900/50 rounded p-3 text-xs text-amber-300/90 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            <strong className="font-semibold">SYNTHETIC DATA PORTFOLIO DEMO:</strong> All trade contracts, counterparty limits,
            and meter delivery records are deterministically simulated for technical evaluation at CMART Solutions.
          </span>
        </div>
        <span className="font-mono text-[11px] text-amber-400/80 shrink-0 hidden md:inline">
          Ref As-Of: 2026-10-20
        </span>
      </div>

      {/* Grid: Daily Volume Chart + Sector Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: 14-Day Daily Notional Volume Chart */}
        <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
                Daily Trade Notional Volume
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">Execution volume across recent trading sessions</p>
            </div>
            <div className="text-xs text-slate-500 font-mono">USD Millions</div>
          </div>

          <div className="h-48 flex items-end gap-2 pt-6 pb-2 border-b border-slate-800">
            {sortedDates.map((dateStr) => {
              const notional = dailyVolumes[dateStr].notional;
              const heightPct = Math.max(12, Math.round((notional / maxNotional) * 100));
              return (
                <div key={dateStr} className="flex-1 flex flex-col items-center gap-1 group relative">
                  {/* Tooltip */}
                  <div className="absolute -top-10 opacity-0 group-hover:opacity-100 transition-opacity bg-slate-950 border border-slate-700 px-2 py-1 rounded text-[10px] font-mono text-white pointer-events-none whitespace-nowrap z-20 shadow-lg">
                    {dateStr}: ${(notional / 1_000_000).toFixed(2)}M ({dailyVolumes[dateStr].count} trades)
                  </div>
                  <div
                    className="w-full bg-sky-500/80 hover:bg-sky-400 rounded-t transition-colors cursor-pointer"
                    style={{ height: `${heightPct}%` }}
                  />
                  <span className="text-[10px] text-slate-500 font-mono transform -rotate-45 origin-top-left mt-2 hidden sm:inline">
                    {dateStr.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Sector Turnover Share & Exposure Tiers */}
        <div className="bg-slate-900 border border-slate-800 rounded p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono mb-1">
              Sector Turnover Distribution
            </h3>
            <p className="text-xs text-slate-400 mb-4">Portfolio notional allocation by energy sector</p>

            <div className="space-y-3 font-mono">
              {Object.entries(sectorNotionals).map(([sector, amt]) => {
                const sharePct = Math.round((amt / totalNotionalAll) * 100);
                const color =
                  sector === 'Oil' ? 'bg-amber-400' : sector === 'Natural Gas' ? 'bg-sky-400' : 'bg-emerald-400';
                return (
                  <div key={sector} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-300 font-semibold">{sector}</span>
                      <span className="text-white tabular-nums">${(amt / 1_000_000).toFixed(1)}M ({sharePct}%)</span>
                    </div>
                    <div className="w-full bg-slate-950 rounded-full h-1.5 overflow-hidden">
                      <div className={`h-full ${color}`} style={{ width: `${sharePct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-800/80 mt-4 text-xs font-mono flex items-center justify-between text-slate-400">
            <span>Top Exposure: {counterpartyExposures[0]?.counterpartyCode || 'GLENCORE'}</span>
            <button
              onClick={() => onNavigateTab('risk')}
              className="text-amber-400 hover:underline flex items-center gap-1"
            >
              Risk Matrix &rarr;
            </button>
          </div>
        </div>
      </div>

      {/* Commodity Position Matrix & Mark-to-Market Valuation */}
      <div className="bg-slate-900 border border-slate-800 rounded overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
              Commodity Position Matrix &amp; P&amp;L Attribution
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Net portfolio positions, volume-weighted execution prices, realized gains, and mark-to-market.
            </p>
          </div>
          <button
            onClick={() => onNavigateTab('blotter')}
            className="text-xs text-amber-400 hover:underline font-mono"
          >
            Open Trade Blotter &rarr;
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-slate-950/80 text-slate-400 uppercase text-[11px] border-b border-slate-800">
              <tr>
                <th className="py-2.5 px-3">Commodity</th>
                <th className="py-2.5 px-3 text-right">Benchmark Price</th>
                <th className="py-2.5 px-3 text-right">Gross Buy Qty</th>
                <th className="py-2.5 px-3 text-right">Gross Sell Qty</th>
                <th className="py-2.5 px-3 text-right">Net Position</th>
                <th className="py-2.5 px-3 text-right">VWAP Buy ($)</th>
                <th className="py-2.5 px-3 text-right">VWAP Sell ($)</th>
                <th className="py-2.5 px-3 text-right">Realized P&amp;L</th>
                <th className="py-2.5 px-3 text-right">Unrealized MtM</th>
                <th className="py-2.5 px-3 text-right">Combined P&amp;L</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {commodityPositions.map((pos) => {
                const isNetLong = pos.netPosition >= 0;
                return (
                  <tr key={pos.commodityCode} className="hover:bg-slate-800/40 transition-colors">
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-white">{pos.commodityCode}</div>
                      <div className="text-[11px] text-slate-400">{pos.commodityName}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-200 tabular-nums">
                      ${pos.benchmarkPrice.toFixed(2)} / {pos.unit}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-300 tabular-nums">
                      {pos.buyVolume.toLocaleString()} {pos.unit}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-300 tabular-nums">
                      {pos.sellVolume.toLocaleString()} {pos.unit}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold tabular-nums">
                      <span className={isNetLong ? 'text-emerald-400' : 'text-rose-400'}>
                        {isNetLong ? '+' : ''}{pos.netPosition.toLocaleString()} {pos.unit}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-300 tabular-nums">
                      ${pos.vwapBuy.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-300 tabular-nums">
                      ${pos.vwapSell.toFixed(2)}
                    </td>
                    <td className="py-2.5 px-3 text-right text-emerald-400 tabular-nums">
                      +${pos.realizedPnl.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">
                      <span className={pos.unrealizedPnl >= 0 ? 'text-sky-400' : 'text-rose-400'}>
                        {pos.unrealizedPnl >= 0 ? '+' : '-'}${Math.abs(pos.unrealizedPnl).toLocaleString()}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold tabular-nums">
                      <span className={pos.totalCombinedPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                        {pos.totalCombinedPnl >= 0 ? '+' : '-'}${Math.abs(pos.totalCombinedPnl).toLocaleString()}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
