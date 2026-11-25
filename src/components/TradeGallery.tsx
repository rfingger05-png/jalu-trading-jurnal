import React, { useState, useMemo } from 'react';
import { Trade, User } from '../types';
import { 
  Images, 
  Search, 
  Calendar, 
  Clock, 
  ChevronLeft, 
  ChevronRight, 
  X, 
  Download, 
  Camera, 
  Maximize2, 
  PlusCircle,
  Eye,
  Layers,
  ArrowUpRight,
  ArrowDownRight
} from 'lucide-react';
import { formatCurrency, formatImageUrl, resizeImage, authFetch, safeParseDate, detectTradingSession, getChartSource } from '../utils';
import { cn } from '../lib/utils';
import { format } from 'date-fns';

export interface TradeGalleryProps {
  trades: Trade[];
  user?: User | null;
  onTradeUpdated: () => void;
  onOpenLogTrade?: () => void;
}

interface TradeGroup {
  title: string;
  dateKey: string;
  trades: Trade[];
  netPL: number;
  wins: number;
  losses: number;
}

// Visual Candlestick generator for trades
function CandlestickPreview({ trade, isAfter }: { trade: Trade; isAfter?: boolean }) {
  const isBuy = (trade.direction || '').toLowerCase() === 'buy';
  const isWin = (trade.result || '').toLowerCase() === 'win';
  
  return (
    <div className="w-full h-full bg-slate-950 dark:bg-[#0A0A0A] relative flex items-center justify-center overflow-hidden p-2">
      {/* Grid lines */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#1e293b_1px,transparent_1px),linear-gradient(to_bottom,#1e293b_1px,transparent_1px)] bg-[size:16px_16px] opacity-40"></div>
      
      {/* State Badge */}
      <span className={cn(
        "absolute top-2 left-2 text-[9px] font-mono font-black uppercase px-1.5 py-0.5 rounded tracking-widest z-10 shadow-xs",
        isAfter 
          ? "bg-slate-800 text-white border border-slate-700" 
          : "bg-red-600/20 text-red-400 border border-red-500/40"
      )}>
        {isAfter ? 'AFTER (OUTCOME)' : 'BEFORE (ENTRY)'}
      </span>

      {/* SVG Candlesticks visualization */}
      <svg className="w-full h-24 overflow-visible" viewBox="0 0 160 80">
        {/* Entry Level Line */}
        <line x1="10" y1="40" x2="150" y2="40" stroke="#FFFFFF" strokeDasharray="2 2" strokeWidth="0.8" opacity="0.6" />
        <text x="14" y="36" fill="#94a3b8" fontSize="6" fontFamily="monospace">
          ENTRY: {trade.entry_price || '2650.0'}
        </text>

        {/* Candles */}
        {isAfter ? (
          <>
            {/* Candle 1 */}
            <line x1="30" y1="25" x2="30" y2="55" stroke="#64748b" strokeWidth="1" />
            <rect x="26" y="32" width="8" height="15" fill={isBuy ? "#FFFFFF" : "#EF4444"} />
            
            {/* Candle 2 */}
            <line x1="55" y1="28" x2="55" y2="60" stroke="#64748b" strokeWidth="1" />
            <rect x="51" y="35" width="8" height="18" fill={isBuy ? "#EF4444" : "#FFFFFF"} />

            {/* Candle 3 (Breakout) */}
            <line x1="80" y1="20" x2="80" y2="65" stroke="#64748b" strokeWidth="1" />
            <rect x="76" y={isWin ? (isBuy ? 22 : 38) : (isBuy ? 40 : 25)} width="8" height="24" fill={isWin ? "#FFFFFF" : "#EF4444"} />

            {/* Candle 4 (Target Hit) */}
            <line x1="105" y1="12" x2="105" y2="68" stroke="#64748b" strokeWidth="1" />
            <rect x="101" y={isWin ? (isBuy ? 15 : 42) : (isBuy ? 45 : 20)} width="8" height="28" fill={isWin ? "#FFFFFF" : "#EF4444"} />

            {/* Target Label */}
            <text x="105" y={isWin ? 10 : 78} fill={isWin ? "#FFFFFF" : "#EF4444"} fontSize="7" fontWeight="bold" fontFamily="monospace" textAnchor="middle">
              {isWin ? '🎯 TP HIT' : '🛑 SL HIT'}
            </text>
          </>
        ) : (
          <>
            <line x1="30" y1="30" x2="30" y2="52" stroke="#64748b" strokeWidth="1" />
            <rect x="26" y="35" width="8" height="10" fill="#64748b" />

            <line x1="55" y1="25" x2="55" y2="56" stroke="#64748b" strokeWidth="1" />
            <rect x="51" y="30" width="8" height="18" fill="#FFFFFF" />

            <line x1="80" y1="32" x2="80" y2="58" stroke="#64748b" strokeWidth="1" />
            <rect x="76" y="38" width="8" height="12" fill="#EF4444" />

            {/* Trigger Arrow */}
            <circle cx="105" cy="40" r="3" fill="#EF4444" />
            <text x="105" y="28" fill="#FFFFFF" fontSize="6.5" fontWeight="bold" fontFamily="monospace" textAnchor="middle">
              {isBuy ? '▲ BUY SIGNAL' : '▼ SELL SIGNAL'}
            </text>
          </>
        )}
      </svg>
    </div>
  );
}

export default function TradeGallery({ trades, user, onTradeUpdated, onOpenLogTrade }: TradeGalleryProps) {
  const [filterResult, setFilterResult] = useState<'all' | 'win' | 'loss'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedPair, setSelectedPair] = useState<string>('all');
  const [lightboxTrade, setLightboxTrade] = useState<Trade | null>(null);
  const [activeViewMode, setActiveViewMode] = useState<'split' | 'before' | 'after'>('split');

  // Filter trades based on controls
  const filteredTrades = useMemo(() => {
    return trades.filter(t => {
      // 1. Result filter
      if (filterResult === 'win' && (t.result || '').toLowerCase() !== 'win') return false;
      if (filterResult === 'loss' && (t.result || '').toLowerCase() !== 'loss') return false;

      // 2. Pair filter
      if (selectedPair !== 'all' && (t.pair || '').toUpperCase() !== selectedPair) return false;

      // 3. Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const pair = (t.pair || '').toLowerCase();
        const setup = (t.setup_name || '').toLowerCase();
        const reason = (t.reason || '').toLowerCase();
        const notes = (t.notes || '').toLowerCase();
        if (!pair.includes(q) && !setup.includes(q) && !reason.includes(q) && !notes.includes(q)) return false;
      }

      return true;
    });
  }, [trades, filterResult, selectedPair, searchQuery]);

  // Group trades by Date
  const groupedDailyTrades = useMemo(() => {
    const map = new Map<string, TradeGroup>();

    filteredTrades.forEach(trade => {
      const parsed = safeParseDate(trade.created_at);
      const dateKey = format(parsed, 'yyyy-MM-dd');
      const title = format(parsed, 'EEEE, dd MMMM yyyy');

      if (!map.has(dateKey)) {
        map.set(dateKey, {
          title,
          dateKey,
          trades: [],
          netPL: 0,
          wins: 0,
          losses: 0
        });
      }

      const group = map.get(dateKey)!;
      group.trades.push(trade);
      const pl = trade.realized_pl || 0;
      group.netPL += pl;
      if ((trade.result || '').toLowerCase() === 'win') group.wins++;
      if ((trade.result || '').toLowerCase() === 'loss') group.losses++;
    });

    return Array.from(map.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  }, [filteredTrades]);

  // Unique Pairs list for dropdown
  const uniquePairs = useMemo(() => {
    const set = new Set<string>();
    trades.forEach(t => {
      if (t.pair) set.add(t.pair.toUpperCase());
    });
    return Array.from(set);
  }, [trades]);

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-zinc-950 text-slate-900 dark:text-slate-50 flex flex-col font-sans selection:bg-red-500/20">
      
      {/* Top Header & Gallery Filter Bar */}
      <div className="p-4 sm:px-6 lg:px-8 border-b border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-mono font-black uppercase tracking-wider text-slate-900 dark:text-white">
              MODUL C: GALLERY CANDLESTICK (BEFORE &amp; AFTER)
            </h2>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-red-50 text-red-600 border border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-900/50 font-bold uppercase">
              3-COL GRID
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 font-mono">
            Dokumentasi visual setup sebelum eksekusi &amp; pergerakan harga sesudah exit
          </p>
        </div>

        {/* Filter Toolbar */}
        <div className="flex items-center gap-2.5 flex-wrap font-mono">
          
          {/* Pair Selector Dropdown */}
          <select
            value={selectedPair}
            onChange={(e) => setSelectedPair(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 text-xs font-bold text-slate-900 dark:text-white focus:outline-hidden focus:border-red-600 dark:focus:border-red-500 cursor-pointer shadow-2xs"
          >
            <option value="all">Semua Pair ({trades.length})</option>
            {uniquePairs.map(p => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>

          {/* Search Input */}
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 w-44 sm:w-56 focus-within:border-red-600 dark:focus-within:border-red-500 shadow-2xs">
            <Search size={13} className="text-slate-400 dark:text-zinc-500" />
            <input
              type="text"
              placeholder="Cari setup / pair..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-transparent text-slate-900 dark:text-white text-xs outline-none w-full placeholder-slate-400 dark:placeholder-zinc-500"
            />
          </div>

          {/* Win / Loss Filter */}
          <div className="flex items-center bg-slate-100 dark:bg-zinc-950 p-0.5 rounded-lg border border-slate-200 dark:border-zinc-800 shadow-2xs">
            <button
              onClick={() => setFilterResult('all')}
              className={cn(
                "px-2.5 py-1 text-[11px] font-bold rounded cursor-pointer transition-colors",
                filterResult === 'all' ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-2xs" : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
              )}
            >
              Semua
            </button>
            <button
              onClick={() => setFilterResult('win')}
              className={cn(
                "px-2.5 py-1 text-[11px] font-bold rounded cursor-pointer transition-colors",
                filterResult === 'win' ? "bg-emerald-600 text-white font-extrabold shadow-xs" : "text-slate-600 dark:text-zinc-400 hover:text-emerald-600"
              )}
            >
              Win
            </button>
            <button
              onClick={() => setFilterResult('loss')}
              className={cn(
                "px-2.5 py-1 text-[11px] font-bold rounded cursor-pointer transition-colors",
                filterResult === 'loss' ? "bg-red-600 dark:bg-red-500 text-white font-extrabold shadow-xs" : "text-slate-600 dark:text-zinc-400 hover:text-red-600"
              )}
            >
              Loss
            </button>
          </div>

          {onOpenLogTrade && (
            <button
              onClick={onOpenLogTrade}
              className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-600 text-white font-bold transition-colors flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <PlusCircle size={14} />
              <span className="hidden sm:inline">Trade Baru</span>
            </button>
          )}

        </div>
      </div>

      {/* Main Content: Grouped Daily Headers & 3-Column Responsive Grid */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 space-y-8">
        
        {groupedDailyTrades.length === 0 ? (
          <div className="max-w-md mx-auto text-center py-20 px-6 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl shadow-sm">
            <div className="w-12 h-12 rounded-full bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/40 flex items-center justify-center mx-auto text-red-600 dark:text-red-500 mb-3">
              <Images size={22} />
            </div>
            <h3 className="text-sm font-mono font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              Belum Ada Trade Tercatat
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 mb-4 font-mono">
              Catat transaksi trading baru untuk melihat visualisasi candlestick Before &amp; After di galeri ini.
            </p>
          </div>
        ) : (
          groupedDailyTrades.map(group => {
            const signPL = group.netPL >= 0 ? '+' : '';
            return (
              <section key={group.dateKey} className="space-y-4">
                
                {/* Group Daily Header (e.g. Thursday, 15 October 2026) */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2.5 border-b border-slate-200 dark:border-zinc-800 gap-2">
                  <div className="flex items-center gap-3">
                    <div className="w-2.5 h-2.5 rounded-full bg-red-600 dark:bg-red-500"></div>
                    <h3 className="text-sm sm:text-base font-bold font-mono text-slate-900 dark:text-white tracking-tight">
                      {group.title}
                    </h3>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700 font-semibold">
                      {group.trades.length} trades
                    </span>
                  </div>

                  {/* Summary Indicators */}
                  <div className="flex items-center gap-3 font-mono text-xs">
                    <span className="text-emerald-600 dark:text-emerald-400 font-bold">{group.wins}W</span>
                    <span className="text-red-600 dark:text-red-500 font-bold">{group.losses}L</span>
                    <span className="text-slate-300 dark:text-zinc-700">·</span>
                    <span className={cn(
                      "font-bold tabular-nums",
                      group.netPL < 0 ? "text-red-600 dark:text-red-500" : "text-emerald-600 dark:text-emerald-400"
                    )}>
                      {signPL}{formatCurrency(group.netPL, user?.currency)}
                    </span>
                  </div>
                </div>

                {/* Grid 3 Kolom */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {group.trades.map(trade => {
                    const isWin = (trade.result || '').toLowerCase() === 'win';
                    const isLoss = (trade.result || '').toLowerCase() === 'loss';
                    const isBuy = (trade.direction || '').toLowerCase() === 'buy';
                    const imgBefore = trade.tv_before || trade.image_before || trade.image || trade.image_url;
                    const imgAfter = trade.tv_after || trade.image_after;
                    const beforeSource = getChartSource(imgBefore);
                    const afterSource = getChartSource(imgAfter);
                    const isTvBefore = Boolean(imgBefore && (beforeSource.type === 'tradingview' || beforeSource.type === 'traderscasa' || imgBefore.startsWith('http')));
                    const isTvAfter = Boolean(imgAfter && (afterSource.type === 'tradingview' || afterSource.type === 'traderscasa' || imgAfter.startsWith('http')));
                    const sessInfo = detectTradingSession(trade.trade_time || trade.created_at);

                    return (
                      <div
                        key={trade.id}
                        className="bg-white dark:bg-zinc-900 rounded-xl border border-slate-200 dark:border-zinc-800 overflow-hidden flex flex-col shadow-sm hover:border-slate-300 dark:hover:border-zinc-700 hover:shadow-md transition-all group"
                      >
                        {/* Candlestick / Chart Graphic Split in Two: BEFORE (kiri) & AFTER (kanan) */}
                        <div className="relative aspect-16/10 bg-slate-900 dark:bg-[#0A0A0A] border-b border-slate-200 dark:border-zinc-800 overflow-hidden">
                          
                          <div className="relative w-full h-full flex">
                            {/* Left Half: BEFORE (Entry Setup) */}
                            <div className="w-1/2 h-full border-r border-slate-800 dark:border-zinc-800 relative overflow-hidden bg-black/60">
                              <span className="absolute top-2 left-2 text-[9px] font-mono font-black uppercase px-1.5 py-0.5 rounded bg-red-600/30 text-red-400 border border-red-500/50 z-10 shadow-xs">
                                BEFORE
                              </span>
                              {isTvBefore && (
                                <a
                                  href={imgBefore || '#'}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className={cn(
                                    "absolute bottom-6 left-2 text-[8px] font-mono font-bold uppercase px-1.5 py-0.2 rounded text-white border z-10 transition-colors",
                                    beforeSource.type === 'traderscasa'
                                      ? "bg-emerald-950/80 hover:bg-emerald-600 border-emerald-700"
                                      : "bg-black/80 hover:bg-blue-600 border-slate-700"
                                  )}
                                  title={`Buka chart asli di ${beforeSource.name || 'Web'}`}
                                >
                                  {beforeSource.type === 'traderscasa' ? 'TC ↗' : beforeSource.type === 'tradingview' ? 'TV ↗' : 'Link ↗'}
                                </a>
                              )}
                              {imgBefore ? (
                                <img
                                  src={formatImageUrl(imgBefore)}
                                  alt="Chart Before"
                                  className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform duration-300"
                                />
                              ) : (
                                <CandlestickPreview trade={trade} isAfter={false} />
                              )}
                            </div>

                            {/* Right Half: AFTER (Outcome) */}
                            <div className="w-1/2 h-full relative overflow-hidden bg-black/60">
                              <span className="absolute top-2 left-2 text-[9px] font-mono font-black uppercase px-1.5 py-0.5 rounded bg-slate-800 text-white border border-slate-700 z-10 shadow-xs">
                                AFTER
                              </span>
                              {isTvAfter && (
                                <a
                                  href={imgAfter || '#'}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className={cn(
                                    "absolute bottom-6 left-2 text-[8px] font-mono font-bold uppercase px-1.5 py-0.2 rounded text-white border z-10 transition-colors",
                                    afterSource.type === 'traderscasa'
                                      ? "bg-emerald-950/80 hover:bg-emerald-600 border-emerald-700"
                                      : "bg-black/80 hover:bg-blue-600 border-slate-700"
                                  )}
                                  title={`Buka chart asli di ${afterSource.name || 'Web'}`}
                                >
                                  {afterSource.type === 'traderscasa' ? 'TC ↗' : afterSource.type === 'tradingview' ? 'TV ↗' : 'Link ↗'}
                                </a>
                              )}
                              {imgAfter ? (
                                <img
                                  src={formatImageUrl(imgAfter)}
                                  alt="Chart After"
                                  className="w-full h-full object-cover opacity-90 group-hover:scale-105 transition-transform duration-300"
                                />
                              ) : (
                                <CandlestickPreview trade={trade} isAfter={true} />
                              )}
                            </div>
                          </div>

                          {/* Lightbox / Fullscreen Trigger Button */}
                          <button
                            onClick={() => {
                              setLightboxTrade(trade);
                              setActiveViewMode('split');
                            }}
                            className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/75 hover:bg-red-600 text-white transition-colors cursor-pointer z-20 backdrop-blur-xs shadow-md"
                            title="Buka Lightbox Fullscreen Detail"
                          >
                            <Maximize2 size={13} />
                          </button>

                          {/* Quick Price Tags */}
                          <div className="absolute bottom-1.5 left-2 right-2 flex justify-between text-[9px] font-mono text-slate-300 bg-black/80 backdrop-blur-xs px-2 py-0.5 rounded border border-slate-700/80">
                            <span>Entry: <strong className="text-white">{trade.entry_price || '-'}</strong></span>
                            <span>SL: <strong className="text-red-400">{trade.sl || '-'}</strong></span>
                            <span>TP: <strong className="text-emerald-400">{trade.tp || '-'}</strong></span>
                          </div>
                        </div>

                        {/* Card Body & Badges */}
                        <div className="p-4 flex flex-col gap-3 font-mono text-xs flex-1 justify-between bg-white dark:bg-zinc-900">
                          
                          {/* Row 1: Badges: XAUUSD, BUY/SELL, WIN/LOSS */}
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5">
                              {/* Instrument Badge */}
                              <span className="font-extrabold px-2 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 text-slate-900 dark:text-white border border-slate-200 dark:border-zinc-700">
                                {trade.pair || 'XAUUSD'}
                              </span>

                              {/* Direction BUY / SELL */}
                              <span className={cn(
                                "text-[10px] font-black uppercase px-2 py-0.5 rounded tracking-wider",
                                isBuy
                                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/40"
                                  : "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400 border border-red-200 dark:border-red-900/40"
                              )}>
                                {trade.direction}
                              </span>
                            </div>

                            {/* Status WIN / LOSS / BE */}
                            <div className="flex items-center gap-2">
                              <span className={cn(
                                "text-[10px] font-black uppercase px-2.5 py-0.5 rounded tracking-wider border",
                                isWin 
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800/40" 
                                  : isLoss 
                                  ? "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-900/40" 
                                  : "bg-slate-100 text-slate-700 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700"
                              )}>
                                {trade.result}
                              </span>

                              <span className={cn(
                                "font-bold tabular-nums text-xs",
                                isLoss ? "text-red-600 dark:text-red-400" : "text-slate-900 dark:text-white"
                              )}>
                                {trade.realized_pl !== null && trade.realized_pl !== undefined
                                  ? `${trade.realized_pl > 0 ? '+' : ''}${formatCurrency(trade.realized_pl, user?.currency)}`
                                  : '-'}
                              </span>
                            </div>
                          </div>

                          {/* Row 2: Setup Name & Session */}
                          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400 pt-2 border-t border-slate-100 dark:border-zinc-800">
                            <span>Setup: <strong className="text-slate-900 dark:text-white">{trade.setup_name || 'Standard'}</strong></span>
                            <span className="text-slate-600 dark:text-zinc-400 font-medium">{trade.session || sessInfo.name}</span>
                          </div>

                          {/* Row 3: Trader Psychology / Execution Notes at Bottom */}
                          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 text-[11px] leading-relaxed">
                            <span className="text-[9px] uppercase font-bold text-slate-500 dark:text-zinc-400 block mb-0.5 tracking-wider">
                              Trader Psychology &amp; Execution Note:
                            </span>
                            <p className="italic text-slate-800 dark:text-zinc-200 font-sans">
                              "{trade.notes || 'Disiplin eksekusi sesuai trading plan tanpa emosi berlebih.'}"
                            </p>
                          </div>

                        </div>

                      </div>
                    );
                  })}
                </div>

              </section>
            );
          })
        )}

      </div>

      {/* Lightbox Detail View (Fullscreen Modal) */}
      {lightboxTrade && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-md animate-in fade-in duration-150"
          onClick={() => setLightboxTrade(null)}
        >
          <div 
            className="relative w-full max-w-5xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl shadow-2xl p-6 flex flex-col gap-4 font-mono text-xs max-h-[95vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-zinc-800">
              <div className="flex items-center gap-3">
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  DETAIL VIEW: {lightboxTrade.pair || 'XAUUSD'} {lightboxTrade.direction}
                </span>
                <span className={cn(
                  "text-[10px] font-black uppercase px-2 py-0.5 rounded border",
                  (lightboxTrade.result || '').toLowerCase() === 'win' 
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800" 
                    : "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-400 dark:border-red-900"
                )}>
                  {lightboxTrade.result}
                </span>
                <span className="text-slate-900 dark:text-white font-bold">
                  {(lightboxTrade.realized_pl || 0) > 0 ? '+' : ''}{formatCurrency(lightboxTrade.realized_pl, user?.currency)}
                </span>
              </div>

              {/* View Mode Toggle: Split / Before / After */}
              <div className="flex items-center gap-2">
                <div className="flex items-center bg-slate-100 dark:bg-zinc-950 p-0.5 rounded-lg border border-slate-200 dark:border-zinc-800">
                  <button
                    onClick={() => setActiveViewMode('split')}
                    className={cn("px-2.5 py-1 rounded text-[10px] font-bold cursor-pointer transition-colors", activeViewMode === 'split' ? "bg-red-600 dark:bg-red-500 text-white shadow-xs" : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white")}
                  >
                    Split B/A
                  </button>
                  <button
                    onClick={() => setActiveViewMode('before')}
                    className={cn("px-2.5 py-1 rounded text-[10px] font-bold cursor-pointer transition-colors", activeViewMode === 'before' ? "bg-red-600 dark:bg-red-500 text-white shadow-xs" : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white")}
                  >
                    Before Only
                  </button>
                  <button
                    onClick={() => setActiveViewMode('after')}
                    className={cn("px-2.5 py-1 rounded text-[10px] font-bold cursor-pointer transition-colors", activeViewMode === 'after' ? "bg-red-600 dark:bg-red-500 text-white shadow-xs" : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white")}
                  >
                    After Only
                  </button>
                </div>

                <button
                  onClick={() => setLightboxTrade(null)}
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-300 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Main Visual Display */}
            {(() => {
              const lbBefore = lightboxTrade.tv_before || lightboxTrade.image_before || lightboxTrade.image || lightboxTrade.image_url;
              const lbAfter = lightboxTrade.tv_after || lightboxTrade.image_after;
              const lbBeforeSource = getChartSource(lbBefore);
              const lbAfterSource = getChartSource(lbAfter);
              const isTvBefore = Boolean(lbBefore && (lbBeforeSource.type === 'tradingview' || lbBeforeSource.type === 'traderscasa' || lbBefore.startsWith('http')));
              const isTvAfter = Boolean(lbAfter && (lbAfterSource.type === 'tradingview' || lbAfterSource.type === 'traderscasa' || lbAfter.startsWith('http')));

              return (
                <div className="w-full h-80 sm:h-110 bg-slate-950 dark:bg-[#0A0A0A] rounded-xl border border-slate-200 dark:border-zinc-800 overflow-hidden relative">
                  {activeViewMode === 'split' && (
                    <div className="w-full h-full flex">
                      {/* Before (Left) */}
                      <div className="w-1/2 h-full border-r border-slate-800 dark:border-zinc-800 relative bg-black/60 flex items-center justify-center">
                        <span className="absolute top-2 left-2 text-[9px] font-mono font-black uppercase px-2 py-0.5 rounded bg-red-600/30 text-red-400 border border-red-500/50 z-10">
                          BEFORE (ENTRY)
                        </span>
                        {isTvBefore && (
                          <a
                            href={lbBefore || '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={cn(
                              "absolute top-2 right-2 text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded text-white border z-10 transition-colors",
                              lbBeforeSource.type === 'traderscasa'
                                ? "bg-emerald-950/80 hover:bg-emerald-600 border-emerald-700"
                                : "bg-black/80 hover:bg-blue-600 border-slate-700"
                            )}
                          >
                            {lbBeforeSource.name ? `${lbBeforeSource.name} ↗` : 'Link Chart ↗'}
                          </a>
                        )}
                        {lbBefore ? (
                          <img src={formatImageUrl(lbBefore)} alt="Before Chart" className="w-full h-full object-contain" />
                        ) : (
                          <CandlestickPreview trade={lightboxTrade} isAfter={false} />
                        )}
                      </div>

                      {/* After (Right) */}
                      <div className="w-1/2 h-full relative bg-black/60 flex items-center justify-center">
                        <span className="absolute top-2 left-2 text-[9px] font-mono font-black uppercase px-2 py-0.5 rounded bg-slate-800 text-white border border-slate-700 z-10">
                          AFTER (OUTCOME)
                        </span>
                        {isTvAfter && (
                          <a
                            href={lbAfter || '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={cn(
                              "absolute top-2 right-2 text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded text-white border z-10 transition-colors",
                              lbAfterSource.type === 'traderscasa'
                                ? "bg-emerald-950/80 hover:bg-emerald-600 border-emerald-700"
                                : "bg-black/80 hover:bg-blue-600 border-slate-700"
                            )}
                          >
                            {lbAfterSource.name ? `${lbAfterSource.name} ↗` : 'Link Chart ↗'}
                          </a>
                        )}
                        {lbAfter ? (
                          <img src={formatImageUrl(lbAfter)} alt="After Chart" className="w-full h-full object-contain" />
                        ) : (
                          <CandlestickPreview trade={lightboxTrade} isAfter={true} />
                        )}
                      </div>
                    </div>
                  )}

                  {activeViewMode === 'before' && (
                    <div className="w-full h-full relative flex items-center justify-center bg-black">
                      <span className="absolute top-3 left-3 text-[10px] font-mono font-black uppercase px-2 py-0.5 rounded bg-red-600/30 text-red-400 border border-red-500/50 z-10">
                        BEFORE (ENTRY SETUP)
                      </span>
                      {isTvBefore && (
                        <a
                          href={lbBefore || '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={cn(
                            "absolute top-3 right-3 text-[10px] font-mono font-bold uppercase px-2.5 py-1 rounded text-white border z-10 transition-colors",
                            lbBeforeSource.type === 'traderscasa'
                              ? "bg-emerald-950/80 hover:bg-emerald-600 border-emerald-700"
                              : "bg-black/80 hover:bg-blue-600 border-slate-700"
                          )}
                        >
                          Buka di {lbBeforeSource.name || 'Chart'} ↗
                        </a>
                      )}
                      {lbBefore ? (
                        <img src={formatImageUrl(lbBefore)} alt="Before Chart" className="w-full h-full object-contain" />
                      ) : (
                        <CandlestickPreview trade={lightboxTrade} isAfter={false} />
                      )}
                    </div>
                  )}

                  {activeViewMode === 'after' && (
                    <div className="w-full h-full relative flex items-center justify-center bg-black">
                      <span className="absolute top-3 left-3 text-[10px] font-mono font-black uppercase px-2 py-0.5 rounded bg-slate-800 text-white border border-slate-700 z-10">
                        AFTER (OUTCOME RESULT)
                      </span>
                      {isTvAfter && (
                        <a
                          href={lbAfter || '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={cn(
                            "absolute top-3 right-3 text-[10px] font-mono font-bold uppercase px-2.5 py-1 rounded text-white border z-10 transition-colors",
                            lbAfterSource.type === 'traderscasa'
                              ? "bg-emerald-950/80 hover:bg-emerald-600 border-emerald-700"
                              : "bg-black/80 hover:bg-blue-600 border-slate-700"
                          )}
                        >
                          Buka di {lbAfterSource.name || 'Chart'} ↗
                        </a>
                      )}
                      {lbAfter ? (
                        <img src={formatImageUrl(lbAfter)} alt="After Chart" className="w-full h-full object-contain" />
                      ) : (
                        <CandlestickPreview trade={lightboxTrade} isAfter={true} />
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Parameters & Psychology Note */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 bg-slate-50 dark:bg-zinc-950 rounded-xl border border-slate-200 dark:border-zinc-800">
              <div>
                <span className="text-slate-500 dark:text-zinc-400 text-[10px] block">Entry Price:</span>
                <span className="text-slate-900 dark:text-white font-bold">{lightboxTrade.entry_price || '-'}</span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-zinc-400 text-[10px] block">Stop Loss:</span>
                <span className="text-red-600 dark:text-red-400 font-bold">{lightboxTrade.sl || '-'}</span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-zinc-400 text-[10px] block">Take Profit:</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">{lightboxTrade.tp || '-'}</span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-zinc-400 text-[10px] block">Lot Size:</span>
                <span className="text-slate-900 dark:text-white font-bold">{lightboxTrade.position_size || '0.01'}</span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800">
              <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-zinc-400 block mb-1">
                Catatan Psikologi &amp; Evaluasi Trader:
              </span>
              <p className="text-slate-800 dark:text-zinc-200 text-xs leading-relaxed italic">
                "{lightboxTrade.notes || 'Tidak ada catatan tambahan untuk eksekusi trade ini.'}"
              </p>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
