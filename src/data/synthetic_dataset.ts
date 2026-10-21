import {
  Commodity,
  Counterparty,
  Trade,
  TradeEvent,
  DeliveryRecord,
  Invoice,
  Settlement,
  ValidationException,
} from '../types/ctrm';

export const COMMODITIES: Commodity[] = [
  { code: 'WTI_CRUDE', name: 'Crude Oil (WTI Cushing)', sector: 'Oil', unitOfMeasure: 'bbl', benchmarkPrice: 78.50, volatility: 0.28 },
  { code: 'BRENT_CRUDE', name: 'Brent Crude (North Sea)', sector: 'Oil', unitOfMeasure: 'bbl', benchmarkPrice: 82.40, volatility: 0.26 },
  { code: 'HENRY_HUB', name: 'Natural Gas (Henry Hub)', sector: 'Natural Gas', unitOfMeasure: 'MMBtu', benchmarkPrice: 2.85, volatility: 0.42 },
  { code: 'TTF_GAS', name: 'Dutch TTF Natural Gas', sector: 'Natural Gas', unitOfMeasure: 'MMBtu', benchmarkPrice: 11.20, volatility: 0.48 },
  { code: 'PJM_WEST', name: 'PJM Western Hub Power', sector: 'Electricity', unitOfMeasure: 'MWh', benchmarkPrice: 44.20, volatility: 0.55 },
  { code: 'ERCOT_NORTH', name: 'ERCOT North Hub Power', sector: 'Electricity', unitOfMeasure: 'MWh', benchmarkPrice: 38.75, volatility: 0.65 },
];

export const COUNTERPARTIES: Counterparty[] = [
  { code: 'GLENCORE', name: 'Glencore Commodities AG', creditRating: 'A-', creditLimit: 25000000, country: 'Switzerland' },
  { code: 'TRAFIGURA', name: 'Trafigura Group Pte Ltd', creditRating: 'BBB+', creditLimit: 22000000, country: 'Singapore' },
  { code: 'VITOL', name: 'Vitol Energy Corp', creditRating: 'A', creditLimit: 30000000, country: 'Netherlands' },
  { code: 'BP_TRADING', name: 'BP Products North America', creditRating: 'AA-', creditLimit: 40000000, country: 'United States' },
  { code: 'SHELL_ENERGY', name: 'Shell Energy Americas', creditRating: 'AA', creditLimit: 45000000, country: 'United States' },
  { code: 'CHEVRON_SUPPLY', name: 'Chevron Supply & Trading', creditRating: 'AA', creditLimit: 35000000, country: 'United States' },
  { code: 'ENGIE_POWER', name: 'Engie Global Markets', creditRating: 'BBB', creditLimit: 15000000, country: 'France' },
  { code: 'NEXTERA_ENERGY', name: 'NextEra Energy Marketing', creditRating: 'A-', creditLimit: 20000000, country: 'United States' },
];

// Linear congruential generator for reproducible deterministic client-side generation
function pseudoRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

