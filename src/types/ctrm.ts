export type BuySell = 'BUY' | 'SELL';
export type TradeType = 'PHYSICAL' | 'FINANCIAL';
export type TradeStatus = 'EXECUTED' | 'CONFIRMED' | 'DELIVERED' | 'INVOICED' | 'SETTLED' | 'CANCELLED';
export type AnomalySeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type ExceptionStatus = 'NEW' | 'INVESTIGATING' | 'RESOLVED' | 'DISMISSED';

export interface Commodity {
  code: string;
  name: string;
  sector: 'Oil' | 'Natural Gas' | 'Electricity';
  unitOfMeasure: string;
  benchmarkPrice: number;
  volatility: number;
}

export interface Counterparty {
  code: string;
  name: string;
  creditRating: string;
  creditLimit: number;
  country: string;
}

export interface Trade {
  id: number;
  tradeId: string;
  counterpartyCode: string;
  counterpartyName: string;
  commodityCode: string;
  commodityName: string;
  sector: 'Oil' | 'Natural Gas' | 'Electricity';
  unit: string;
  tradeType: TradeType;
  buySell: BuySell;
  quantity: number;
  price: number;
  notionalValue: number;
  currency: string;
  tradeDate: string;
  executionTimestamp: string;
  deliveryStartDate: string;
  deliveryEndDate: string;
  deliveryLocation: string;
  status: TradeStatus;
  traderId: string;
  book: string;
}

export interface TradeEvent {
  tradeId: string;
  eventType: string;
  fromStatus: string | null;
  toStatus: string;
  timestamp: string;
  performedBy: string;
  comments: string;
}

export interface DeliveryRecord {
  id: number;
  deliveryId: string;
  tradeId: string;
  scheduledDate: string;
  actualDate: string;
  deliveredQuantity: number;
  varianceQuantity: number;
  ticketNumber: string;
  status: string;
}

export interface Invoice {
  id: number;
  invoiceNumber: string;
  tradeId: string;
  counterpartyCode: string;
  invoiceType: 'RECEIVABLE' | 'PAYABLE';
  invoiceDate: string;
  dueDate: string;
  invoicedQuantity: number;
  invoicedAmount: number;
  status: 'ISSUED' | 'PARTIALLY_PAID' | 'PAID' | 'CANCELLED';
}

export interface Settlement {
  id: number;
  settlementRef: string;
  invoiceId: number;
  invoiceNumber: string;
  settlementDate: string;
  amountSettled: number;
  paymentMethod: string;
  reconciled: boolean;
}

export interface ValidationException {
  id: string;
  ruleCode: string;
  severity: AnomalySeverity;
  entityType: string;
  entityId: string;
  relatedEntityId?: string;
  description: string;
  suggestedAction: string;
  status: ExceptionStatus;
  detectedAt: string;
  resolutionNotes?: string;
}

export interface PositionMatrixItem {
  commodityCode: string;
  commodityName: string;
  sector: string;
  unit: string;
  benchmarkPrice: number;
  buyVolume: number;
  sellVolume: number;
  netPosition: number;
  openVolume: number;
  vwapBuy: number;
  vwapSell: number;
  realizedPnl: number;
  unrealizedPnl: number;
  totalCombinedPnl: number;
}

export interface CounterpartyExposureItem {
  counterpartyCode: string;
  counterpartyName: string;
  creditRating: string;
  creditLimit: number;
  positiveMtmExposure: number;
  netMtmExposure: number;
  outstandingReceivables: number;
  grossExposure: number;
  creditUtilizationPct: number;
  riskStatus: 'NORMAL' | 'WARNING' | 'BREACHED';
  openTradesCount: number;
  exposureRank: number;
}

export interface AgingBuckets {
  current0To30: number;
  pastDue31To60: number;
  pastDue61To90: number;
  pastDue90Plus: number;
  totalOutstanding: number;
}

export interface LifecycleSummary {
  totalTradesCount: number;
  activeTradesCount: number;
  totalTradedNotional: number;
  totalDeliveredQuantity: number;
  totalDeliveryVariance: number;
  totalInvoicedAmount: number;
  totalSettledCash: number;
  settlementCompletionRatePct: number;
  statusDistribution: Record<string, number>;
}
