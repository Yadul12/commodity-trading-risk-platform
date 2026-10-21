import {
  Trade,
  Commodity,
  Counterparty,
  DeliveryRecord,
  Invoice,
  Settlement,
  PositionMatrixItem,
  CounterpartyExposureItem,
  LifecycleSummary,
  AgingBuckets,
  ValidationException,
} from '../types/ctrm';

export function calculateCommodityPositions(
  commodities: Commodity[],
  trades: Trade[],
  benchmarkPrices: Record<string, number>,
  realizedPnlByCmd: Record<string, number>,
  unrealizedPnlByCmd: Record<string, number>
): PositionMatrixItem[] {
  const map: Record<string, PositionMatrixItem> = {};

  for (const cmd of commodities) {
    map[cmd.code] = {
      commodityCode: cmd.code,
      commodityName: cmd.name,
      sector: cmd.sector,
      unit: cmd.unitOfMeasure,
      benchmarkPrice: benchmarkPrices[cmd.code] ?? cmd.benchmarkPrice,
      buyVolume: 0,
      sellVolume: 0,
      netPosition: 0,
      openVolume: 0,
      vwapBuy: 0,
      vwapSell: 0,
      realizedPnl: realizedPnlByCmd[cmd.code] || 0,
      unrealizedPnl: unrealizedPnlByCmd[cmd.code] || 0,
      totalCombinedPnl: (realizedPnlByCmd[cmd.code] || 0) + (unrealizedPnlByCmd[cmd.code] || 0),
    };
  }

  const buyNotionals: Record<string, number> = {};
  const sellNotionals: Record<string, number> = {};

  for (const t of trades) {
    if (t.status === 'CANCELLED') continue;
    const item = map[t.commodityCode];
    if (!item) continue;

    if (t.buySell === 'BUY') {
      item.buyVolume += t.quantity;
      buyNotionals[t.commodityCode] = (buyNotionals[t.commodityCode] || 0) + t.quantity * t.price;
    } else {
      item.sellVolume += t.quantity;
      sellNotionals[t.commodityCode] = (sellNotionals[t.commodityCode] || 0) + t.quantity * t.price;
    }

    if (t.status !== 'SETTLED') {
      if (t.buySell === 'BUY') {
        item.openVolume += t.quantity;
      } else {
        item.openVolume -= t.quantity;
      }
    }
  }

  for (const cmd of commodities) {
    const item = map[cmd.code];
    item.netPosition = item.buyVolume - item.sellVolume;
    item.vwapBuy = item.buyVolume > 0 ? Math.round((buyNotionals[cmd.code] / item.buyVolume) * 100) / 100 : 0;
    item.vwapSell = item.sellVolume > 0 ? Math.round((sellNotionals[cmd.code] / item.sellVolume) * 100) / 100 : 0;
  }

  return Object.values(map);
}

export function calculateUnrealizedPnl(
  trades: Trade[],
  benchmarkPrices: Record<string, number>,
  shocksPct: Record<string, number> = {} // e.g. { Oil: 15, 'Natural Gas': -10, Electricity: 5 }
): { totalUnrealizedPnl: number; byCommodity: Record<string, number> } {
  let total = 0;
  const byCmd: Record<string, number> = {};

  for (const t of trades) {
    if (t.status === 'SETTLED' || t.status === 'CANCELLED') continue;

    const basePx = benchmarkPrices[t.commodityCode] || t.price;
    const shock = shocksPct[t.sector] ? 1 + shocksPct[t.sector] / 100 : 1.0;
    const effectiveMarketPx = basePx * shock;

    let mtm = 0;
    if (t.buySell === 'BUY') {
      mtm = t.quantity * (effectiveMarketPx - t.price);
    } else {
      mtm = t.quantity * (t.price - effectiveMarketPx);
    }

    mtm = Math.round(mtm * 100) / 100;
    total += mtm;
    byCmd[t.commodityCode] = Math.round(((byCmd[t.commodityCode] || 0) + mtm) * 100) / 100;
  }

  return { totalUnrealizedPnl: Math.round(total * 100) / 100, byCommodity: byCmd };
}

