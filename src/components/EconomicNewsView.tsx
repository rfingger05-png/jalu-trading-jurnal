import React, { useState, useEffect, useMemo } from 'react';
import { 
  RefreshCw, 
  Flame, 
  Info, 
  CheckCircle2, 
  AlertCircle, 
  Calendar,
  Layers,
  ChevronRight,
  TrendingDown
} from 'lucide-react';
import { EconomicNewsItem } from '../lib/newsService';
import { authFetch } from '../utils';
import { cn } from '../lib/utils';

export default function EconomicNewsView() {
  const [news, setNews] = useState<EconomicNewsItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  
  // Category filter chips: All Major, FOMC, CPI/PPI, NFP, PCE, GDP
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'FOMC' | 'CPI/PPI' | 'NFP' | 'PCE' | 'GDP'>('ALL');
  const [timeFilter, setTimeFilter] = useState<'all' | 'upcoming' | 'passed'>('upcoming');
  const [nowTime, setNowTime] = useState<Date>(new Date());

  // Live countdown ticker
  useEffect(() => {
    const timer = setInterval(() => setNowTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const fetchNewsData = async (force = false) => {
    try {
      if (force) setRefreshing(true);
      else setLoading(true);

      const res = await authFetch(`/api/news?refresh=${force ? 'true' : 'false'}`);
      if (res.ok) {
        const data = await res.json();
        if (data.news && Array.isArray(data.news)) {
          setNews(data.news);
        }
      }
    } catch (e) {
      console.error("Failed to fetch news:", e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchNewsData();
  }, []);

  // Strict Tier-1 Major Gold Catalysts Auto-Filtering:
  // FOMC, CPI & Core CPI, PPI & Core PPI, NFP & Employment Rate, PCE Price Index, GDP Growth Data
  const tier1News = useMemo(() => {
    return news.filter(item => {
      // Must be USD currency
      if (item.country && item.country.toUpperCase() !== 'USD') return false;

      const titleUpper = item.title.toUpperCase();

      // FOMC & Federal Reserve Interest Rate Decisions
      const isFOMC = titleUpper.includes('FOMC') || 
                     titleUpper.includes('FED INTEREST RATE') || 
                     titleUpper.includes('FEDERAL FUNDS RATE') ||
                     titleUpper.includes('POWELL SPEECH') ||
                     titleUpper.includes('FED CHAIR POWELL');

      // CPI & Core CPI (Consumer Price Index)
      const isCPI = titleUpper.includes('CPI') || 
                    titleUpper.includes('CONSUMER PRICE INDEX') || 
                    titleUpper.includes('CORE CPI');

      // PPI & Core PPI (Producer Price Index)
      const isPPI = titleUpper.includes('PPI') || 
                    titleUpper.includes('PRODUCER PRICE INDEX');

      // NFP, Non-Farm Payrolls & Unemployment Rate
      const isNFP = titleUpper.includes('NON-FARM') || 
                    titleUpper.includes('NONFARM') || 
                    titleUpper.includes('NFP') || 
                    titleUpper.includes('UNEMPLOYMENT RATE');

      // Core PCE Price Index (Fed's Preferred Inflation Gauge)
      const isPCE = titleUpper.includes('PCE') || 
                    titleUpper.includes('PERSONAL CONSUMPTION EXPENDITURES');

      // GDP Growth Data (Gross Domestic Product)
      const isGDP = titleUpper.includes('GDP') || 
                    titleUpper.includes('GROSS DOMESTIC PRODUCT');

      return isFOMC || isCPI || isPPI || isNFP || isPCE || isGDP;
    });
  }, [news]);

  // Filter events based on active category & time
  const filteredEvents = useMemo(() => {
    return tier1News.filter(item => {
      const titleUpper = item.title.toUpperCase();

      // Time filter
      if (timeFilter === 'upcoming' && item.is_passed) return false;
      if (timeFilter === 'passed' && !item.is_passed) return false;

      // Category filter
      if (categoryFilter === 'FOMC') {
        return titleUpper.includes('FOMC') || titleUpper.includes('FED') || titleUpper.includes('POWELL');
      }
      if (categoryFilter === 'CPI/PPI') {
        return titleUpper.includes('CPI') || titleUpper.includes('PPI');
      }
      if (categoryFilter === 'NFP') {
        return titleUpper.includes('NON-FARM') || titleUpper.includes('NONFARM') || titleUpper.includes('NFP') || titleUpper.includes('UNEMPLOYMENT');
      }
      if (categoryFilter === 'PCE') {
        return titleUpper.includes('PCE');
      }
      if (categoryFilter === 'GDP') {
        return titleUpper.includes('GDP');
      }

      return true;
    });
  }, [tier1News, categoryFilter, timeFilter]);

  // Selected or nearest upcoming active event
  const activeEvent = useMemo(() => {
    if (selectedEventId) {
      const found = tier1News.find(n => (n.id || n.title) === selectedEventId);
      if (found) return found;
    }
    return tier1News.find(n => !n.is_passed) || tier1News[0] || null;
  }, [selectedEventId, tier1News]);

  // Countdown timer for active event
  const countdown = useMemo(() => {
    if (!activeEvent) return null;
    const eventTime = new Date(activeEvent.date).getTime();
    const diff = eventTime - nowTime.getTime();

    if (diff <= 0) return { days: 0, hours: 0, minutes: 0, seconds: 0, passed: true };

    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    const seconds = Math.floor((diff % (1000 * 60)) / 1000);

    return { days, hours, minutes, seconds, passed: false };
  }, [activeEvent, nowTime]);

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 text-slate-900 dark:bg-zinc-950 dark:text-slate-50 p-4 sm:p-6 lg:p-8 font-sans selection:bg-red-500/20">
      <div className="max-w-7xl mx-auto space-y-5">
        
        {/* Top Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-zinc-800">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-zinc-400">
              <span className="uppercase tracking-wider font-semibold">ECONOMIC CALENDAR</span>
              <span className="text-slate-300 dark:text-zinc-600">/</span>
              <span className="text-red-600 dark:text-red-500 font-bold">TIER-1 MAJOR EVENTS ONLY</span>
            </div>
            <h1 className="text-lg sm:text-xl font-black tracking-tight text-slate-900 dark:text-slate-50 uppercase font-mono mt-0.5">
              High Impact Gold Catalysts (XAUUSD)
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => fetchNewsData(true)}
              disabled={refreshing}
              className="px-3.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 hover:border-red-600 dark:hover:border-red-500 text-xs font-mono text-slate-700 dark:text-zinc-300 hover:text-red-600 dark:hover:text-red-400 transition-colors flex items-center gap-2 cursor-pointer disabled:opacity-50 shadow-2xs"
            >
              <RefreshCw size={12} className={refreshing ? "animate-spin text-red-600 dark:text-red-500" : ""} />
              <span>{refreshing ? 'Updating...' : 'Refresh Feed'}</span>
            </button>
          </div>
        </div>

        {/* Category Filter Chips Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-zinc-900 p-2.5 rounded-xl border border-slate-200 dark:border-zinc-800 shadow-sm">
          {/* Quick Category Filter Chips: All Major, FOMC, CPI/PPI, NFP, PCE, GDP */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {(['ALL', 'FOMC', 'CPI/PPI', 'NFP', 'PCE', 'GDP'] as const).map(cat => (
              <button
                key={cat}
                onClick={() => setCategoryFilter(cat)}
                className={cn(
                  "px-3 py-1 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer",
                  categoryFilter === cat
                    ? "bg-red-600 dark:bg-red-500 text-white shadow-xs"
                    : "bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
                )}
              >
                {cat === 'ALL' ? 'All Major' : cat}
              </button>
            ))}
          </div>

          {/* Time Filter Segmented Toggle */}
          <div className="flex items-center bg-slate-100 dark:bg-zinc-950 p-0.5 rounded-lg border border-slate-200 dark:border-zinc-800 text-xs font-mono shrink-0">
            <button
              onClick={() => setTimeFilter('upcoming')}
              className={cn(
                "px-2.5 py-1 rounded-md transition-colors cursor-pointer font-bold",
                timeFilter === 'upcoming' 
                  ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-2xs" 
                  : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
              )}
            >
              Upcoming
            </button>
            <button
              onClick={() => setTimeFilter('passed')}
              className={cn(
                "px-2.5 py-1 rounded-md transition-colors cursor-pointer font-bold",
                timeFilter === 'passed' 
                  ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-2xs" 
                  : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
              )}
            >
              Passed
            </button>
            <button
              onClick={() => setTimeFilter('all')}
              className={cn(
                "px-2.5 py-1 rounded-md transition-colors cursor-pointer font-bold",
                timeFilter === 'all' 
                  ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-2xs" 
                  : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
              )}
            >
              All
            </button>
          </div>
        </div>

        {/* ======================================================== */}
        {/* Full 2-Column Side-by-Side Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

          {/* Left Column (5 Cols): Major Economic Event List */}
          <div className="lg:col-span-5 bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 p-4 space-y-3 shadow-sm">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-zinc-800">
              <span className="text-xs font-mono uppercase tracking-wider text-slate-900 dark:text-slate-100 font-bold flex items-center gap-2">
                <Layers size={13} className="text-red-600 dark:text-red-500" />
                Major Events ({filteredEvents.length})
              </span>
              <span className="text-[10px] font-mono text-slate-500 dark:text-zinc-400">
                Sorted by schedule
              </span>
            </div>

            {loading ? (
              <div className="py-12 text-center text-xs text-slate-400 dark:text-zinc-500 font-mono animate-pulse">
                Loading live economic events...
              </div>
            ) : filteredEvents.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500 dark:text-zinc-400 font-mono">
                Tidak ada agenda berita Tier-1 pada filter ini.
              </div>
            ) : (
              <div className="space-y-2 max-h-[620px] overflow-y-auto pr-1">
                {filteredEvents.map(item => {
                  const id = item.id || item.title;
                  const isSelected = activeEvent && (activeEvent.id || activeEvent.title) === id;
                  const isHigh = String(item.impact).toLowerCase() === 'high';

                  return (
                    <div
                      key={id}
                      onClick={() => setSelectedEventId(id)}
                      className={cn(
                        "p-3 rounded-xl border transition-all cursor-pointer font-mono text-xs flex flex-col gap-1.5",
                        isSelected
                          ? "bg-red-50/80 border-red-500 dark:bg-red-950/30 dark:border-red-500 shadow-2xs"
                          : "bg-slate-50 dark:bg-zinc-950 border-slate-200 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700 hover:bg-slate-100 dark:hover:bg-zinc-900"
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className={cn(
                            "w-2 h-2 rounded-full",
                            isHigh ? "bg-red-600 dark:bg-red-500" : "bg-slate-400"
                          )}></span>
                          <span className="text-[10px] text-slate-500 dark:text-zinc-400 font-semibold">
                            {item.date_wib} · {item.time_wib} WIB
                          </span>
                        </div>
                        {item.is_passed ? (
                          <span className="text-[9px] uppercase px-1.5 py-0.2 rounded bg-slate-200 text-slate-700 dark:bg-zinc-800 dark:text-zinc-400">
                            Passed
                          </span>
                        ) : (
                          <span className="text-[9px] uppercase px-1.5 py-0.2 rounded bg-red-100 text-red-700 dark:bg-red-950/80 dark:text-red-400 font-bold">
                            Upcoming
                          </span>
                        )}
                      </div>

                      <div className="font-bold text-slate-900 dark:text-slate-100 text-xs leading-snug">
                        {item.title}
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400 pt-1 border-t border-slate-200 dark:border-zinc-850">
                        <span>Prev: <strong className="text-slate-900 dark:text-slate-200">{item.previous || '-'}</strong></span>
                        <span>Frcst: <strong className="text-slate-900 dark:text-slate-200">{item.forecast || '-'}</strong></span>
                        {item.actual && (
                          <span className="text-red-600 dark:text-red-400 font-bold">Act: {item.actual}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Column (7 Cols): Event Detail Panel & Live Countdown */}
          <div className="lg:col-span-7 bg-white dark:bg-zinc-900 rounded-2xl border border-slate-200 dark:border-zinc-800 p-5 sm:p-6 space-y-6 sticky top-20 shadow-sm">
            {activeEvent ? (
              <>
                {/* Event Title Header */}
                <div className="space-y-2 pb-4 border-b border-slate-100 dark:border-zinc-800">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold font-mono uppercase bg-red-600 dark:bg-red-500 text-white tracking-wider flex items-center gap-1 shadow-2xs">
                      <Flame size={12} />
                      TIER-1 MAJOR EVENT
                    </span>
                    <span className="text-xs font-mono text-slate-900 dark:text-slate-100 font-bold">
                      Currency: USD
                    </span>
                    <span className="text-slate-300 dark:text-zinc-600">·</span>
                    <span className="text-xs font-mono text-slate-500 dark:text-zinc-400">
                      Schedule: {activeEvent.date_wib} · {activeEvent.time_wib} WIB
                    </span>
                  </div>

                  <h2 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-slate-50 font-mono">
                    {activeEvent.title}
                  </h2>
                </div>

                {/* Live Interactive Countdown Timer Panel */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 space-y-2">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-slate-600 dark:text-zinc-400 uppercase font-bold tracking-wider">
                      Event Countdown:
                    </span>
                    <span className={cn(
                      "font-bold text-xs uppercase px-2 py-0.5 rounded",
                      activeEvent.is_passed 
                        ? "bg-slate-200 text-slate-700 dark:bg-zinc-800 dark:text-zinc-400" 
                        : "bg-red-100 text-red-700 dark:bg-red-950/80 dark:text-red-400"
                    )}>
                      {activeEvent.is_passed ? 'Event Telah Dilewati' : 'Live Timer'}
                    </span>
                  </div>

                  {activeEvent.is_passed ? (
                    <div className="py-4 text-center font-mono text-xs text-slate-500 dark:text-zinc-400">
                      Rilis data ini telah selesai dilewati. Periksa angka Actual vs Forecast di bawah.
                    </div>
                  ) : countdown ? (
                    <div className="grid grid-cols-4 gap-2 font-mono text-center pt-2">
                      <div className="p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shadow-2xs">
                        <span className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 tabular-nums block">
                          {String(countdown.days).padStart(2, '0')}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-zinc-400 uppercase">Days</span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shadow-2xs">
                        <span className="text-2xl sm:text-3xl font-black text-red-600 dark:text-red-500 tabular-nums block">
                          {String(countdown.hours).padStart(2, '0')}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-zinc-400 uppercase">Hours</span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shadow-2xs">
                        <span className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-slate-100 tabular-nums block">
                          {String(countdown.minutes).padStart(2, '0')}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-zinc-400 uppercase">Mins</span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 shadow-2xs">
                        <span className="text-2xl sm:text-3xl font-black text-red-600 dark:text-red-500 tabular-nums block animate-pulse">
                          {String(countdown.seconds).padStart(2, '0')}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-zinc-400 uppercase">Secs</span>
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Forecast vs Previous vs Actual Numbers */}
                <div className="space-y-2">
                  <span className="text-xs font-mono uppercase font-bold text-slate-900 dark:text-slate-100 tracking-wider">
                    Forecast vs Previous vs Actual
                  </span>

                  <div className="grid grid-cols-3 gap-3 font-mono text-center">
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800">
                      <span className="text-[10px] text-slate-500 dark:text-zinc-400 uppercase block mb-1">Previous</span>
                      <span className="text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {activeEvent.previous || '--'}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800">
                      <span className="text-[10px] text-slate-500 dark:text-zinc-400 uppercase block mb-1">Forecast</span>
                      <span className="text-base font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                        {activeEvent.forecast || '--'}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-500/40">
                      <span className="text-[10px] text-red-600 dark:text-red-400 uppercase block mb-1 font-bold">Actual</span>
                      <span className="text-base font-black text-slate-900 dark:text-slate-100 tabular-nums">
                        {activeEvent.actual || 'Pending'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Market Impact Details (Specifically for XAUUSD/Gold) */}
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 space-y-3 font-mono text-xs">
                  <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-bold text-xs uppercase tracking-wider">
                    <TrendingDown size={14} className="text-red-600 dark:text-red-500" />
                    <span>Market Impact Logic (XAUUSD / Gold)</span>
                  </div>

                  <p className="text-slate-600 dark:text-zinc-400 leading-relaxed text-[11px]">
                    <strong className="text-slate-900 dark:text-slate-100">Prinsip Korelasi USD vs Emas:</strong> Nilai aktual USD yang lebih tinggi dari Forecast (Bullish USD) umumnya memicu tekanan jual tajam pada emas (<strong className="text-red-600 dark:text-red-400">Bearish XAUUSD / SELL</strong>). Sebaliknya, rilis data USD yang mengecewakan atau di bawah proyeksi memicu reli dorongan harga emas (<strong className="text-emerald-600 dark:text-emerald-400">Bullish XAUUSD / BUY</strong>).
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-200 dark:border-zinc-800 text-[11px]">
                    <div className="p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-1">
                      <div className="text-slate-900 dark:text-slate-100 font-bold">Actual &gt; Forecast</div>
                      <div className="text-slate-500 dark:text-zinc-400">USD Menguat · Potensi Emas Anjlok (Tekanan SELL)</div>
                    </div>

                    <div className="p-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-1">
                      <div className="text-slate-900 dark:text-slate-100 font-bold">Actual &lt; Forecast</div>
                      <div className="text-slate-500 dark:text-zinc-400">USD Melemah · Potensi Emas Reli Naik (Peluang BUY)</div>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="py-20 text-center text-xs text-slate-500 dark:text-zinc-400 font-mono">
                Pilih salah satu agenda berita di kolom kiri untuk melihat rincian kalkulasi dan live timer.
              </div>
            )}
          </div>

        </div>

      </div>
    </div>
  );
}
