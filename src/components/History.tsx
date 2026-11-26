import React, { useState, useMemo } from 'react';
import { Trade, User } from '../types';
import { cn } from '../lib/utils';
import { format, isSameDay, isSameWeek, isSameMonth } from 'date-fns';
import { 
  Upload, 
  Trash2, 
  Camera, 
  Image as ImageIcon, 
  Clock, 
  Images, 
  Filter, 
  Calendar as CalendarIcon,
  X,
  Search,
  ExternalLink,
  Edit3,
  Eye
} from 'lucide-react';
import { formatCurrency, formatImageUrl, authFetch, detectTradingSession, safeParseDate, formatTradeDateTimeWib, formatWibDate, getWibDateKey } from '../utils';
import EditTradeModal from './EditTradeModal';
import ImportTradesModal from './ImportTradesModal';
import TradeDetailModal from './TradeDetailModal';
import { classifyTradeOutcome, getOutcomeBadgeClasses, ClassifiedOutcome } from '../lib/tradeClassification';

export default function History({ 
  trades, 
  onTradeUpdated, 
  user, 
  onOpenGallery 
}: { 
  trades: Trade[];
  onTradeUpdated: () => void;
  user?: User | null;
  onOpenGallery?: () => void;
}) {
  const [editingTrade, setEditingTrade] = useState<Trade | null>(null);
  const [detailTrade, setDetailTrade] = useState<Trade | null>(null);
  const [confirmDeleteDate, setConfirmDeleteDate] = useState<string | null>(null);
  const [showImport, setShowImport] = useState(false);
  const [plDisplayMode, setPlDisplayMode] = useState<'nominal' | 'pips' | 'percent'>('nominal');
  
  // Execution time filter & Market Session filter
  const [periodFilter, setPeriodFilter] = useState<'today' | 'week' | 'month' | 'all' | 'custom'>('all');
  const [customDate, setCustomDate] = useState<string>('');
  const [sessionFilter, setSessionFilter] = useState<'all' | 'Asian' | 'London' | 'Overlap' | 'New York'>('all');
  const [pairFilter, setPairFilter] = useState<string>('all');
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | 'WIN' | 'BE+' | 'BE' | 'BE-' | 'LOSS'>('all');

  const parseDateStr = (dateStr: string) => {
    return safeParseDate(dateStr);
  };

  const calculatePips = (trade: Trade) => {
    if (trade.pips !== undefined && trade.pips !== null && !isNaN(Number(trade.pips)) && Number(trade.pips) !== 0) {
      return Number(trade.pips);
    }
    if (trade.realized_pl === null || trade.realized_pl === undefined) return 0;
    const isNano = user?.currency === 'NANO';
    const pipValue = isNano ? 1 : 10;
    const lots = trade.position_size || 0.01;
    const pips = trade.realized_pl / (lots * pipValue);
    return isNaN(pips) ? 0 : pips;
  };

  const calculatePercent = (trade: Trade) => {
    if (trade.realized_pl === null || trade.realized_pl === undefined || !trade.account_balance) return 0;
    return (trade.realized_pl / trade.account_balance) * 100;
  };

  const handleImageUpload = async (trade: Trade, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64Str = event.target?.result as string;
      try {
        await authFetch(`/api/trades/${trade.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...trade, image: base64Str })
        });
        onTradeUpdated();
      } catch (e) {
        console.error(e);
      }
    };
    reader.readAsDataURL(file);
  };

  // Filtered trades by execution time, session, pair, outcome
  const filteredTrades = useMemo(() => {
    const today = new Date();
    return trades.filter(t => {
      // Period / Execution time filter
      const d = parseDateStr(t.created_at);
      if (periodFilter === 'today' && getWibDateKey(t.created_at) !== getWibDateKey(today)) return false;
      if (periodFilter === 'week' && !isSameWeek(d, today)) return false;
      if (periodFilter === 'month' && !isSameMonth(d, today)) return false;
      if (periodFilter === 'custom' && customDate) {
        const dStr = getWibDateKey(t.created_at);
        if (dStr !== customDate) return false;
      }

      // Market session filter
      if (sessionFilter !== 'all') {
        const detected = detectTradingSession(t.trade_time || t.created_at);
        const actualSession = t.session || detected.name;
        if (actualSession.toLowerCase() !== sessionFilter.toLowerCase()) {
          return false;
        }
      }

      // Pair filter
      if (pairFilter !== 'all') {
        if ((t.pair || 'XAUUSD').toUpperCase() !== pairFilter.toUpperCase()) {
          return false;
        }
      }

      // Smart BE Outcome filter
      if (outcomeFilter !== 'all') {
        const tol = user?.be_tolerance !== undefined && user?.be_tolerance !== null ? Number(user.be_tolerance) : 1.0;
        const oc = classifyTradeOutcome(t, tol);
        if (oc.outcome !== outcomeFilter) {
          return false;
        }
      }

      return true;
    });
  }, [trades, periodFilter, customDate, sessionFilter, pairFilter, outcomeFilter, user?.be_tolerance]);

  // Group by execution date (WIB)
  const tradesByDate = useMemo(() => {
    const groups: Record<string, Trade[]> = {};
    filteredTrades.forEach(t => {
      const dateStr = getWibDateKey(t.created_at);
      if (!groups[dateStr]) groups[dateStr] = [];
      groups[dateStr].push(t);
    });
    Object.values(groups).forEach(arr => {
      arr.sort((a, b) => safeParseDate(b.created_at).getTime() - safeParseDate(a.created_at).getTime());
    });
    return groups;
  }, [filteredTrades]);

  // Unique pairs list
  const uniquePairs = useMemo(() => {
    const pairs = new Set<string>();
    trades.forEach(t => { if (t.pair) pairs.add(t.pair.toUpperCase()); });
    return Array.from(pairs).sort();
  }, [trades]);

  const handleExportCSV = () => {
    let csv = 'Time,Pair,Direction,Lot,Setup,Result,Realized P/L,Pips,Notes\n';
    filteredTrades.forEach(t => {
      const time = format(parseDateStr(t.created_at), 'yyyy-MM-dd HH:mm');
      const safeNotes = t.notes ? `"${t.notes.replace(/"/g, '""')}"` : '';
      const pipsVal = calculatePips(t).toFixed(1);
      csv += `${time},${t.pair || 'XAUUSD'},${t.direction},${t.position_size || 0.01},${t.setup_name || ''},${t.result || ''},${(t.realized_pl || 0).toFixed(2)},${pipsVal},${safeNotes}\n`;
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute("download", `JK_Trade_History_${format(new Date(), 'yyyy-MM-dd')}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 bg-slate-50 text-slate-900 dark:bg-zinc-950 dark:text-slate-50 font-sans selection:bg-red-500/20">
      
      {/* Top Filter & Action Bar */}
      <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-col gap-4 shrink-0 shadow-xs">
        
        {/* Top Header Strip */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-mono font-black uppercase tracking-wider text-slate-900 dark:text-slate-100">
                MODUL B: TRADE HISTORY
              </h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-red-50 text-red-600 border border-red-200 dark:bg-red-950/50 dark:text-red-400 dark:border-red-500/30 font-bold">
                XAUUSD FOCUS
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 font-mono">
              Riwayat closed trades terverifikasi dengan filter waktu &amp; sesi pasar
            </p>
          </div>
          
          {/* Action Buttons: Export CSV & Import */}
          <div className="flex items-center gap-2 font-mono text-xs w-full sm:w-auto justify-end">
            <button 
              onClick={handleExportCSV}
              className="px-3.5 py-1.5 rounded-lg font-bold bg-red-600 hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-600 text-white transition-colors uppercase flex items-center gap-1.5 cursor-pointer shadow-xs"
              title="Download riwayat transaksi format CSV"
            >
              <Upload size={13} className="rotate-180" />
              <span>Export CSV</span>
            </button>

            <button 
              onClick={() => setShowImport(true)}
              className="px-3 py-1.5 rounded-lg font-semibold border border-slate-200 dark:border-zinc-700 bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-750 text-slate-700 dark:text-zinc-300 transition-colors uppercase flex items-center gap-1.5 cursor-pointer shadow-2xs"
            >
              <Upload size={13} />
              <span>Import CSV</span>
            </button>

            {onOpenGallery && (
              <button 
                onClick={onOpenGallery}
                className="px-3 py-1.5 rounded-lg font-semibold border border-slate-200 dark:border-zinc-700 bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-750 text-slate-700 dark:text-zinc-300 transition-colors uppercase flex items-center gap-1.5 cursor-pointer shadow-2xs"
                title="Buka Koleksi Screenshot Chart di Galeri"
              >
                <Images size={13} />
                <span>Gallery</span>
              </button>
            )}
          </div>
        </div>

        {/* Multi-Criteria Filters Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-zinc-800 text-xs font-mono">
          
          {/* Left: Execution Time Range & Custom Date Picker */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center bg-slate-100 dark:bg-zinc-950 rounded-lg p-0.5 border border-slate-200 dark:border-zinc-800">
              {(['today', 'week', 'month', 'all'] as const).map(p => (
                <button 
                  key={p}
                  onClick={() => setPeriodFilter(p)} 
                  className={cn(
                    "px-3 py-1 rounded-md transition-colors cursor-pointer capitalize font-bold",
                    periodFilter === p 
                      ? "bg-red-600 dark:bg-red-500 text-white shadow-2xs" 
                      : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
                  )}
                >
                  {p === 'today' ? 'Hari Ini' : p === 'week' ? 'Minggu Ini' : p === 'month' ? 'Bulan Ini' : 'Semua'}
                </button>
              ))}
            </div>

            {/* Manual Execution Time Picker */}
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800">
              <CalendarIcon size={12} className="text-slate-400 dark:text-zinc-500" />
              <input
                type="date"
                value={customDate}
                onChange={(e) => {
                  setCustomDate(e.target.value);
                  if (e.target.value) setPeriodFilter('custom');
                }}
                className="bg-transparent text-slate-900 dark:text-slate-100 text-xs font-mono outline-none cursor-pointer"
                title="Filter waktu eksekusi manual (Date Picker)"
              />
              {customDate && (
                <button
                  onClick={() => {
                    setCustomDate('');
                    setPeriodFilter('all');
                  }}
                  className="text-slate-400 hover:text-slate-900 dark:hover:text-white ml-1 cursor-pointer"
                  title="Reset tanggal"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>

          {/* Right: Market Session Filter & Outcome / Display Mode */}
          <div className="flex items-center gap-2 flex-wrap">
            
            {/* Market Session Selector (Asian, London, Overlap, New York) */}
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800">
              <span className="text-[10px] text-slate-500 dark:text-zinc-400 uppercase">Sesi:</span>
              <select
                value={sessionFilter}
                onChange={(e) => setSessionFilter(e.target.value as any)}
                className="bg-transparent text-slate-900 dark:text-slate-100 text-xs font-mono font-bold outline-none cursor-pointer"
              >
                <option value="all">Semua Sesi</option>
                <option value="Asian">Asia (06:00 - 14:00)</option>
                <option value="London">London (14:00 - 20:00)</option>
                <option value="Overlap">Overlap (19:00 - 23:00)</option>
                <option value="New York">New York (20:00 - 04:00)</option>
              </select>
            </div>

            {/* Pair Selector */}
            {uniquePairs.length > 0 && (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800">
                <span className="text-[10px] text-slate-500 dark:text-zinc-400 uppercase">Pair:</span>
                <select
                  value={pairFilter}
                  onChange={(e) => setPairFilter(e.target.value)}
                  className="bg-transparent text-slate-900 dark:text-slate-100 text-xs font-mono font-bold outline-none cursor-pointer"
                >
                  <option value="all">Semua</option>
                  {uniquePairs.map(p => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Smart Outcome Filter */}
            <div className="flex items-center bg-slate-100 dark:bg-zinc-950 rounded-lg p-0.5 border border-slate-200 dark:border-zinc-800">
              {(['all', 'WIN', 'BE+', 'BE', 'BE-', 'LOSS'] as const).map(oc => (
                <button
                  key={oc}
                  onClick={() => setOutcomeFilter(oc)}
                  className={cn(
                    "px-2 py-1 rounded text-[10px] font-bold cursor-pointer transition-colors",
                    outcomeFilter === oc
                      ? oc === 'WIN' 
                        ? "bg-emerald-600 text-white" 
                        : oc === 'BE+' 
                        ? "bg-emerald-500 text-white" 
                        : oc === 'BE' 
                        ? "bg-slate-600 text-white" 
                        : oc === 'BE-' 
                        ? "bg-amber-600 text-white" 
                        : oc === 'LOSS' 
                        ? "bg-red-600 text-white" 
                        : "bg-slate-900 text-white dark:bg-zinc-700"
                      : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
                  )}
                >
                  {oc}
                </button>
              ))}
            </div>

            {/* P/L Display Mode Toggle */}
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800">
              <span className="text-[10px] text-slate-500 dark:text-zinc-400 uppercase">Format:</span>
              <select 
                value={plDisplayMode} 
                onChange={e => setPlDisplayMode(e.target.value as any)}
                className="bg-transparent text-slate-900 dark:text-slate-100 text-xs font-mono font-bold outline-none cursor-pointer"
              >
                <option value="nominal">Nominal ($)</option>
                <option value="pips">Pips</option>
                <option value="percent">Persentase (%)</option>
              </select>
            </div>

          </div>

        </div>

      </div>

      {/* Main Table View */}
      <div className="flex-1 overflow-auto p-4 md:p-6 lg:p-8">
        {Object.keys(tradesByDate).length === 0 ? (
          <div className="flex flex-col items-center justify-center p-16 border border-slate-200 dark:border-zinc-800 rounded-2xl bg-white dark:bg-zinc-900 max-w-lg mx-auto text-center shadow-sm">
            <span className="w-12 h-12 rounded-full bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 flex items-center justify-center text-red-600 dark:text-red-500 mb-3">
              <Clock size={20} />
            </span>
            <h4 className="text-sm font-mono font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
              Tidak Ada Transaksi Sesuai Filter
            </h4>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 font-mono">
              Ubah filter tanggal atau sesi pasar untuk melihat log transaksi lain.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-6 max-w-7xl mx-auto w-full">
            {(Object.entries(tradesByDate) as [string, Trade[]][]).sort(([a], [b]) => b.localeCompare(a)).map(([dateStr, groupTrades]) => {
              const dayNetPL = groupTrades.reduce((acc, t) => acc + (t.realized_pl || 0), 0);
              const dayWins = groupTrades.filter(t => (t.result || '').toLowerCase() === 'win').length;
              const dayLosses = groupTrades.filter(t => (t.result || '').toLowerCase() === 'loss').length;
              const sign = dayNetPL >= 0 ? '+' : '';

              return (
                <div key={dateStr} className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-xl flex flex-col overflow-hidden shadow-sm">
                  
                  {/* Group Header Strip */}
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-zinc-800 flex justify-between items-center bg-slate-50/80 dark:bg-zinc-950/80 flex-wrap gap-2">
                    <div className="flex items-center gap-3">
                      <h3 className="text-xs sm:text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100 font-mono">
                        {formatWibDate(groupTrades[0].created_at, 'full')}
                      </h3>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-200 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border border-slate-300 dark:border-zinc-700">
                        {groupTrades.length} trades ({dayWins}W · {dayLosses}L)
                      </span>
                    </div>

                    <div className="flex items-center gap-3 font-mono text-xs">
                      <span className="text-slate-500 dark:text-zinc-400">Net P/L Hari Ini:</span>
                      <span className={cn(
                        "font-extrabold tabular-nums px-2.5 py-0.5 rounded-lg border",
                        dayNetPL < 0 
                          ? "bg-rose-50 text-rose-700 border-rose-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-500/40" 
                          : "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-500/40"
                      )}>
                        {sign}{formatCurrency(dayNetPL, user?.currency)}
                      </span>

                      {confirmDeleteDate === dateStr ? (
                        <div className="flex items-center gap-1.5 ml-2">
                          <button 
                            onClick={() => setConfirmDeleteDate(null)} 
                            className="text-[10px] font-bold border border-slate-300 dark:border-zinc-700 px-2.5 py-1 rounded bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400 cursor-pointer"
                          >
                            Batal
                          </button>
                          <button 
                            onClick={async () => {
                              try {
                                await authFetch(`/api/trades/date/${dateStr}`, { method: 'DELETE' });
                                onTradeUpdated();
                                setConfirmDeleteDate(null);
                              } catch (e) {
                                console.error(e);
                              }
                            }} 
                            className="text-[10px] font-bold border border-red-600 px-2.5 py-1 rounded bg-red-600 text-white cursor-pointer"
                          >
                            Hapus
                          </button>
                        </div>
                      ) : (
                        <button 
                          onClick={() => setConfirmDeleteDate(dateStr)}
                          className="text-[10px] text-slate-400 hover:text-red-600 dark:text-zinc-500 dark:hover:text-red-400 p-1 transition-colors cursor-pointer"
                          title="Hapus semua trade pada tanggal ini"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Trades Table */}
                  <div className="overflow-x-auto min-h-0">
                    <table className="w-full text-left font-mono text-xs tabular-nums">
                      <thead className="bg-slate-100 dark:bg-zinc-950 text-[10px] uppercase font-bold text-slate-500 dark:text-zinc-400 tracking-wider border-b border-slate-200 dark:border-zinc-800">
                        <tr>
                          <th className="px-4 py-3">Time &amp; Session</th>
                          <th className="px-4 py-3">Pair</th>
                          <th className="px-4 py-3">Action</th>
                          <th className="px-4 py-3">Lot</th>
                          <th className="px-4 py-3">Setup</th>
                          <th className="px-4 py-3 text-right">Pips</th>
                          <th className="px-4 py-3 text-right">Realized P/L</th>
                          <th className="px-4 py-3 text-center">Outcome</th>
                          <th className="px-4 py-3 text-center">Chart</th>
                          <th className="px-4 py-3 text-center">Edit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                        {groupTrades.map(trade => {
                          const tol = user?.be_tolerance !== undefined && user?.be_tolerance !== null ? Number(user.be_tolerance) : 1.0;
                          const classification = classifyTradeOutcome(trade, tol);
                          const outcomeStyle = getOutcomeBadgeClasses(classification.outcome);
                          const isLoss = classification.outcome === 'LOSS';
                          const isBuy = (trade.direction || '').toLowerCase() === 'buy';
                          const sessInfo = detectTradingSession(trade.trade_time || trade.created_at);
                          const sessName = trade.session || sessInfo.name;
                          const pipsVal = calculatePips(trade);
                          const pipsSign = pipsVal >= 0 ? '+' : '';
                          const hasChart = Boolean(
                            trade.tv_before ||
                            trade.tv_after ||
                            trade.image_before ||
                            trade.image_after ||
                            trade.image ||
                            trade.image_url
                          );
                          const hasReasonOrChart = Boolean(hasChart || trade.reason || trade.notes);

                          return (
                            <tr
                              key={trade.id}
                              onClick={() => setDetailTrade(trade)}
                              className="hover:bg-slate-50/80 dark:hover:bg-zinc-800/40 transition-colors cursor-pointer"
                            >
                              
                              {/* Time & Session */}
                              <td className="px-4 py-3 whitespace-nowrap">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-bold text-slate-900 dark:text-slate-100">
                                    {formatTradeDateTimeWib(trade)}
                                  </span>
                                  {trade.close_time && (
                                    <span className="text-[10px] text-slate-500 dark:text-zinc-400 font-normal" title={`Jam Tutup: ${trade.close_time} WIB`}>
                                      → {trade.close_time}
                                    </span>
                                  )}
                                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700">
                                    {sessName}
                                  </span>
                                </div>
                              </td>

                              {/* Instrument Column focused on XAUUSD */}
                              <td className="px-4 py-3 font-extrabold text-slate-900 dark:text-slate-100">
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700">
                                  {trade.pair || 'XAUUSD'}
                                </span>
                              </td>

                              {/* Action: BUY / SELL */}
                              <td className="px-4 py-3">
                                <span className={cn(
                                  "text-[10px] font-black uppercase px-2 py-0.5 rounded tracking-wider inline-block",
                                  isBuy
                                    ? "bg-slate-100 text-slate-900 border border-slate-300 dark:bg-zinc-800 dark:text-white dark:border-zinc-700"
                                    : "bg-rose-50 text-rose-700 border border-rose-200 dark:bg-red-950/50 dark:text-red-400 dark:border-red-500/40"
                                )}>
                                  {trade.direction}
                                </span>
                              </td>

                              {/* Lot Size */}
                              <td className="px-4 py-3 text-slate-900 dark:text-slate-100 font-medium">
                                {trade.position_size ? trade.position_size.toFixed(2) : '0.01'}
                              </td>

                              {/* Setup / Alasan Entry */}
                              <td
                                className="px-4 py-3 text-slate-500 dark:text-zinc-400 max-w-[170px] truncate"
                                title={trade.reason || trade.setup_name || trade.notes || ''}
                              >
                                {trade.reason || trade.setup_name || 'Price Action'}
                              </td>

                              {/* Pips */}
                              <td className="px-4 py-3 text-right text-slate-500 dark:text-zinc-400">
                                {pipsVal !== 0 ? `${pipsSign}${pipsVal.toFixed(1)}p` : '-'}
                              </td>

                              {/* Realized P/L */}
                              <td className={cn(
                                "px-4 py-3 text-right font-extrabold tabular-nums",
                                isLoss ? "text-red-600 dark:text-red-500" : "text-emerald-600 dark:text-emerald-400"
                              )}>
                                {trade.realized_pl !== null && trade.realized_pl !== undefined ? (
                                  <>
                                    {plDisplayMode === 'nominal' && (
                                      <>{trade.realized_pl > 0 ? '+' : ''}{formatCurrency(trade.realized_pl, user?.currency)}</>
                                    )}
                                    {plDisplayMode === 'pips' && (
                                      <>{trade.realized_pl > 0 ? '+' : ''}{pipsVal.toFixed(1)} Pips</>
                                    )}
                                    {plDisplayMode === 'percent' && (
                                      <>{trade.realized_pl > 0 ? '+' : ''}{calculatePercent(trade).toFixed(2)}%</>
                                    )}
                                  </>
                                ) : (
                                  '-'
                                )}
                              </td>

                              {/* Outcome: Smart BE Badge */}
                              <td className="px-4 py-3 text-center">
                                <span className={cn(
                                  "text-[10px] font-bold uppercase px-2.5 py-0.5 rounded tracking-wider inline-block border",
                                  outcomeStyle.badge
                                )}>
                                  {classification.label}
                                </span>
                              </td>

                              {/* Detail & Chart Screenshot Indicator */}
                              <td className="px-4 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                                <div className="inline-flex items-center justify-center gap-1.5">
                                  {hasReasonOrChart && (
                                    <button
                                      type="button"
                                      onClick={() => setDetailTrade(trade)}
                                      className={cn(
                                        "p-1 rounded transition-colors cursor-pointer inline-flex items-center gap-1",
                                        hasChart
                                          ? "text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 bg-red-50 dark:bg-red-950/40"
                                          : "text-slate-600 hover:text-slate-900 dark:text-zinc-300 dark:hover:text-white bg-slate-100 dark:bg-zinc-800"
                                      )}
                                      title="Lihat Alasan Entry & Galeri Before-After"
                                    >
                                      <Eye size={14} />
                                      {hasChart && <Camera size={12} />}
                                    </button>
                                  )}
                                  {!hasChart && (
                                    <label
                                      className="cursor-pointer p-1 text-slate-300 dark:text-zinc-600 hover:text-slate-700 dark:hover:text-white transition-colors"
                                      title="Upload Foto Chart"
                                    >
                                      <Camera size={14} />
                                      <input
                                        type="file"
                                        accept="image/*"
                                        className="hidden"
                                        onChange={(e) => handleImageUpload(trade, e)}
                                      />
                                    </label>
                                  )}
                                </div>
                              </td>

                              {/* Edit Action Button */}
                              <td className="px-4 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  onClick={() => setEditingTrade(trade)}
                                  className="p-1 rounded text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                                  title="Edit Trade Log"
                                >
                                  <Edit3 size={13} />
                                </button>
                              </td>

                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Edit Trade Modal */}
      {editingTrade && (
        <EditTradeModal
          trade={editingTrade}
          onClose={() => setEditingTrade(null)}
          onUpdated={() => {
            onTradeUpdated();
            setEditingTrade(null);
          }}
        />
      )}

      {/* Trade Detail & Before-After Gallery Modal */}
      {detailTrade && (
        <TradeDetailModal
          trade={detailTrade}
          user={user}
          onClose={() => setDetailTrade(null)}
          onEdit={(t) => setEditingTrade(t)}
        />
      )}

      {/* Import Modal */}
      {showImport && (
        <ImportTradesModal
          onClose={() => setShowImport(false)}
          onImported={() => {
            setShowImport(false);
            onTradeUpdated();
          }}
          user={user}
        />
      )}

    </div>
  );
}
