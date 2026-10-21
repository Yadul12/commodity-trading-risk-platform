import React, { useState } from 'react';
import { X, PlusCircle, Check } from 'lucide-react';
import { Commodity, Counterparty, Trade, BuySell, TradeType } from '../types/ctrm';

interface NewTradeModalProps {
  commodities: Commodity[];
  counterparties: Counterparty[];
  onAddTrade: (newTrade: Trade) => void;
  onClose: () => void;
}

export const NewTradeModal: React.FC<NewTradeModalProps> = ({
  commodities,
  counterparties,
  onAddTrade,
  onClose,
}) => {
  const [selectedCommodityCode, setSelectedCommodityCode] = useState(commodities[0].code);
  const [selectedCounterpartyCode, setSelectedCounterpartyCode] = useState(counterparties[0].code);
  const [buySell, setBuySell] = useState<BuySell>('BUY');
  const [tradeType, setTradeType] = useState<TradeType>('PHYSICAL');
  const [quantity, setQuantity] = useState(10000);
  const [price, setPrice] = useState(commodities[0].benchmarkPrice);
  const [traderId, setTraderId] = useState('T_HENDERSON');

  const selectedCommodity = commodities.find((c) => c.code === selectedCommodityCode) || commodities[0];
  const selectedCounterparty = counterparties.find((cp) => cp.code === selectedCounterpartyCode) || counterparties[0];
  const notional = Math.round(quantity * price * 100) / 100;

  const handleCommodityChange = (code: string) => {
    setSelectedCommodityCode(code);
    const cmd = commodities.find((c) => c.code === code);
    if (cmd) {
      setPrice(cmd.benchmarkPrice);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const tradeSeq = Math.floor(Math.random() * 9000) + 1000;
    const todayStr = '2026-10-20';

    const newTrade: Trade = {
      id: Date.now(),
      tradeId: `TRD-2026-${tradeSeq}`,
      counterpartyCode: selectedCounterparty.code,
      counterpartyName: selectedCounterparty.name,
      commodityCode: selectedCommodity.code,
      commodityName: selectedCommodity.name,
      sector: selectedCommodity.sector,
      unit: selectedCommodity.unitOfMeasure,
      tradeType,
      buySell,
      quantity,
      price,
      notionalValue: notional,
      currency: 'USD',
      tradeDate: todayStr,
      executionTimestamp: `${todayStr}T14:30:00Z`,
      deliveryStartDate: '2026-10-25',
      deliveryEndDate: '2026-11-05',
      deliveryLocation: `${selectedCommodity.sector} Delivery Hub`,
      status: 'EXECUTED',
      traderId,
      book: `${selectedCommodity.sector.toUpperCase()}_BOOK`,
    };

    onAddTrade(newTrade);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-lg max-w-lg w-full shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-900/60">
          <div className="flex items-center gap-2">
            <PlusCircle className="w-4 h-4 text-amber-400" />
            <h2 className="text-base font-bold text-white font-mono">Simulate New Commodity Trade</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs font-mono">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-slate-400 block mb-1">Trade Side</label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-950 rounded border border-slate-800">
                <button
                  type="button"
                  onClick={() => setBuySell('BUY')}
                  className={`py-1 text-center rounded font-bold transition-colors ${
                    buySell === 'BUY' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  BUY
                </button>
                <button
                  type="button"
                  onClick={() => setBuySell('SELL')}
                  className={`py-1 text-center rounded font-bold transition-colors ${
                    buySell === 'SELL' ? 'bg-rose-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  SELL
                </button>
              </div>
            </div>

            <div>
              <label className="text-slate-400 block mb-1">Contract Type</label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-950 rounded border border-slate-800">
                <button
                  type="button"
                  onClick={() => setTradeType('PHYSICAL')}
                  className={`py-1 text-center rounded font-bold transition-colors ${
                    tradeType === 'PHYSICAL' ? 'bg-amber-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  PHYSICAL
                </button>
                <button
                  type="button"
                  onClick={() => setTradeType('FINANCIAL')}
                  className={`py-1 text-center rounded font-bold transition-colors ${
                    tradeType === 'FINANCIAL' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  FINANCIAL
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="text-slate-400 block mb-1">Commodity Contract</label>
            <select
              value={selectedCommodityCode}
              onChange={(e) => handleCommodityChange(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-white focus:outline-none focus:border-amber-400"
            >
              {commodities.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name} (${c.benchmarkPrice.toFixed(2)} / {c.unitOfMeasure})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-slate-400 block mb-1">Counterparty</label>
            <select
              value={selectedCounterpartyCode}
              onChange={(e) => setSelectedCounterpartyCode(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-white focus:outline-none focus:border-amber-400"
            >
              {counterparties.map((cp) => (
                <option key={cp.code} value={cp.code}>
                  {cp.code} ({cp.creditRating}) — {cp.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-slate-400 block mb-1">
                Quantity ({selectedCommodity.unitOfMeasure})
              </label>
              <input
                type="number"
                min={100}
                step={100}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-white tabular-nums focus:outline-none focus:border-amber-400"
              />
            </div>
            <div>
              <label className="text-slate-400 block mb-1">Execution Price ($)</label>
              <input
                type="number"
                min={0.01}
                step={0.01}
                value={price}
                onChange={(e) => setPrice(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-white tabular-nums focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          <div>
            <label className="text-slate-400 block mb-1">Trader ID</label>
            <input
              type="text"
              value={traderId}
              onChange={(e) => setTraderId(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-white focus:outline-none focus:border-amber-400"
            />
          </div>

          {/* Trade Notional Preview */}
          <div className="p-3 bg-slate-950 rounded border border-slate-800 flex justify-between items-center">
            <span className="text-slate-400">Total Notional Value:</span>
            <span className="text-base font-bold text-white tabular-nums">
              ${notional.toLocaleString()} USD
            </span>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold rounded transition-colors flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              Book Trade Ticket
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