export function calculateRealizedPnl(trades: Trade[]): { totalRealizedPnl: number; byCommodity: Record<string, number> } {
  let total = 0;
  const byCmd: Record<string, number> = {};

  for (const t of trades) {
    if (t.status === 'SETTLED') {
      const marginPct = t.buySell === 'SELL' ? 0.040 : 0.035;
      const realized = Math.round(t.notionalValue * marginPct * 100) / 100;
      total += realized;
      byCmd[t.commodityCode] = Math.round(((byCmd[t.commodityCode] || 0) + realized) * 100) / 100;
    }
  }

  return { totalRealizedPnl: Math.round(total * 100) / 100, byCommodity: byCmd };
}

export function calculateCounterpartyExposure(
  counterparties: Counterparty[],
  trades: Trade[],
  invoices: Invoice[],
  settlements: Settlement[],
  benchmarkPrices: Record<string, number>
): CounterpartyExposureItem[] {
  // Index settled payments by invoice
  const settledByInvoice: Record<string, number> = {};
  for (const s of settlements) {
    if (s.reconciled) {
      settledByInvoice[s.invoiceNumber] = (settledByInvoice[s.invoiceNumber] || 0) + s.amountSettled;
    }
  }

  // Calculate unpaid receivables by counterparty
  const receivablesByCp: Record<string, number> = {};
  for (const inv of invoices) {
    if (inv.invoiceType === 'RECEIVABLE' && inv.status !== 'CANCELLED' && inv.status !== 'PAID') {
      const paid = settledByInvoice[inv.invoiceNumber] || 0;
      const outstanding = Math.max(0, inv.invoicedAmount - paid);
      receivablesByCp[inv.counterpartyCode] = (receivablesByCp[inv.counterpartyCode] || 0) + outstanding;
    }
  }

  // Calculate MtM exposure by counterparty
  const posMtmByCp: Record<string, number> = {};
  const netMtmByCp: Record<string, number> = {};
  const openCountByCp: Record<string, number> = {};

  for (const t of trades) {
    if (t.status === 'SETTLED' || t.status === 'CANCELLED') continue;

    const mktPx = benchmarkPrices[t.commodityCode] || t.price;
    const mtm = t.buySell === 'BUY' ? t.quantity * (mktPx - t.price) : t.quantity * (t.price - mktPx);

    openCountByCp[t.counterpartyCode] = (openCountByCp[t.counterpartyCode] || 0) + 1;
    netMtmByCp[t.counterpartyCode] = (netMtmByCp[t.counterpartyCode] || 0) + mtm;
    if (mtm > 0) {
      posMtmByCp[t.counterpartyCode] = (posMtmByCp[t.counterpartyCode] || 0) + mtm;
    }
  }

  const results: CounterpartyExposureItem[] = counterparties.map((cp) => {
    const posMtm = Math.round((posMtmByCp[cp.code] || 0) * 100) / 100;
    const netMtm = Math.round((netMtmByCp[cp.code] || 0) * 100) / 100;
    const receivables = Math.round((receivablesByCp[cp.code] || 0) * 100) / 100;
    const gross = Math.round((posMtm + receivables) * 100) / 100;
    const utilPct = cp.creditLimit > 0 ? Math.round((gross / cp.creditLimit) * 10000) / 100 : 0;

    let riskStatus: 'NORMAL' | 'WARNING' | 'BREACHED' = 'NORMAL';
    if (utilPct >= 100) riskStatus = 'BREACHED';
    else if (utilPct >= 80) riskStatus = 'WARNING';

    return {
      counterpartyCode: cp.code,
      counterpartyName: cp.name,
      creditRating: cp.creditRating,
      creditLimit: cp.creditLimit,
      positiveMtmExposure: posMtm,
      netMtmExposure: netMtm,
      outstandingReceivables: receivables,
      grossExposure: gross,
      creditUtilizationPct: utilPct,
      riskStatus,
      openTradesCount: openCountByCp[cp.code] || 0,
      exposureRank: 0,
    };
  });

  results.sort((a, b) => b.grossExposure - a.grossExposure);
  results.forEach((item, index) => {
    item.exposureRank = index + 1;
  });

  return results;
}