export function generateSyntheticDataset(seed = 42) {
  const rand = pseudoRandom(seed);
  const refDate = new Date('2026-10-20T12:00:00Z');

  const trades: Trade[] = [];
  const events: TradeEvent[] = [];
  const deliveries: DeliveryRecord[] = [];
  const invoices: Invoice[] = [];
  const settlements: Settlement[] = [];

  const locations: Record<string, string> = {
    WTI_CRUDE: 'Cushing, OK Hub',
    BRENT_CRUDE: 'Sullom Voe Terminal',
    HENRY_HUB: 'Erath, LA Interconnect',
    TTF_GAS: 'Groningen Delivery Point',
    PJM_WEST: 'PJM PJM-W Interconnection',
    ERCOT_NORTH: 'ERCOT North 345kV Hub',
  };

  const traders = ['T_HENDERSON', 'T_VAZQUEZ', 'T_CHEN', 'T_KOWALSKI', 'T_PATEL'];
  let tradeSeq = 1000;

  for (let i = 0; i < 120; i++) {
    tradeSeq++;
    const tradeId = `TRD-2026-${tradeSeq}`;
    const cmd = COMMODITIES[Math.floor(rand() * COMMODITIES.length)];
    const cp = COUNTERPARTIES[Math.floor(rand() * COUNTERPARTIES.length)];
    const bs = rand() > 0.5 ? 'BUY' : 'SELL';
    const tradeType = rand() > 0.25 ? 'PHYSICAL' : 'FINANCIAL';
    const trader = traders[Math.floor(rand() * traders.length)];

    let qty = 10000;
    if (cmd.sector === 'Oil') {
      const qPool = [5000, 10000, 15000, 25000, 50000];
      qty = qPool[Math.floor(rand() * qPool.length)];
    } else if (cmd.sector === 'Natural Gas') {
      const qPool = [10000, 25000, 50000, 75000, 100000];
      qty = qPool[Math.floor(rand() * qPool.length)];
    } else {
      const qPool = [1000, 2500, 5000, 8000];
      qty = qPool[Math.floor(rand() * qPool.length)];
    }

    const spread = (rand() - 0.5) * 0.12;
    const px = Math.round(cmd.benchmarkPrice * (1 + spread) * 100) / 100;
    const notional = Math.round(qty * px * 100) / 100;

    const daysAgo = Math.floor(rand() * 55) + 3;
    const tradeDateObj = new Date(refDate.getTime() - daysAgo * 86400000);
    const delivStartObj = new Date(tradeDateObj.getTime() + (Math.floor(rand() * 10) + 5) * 86400000);
    const delivEndObj = new Date(delivStartObj.getTime() + (Math.floor(rand() * 7) + 3) * 86400000);

    let status: Trade['status'] = 'EXECUTED';
    if (delivEndObj.getTime() < refDate.getTime() - 15 * 86400000) {
      status = rand() > 0.2 ? 'SETTLED' : 'INVOICED';
    } else if (delivEndObj.getTime() < refDate.getTime()) {
      status = rand() > 0.4 ? 'INVOICED' : rand() > 0.3 ? 'DELIVERED' : 'SETTLED';
    } else if (delivStartObj.getTime() <= refDate.getTime() && refDate.getTime() <= delivEndObj.getTime()) {
      status = rand() > 0.5 ? 'CONFIRMED' : 'DELIVERED';
    } else {
      status = rand() > 0.5 ? 'EXECUTED' : 'CONFIRMED';
    }

    if (rand() < 0.03) {
      status = 'CANCELLED';
    }

    const tradeDateStr = tradeDateObj.toISOString().split('T')[0];
    const delivStartStr = delivStartObj.toISOString().split('T')[0];
    const delivEndStr = delivEndObj.toISOString().split('T')[0];
    const execTimestamp = `${tradeDateStr}T${String(Math.floor(rand() * 8) + 8).padStart(2, '0')}:${String(Math.floor(rand() * 59)).padStart(2, '0')}:00Z`;

    const trade: Trade = {
      id: i + 1,
      tradeId,
      counterpartyCode: cp.code,
      counterpartyName: cp.name,
      commodityCode: cmd.code,
      commodityName: cmd.name,
      sector: cmd.sector,
      unit: cmd.unitOfMeasure,
      tradeType,
      buySell: bs,
      quantity: qty,
      price: px,
      notionalValue: notional,
      currency: 'USD',
      tradeDate: tradeDateStr,
      executionTimestamp: execTimestamp,
      deliveryStartDate: delivStartStr,
      deliveryEndDate: delivEndStr,
      deliveryLocation: locations[cmd.code] || 'Hub Point',
      status,
      traderId: trader,
      book: `${cmd.sector.toUpperCase().replace(/\s+/g, '_')}_BOOK`,
    };
    trades.push(trade);

    // Lifecycle events
    events.push({
      tradeId,
      eventType: 'EXECUTION',
      fromStatus: null,
      toStatus: 'EXECUTED',
      timestamp: execTimestamp,
      performedBy: trader,
      comments: 'Trade executed via ICE/CME exchange or direct broker voice.',
    });

    if (status !== 'EXECUTED' && status !== 'CANCELLED') {
      events.push({
        tradeId,
        eventType: 'CONFIRMATION',
        fromStatus: 'EXECUTED',
        toStatus: 'CONFIRMED',
        timestamp: `${tradeDateStr}T17:30:00Z`,
        performedBy: 'MIDDLE_OFFICE',
        comments: 'Electronic confirmation matched with counterparty.',
      });
    }

    // Physical delivery
    if ((status === 'DELIVERED' || status === 'INVOICED' || status === 'SETTLED') && tradeType === 'PHYSICAL') {
      const delivId = `DEL-${tradeSeq}`;
      const variance = Math.round(qty * (rand() - 0.5) * 0.01 * 100) / 100;
      const deliveredQty = Math.round((qty + variance) * 100) / 100;
      deliveries.push({
        id: deliveries.length + 1,
        deliveryId: delivId,
        tradeId,
        scheduledDate: delivStartStr,
        actualDate: delivEndStr,
        deliveredQuantity: deliveredQty,
        varianceQuantity: variance,
        ticketNumber: `TK-${delivId}-MTR`,
        status: 'DELIVERED',
      });
      events.push({
        tradeId,
        eventType: 'DELIVERY_SCHEDULED',
        fromStatus: 'CONFIRMED',
        toStatus: 'DELIVERED',
        timestamp: `${delivEndStr}T23:59:00Z`,
        performedBy: 'OPERATIONS_DESK',
        comments: `Physical delivery verified at terminal meter ${locations[cmd.code]}.`,
      });
    }

    // Invoices
    if (status === 'INVOICED' || status === 'SETTLED') {
      const invNum = `INV-2026-${tradeSeq}`;
      const invDateObj = new Date(delivEndObj.getTime() + 2 * 86400000);
      const dueDateObj = new Date(invDateObj.getTime() + 20 * 86400000);

      invoices.push({
        id: invoices.length + 1,
        invoiceNumber: invNum,
        tradeId,
        counterpartyCode: cp.code,
        invoiceType: bs === 'SELL' ? 'RECEIVABLE' : 'PAYABLE',
        invoiceDate: invDateObj.toISOString().split('T')[0],
        dueDate: dueDateObj.toISOString().split('T')[0],
        invoicedQuantity: qty,
        invoicedAmount: notional,
        status: status === 'SETTLED' ? 'PAID' : 'ISSUED',
      });
      events.push({
        tradeId,
        eventType: 'INVOICE_GENERATED',
        fromStatus: 'DELIVERED',
        toStatus: 'INVOICED',
        timestamp: `${invDateObj.toISOString().split('T')[0]}T09:00:00Z`,
        performedBy: 'SETTLEMENT_DESK',
        comments: `Commercial invoice ${invNum} dispatched to counterparty treasury.`,
      });
    }

    // Settlements
    if (status === 'SETTLED') {
      const settleRef = `STL-${tradeSeq}`;
      const settleDateObj = new Date(delivEndObj.getTime() + (Math.floor(rand() * 10) + 12) * 86400000);
      settlements.push({
        id: settlements.length + 1,
        settlementRef: settleRef,
        invoiceId: invoices.length,
        invoiceNumber: `INV-2026-${tradeSeq}`,
        settlementDate: settleDateObj.toISOString().split('T')[0],
        amountSettled: notional,
        paymentMethod: 'FEDWIRE_USD',
        reconciled: true,
      });
      events.push({
        tradeId,
        eventType: 'SETTLEMENT_RECEIVED',
        fromStatus: 'INVOICED',
        toStatus: 'SETTLED',
        timestamp: `${settleDateObj.toISOString().split('T')[0]}T14:15:00Z`,
        performedBy: 'TREASURY_OPS',
        comments: `Cash settlement confirmed via Fedwire reference ${settleRef}.`,
      });
    }
  }

  // -------------------------------------------------------------
  // DELIBERATE ANOMALIES FOR SURVEILLANCE DEMONSTRATION
  // -------------------------------------------------------------
  // 1. Duplicate Trade
  const dupOrigin = trades[10];
  tradeSeq++;
  const dupTrade: Trade = {
    ...dupOrigin,
    id: trades.length + 1,
    tradeId: `TRD-2026-${tradeSeq}`,
    executionTimestamp: dupOrigin.executionTimestamp.replace(':00Z', ':45Z'),
    status: 'EXECUTED',
  };
  trades.push(dupTrade);

  // 2. Deliberate Price Spike
  trades[22].price = Math.round(trades[22].price * 1.85 * 100) / 100;
  trades[22].notionalValue = Math.round(trades[22].quantity * trades[22].price * 100) / 100;

  // 3. Deliberate Missing Delivery
  trades[35].tradeType = 'PHYSICAL';
  trades[35].status = 'CONFIRMED';
  trades[35].deliveryEndDate = new Date(refDate.getTime() - 8 * 86400000).toISOString().split('T')[0];

  // 4. Invoiced without delivery
  trades[45].status = 'INVOICED';
  invoices.push({
    id: invoices.length + 1,
    invoiceNumber: 'INV-2026-ANOM-45',
    tradeId: trades[45].tradeId,
    counterpartyCode: trades[45].counterpartyCode,
    invoiceType: trades[45].buySell === 'SELL' ? 'RECEIVABLE' : 'PAYABLE',
    invoiceDate: new Date(refDate.getTime() - 5 * 86400000).toISOString().split('T')[0],
    dueDate: new Date(refDate.getTime() + 15 * 86400000).toISOString().split('T')[0],
    invoicedQuantity: trades[45].quantity,
    invoicedAmount: trades[45].notionalValue,
    status: 'ISSUED',
  });

  // 5. Settlement underpaid discrepancy
  if (settlements.length > 5) {
    settlements[3].amountSettled = Math.round((settlements[3].amountSettled - 8450) * 100) / 100;
  }

  return {
    metadata: {
      syntheticDisclaimer: 'SYNTHETIC DATA — FOR DEMO & ETRM/CTRM CONSULTING EVALUATION ONLY',
      asOfDate: '2026-10-20',
      totalTrades: trades.length,
    },
    commodities: COMMODITIES,
    counterparties: COUNTERPARTIES,
    trades,
    events,
    deliveries,
    invoices,
    settlements,
  };
}
