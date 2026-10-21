import React from 'react';
import { DollarSign, TrendingUp, AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';

interface KpiRibbonProps {
  totalNotional: number;
  realizedPnl: number;
  unrealizedPnl: number;
  grossExposure: number;
  completionRate: number;
  activeExceptionsCount: number;
  settledCount: number;
}

export const KpiRibbon: React.FC<KpiRibbonProps> = ({
  totalNotional,
  realizedPnl,
  unrealizedPnl,
  grossExposure,
  completionRate,
  activeExceptionsCount,
  settledCount,
}) => {
  const totalCombinedPnl = realizedPnl + unrealizedPnl;
  const isPnlPositive = totalCombinedPnl >= 0;

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
      {/* 1. Total Notional */}
      <div className="bg-slate-900 border border-slate-800 rounded p-3.5">
        <div className="flex items-center justify-between text-xs text-slate-400 font-medium mb-1">
          <span>Total Notional Traded</span>
          <DollarSign className="w-3.5 h-3.5 text-slate-500" />
        </div>
        <div className="text-xl font-bold font-mono text-white tabular-nums tracking-tight">
          ${(totalNotional / 1_000_000).toFixed(2)}M
        </div>
        <div className="text-[11px] text-slate-500 mt-1">Gross contract turnover</div>
      </div>

      {/* 2. Realized P&L */}
      <div className="bg-slate-900 border border-slate-800 rounded p-3.5">
        <div className="flex items-center justify-between text-xs text-slate-400 font-medium mb-1">
          <span>Realized P&L</span>
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
        </div>
        <div className="text-xl font-bold font-mono text-emerald-400 tabular-nums tracking-tight">
          +${(realizedPnl / 1_000).toFixed(1)}k
        </div>
        <div className="text-[11px] text-slate-500 mt-1">{settledCount} settled contracts</div>
      </div>

      {/* 3. Unrealized MtM P&L */}
      <div className="bg-slate-900 border border-slate-800 rounded p-3.5">
        <div className="flex items-center justify-between text-xs text-slate-400 font-medium mb-1">
          <span>Unrealized MtM</span>
          <TrendingUp className="w-3.5 h-3.5 text-sky-400" />
        </div>
        <div
          className={`text-xl font-bold font-mono tabular-nums tracking-tight ${
            unrealizedPnl >= 0 ? 'text-sky-400' : 'text-rose-400'
          }`}
        >
          {unrealizedPnl >= 0 ? '+' : '-'}${Math.abs(unrealizedPnl / 1_000).toFixed(1)}k
        </div>
        <div className="text-[11px] text-slate-400 mt-1 font-mono">
          Total: ${(totalCombinedPnl / 1_000).toFixed(1)}k
        </div>
      </div>

      {/* 4. Gross Credit Exposure */}
      <div className="bg-slate-900 border border-slate-800 rounded p-3.5">
        <div className="flex items-center justify-between text-xs text-slate-400 font-medium mb-1">
          <span>Gross Credit Exposure</span>
          <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
        </div>
        <div className="text-xl font-bold font-mono text-white tabular-nums tracking-tight">
          ${(grossExposure / 1_000_000).toFixed(2)}M
        </div>
        <div className="text-[11px] text-slate-500 mt-1">MtM (+) &amp; Unpaid AR</div>
      </div>

      {/* 5. Settlement Rate */}
      <div className="bg-slate-900 border border-slate-800 rounded p-3.5">
        <div className="flex items-center justify-between text-xs text-slate-400 font-medium mb-1">
          <span>Settlement Rate</span>
          <span className="text-[10px] text-slate-500 font-mono">CASH</span>
        </div>
        <div className="text-xl font-bold font-mono text-white tabular-nums tracking-tight">
          {completionRate.toFixed(1)}%
        </div>
        <div className="text-[11px] text-slate-500 mt-1">Cash reconciled vs billed</div>
      </div>

      {/* 6. Active Exceptions */}
      <div className="bg-slate-900 border border-slate-800 rounded p-3.5">
        <div className="flex items-center justify-between text-xs text-slate-400 font-medium mb-1">
          <span>Surveillance Queue</span>
          <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
        </div>
        <div className="text-xl font-bold font-mono text-rose-400 tabular-nums tracking-tight">
          {activeExceptionsCount}
        </div>
        <div className="text-[11px] text-slate-500 mt-1">Active anomaly alerts</div>
      </div>
    </div>
  );
};