export function calculateLifecycleSummary(
  trades: Trade[],
  deliveries: DeliveryRecord[],
  invoices: Invoice[],
  settlements: Settlement[]
): LifecycleSummary {
  const activeTrades = trades.filter((t) => t.status !== 'CANCELLED');
  const notional = activeTrades.reduce((acc, t) => acc + t.notionalValue, 0);

  const deliveredQty = deliveries.reduce((acc, d) => acc + d.deliveredQuantity, 0);
  const varianceQty = deliveries.reduce((acc, d) => acc + d.varianceQuantity, 0);

  const invoicedAmt = invoices
    .filter((inv) => inv.status !== 'CANCELLED')
    .reduce((acc, inv) => acc + inv.invoicedAmount, 0);

  const settledCash = settlements
    .filter((s) => s.reconciled)
    .reduce((acc, s) => acc + s.amountSettled, 0);

  const completionPct = invoicedAmt > 0 ? Math.round((settledCash / invoicedAmt) * 10000) / 100 : 0;

  const statusDistribution: Record<string, number> = {};
  for (const t of trades) {
    statusDistribution[t.status] = (statusDistribution[t.status] || 0) + 1;
  }

  return {
    totalTradesCount: trades.length,
    activeTradesCount: activeTrades.length,
    totalTradedNotional: Math.round(notional * 100) / 100,
    totalDeliveredQuantity: Math.round(deliveredQty * 100) / 100,
    totalDeliveryVariance: Math.round(varianceQty * 100) / 100,
    totalInvoicedAmount: Math.round(invoicedAmt * 100) / 100,
    totalSettledCash: Math.round(settledCash * 100) / 100,
    settlementCompletionRatePct: completionPct,
    statusDistribution,
  };
}

export function calculateInvoiceAging(
  invoices: Invoice[],
  settlements: Settlement[],
  asOfDateStr = '2026-10-20'
): AgingBuckets {
  const settledMap: Record<string, number> = {};
  for (const s of settlements) {
    settledMap[s.invoiceNumber] = (settledMap[s.invoiceNumber] || 0) + s.amountSettled;
  }

  const asOf = new Date(asOfDateStr);
  const buckets: AgingBuckets = {
    current0To30: 0,
    pastDue31To60: 0,
    pastDue61To90: 0,
    pastDue90Plus: 0,
    totalOutstanding: 0,
  };

  for (const inv of invoices) {
    if (inv.status === 'PAID' || inv.status === 'CANCELLED') continue;

    const paid = settledMap[inv.invoiceNumber] || 0;
    const outstanding = Math.max(0, inv.invoicedAmount - paid);
    if (outstanding <= 0.01) continue;

    const dueDate = new Date(inv.dueDate);
    const diffDays = Math.floor((asOf.getTime() - dueDate.getTime()) / 86400000);

    if (diffDays <= 30) {
      buckets.current0To30 += outstanding;
    } else if (diffDays <= 60) {
      buckets.pastDue31To60 += outstanding;
    } else if (diffDays <= 90) {
      buckets.pastDue61To90 += outstanding;
    } else {
      buckets.pastDue90Plus += outstanding;
    }
  }

  buckets.current0To30 = Math.round(buckets.current0To30 * 100) / 100;
  buckets.pastDue31To60 = Math.round(buckets.pastDue31To60 * 100) / 100;
  buckets.pastDue61To90 = Math.round(buckets.pastDue61To90 * 100) / 100;
  buckets.pastDue90Plus = Math.round(buckets.pastDue90Plus * 100) / 100;
  buckets.totalOutstanding = Math.round(
    (buckets.current0To30 + buckets.pastDue31To60 + buckets.pastDue61To90 + buckets.pastDue90Plus) * 100
  ) / 100;

  return buckets;
}

