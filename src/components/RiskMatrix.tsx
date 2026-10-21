import React, { useState } from 'react';
import { ShieldAlert, AlertCircle, CheckCircle, Sliders, RotateCcw } from 'lucide-react';
import { CounterpartyExposureItem, Trade } from '../types/ctrm';
import { calculateUnrealizedPnl } from '../analytics/ctrm_engine';

interface RiskMatrixProps {
  counterpartyExposures: CounterpartyExposureItem[];
  trades: Trade[];
  benchmarkPrices: Record<string, number>;
}

export const RiskMatrix: React.FC<RiskMatrixProps> = ({
  counterpartyExposures,
  trades,
  benchmarkPrices,
}) => {
  const [oilShock, setOilShock] = useState(0);
  const [gasShock, setGasShock] = useState(0);
  const [powerShock, setPowerShock] = useState(0);

  // Compute base unrealized MtM vs stressed unrealized MtM
  const basePnl = calculateUnrealizedPnl(trades, benchmarkPrices, { Oil: 0, 'Natural Gas': 0, Electricity: 0 });
  const stressedPnl = calculateUnrealizedPnl(trades, benchmarkPrices, {
    Oil: oilShock,
    'Natural Gas': gasShock,
    Electricity: powerShock,
  });

  const pnlDelta = stressedPnl.totalUnrealizedPnl - basePnl.totalUnrealizedPnl;

  return (
    <div className="space-y-6">
      {/* 1. Interactive Stress Testing Simulator */}
      <div className="bg-slate-900 border border-slate-800 rounded p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
              Market Scenario &amp; Stress Testing Simulator
            </h3>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                setOilShock(0);
                setGasShock(0);
                setPowerShock(0);
              }}
              className="text-xs text-slate-400 hover:text-white flex items-center gap-1 bg-slate-800 hover:bg-slate-700 px-2.5 py-1 rounded transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              Reset Shocks
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-4">
          {/* Oil Shock Slider */}
          <div className="space-y-2 bg-slate-950/60 p-3.5 rounded border border-slate-800">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-slate-300 font-semibold">Crude Oil (WTI / Brent)</span>
              <span className={`font-bold ${oilShock >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {oilShock >= 0 ? '+' : ''}{oilShock}%
              </span>
            </div>
            <input
              type="range"
              min={-30}
              max={30}
              step={1}
              value={oilShock}
              onChange={(e) => setOilShock(Number(e.target.value))}
              className="w-full accent-amber-400"
            />
            <div className="flex justify-between text-[10px] text-slate-500 font-mono">
              <span>-30% Bear</span>
              <span>Baseline</span>
              <span>+30% Bull</span>
            </div>
          </div>

          {/* Natural Gas Shock Slider */}
          <div className="space-y-2 bg-slate-950/60 p-3.5 rounded border border-slate-800">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-slate-300 font-semibold">Natural Gas (Henry Hub / TTF)</span>
              <span className={`font-bold ${gasShock >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {gasShock >= 0 ? '+' : ''}{gasShock}%
              </span>
            </div>
            <input
              type="range"
              min={-30}
              max={30}
              step={1}
              value={gasShock}
              onChange={(e) => setGasShock(Number(e.target.value))}
              className="w-full accent-amber-400"
            />
            <div className="flex justify-between text-[10px] text-slate-500 font-mono">
              <span>-30% Bear</span>
              <span>Baseline</span>
              <span>+30% Bull</span>
            </div>
          </div>

          {/* Electricity Shock Slider */}
          <div className="space-y-2 bg-slate-950/60 p-3.5 rounded border border-slate-800">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-slate-300 font-semibold">Power (PJM / ERCOT Hubs)</span>
              <span className={`font-bold ${powerShock >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {powerShock >= 0 ? '+' : ''}{powerShock}%
              </span>
            </div>
            <input
              type="range"
              min={-30}
              max={30}
              step={1}
              value={powerShock}
              onChange={(e) => setPowerShock(Number(e.target.value))}
              className="w-full accent-amber-400"
            />
            <div className="flex justify-between text-[10px] text-slate-500 font-mono">
              <span>-30% Bear</span>
              <span>Baseline</span>
              <span>+30% Bull</span>
            </div>
          </div>
        </div>

        {/* Stress Test Revaluation Result */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950 p-4 rounded border border-slate-800 font-mono">
          <div>
            <div className="text-xs text-slate-500">Baseline MtM Unrealized</div>
            <div className="text-base font-bold text-white tabular-nums">
              ${basePnl.totalUnrealizedPnl.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Stressed Scenario MtM</div>
            <div className="text-base font-bold text-white tabular-nums">
              ${stressedPnl.totalUnrealizedPnl.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Stress Shock Delta P&amp;L</div>
            <div
              className={`text-base font-bold tabular-nums ${
                pnlDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {pnlDelta >= 0 ? '+' : ''}${pnlDelta.toLocaleString()}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Counterparty Exposure Ranking Table */}
      <div className="bg-slate-900 border border-slate-800 rounded overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
            Counterparty Credit Exposure &amp; Limit Utilization Ranking
          </h3>
          <span className="text-xs text-slate-500 font-mono">Ranked by Gross Credit Exposure</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono">
            <thead className="bg-slate-950/80 text-slate-400 uppercase text-[11px] border-b border-slate-800">
              <tr>
                <th className="py-2.5 px-3 text-center">Rank</th>
                <th className="py-2.5 px-3">Counterparty</th>
                <th className="py-2.5 px-3 text-center">Rating</th>
                <th className="py-2.5 px-3 text-right">Credit Limit ($)</th>
                <th className="py-2.5 px-3 text-right">MtM Exposure ($)</th>
                <th className="py-2.5 px-3 text-right">Unpaid AR ($)</th>
                <th className="py-2.5 px-3 text-right">Gross Exposure ($)</th>
                <th className="py-2.5 px-3 text-center">Utilization</th>
                <th className="py-2.5 px-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {counterpartyExposures.map((cp) => (
                <tr key={cp.counterpartyCode} className="hover:bg-slate-800/40 transition-colors">
                  <td className="py-2.5 px-3 text-center font-bold text-slate-400">
                    #{cp.exposureRank}
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-white">{cp.counterpartyCode}</div>
                    <div className="text-[11px] text-slate-400">{cp.counterpartyName}</div>
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[11px]">
                      {cp.creditRating}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-300 tabular-nums">
                    ${(cp.creditLimit / 1_000_000).toFixed(1)}M
                  </td>
                  <td className="py-2.5 px-3 text-right text-sky-400 tabular-nums">
                    ${cp.positiveMtmExposure.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3 text-right text-amber-400 tabular-nums">
                    ${cp.outstandingReceivables.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-white tabular-nums">
                    ${cp.grossExposure.toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <div className="flex items-center justify-center gap-2">
                      <div className="w-16 bg-slate-800 rounded-full h-1.5 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            cp.creditUtilizationPct >= 100
                              ? 'bg-rose-500'
                              : cp.creditUtilizationPct >= 80
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                          }`}
                          style={{ width: `${Math.min(100, cp.creditUtilizationPct)}%` }}
                        />
                      </div>
                      <span className="text-[11px] tabular-nums font-semibold text-slate-300">
                        {cp.creditUtilizationPct.toFixed(1)}%
                      </span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded font-semibold ${
                        cp.riskStatus === 'BREACHED'
                          ? 'bg-rose-950 text-rose-400 border border-rose-800'
                          : cp.riskStatus === 'WARNING'
                          ? 'bg-amber-950 text-amber-400 border border-amber-800'
                          : 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                      }`}
                    >
                      {cp.riskStatus}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
