import React from 'react';
import { X, CheckCircle2, Clock, FileText, ArrowRight, Truck, CreditCard } from 'lucide-react';
import { Trade, TradeEvent, DeliveryRecord, Invoice, Settlement } from '../types/ctrm';

interface TradeDetailModalProps {
  trade: Trade;
  events: TradeEvent[];
  delivery?: DeliveryRecord;
  invoice?: Invoice;
  settlement?: Settlement;
  benchmarkPrice: number;
  onClose: () => void;
}

export const TradeDetailModal: React.FC<TradeDetailModalProps> = ({
  trade,
  events,
  delivery,
  invoice,
  settlement,
  benchmarkPrice,
  onClose,
}) => {
  const mtm =
    trade.buySell === 'BUY'
      ? trade.quantity * (benchmarkPrice - trade.price)
      : trade.quantity * (trade.price - benchmarkPrice);

  const tradeEvents = events.filter((e) => e.tradeId === trade.tradeId);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-lg max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/60">
          <div>
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-bold text-white font-mono">{trade.tradeId}</h2>
              <span
                className={`text-xs px-2 py-0.5 rounded font-mono font-medium ${
                  trade.buySell === 'BUY'
                    ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                    : 'bg-rose-950 text-rose-400 border border-rose-800'
                }`}
              >
                {trade.buySell}
              </span>
              <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                {trade.status}
              </span>
              <span className="text-xs text-slate-400 font-mono">{trade.tradeType}</span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Counterparty: <span className="text-slate-200 font-semibold">{trade.counterpartyName}</span> · Executed by {trade.traderId}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Content */}
        <div className="p-6 overflow-y-auto space-y-6 text-sm">
          {/* Trade Parameters Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-slate-950/60 p-4 rounded border border-slate-800/80 font-mono">
            <div>
              <div className="text-xs text-slate-500">Commodity</div>
              <div className="font-semibold text-white">{trade.commodityCode}</div>
              <div className="text-[11px] text-slate-400">{trade.commodityName}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Contract Quantity</div>
              <div className="font-semibold text-white tabular-nums">
                {trade.quantity.toLocaleString()} {trade.unit}
              </div>
              <div className="text-[11px] text-slate-400">@ ${trade.price.toFixed(2)} / {trade.unit}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Trade Notional</div>
              <div className="font-semibold text-white tabular-nums">
                ${trade.notionalValue.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-400">USD Equivalent</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Delivery Period</div>
              <div className="text-white text-xs">{trade.deliveryStartDate}</div>
              <div className="text-[11px] text-slate-400">to {trade.deliveryEndDate}</div>
            </div>
          </div>

          {/* Mark-to-Market Valuation Box */}
          <div className="bg-slate-950/40 p-4 rounded border border-slate-800">
            <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2 font-mono">
              Mark-to-Market (MtM) Valuation Breakdown
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 font-mono text-xs">
              <div>
                <span className="text-slate-500">Execution Price:</span>{' '}
                <span className="text-white">${trade.price.toFixed(2)}</span>
              </div>
              <div>
                <span className="text-slate-500">Current Benchmark Settle:</span>{' '}
                <span className="text-white">${benchmarkPrice.toFixed(2)}</span>
              </div>
              <div>
                <span className="text-slate-500">Current MtM P&amp;L:</span>{' '}
                <span className={`font-bold tabular-nums ${mtm >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {mtm >= 0 ? '+' : '-'}${Math.abs(mtm).toLocaleString()}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-slate-500 mt-2">
              Formula: {trade.buySell === 'BUY' ? 'Qty × (Market Settle − Trade Price)' : 'Qty × (Trade Price − Market Settle)'}.
            </p>
          </div>

          {/* Lifecycle Milestones: Physical Delivery & Settlement */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Delivery */}
            <div className="p-4 bg-slate-950/50 rounded border border-slate-800">
              <div className="flex items-center gap-2 mb-3 text-slate-300 font-semibold text-xs">
                <Truck className="w-4 h-4 text-amber-400" />
                Physical Delivery Record
              </div>
              {delivery ? (
                <div className="space-y-1.5 text-xs font-mono text-slate-400">
                  <div>Ticket: <span className="text-white">{delivery.ticketNumber}</span></div>
                  <div>Delivered Qty: <span className="text-white tabular-nums">{delivery.deliveredQuantity.toLocaleString()} {trade.unit}</span></div>
                  <div>Meter Variance: <span className={delivery.varianceQuantity !== 0 ? 'text-amber-400' : 'text-slate-400'}>{delivery.varianceQuantity} {trade.unit}</span></div>
                  <div>Terminal Location: <span className="text-slate-300">{trade.deliveryLocation}</span></div>
                  <div>Date Logged: <span className="text-white">{delivery.actualDate}</span></div>
                </div>
              ) : (
                <div className="text-xs text-slate-500 py-2">
                  No physical delivery logged yet (Status: {trade.status}).
                </div>
              )}
            </div>

            {/* Invoicing & Cash Settlement */}
            <div className="p-4 bg-slate-950/50 rounded border border-slate-800">
              <div className="flex items-center gap-2 mb-3 text-slate-300 font-semibold text-xs">
                <CreditCard className="w-4 h-4 text-emerald-400" />
                Invoicing &amp; Cash Settlement
              </div>
              {invoice ? (
                <div className="space-y-1.5 text-xs font-mono text-slate-400">
                  <div>Invoice Number: <span className="text-white">{invoice.invoiceNumber}</span></div>
                  <div>Type: <span className="text-slate-300">{invoice.invoiceType}</span></div>
                  <div>Invoiced Amount: <span className="text-white tabular-nums">${invoice.invoicedAmount.toLocaleString()}</span></div>
                  <div>Payment Status: <span className="text-amber-400 font-semibold">{invoice.status}</span></div>
                  {settlement && (
                    <div className="pt-2 border-t border-slate-800 text-emerald-400">
                      Settled via Fedwire: ${settlement.amountSettled.toLocaleString()} on {settlement.settlementDate}
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-xs text-slate-500 py-2">
                  No invoice issued yet.
                </div>
              )}
            </div>
          </div>

          {/* Trade Event Timeline */}
          <div>
            <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3 font-mono">
              Audit Event Trail ({tradeEvents.length} events logged)
            </h3>
            <div className="space-y-2 border-l-2 border-slate-800 pl-4 ml-2">
              {tradeEvents.map((ev, idx) => (
                <div key={idx} className="relative text-xs">
                  <div className="absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full bg-slate-700 border-2 border-slate-900" />
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-white">{ev.eventType}</span>
                    <span className="text-slate-500 font-mono text-[11px]">{ev.timestamp}</span>
                    <span className="text-slate-400 font-mono text-[11px]">by {ev.performedBy}</span>
                  </div>
                  <p className="text-slate-400 text-xs mt-0.5">{ev.comments}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 border-t border-slate-800 bg-slate-900/60 flex items-center justify-between text-xs text-slate-500 font-mono">
          <span>ETRM Entity Key: {trade.tradeId}</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded font-medium transition-colors"
          >
            Close Blotter Ticket
          </button>
        </div>
      </div>
    </div>
  );
};