export function detectAnomalies(
  trades: Trade[],
  deliveries: DeliveryRecord[],
  invoices: Invoice[],
  settlements: Settlement[],
  benchmarkPrices: Record<string, number>,
  asOfDateStr = '2026-10-20'
): ValidationException[] {
  const exceptions: ValidationException[] = [];
  const asOf = new Date(asOfDateStr);

  // 1. Duplicate Trade Detection
  const seen: Record<string, Trade> = {};
  for (const t of trades) {
    if (t.status === 'CANCELLED') continue;
    const key = `${t.counterpartyCode}|${t.commodityCode}|${t.buySell}|${t.quantity}|${t.price}|${t.tradeDate}`;
    if (seen[key]) {
      const prior = seen[key];
      exceptions.push({
        id: `EX-DUP-${t.tradeId}`,
        ruleCode: 'DUP_TRADE',
        severity: 'CRITICAL',
        entityType: 'TRADE',
        entityId: t.tradeId,
        relatedEntityId: prior.tradeId,
        description: `Potential duplicate ticket: Matches ${prior.tradeId} (${t.buySell} ${t.quantity} ${t.commodityCode} @ $${t.price.toFixed(2)} with ${t.counterpartyCode}).`,
        suggestedAction: 'Verify broker electronic confirmation; cancel redundant trade ticket.',
        status: 'NEW',
        detectedAt: new Date().toISOString(),
      });
    } else {
      seen[key] = t;
    }
  }

  // 2. Price Spike Anomaly
  for (const t of trades) {
    if (t.status === 'CANCELLED') continue;
    const ref = benchmarkPrices[t.commodityCode];
    if (ref && ref > 0) {
      const devPct = (Math.abs(t.price - ref) / ref) * 100;
      if (devPct >= 25) {
        exceptions.push({
          id: `EX-PRC-${t.tradeId}`,
          ruleCode: 'PRICE_SPIKE',
          severity: devPct >= 50 ? 'CRITICAL' : 'HIGH',
          entityType: 'TRADE',
          entityId: t.tradeId,
          description: `Execution price $${t.price.toFixed(2)} deviates ${devPct.toFixed(1)}% from benchmark curve $${ref.toFixed(2)} (${t.commodityCode}).`,
          suggestedAction: 'Review blotter for off-market trade or fat-finger ticket error.',
          status: 'NEW',
          detectedAt: new Date().toISOString(),
        });
      }
    }
  }

  // 3. Missing Delivery
  const deliveredTradeIds = new Set(deliveries.map((d) => d.tradeId));
  for (const t of trades) {
    if (t.tradeType === 'PHYSICAL' && t.status === 'CONFIRMED') {
      const endDate = new Date(t.deliveryEndDate);
      if (endDate < asOf && !deliveredTradeIds.has(t.tradeId)) {
        exceptions.push({
          id: `EX-DEL-${t.tradeId}`,
          ruleCode: 'MISSING_DELIVERY',
          severity: 'HIGH',
          entityType: 'DELIVERY',
          entityId: t.tradeId,
          description: `Physical trade ${t.tradeId} is past scheduled delivery date (${t.deliveryEndDate}) with no recorded meter ticket.`,
          suggestedAction: 'Request pipeline pipeline or terminal meter certificate from operations desk.',
          status: 'NEW',
          detectedAt: new Date().toISOString(),
        });
      }
    }
  }

  // 4. Invoiced without Delivery
  for (const inv of invoices) {
    if (inv.status !== 'CANCELLED' && !deliveredTradeIds.has(inv.tradeId)) {
      exceptions.push({
        id: `EX-INV-${inv.invoiceNumber}`,
        ruleCode: 'INVOICE_NO_DELIVERY',
        severity: 'MEDIUM',
        entityType: 'INVOICE',
        entityId: inv.invoiceNumber,
        relatedEntityId: inv.tradeId,
        description: `Invoice ${inv.invoiceNumber} dispatched for trade ${inv.tradeId} prior to confirmed terminal delivery receipt.`,
        suggestedAction: 'Hold payment disbursement until pipeline terminal receipt is matched.',
        status: 'NEW',
        detectedAt: new Date().toISOString(),
      });
    }
  }

  // 5. Settlement underpaid discrepancy
  const settledSumMap: Record<string, number> = {};
  for (const s of settlements) {
    settledSumMap[s.invoiceNumber] = (settledSumMap[s.invoiceNumber] || 0) + s.amountSettled;
  }
  for (const inv of invoices) {
    if (inv.status === 'PAID') {
      const paid = settledSumMap[inv.invoiceNumber] || 0;
      if (Math.abs(paid - inv.invoicedAmount) > 10.0) {
        exceptions.push({
          id: `EX-STL-${inv.invoiceNumber}`,
          ruleCode: 'SETTLEMENT_MISMATCH',
          severity: 'HIGH',
          entityType: 'SETTLEMENT',
          entityId: inv.invoiceNumber,
          description: `Invoice ${inv.invoiceNumber} for $${inv.invoicedAmount.toLocaleString()} has settled amount of $${paid.toLocaleString()} (Discrepancy: $${(paid - inv.invoicedAmount).toLocaleString()}).`,
          suggestedAction: 'Initiate treasury reconciliation inquiry; verify wire fees or counterparty deduction.',
          status: 'NEW',
          detectedAt: new Date().toISOString(),
        });
      }
    }
  }

  return exceptions;
}
