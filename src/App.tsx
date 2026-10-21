import React, { useState, useMemo } from 'react';
import { generateSyntheticDataset, COMMODITIES, COUNTERPARTIES } from './data/synthetic_dataset';
import {
  calculateCommodityPositions,
  calculateUnrealizedPnl,
  calculateRealizedPnl,
  calculateCounterpartyExposure,
  calculateLifecycleSummary,
  calculateInvoiceAging,
  detectAnomalies,
} from './analytics/ctrm_engine';
import { Trade, ExceptionStatus, ValidationException } from './types/ctrm';
import { Header } from './components/Header';
import { KpiRibbon } from './components/KpiRibbon';
import { ExecutiveOverview } from './components/ExecutiveOverview';
import { TradeBlotter } from './components/TradeBlotter';
import { RiskMatrix } from './components/RiskMatrix';
import { LifecycleReconciliation } from './components/LifecycleReconciliation';
import { ExceptionQueue } from './components/ExceptionQueue';
import { SqlWorkbench } from './components/SqlWorkbench';
import { TradeDetailModal } from './components/TradeDetailModal';
import { NewTradeModal } from './components/NewTradeModal';

export default function App() {
  // Load baseline synthetic data
  const initialData = useMemo(() => generateSyntheticDataset(42), []);
  const [trades, setTrades] = useState<Trade[]>(initialData.trades);
  const [deliveries, setDeliveries] = useState(initialData.deliveries);
  const [invoices, setInvoices] = useState(initialData.invoices);
  const [settlements, setSettlements] = useState(initialData.settlements);
  const [activeTab, setActiveTab] = useState<string>('overview');

  // Benchmark prices dictionary
  const benchmarkPrices = useMemo(() => {
    const dict: Record<string, number> = {};
    COMMODITIES.forEach((c) => {
      dict[c.code] = c.benchmarkPrice;
    });
    return dict;
  }, []);

  // Compute analytics dynamically based on current trades state
  const unrealizedRes = useMemo(
    () => calculateUnrealizedPnl(trades, benchmarkPrices),
    [trades, benchmarkPrices]
  );
  const realizedRes = useMemo(() => calculateRealizedPnl(trades), [trades]);

  const commodityPositions = useMemo(
    () =>
      calculateCommodityPositions(
        COMMODITIES,
        trades,
        benchmarkPrices,
        realizedRes.byCommodity,
        unrealizedRes.byCommodity
      ),
    [trades, benchmarkPrices, realizedRes, unrealizedRes]
  );

  const counterpartyExposures = useMemo(
    () => calculateCounterpartyExposure(COUNTERPARTIES, trades, invoices, settlements, benchmarkPrices),
    [trades, invoices, settlements, benchmarkPrices]
  );

  const lifecycleSummary = useMemo(
    () => calculateLifecycleSummary(trades, deliveries, invoices, settlements),
    [trades, deliveries, invoices, settlements]
  );

  const invoiceAging = useMemo(
    () => calculateInvoiceAging(invoices, settlements, '2026-10-20'),
    [invoices, settlements]
  );

  // Anomaly exceptions state with interactive resolution
  const [exceptions, setExceptions] = useState<ValidationException[]>(() =>
    detectAnomalies(trades, deliveries, invoices, settlements, benchmarkPrices, '2026-10-20')
  );

  // Selected trade for modal drill-down
  const [selectedTrade, setSelectedTrade] = useState<Trade | null>(null);
  const [isNewTradeModalOpen, setIsNewTradeModalOpen] = useState(false);

  // Add new trade ticket
  const handleAddTrade = (newTrade: Trade) => {
    setTrades((prev) => [newTrade, ...prev]);
    // Re-screen anomalies with new trade included
    setTimeout(() => {
      setExceptions(detectAnomalies([newTrade, ...trades], deliveries, invoices, settlements, benchmarkPrices));
    }, 100);
  };

  // Update exception status
  const handleUpdateExceptionStatus = (id: string, newStatus: ExceptionStatus, notes?: string) => {
    setExceptions((prev) =>
      prev.map((ex) => (ex.id === id ? { ...ex, status: newStatus, resolutionNotes: notes ?? ex.resolutionNotes } : ex))
    );
  };

  // CSV Export for Blotter
  const handleExportCsv = () => {
    const headers = [
      'Trade ID',
      'Date',
      'Counterparty',
      'Commodity',
      'Side',
      'Type',
      'Quantity',
      'Price',
      'Notional (USD)',
      'Delivery Location',
      'Status',
    ];
    const rows = trades.map((t) => [
      t.tradeId,
      t.tradeDate,
      t.counterpartyCode,
      t.commodityCode,
      t.buySell,
      t.tradeType,
      t.quantity,
      t.price,
      t.notionalValue,
      `"${t.deliveryLocation}"`,
      t.status,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `ctrm_trades_export_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const grossExposureTotal = useMemo(
    () => counterpartyExposures.reduce((acc, cp) => acc + cp.grossExposure, 0),
    [counterpartyExposures]
  );
  const settledTradesCount = useMemo(
    () => trades.filter((t) => t.status === 'SETTLED').length,
    [trades]
  );
  const activeExceptionsCount = useMemo(
    () => exceptions.filter((ex) => ex.status !== 'RESOLVED' && ex.status !== 'DISMISSED').length,
    [exceptions]
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Navigation Bar */}
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenNewTrade={() => setIsNewTradeModalOpen(true)}
        onExportCsv={handleExportCsv}
      />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* KPI Summary Ribbon */}
        <KpiRibbon
          totalNotional={lifecycleSummary.totalTradedNotional}
          realizedPnl={realizedRes.totalRealizedPnl}
          unrealizedPnl={unrealizedRes.totalUnrealizedPnl}
          grossExposure={grossExposureTotal}
          completionRate={lifecycleSummary.settlementCompletionRatePct}
          activeExceptionsCount={activeExceptionsCount}
          settledCount={settledTradesCount}
        />

        {/* Tab View Router */}
        {activeTab === 'overview' && (
          <ExecutiveOverview
            commodityPositions={commodityPositions}
            trades={trades}
            counterpartyExposures={counterpartyExposures}
            onNavigateTab={setActiveTab}
            onSelectTrade={(t) => setSelectedTrade(t)}
          />
        )}

        {activeTab === 'blotter' && (
          <TradeBlotter trades={trades} onSelectTrade={(t) => setSelectedTrade(t)} />
        )}

        {activeTab === 'risk' && (
          <RiskMatrix
            counterpartyExposures={counterpartyExposures}
            trades={trades}
            benchmarkPrices={benchmarkPrices}
          />
        )}

        {activeTab === 'lifecycle' && (
          <LifecycleReconciliation
            summary={lifecycleSummary}
            aging={invoiceAging}
            invoices={invoices}
            deliveries={deliveries}
          />
        )}

        {activeTab === 'exceptions' && (
          <ExceptionQueue
            exceptions={exceptions}
            onUpdateStatus={handleUpdateExceptionStatus}
          />
        )}

        {activeTab === 'sql' && (
          <SqlWorkbench
            trades={trades}
            counterpartyExposures={counterpartyExposures}
            commodityPositions={commodityPositions}
          />
        )}
      </main>

      {/* Trade Drill-down Modal */}
      {selectedTrade && (
        <TradeDetailModal
          trade={selectedTrade}
          events={initialData.events}
          delivery={deliveries.find((d) => d.tradeId === selectedTrade.tradeId)}
          invoice={invoices.find((inv) => inv.tradeId === selectedTrade.tradeId)}
          settlement={settlements.find((s) => s.invoiceNumber === `INV-2026-${selectedTrade.id + 1000}`)}
          benchmarkPrice={benchmarkPrices[selectedTrade.commodityCode] || selectedTrade.price}
          onClose={() => setSelectedTrade(null)}
        />
      )}

      {/* Simulate New Trade Modal */}
      {isNewTradeModalOpen && (
        <NewTradeModal
          commodities={COMMODITIES}
          counterparties={COUNTERPARTIES}
          onAddTrade={handleAddTrade}
          onClose={() => setIsNewTradeModalOpen(false)}
        />
      )}

      {/* Institutional Footer */}
      <footer className="border-t border-slate-900 bg-slate-950 py-6 text-xs text-slate-500 font-mono">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 bg-amber-500 rounded-sm" />
            <span>Commodity Trading &amp; Risk Analytics Platform · CMART Solutions Consulting Portfolio</span>
          </div>
          <div className="flex items-center gap-4 text-[11px]">
            <span>PostgreSQL Schema Ready</span>
            <span>·</span>
            <span>Python / SQLAlchemy Core</span>
            <span>·</span>
            <span>Automated Pytest Suite (12 Tests Passing)</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
