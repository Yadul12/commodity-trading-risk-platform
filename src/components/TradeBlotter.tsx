import React, { useState, useMemo } from 'react';
import { Search, Filter, ArrowUpDown, ChevronRight, Eye } from 'lucide-react';
import { Trade } from '../types/ctrm';

interface TradeBlotterProps {
  trades: Trade[];
  onSelectTrade: (trade: Trade) => void;
}

export const TradeBlotter: React.FC<TradeBlotterProps> = ({ trades, onSelectTrade }) => {
  const [search, setSearch] = useState('');
  const [selectedCommodity, setSelectedCommodity] = useState('ALL');
  const [selectedCounterparty, setSelectedCounterparty] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [selectedSide, setSelectedSide] = useState('ALL');
  const [sortField, setSortField] = useState<keyof Trade>('tradeDate');
  const [sortAsc, setSortAsc] = useState(false);

  const commodities = useMemo(() => Array.from(new Set(trades.map((t) => t.commodityCode))), [trades]);
  const counterparties = useMemo(() => Array.from(new Set(trades.map((t) => t.counterpartyCode))), [trades]);
  const statuses = useMemo(() => Array.from(new Set(trades.map((t) => t.status))), [trades]);

  const filteredTrades = useMemo(() => {
    return trades.filter((t) => {
      const matchSearch =
        search === '' ||
        t.tradeId.toLowerCase().includes(search.toLowerCase()) ||
        t.counterpartyName.toLowerCase().includes(search.toLowerCase()) ||
        t.commodityName.toLowerCase().includes(search.toLowerCase()) ||
        t.traderId.toLowerCase().includes(search.toLowerCase());

      const matchCommodity = selectedCommodity === 'ALL' || t.commodityCode === selectedCommodity;
      const matchCounterparty = selectedCounterparty === 'ALL' || t.counterpartyCode === selectedCounterparty;
      const matchStatus = selectedStatus === 'ALL' || t.status === selectedStatus;
      const matchSide = selectedSide === 'ALL' || t.buySell === selectedSide;

      return matchSearch && matchCommodity && matchCounterparty && matchStatus && matchSide;
    });
  }, [trades, search, selectedCommodity, selectedCounterparty, selectedStatus, selectedSide]);

  const sortedTrades = useMemo(() => {
    return [...filteredTrades].sort((a, b) => {
      const valA = a[sortField];
      const valB = b[sortField];
      if (valA === undefined || valB === undefined) return 0;
      if (valA < valB) return sortAsc ? -1 : 1;
      if (valA > valB) return sortAsc ? 1 : -1;
      return 0;
    });
  }, [filteredTrades, sortField, sortAsc]);

  const handleSort = (field: keyof Trade) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter and Search Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded p-4 flex flex-wrap items-center gap-3">
        {/* Search */}
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
          <input
            type="text"
            placeholder="Search Trade ID, Counterparty, Trader..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 bg-slate-950 border border-slate-800 rounded text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
          />
        </div>

        {/* Commodity Filter */}
        <select
          value={selectedCommodity}
          onChange={(e) => setSelectedCommodity(e.target.value)}
          className="bg-slate-950 border border-slate-800 rounded text-xs text-slate-300 py-1.5 px-3 focus:outline-none focus:border-amber-400"
        >
          <option value="ALL">All Commodities</option>
          {commodities.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>

        {/* Counterparty Filter */}
        <select
          value={selectedCounterparty}
          onChange={(e) => setSelectedCounterparty(e.target.value)}
          className="bg-slate-950 border border-slate-800 rounded text-xs text-slate-300 py-1.5 px-3 focus:outline-none focus:border-amber-400"
        >
          <option value="ALL">All Counterparties</option>
          {counterparties.map((cp) => (
            <option key={cp} value={cp}>{cp}</option>
          ))}
        </select>

        {/* Status Filter */}
        <select
          value={selectedStatus}
          onChange={(e) => setSelectedStatus(e.target.value)}
          className="bg-slate-950 border border-slate-800 rounded text-xs text-slate-300 py-1.5 px-3 focus:outline-none focus:border-amber-400"
        >
          <option value="ALL">All Statuses</option>
          {statuses.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>

        {/* Buy/Sell Filter */}
        <select
          value={selectedSide}
          onChange={(e) => setSelectedSide(e.target.value)}
          className="bg-slate-950 border border-slate-800 rounded text-xs text-slate-300 py-1.5 px-3 focus:outline-none focus:border-amber-400"
        >
          <option value="ALL">All Sides (BUY/SELL)</option>
          <option value="BUY">BUY Only</option>
          <option value="SELL">SELL Only</option>
        </select>

        {/* Reset Filter Button */}
        {(search || selectedCommodity !== 'ALL' || selectedCounterparty !== 'ALL' || selectedStatus !== 'ALL' || selectedSide !== 'ALL') && (
          <button
            onClick={() => {
              setSearch('');
              setSelectedCommodity('ALL');
              setSelectedCounterparty('ALL');
              setSelectedStatus('ALL');
              setSelectedSide('ALL');
            }}
            className="text-xs text-amber-400 hover:underline py-1.5 px-2"
          >
            Clear Filters
          </button>
        )}

        <div className="ml-auto text-xs text-slate-500 font-mono">
          Showing {sortedTrades.length} of {trades.length} trades
        </div>
      </div>

      {/* High-density Data Table */}
      <div className="bg-slate-900 border border-slate-800 rounded overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/80 text-slate-400 font-mono uppercase text-[11px] border-b border-slate-800">
              <tr>
                <th
                  onClick={() => handleSort('tradeId')}
                  className="py-2.5 px-3 cursor-pointer hover:text-white"
                >
                  <div className="flex items-center gap-1">
                    Trade ID
                    <ArrowUpDown className="w-3 h-3 text-slate-600" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort('tradeDate')}
                  className="py-2.5 px-3 cursor-pointer hover:text-white"
                >
                  <div className="flex items-center gap-1">
                    Date
                    <ArrowUpDown className="w-3 h-3 text-slate-600" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort('commodityCode')}
                  className="py-2.5 px-3 cursor-pointer hover:text-white"
                >
                  <div className="flex items-center gap-1">
                    Commodity
                    <ArrowUpDown className="w-3 h-3 text-slate-600" />
                  </div>
                </th>
                <th className="py-2.5 px-3">Side</th>
                <th
                  onClick={() => handleSort('counterpartyCode')}
                  className="py-2.5 px-3 cursor-pointer hover:text-white"
                >
                  <div className="flex items-center gap-1">
                    Counterparty
                    <ArrowUpDown className="w-3 h-3 text-slate-600" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort('quantity')}
                  className="py-2.5 px-3 text-right cursor-pointer hover:text-white"
                >
                  <div className="flex items-center justify-end gap-1">
                    Quantity
                    <ArrowUpDown className="w-3 h-3 text-slate-600" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort('price')}
                  className="py-2.5 px-3 text-right cursor-pointer hover:text-white"
                >
                  <div className="flex items-center justify-end gap-1">
                    Price ($)
                    <ArrowUpDown className="w-3 h-3 text-slate-600" />
                  </div>
                </th>
                <th
                  onClick={() => handleSort('notionalValue')}
                  className="py-2.5 px-3 text-right cursor-pointer hover:text-white"
                >
                  <div className="flex items-center justify-end gap-1">
                    Notional ($)
                    <ArrowUpDown className="w-3 h-3 text-slate-600" />
                  </div>
                </th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-3 text-center">Audit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono">
              {sortedTrades.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-500">
                    No trades match the current filter criteria.
                  </td>
                </tr>
              ) : (
                sortedTrades.map((t) => (
                  <tr
                    key={t.tradeId}
                    onClick={() => onSelectTrade(t)}
                    className="hover:bg-slate-800/50 cursor-pointer transition-colors group"
                  >
                    <td className="py-2 px-3 font-semibold text-white group-hover:text-amber-400">
                      {t.tradeId}
                    </td>
                    <td className="py-2 px-3 text-slate-400">{t.tradeDate}</td>
                    <td className="py-2 px-3 text-slate-300">
                      <span>{t.commodityCode}</span>
                    </td>
                    <td className="py-2 px-3">
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                          t.buySell === 'BUY'
                            ? 'bg-emerald-950 text-emerald-400'
                            : 'bg-rose-950 text-rose-400'
                        }`}
                      >
                        {t.buySell}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-slate-300 truncate max-w-[150px]" title={t.counterpartyName}>
                      {t.counterpartyCode}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-200 tabular-nums">
                      {t.quantity.toLocaleString()} {t.unit}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-200 tabular-nums">
                      ${t.price.toFixed(2)}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-200 font-semibold tabular-nums">
                      ${t.notionalValue.toLocaleString()}
                    </td>
                    <td className="py-2 px-3 text-center">
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded font-medium ${
                          t.status === 'SETTLED'
                            ? 'bg-emerald-900/60 text-emerald-300'
                            : t.status === 'INVOICED'
                            ? 'bg-sky-900/60 text-sky-300'
                            : t.status === 'DELIVERED'
                            ? 'bg-amber-900/60 text-amber-300'
                            : t.status === 'CANCELLED'
                            ? 'bg-rose-950 text-rose-400'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-center">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTrade(t);
                        }}
                        className="p-1 text-slate-500 hover:text-white rounded hover:bg-slate-700"
                        title="View Full Lifecycle Audit Trail"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
