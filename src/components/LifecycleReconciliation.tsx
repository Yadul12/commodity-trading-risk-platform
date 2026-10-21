import React from 'react';
import { ArrowRight, CheckCircle2, AlertCircle, Clock, Truck, FileText, DollarSign } from 'lucide-react';
import { LifecycleSummary, AgingBuckets, Invoice, DeliveryRecord } from '../types/ctrm';

interface LifecycleReconciliationProps {
  summary: LifecycleSummary;
  aging: AgingBuckets;
  invoices: Invoice[];
  deliveries: DeliveryRecord[];
}

export const LifecycleReconciliation: React.FC<LifecycleReconciliationProps> = ({
  summary,
  aging,
  invoices,
  deliveries,
}) => {
  return (
    <div className="space-y-6">
      {/* 1. Lifecycle Milestone Funnel */}
      <div className="bg-slate-900 border border-slate-800 rounded p-5">
        <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono mb-4">
          End-to-End CTRM Lifecycle Funnel
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 relative">
          {/* Milestone 1: Executed Trades */}
          <div className="bg-slate-950 p-4 rounded border border-slate-800 relative">
            <div className="flex items-center justify-between text-xs text-slate-400 font-mono mb-2">
              <span className="font-semibold text-slate-300">1. Trade Execution</span>
              <FileText className="w-4 h-4 text-sky-400" />
            </div>
            <div className="text-xl font-bold font-mono text-white tabular-nums">
              ${(summary.totalTradedNotional / 1_000_000).toFixed(2)}M
            </div>
            <div className="text-[11px] text-slate-500 font-mono mt-1">
              {summary.activeTradesCount} active trades confirmed
            </div>
          </div>

          {/* Milestone 2: Delivery */}
          <div className="bg-slate-950 p-4 rounded border border-slate-800 relative">
            <div className="flex items-center justify-between text-xs text-slate-400 font-mono mb-2">
              <span className="font-semibold text-slate-300">2. Physical Delivery</span>
              <Truck className="w-4 h-4 text-amber-400" />
            </div>
            <div className="text-xl font-bold font-mono text-white tabular-nums">
              {summary.totalDeliveredQuantity.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500 font-mono mt-1">
              Variance: <span className={summary.totalDeliveryVariance !== 0 ? 'text-amber-400' : 'text-slate-500'}>
                {summary.totalDeliveryVariance > 0 ? '+' : ''}{summary.totalDeliveryVariance} units
              </span>
            </div>
          </div>

          {/* Milestone 3: Invoicing */}
          <div className="bg-slate-950 p-4 rounded border border-slate-800 relative">
            <div className="flex items-center justify-between text-xs text-slate-400 font-mono mb-2">
              <span className="font-semibold text-slate-300">3. Commercial Invoicing</span>
              <Clock className="w-4 h-4 text-indigo-400" />
            </div>
            <div className="text-xl font-bold font-mono text-white tabular-nums">
              ${(summary.totalInvoicedAmount / 1_000_000).toFixed(2)}M
            </div>
            <div className="text-[11px] text-slate-500 font-mono mt-1">
              {invoices.length} billing notices generated
            </div>
          </div>

          {/* Milestone 4: Settlement */}
          <div className="bg-slate-950 p-4 rounded border border-slate-800 relative">
            <div className="flex items-center justify-between text-xs text-slate-400 font-mono mb-2">
              <span className="font-semibold text-slate-300">4. Cash Settlement</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-xl font-bold font-mono text-emerald-400 tabular-nums">
              ${(summary.totalSettledCash / 1_000_000).toFixed(2)}M
            </div>
            <div className="text-[11px] text-slate-500 font-mono mt-1">
              {summary.settlementCompletionRatePct.toFixed(1)}% settlement completion
            </div>
          </div>
        </div>
      </div>

      {/* 2. Outstanding Receivables Aging Analysis */}
      <div className="bg-slate-900 border border-slate-800 rounded p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider font-mono">
              Accounts Receivable Aging Analysis
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Cash collection monitoring against contractual due dates. Total Unpaid: ${aging.totalOutstanding.toLocaleString()}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 font-mono">
          <div className="bg-slate-950 p-4 rounded border border-slate-800">
            <div className="text-xs text-emerald-400 font-semibold mb-1">0 - 30 Days (Current)</div>
            <div className="text-lg font-bold text-white tabular-nums">
              ${aging.current0To30.toLocaleString()}
            </div>
            <div className="text-[10px] text-slate-500 mt-1">Standard invoice payment window</div>
          </div>

          <div className="bg-slate-950 p-4 rounded border border-slate-800">
            <div className="text-xs text-amber-400 font-semibold mb-1">31 - 60 Days (Grace Overdue)</div>
            <div className="text-lg font-bold text-white tabular-nums">
              ${aging.pastDue31To60.toLocaleString()}
            </div>
            <div className="text-[10px] text-slate-500 mt-1">First collections notice triggered</div>
          </div>

          <div className="bg-slate-950 p-4 rounded border border-slate-800">
            <div className="text-xs text-orange-400 font-semibold mb-1">61 - 90 Days (Delinquent)</div>
            <div className="text-lg font-bold text-white tabular-nums">
              ${aging.pastDue61To90.toLocaleString()}
            </div>
            <div className="text-[10px] text-slate-500 mt-1">Escalated to credit risk officer</div>
          </div>

          <div className="bg-slate-950 p-4 rounded border border-slate-800">
            <div className="text-xs text-rose-400 font-semibold mb-1">90+ Days (High Risk)</div>
            <div className="text-lg font-bold text-rose-400 tabular-nums">
              ${aging.pastDue90Plus.toLocaleString()}
            </div>
            <div className="text-[10px] text-slate-500 mt-1">Bad-debt provisioning reserve</div>
          </div>
        </div>
      </div>
    </div>
  );
};
