import React, { useMemo, useState, useEffect } from 'react';
import { Trade, User } from '../types';
import { cn } from '../lib/utils';
import { subDays, startOfDay, format } from 'date-fns';
import { formatCurrency, safeParseDate, safeFormatDate, authFetch } from '../utils';
import {
  TrendingDown,
  DollarSign,
  Percent,
  Scale,
  CalendarDays,
  ChevronRight,
  Info,
  X,
  Target,
  ExternalLink,
  Flame,
  CheckCircle2,
  AlertTriangle,
  Eye,
  Camera
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine
} from 'recharts';
import QuickLotDisplay from './QuickLotDisplay';
import TradeDetailModal from './TradeDetailModal';
import { summarizeOutcomes, classifyTradeOutcome, getOutcomeBadgeClasses } from '../lib/tradeClassification';

interface DashboardProps {
  trades: Trade[];
  user?: User | null;
  onOpenLogTrade?: () => void;
  onOpenCalculators?: () => void;
  onOpenHistory?: () => void;
  onOpenBanking?: () => void;
  currentEquity?: number;
  onUserUpdated?: (user: User) => void;
}

export default function Dashboard({
  trades,
  user,
  onOpenCalculators,
  onOpenHistory,
  currentEquity: propEquity,
  onUserUpdated
}: DashboardProps) {
  // Global Period Filter state
  const [selectedPeriod, setSelectedPeriod] = useState<'ALL' | '30D' | '7D' | 'TODAY'>('ALL');

  // Milestone Detail Modal state
  const [showMilestoneModal, setShowMilestoneModal] = useState<boolean>(false);
  const [editingTargetValue, setEditingTargetValue] = useState<string>('');
  const [isSavingTarget, setIsSavingTarget] = useState<boolean>(false);

  // Trade Detail Modal state
  const [detailTrade, setDetailTrade] = useState<Trade | null>(null);

  // Info Tooltip for Consistency Matrix
  const [showMatrixLegend, setShowMatrixLegend] = useState<boolean>(false);

  // Reactive detection of Dark Mode for SVG Chart elements
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    return typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const observer = new MutationObserver(() => {
      setIsDarkMode(document.documentElement.classList.contains('dark'));
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  // Baseline starting balance reference
  const startingBalance = useMemo(() => {
    return user?.initial_balance ?? (trades.length > 0 ? trades[trades.length - 1].account_balance : 10000);
  }, [user?.initial_balance, trades]);

  const currentEquity = useMemo(() => {
    if (typeof propEquity === 'number') return propEquity;
    if (trades.length > 0) return trades[trades.length - 1].account_balance;
    return startingBalance;
  }, [propEquity, trades, startingBalance]);

  // Target Balance for Account Growth Phase
  const targetBalance = useMemo(() => {
    if (user?.target_balance && Number(user.target_balance) > 0) {
      return Number(user.target_balance);
    }
    return startingBalance > 0 ? Math.round(startingBalance * 1.2) : 10800;
  }, [user?.target_balance, startingBalance]);

  // Account Growth Phase Metrics
  const growthPhase = useMemo(() => {
    const needed = Math.max(0, targetBalance - startingBalance);
    const achieved = Math.max(0, currentEquity - startingBalance);
    let pct = 0;
    if (needed > 0) {
      pct = Math.min(100, Math.max(0, (achieved / needed) * 100));
    } else if (targetBalance > 0) {
      pct = Math.min(100, Math.max(0, (currentEquity / targetBalance) * 100));
    }
    const remaining = Math.max(0, targetBalance - currentEquity);
    const requiredReturn = currentEquity > 0 ? (remaining / currentEquity) * 100 : 0;

    return {
      phaseName: 'Phase 1: Capital Growth',
      percent: Math.round(pct),
      percentExact: Number(pct.toFixed(1)),
      targetBalance,
      remaining,
      requiredReturn: Number(requiredReturn.toFixed(1)),
      isCompleted: currentEquity >= targetBalance
    };
  }, [targetBalance, startingBalance, currentEquity]);

  // Closed trades sorted chronologically
  const completedTrades = useMemo(() => {
    return trades
      .filter(t => t.result && t.result.toLowerCase() !== 'pending')
      .sort((a, b) => safeParseDate(a.created_at).getTime() - safeParseDate(b.created_at).getTime());
  }, [trades]);

  // Synchronized trades filtered by active period
  const periodTrades = useMemo(() => {
    if (selectedPeriod === 'ALL') {
      return completedTrades;
    }

    const now = new Date();
    let cutoff: Date;

    if (selectedPeriod === 'TODAY') {
      cutoff = startOfDay(now);
    } else if (selectedPeriod === '7D') {
      cutoff = startOfDay(subDays(now, 7));
    } else {
      cutoff = startOfDay(subDays(now, 30));
    }

    const cutoffTime = cutoff.getTime();
    return completedTrades.filter(t => safeParseDate(t.created_at).getTime() >= cutoffTime);
  }, [completedTrades, selectedPeriod]);

  // Starting Equity for active period
  const periodBaseEquity = useMemo(() => {
    if (selectedPeriod === 'ALL') {
      return startingBalance;
    }
    const pnlInPeriod = periodTrades.reduce((acc, t) => acc + (t.realized_pl || 0), 0);
    return currentEquity - pnlInPeriod;
  }, [selectedPeriod, startingBalance, periodTrades, currentEquity]);

  // 4 Core Metrics & Smart BE Classification
  const coreMetrics = useMemo(() => {
    const tolerance = user?.be_tolerance !== undefined && user?.be_tolerance !== null ? Number(user.be_tolerance) : 1.0;
    const summary = summarizeOutcomes(periodTrades, tolerance);

    const netRealizedPL = summary.netRealizedPL;
    const returnPercent = periodBaseEquity > 0 ? (netRealizedPL / periodBaseEquity) * 100 : 0;

    const avgWin = summary.wins > 0 ? summary.grossProfit / summary.wins : 0;
    const avgLoss = summary.losses > 0 ? summary.grossLoss / summary.losses : 0;
    const avgRR = avgLoss > 0 ? Number((avgWin / avgLoss).toFixed(2)) : (avgWin > 0 ? 1.0 : 0);

    return {
      ...summary,
      tolerance,
      netRealizedPL,
      returnPercent,
      avgRR
    };
  }, [periodTrades, periodBaseEquity, user?.be_tolerance]);

  // Chart Data preparation (Clean line chart with short vertical height)
  const chartData = useMemo(() => {
    if (completedTrades.length === 0) {
      return [
        { date: 'Start', fullDate: 'Initial Balance', balance: startingBalance, tradePL: 0, pair: '-' },
        { date: 'Now', fullDate: 'Current Balance', balance: currentEquity, tradePL: 0, pair: '-' }
      ];
    }

    if (periodTrades.length === 0) {
      return [
        { date: 'Start', fullDate: 'Period Start', balance: currentEquity, tradePL: 0, pair: '-' },
        { date: 'Now', fullDate: 'Current Balance', balance: currentEquity, tradePL: 0, pair: '-' }
      ];
    }

    let running = periodBaseEquity;
    const initialPoint = {
      date: 'Start',
      fullDate: selectedPeriod === 'ALL' ? 'Starting Balance' : 'Period Open',
      balance: running,
      tradePL: 0,
      pair: '-'
    };

    const points = periodTrades.map(t => {
      running += (t.realized_pl || 0);
      const d = safeParseDate(t.created_at);
      return {
        date: safeFormatDate(d, 'dd MMM'),
        fullDate: safeFormatDate(d, 'dd MMM yyyy, HH:mm'),
        balance: running,
        tradePL: t.realized_pl || 0,
        pair: t.pair || 'XAUUSD',
        direction: t.direction || 'Buy',
        result: t.result || 'Win'
      };
    });

    return [initialPoint, ...points];
  }, [completedTrades, periodTrades, startingBalance, currentEquity, periodBaseEquity, selectedPeriod]);

  // 30-Day Consistency & Win Rate Matrix
  const consistencyMatrix = useMemo(() => {
    const now = new Date();
    const days: {
      dateStr: string;
      displayDate: string;
      tradesCount: number;
      pnl: number;
      status: 'win' | 'loss' | 'be' | 'empty';
    }[] = [];

    for (let i = 29; i >= 0; i--) {
      const d = subDays(now, i);
      const dateKey = format(d, 'yyyy-MM-dd');
      const displayDate = format(d, 'dd MMM');

      const dayTrades = completedTrades.filter(t => {
        try {
          return format(safeParseDate(t.created_at), 'yyyy-MM-dd') === dateKey;
        } catch {
          return false;
        }
      });

      const dayPnl = dayTrades.reduce((acc, t) => acc + (t.realized_pl || 0), 0);
      let status: 'win' | 'loss' | 'be' | 'empty' = 'empty';
      if (dayTrades.length > 0) {
        if (dayPnl > 0) status = 'win';
        else if (dayPnl < 0) status = 'loss';
        else status = 'be';
      }

      days.push({
        dateStr: dateKey,
        displayDate,
        tradesCount: dayTrades.length,
        pnl: dayPnl,
        status
      });
    }

    const activeDays = days.filter(d => d.tradesCount > 0);
    const winDays = days.filter(d => d.status === 'win');
    const consistencyRate = activeDays.length > 0 
      ? Math.round((winDays.length / activeDays.length) * 100) 
      : 0;

    return {
      days,
      activeDaysCount: activeDays.length,
      winDaysCount: winDays.length,
      consistencyRate
    };
  }, [completedTrades]);

  // Recent 5 Trades (chronological descending)
  const recentTrades = useMemo(() => {
    return [...trades]
      .sort((a, b) => safeParseDate(b.created_at).getTime() - safeParseDate(a.created_at).getTime())
      .slice(0, 5);
  }, [trades]);

  const periodLabel = selectedPeriod === 'TODAY' 
    ? 'Today' 
    : selectedPeriod === '7D' 
    ? 'Past 7 Days' 
    : selectedPeriod === '30D' 
    ? 'Past 30 Days' 
    : 'All Time';

  // Handle Save Target in Milestone Modal
  const handleSaveTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(editingTargetValue);
    if (isNaN(val) || val <= 0) return;

    try {
      setIsSavingTarget(true);
      const res = await authFetch('/api/auth/target-goal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target_balance: val })
      });

      if (res.ok) {
        if (user && onUserUpdated) {
          onUserUpdated({ ...user, target_balance: val });
        }
        setShowMilestoneModal(false);
      }
    } catch (err) {
      console.error('Failed to save target goal:', err);
    } finally {
      setIsSavingTarget(false);
    }
  };

  // Recharts theme colors
  const chartStrokeColor = isDarkMode ? '#EF4444' : '#DC2626';
  const chartAxisStroke = isDarkMode ? '#71717A' : '#94A3B8';
  const chartGridStroke = isDarkMode ? '#27272A' : '#E2E8F0';

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 text-slate-900 dark:bg-zinc-950 dark:text-slate-50 font-sans selection:bg-red-500/20">
      <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6">

        {/* ======================================================== */}
        {/* Section A: Quick Trade Setup (Lot Calculator Mini-Bar)     */}
        {/* ======================================================== */}
        <QuickLotDisplay 
          currentEquity={currentEquity} 
          user={user} 
          onOpenCalculators={onOpenCalculators} 
        />

        {/* ======================================================== */}
        {/* Section B: Core Metrics Grid (4 Primary Cards: 1x4 or 2x2) */}
        {/* ======================================================== */}
        <div className="space-y-3">
          {/* Period Filter Bar */}
          <div className="flex items-center justify-between gap-3 bg-white dark:bg-zinc-900 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-zinc-800 shadow-sm">
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 flex items-center gap-1.5">
                <CalendarDays size={13} className="text-red-600 dark:text-red-500" />
                Range:
              </span>
              <span className="text-xs font-mono text-slate-900 dark:text-slate-50 font-bold">
                {periodLabel}
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 dark:bg-zinc-950 dark:text-zinc-400 dark:border-zinc-800">
                {periodTrades.length} trades
              </span>
            </div>

            {/* Filter Buttons */}
            <div className="flex items-center bg-slate-100 border border-slate-200 dark:bg-zinc-950 dark:border-zinc-800 rounded-md p-0.5 text-xs font-mono">
              {(['TODAY', '7D', '30D', 'ALL'] as const).map(period => (
                <button
                  key={period}
                  onClick={() => setSelectedPeriod(period)}
                  className={cn(
                    "px-2.5 sm:px-3 py-1 rounded transition-colors cursor-pointer",
                    selectedPeriod === period
                      ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-slate-50 font-bold shadow-xs border border-slate-200 dark:border-zinc-700"
                      : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-slate-50"
                  )}
                >
                  {period === 'TODAY' ? 'Today' : period === '7D' ? '7D' : period === '30D' ? '30D' : 'All'}
                </button>
              ))}
            </div>
          </div>

          {/* 4 Primary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">

            {/* Card 1: Net Realized P/L */}
            <div className="bg-white dark:bg-zinc-900 rounded-xl border border-slate-200 dark:border-zinc-800 p-4 sm:p-5 flex flex-col justify-between shadow-sm">
              <div>
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-100 dark:border-zinc-800 mb-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400 font-semibold">
                    Net Realized P/L
                  </span>
                  <DollarSign size={13} className="text-slate-400 dark:text-zinc-500" />
                </div>
                <div className="text-xl sm:text-2xl font-extrabold font-mono tracking-tight text-slate-900 dark:text-slate-50 tabular-nums">
                  {coreMetrics.netRealizedPL >= 0 ? '+' : ''}{formatCurrency(coreMetrics.netRealizedPL, user?.currency)}
                </div>
              </div>
              <div className="mt-3 pt-2 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between text-[11px] font-mono">
                <span className="text-slate-500 dark:text-zinc-400">Growth:</span>
                <span className={cn(
                  "font-bold tabular-nums",
                  coreMetrics.returnPercent < 0 ? "text-red-600 dark:text-red-500" : "text-emerald-600 dark:text-emerald-400"
                )}>
                  {coreMetrics.returnPercent >= 0 ? '+' : ''}{coreMetrics.returnPercent.toFixed(2)}%
                </span>
              </div>
            </div>

            {/* Card 2: Current Equity */}
            <div className="bg-white dark:bg-zinc-900 rounded-xl border border-slate-200 dark:border-zinc-800 p-4 sm:p-5 flex flex-col justify-between shadow-sm">
              <div>
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-100 dark:border-zinc-800 mb-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400 font-semibold">
                    Current Equity
                  </span>
                  <Scale size={13} className="text-slate-400 dark:text-zinc-500" />
                </div>
                <div className="text-xl sm:text-2xl font-extrabold font-mono tracking-tight text-slate-900 dark:text-slate-50 tabular-nums">
                  {formatCurrency(currentEquity, user?.currency)}
                </div>
              </div>
              <div className="mt-3 pt-2 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-zinc-400">
                <span>Starting Bal:</span>
                <span className="text-slate-900 dark:text-slate-50 font-medium tabular-nums">
                  {formatCurrency(startingBalance, user?.currency)}
                </span>
              </div>
            </div>

            {/* Card 3: Smart Win Rate */}
            <div className="bg-white dark:bg-zinc-900 rounded-xl border border-slate-200 dark:border-zinc-800 p-4 sm:p-5 flex flex-col justify-between shadow-sm">
              <div>
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-100 dark:border-zinc-800 mb-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400 font-semibold">
                    Win Rate
                  </span>
                  <Percent size={13} className="text-slate-400 dark:text-zinc-500" />
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-xl sm:text-2xl font-extrabold font-mono tracking-tight text-slate-900 dark:text-slate-50 tabular-nums">
                    {coreMetrics.wins + coreMetrics.losses > 0 ? `${coreMetrics.winRate}%` : '--'}
                  </span>
                  {coreMetrics.wins > 0 && (
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 font-bold">
                      {coreMetrics.wins}W
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-3 pt-2 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between text-[11px] font-mono">
                <span className="text-slate-500 dark:text-zinc-400">Decisive Ratio:</span>
                <span className="text-slate-900 dark:text-slate-50 font-medium">
                  {coreMetrics.wins}W · {coreMetrics.losses}L
                </span>
              </div>
            </div>

            {/* Card 4: Total Pips / Avg R:R */}
            <div className="bg-white dark:bg-zinc-900 rounded-xl border border-slate-200 dark:border-zinc-800 p-4 sm:p-5 flex flex-col justify-between shadow-sm">
              <div>
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-100 dark:border-zinc-800 mb-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400 font-semibold">
                    Total Pips / Avg R:R
                  </span>
                  <Flame size={13} className="text-red-600 dark:text-red-500" />
                </div>
                <div className="text-xl sm:text-2xl font-extrabold font-mono tracking-tight text-slate-900 dark:text-slate-50 tabular-nums">
                  {coreMetrics.totalPips >= 0 ? '+' : ''}{coreMetrics.totalPips} <span className="text-xs text-slate-400 dark:text-zinc-400 font-normal">pips</span>
                </div>
              </div>
              <div className="mt-3 pt-2 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-zinc-400">
                <span>Avg R:R:</span>
                <span className="text-red-600 dark:text-red-500 font-bold tabular-nums">
                  1:{coreMetrics.avgRR}
                </span>
              </div>
            </div>

          </div>

          {/* Smart Break Even Classification Breakdown Strip */}
          <div className="p-3.5 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-mono shadow-sm">
            <div className="flex items-center gap-2">
              <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500 dark:text-zinc-400">
                Smart BE Outcomes:
              </span>
              <span className="text-[10px] text-slate-400 dark:text-zinc-500">
                (Toleransi: ${coreMetrics.tolerance.toFixed(2)})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* WIN */}
              <div className="px-2 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-[#0F291E] dark:text-[#22C55E] dark:border-[#22C55E]/40 flex items-center gap-1.5 font-bold">
                <span>WIN</span>
                <span className="px-1 py-0.2 rounded bg-emerald-200/60 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-300 text-[10px] tabular-nums">
                  {coreMetrics.wins}
                </span>
              </div>

              {/* BE+ */}
              <div className="px-2 py-1 rounded-md bg-emerald-50/70 text-emerald-800 border border-emerald-300 dark:bg-[#0F2417] dark:text-[#4ADE80] dark:border-[#4ADE80]/40 flex items-center gap-1.5 font-bold">
                <span>BE+</span>
                <span className="px-1 py-0.2 rounded bg-emerald-200/60 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-300 text-[10px] tabular-nums">
                  {coreMetrics.bePlus}
                </span>
              </div>

              {/* BE */}
              <div className="px-2 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-300 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700 flex items-center gap-1.5 font-bold">
                <span>BE</span>
                <span className="px-1 py-0.2 rounded bg-slate-200 dark:bg-zinc-700 text-slate-800 dark:text-zinc-200 text-[10px] tabular-nums">
                  {coreMetrics.be}
                </span>
              </div>

              {/* BE- */}
              <div className="px-2 py-1 rounded-md bg-amber-50 text-amber-800 border border-amber-300 dark:bg-[#2A1D0D] dark:text-[#FB923C] dark:border-[#FB923C]/40 flex items-center gap-1.5 font-bold">
                <span>BE-</span>
                <span className="px-1 py-0.2 rounded bg-amber-200/60 dark:bg-amber-950 text-amber-900 dark:text-amber-300 text-[10px] tabular-nums">
                  {coreMetrics.beMinus}
                </span>
              </div>

              {/* LOSS */}
              <div className="px-2 py-1 rounded-md bg-rose-50 text-rose-700 border border-rose-200 dark:bg-[#251010] dark:text-red-500 dark:border-red-500/40 flex items-center gap-1.5 font-bold">
                <span>LOSS</span>
                <span className="px-1 py-0.2 rounded bg-rose-200/60 dark:bg-rose-950 text-rose-900 dark:text-rose-300 text-[10px] tabular-nums">
                  {coreMetrics.losses}
                </span>
              </div>

              {/* Total Trades Divider */}
              <div className="text-[11px] text-slate-500 dark:text-zinc-400 pl-2 border-l border-slate-200 dark:border-zinc-800">
                Total: <strong className="text-slate-900 dark:text-slate-50 tabular-nums">{coreMetrics.totalClosed}</strong>
              </div>
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* Section C: Account Growth Phase (Interactive Progress)   */}
        {/* ======================================================== */}
        <div 
          onClick={() => {
            setEditingTargetValue(String(growthPhase.targetBalance));
            setShowMilestoneModal(true);
          }}
          className="bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-800/80 border border-slate-200 dark:border-zinc-800 hover:border-red-600/40 dark:hover:border-red-500/50 rounded-xl p-4 transition-all duration-200 cursor-pointer shadow-sm group"
          title="Klik untuk membuka detail target milestone & edit target"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-2.5">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-red-600 dark:bg-red-500 animate-pulse"></span>
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-900 dark:text-slate-50">
                Account Growth: {growthPhase.phaseName}
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-red-50 text-red-600 border border-red-200 dark:bg-red-950/60 dark:text-red-400 dark:border-red-500/40 font-bold">
                {growthPhase.percent}% Reached
              </span>
            </div>

            <div className="flex items-center gap-3 text-xs font-mono text-slate-500 dark:text-zinc-400">
              <span>Target: <strong className="text-slate-900 dark:text-slate-50">{formatCurrency(growthPhase.targetBalance, user?.currency)}</strong></span>
              <span className="text-slate-300 dark:text-zinc-700">·</span>
              <span>Sisa: <strong className="text-red-600 dark:text-red-500">{formatCurrency(growthPhase.remaining, user?.currency)}</strong></span>
              <span className="text-xs text-red-600 dark:text-red-500 font-bold group-hover:translate-x-0.5 transition-transform">
                &gt;
              </span>
            </div>
          </div>

          {/* Slim Progress Bar with Glowing Crimson Red Fill */}
          <div className="w-full bg-slate-100 dark:bg-zinc-950 h-2 rounded-full overflow-hidden border border-slate-200 dark:border-zinc-800">
            <div 
              className="bg-red-600 dark:bg-red-500 h-full rounded-full transition-all duration-500 shadow-[0_0_12px_rgba(220,38,38,0.4)] dark:shadow-[0_0_12px_rgba(239,68,68,0.6)]"
              style={{ width: `${Math.min(100, Math.max(2, growthPhase.percent))}%` }}
            ></div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* Section D: Main Analytics Section (2-Column PC Layout)   */}
        {/* ======================================================== */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

          {/* Left Column: Account Equity Growth Chart */}
          <div className="bg-white dark:bg-zinc-900 rounded-xl border border-slate-200 dark:border-zinc-800 p-5 shadow-sm flex flex-col justify-between">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-zinc-800 mb-3">
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-slate-50 font-mono">
                  Account Equity Growth
                </h3>
              </div>
              <div className="flex items-center gap-3 text-xs font-mono">
                <span className="text-[10px] text-slate-500 dark:text-zinc-400">
                  Start: {formatCurrency(startingBalance, user?.currency)}
                </span>
                <span className="text-[10px] text-slate-900 dark:text-slate-50 font-bold">
                  Now: {formatCurrency(currentEquity, user?.currency)}
                </span>
              </div>
            </div>

            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="equityRedGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={chartStrokeColor} stopOpacity={0.25} />
                      <stop offset="95%" stopColor={chartStrokeColor} stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <XAxis 
                    dataKey="date" 
                    stroke={chartAxisStroke} 
                    fontSize={10} 
                    fontFamily="monospace"
                    tickLine={false} 
                    axisLine={{ stroke: chartGridStroke }}
                    minTickGap={30}
                  />
                  <YAxis 
                    stroke={chartAxisStroke} 
                    fontSize={10} 
                    fontFamily="monospace"
                    tickLine={false} 
                    axisLine={false}
                    domain={['auto', 'auto']}
                    tickFormatter={(val) => {
                      if (Math.abs(val) >= 1000) return `$${(val / 1000).toFixed(1)}k`;
                      return `$${val}`;
                    }}
                    width={55}
                  />
                  <Tooltip 
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const data = payload[0].payload;
                        const hasPL = data.tradePL !== 0;
                        return (
                          <div className="bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 p-3 rounded-lg shadow-xl text-xs font-mono space-y-1">
                            <div className="text-[10px] text-slate-500 dark:text-zinc-400 pb-1 border-b border-slate-100 dark:border-zinc-800">
                              {data.fullDate || data.date}
                            </div>
                            <div className="flex items-baseline justify-between gap-4">
                              <span className="text-slate-500 dark:text-zinc-400">Equity:</span>
                              <span className="font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                                {formatCurrency(data.balance, user?.currency)}
                              </span>
                            </div>
                            {hasPL && (
                              <div className="flex items-baseline justify-between gap-4 pt-1 border-t border-slate-100 dark:border-zinc-800">
                                <span className="text-slate-500 dark:text-zinc-400">{data.pair} ({data.direction}):</span>
                                <span className={cn(
                                  "font-bold tabular-nums",
                                  data.tradePL < 0 ? "text-red-600 dark:text-red-500" : "text-emerald-600 dark:text-emerald-400"
                                )}>
                                  {data.tradePL > 0 ? '+' : ''}{formatCurrency(data.tradePL, user?.currency)}
                                </span>
                              </div>
                            )}
                          </div>
                        );
                      }
                      return null;
                    }}
                  />
                  <ReferenceLine 
                    y={startingBalance} 
                    stroke={chartAxisStroke} 
                    strokeDasharray="3 3" 
                    strokeWidth={1}
                  />
                  <Area 
                    type="monotone" 
                    dataKey="balance" 
                    stroke={chartStrokeColor} 
                    strokeWidth={2} 
                    fillOpacity={1} 
                    fill="url(#equityRedGradient)" 
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Right Column: Consistency & Win Rate Matrix (30-Day Calendar) */}
          <div className="bg-white dark:bg-zinc-900 rounded-xl border border-slate-200 dark:border-zinc-800 p-5 shadow-sm flex flex-col justify-between relative">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-zinc-800 mb-3">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-slate-50 font-mono">
                  Consistency &amp; Win Rate Matrix
                </h3>
                {/* Info Tooltip Icon concealing legends */}
                <div className="relative">
                  <button
                    onClick={() => setShowMatrixLegend(!showMatrixLegend)}
                    className="p-1 rounded text-slate-400 hover:text-slate-900 hover:bg-slate-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                    title="Keterangan Warna Matrix"
                  >
                    <Info size={13} />
                  </button>
                  {showMatrixLegend && (
                    <div className="absolute left-0 top-6 z-30 w-52 p-2.5 rounded-lg bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 shadow-xl text-[11px] font-mono space-y-1.5 animate-in fade-in duration-150">
                      <div className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded bg-slate-900 dark:bg-white border border-slate-300 dark:border-transparent"></span>
                        <span className="text-slate-900 dark:text-slate-50 font-medium">Profit Day (Win)</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded bg-red-600 dark:bg-red-500"></span>
                        <span className="text-red-600 dark:text-red-500 font-medium">Loss Day</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded bg-slate-200 dark:bg-zinc-700"></span>
                        <span className="text-slate-600 dark:text-zinc-300 font-medium">Break Even</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800"></span>
                        <span className="text-slate-400 dark:text-zinc-500 font-medium">No Trades</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="text-xs font-mono text-slate-500 dark:text-zinc-400">
                <span>30-Day Consistency: </span>
                <strong className="text-slate-900 dark:text-slate-50 font-bold">{consistencyMatrix.consistencyRate}%</strong>
              </div>
            </div>

            {/* 30-Day Grid */}
            <div className="grid grid-cols-6 sm:grid-cols-10 gap-2 my-auto py-2">
              {consistencyMatrix.days.map((day) => {
                const isWin = day.status === 'win';
                const isLoss = day.status === 'loss';
                const isBE = day.status === 'be';

                return (
                  <div
                    key={day.dateStr}
                    className={cn(
                      "aspect-square rounded-md p-1 flex flex-col justify-between text-center transition-all cursor-default relative group",
                      isWin 
                        ? "bg-slate-900 text-white font-extrabold shadow-sm dark:bg-white dark:text-zinc-950 dark:shadow-[0_0_8px_rgba(255,255,255,0.35)]" 
                        : isLoss 
                        ? "bg-red-600 text-white font-bold dark:bg-red-500 dark:shadow-[0_0_8px_rgba(239,68,68,0.35)]"
                        : isBE
                        ? "bg-slate-200 text-slate-800 font-bold dark:bg-zinc-800 dark:text-zinc-200"
                        : "bg-slate-100 border border-slate-200 text-slate-400 dark:bg-zinc-950 dark:border-zinc-850 dark:text-zinc-600"
                    )}
                  >
                    <span className="text-[9px] font-mono leading-none font-bold">
                      {day.displayDate.split(' ')[0]}
                    </span>
                    <span className="text-[8px] font-mono leading-none opacity-80">
                      {isWin ? '✓' : isLoss ? '✕' : isBE ? '—' : '·'}
                    </span>

                    {/* Day Tooltip */}
                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 hidden group-hover:block z-20 pointer-events-none whitespace-nowrap bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 px-2 py-1 rounded text-[10px] font-mono shadow-xl text-slate-900 dark:text-slate-50">
                      <div>{day.displayDate}</div>
                      <div>{day.tradesCount} trades · {day.pnl >= 0 ? '+' : ''}{formatCurrency(day.pnl, user?.currency)}</div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Matrix Micro Footer */}
            <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-zinc-400 pt-3 border-t border-slate-200 dark:border-zinc-800 mt-2">
              <span>Active: <strong className="text-slate-900 dark:text-slate-50">{consistencyMatrix.activeDaysCount} Days</strong></span>
              <span>Profit Days: <strong className="text-slate-900 dark:text-slate-50">{consistencyMatrix.winDaysCount} Days</strong></span>
            </div>
          </div>

        </div>

        {/* ======================================================== */}
        {/* Section E: Recent Trade Activity (Last 5 Executed Trades) */}
        {/* ======================================================== */}
        <div className="bg-white dark:bg-zinc-900 rounded-xl border border-slate-200 dark:border-zinc-800 p-5 shadow-sm">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-zinc-800 mb-4">
            <div>
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-slate-50 font-mono">
                Recent Trade Activity
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5">
                5 transaksi terakhir yang tercatat
              </p>
            </div>

            {onOpenHistory && (
              <button
                onClick={onOpenHistory}
                className="text-xs font-mono font-bold text-red-600 hover:text-red-700 dark:text-red-500 dark:hover:text-red-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>View Full History &gt;</span>
              </button>
            )}
          </div>

          {recentTrades.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-zinc-400 font-mono">
              Belum ada transaksi tercatat. Catat trade melalui Telegram Bot atau gunakan menu + Log New Trade.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono tabular-nums">
                <thead className="bg-slate-100 text-slate-500 dark:bg-zinc-950 dark:text-zinc-400 uppercase text-[10px] tracking-wider border-b border-slate-200 dark:border-zinc-800">
                  <tr>
                    <th className="px-3.5 py-2.5">Date / Time</th>
                    <th className="px-3.5 py-2.5">Pair</th>
                    <th className="px-3.5 py-2.5">Direction</th>
                    <th className="px-3.5 py-2.5">Lot</th>
                    <th className="px-3.5 py-2.5 text-right">Pips</th>
                    <th className="px-3.5 py-2.5 text-right">Realized P/L</th>
                    <th className="px-3.5 py-2.5 text-center">Outcome</th>
                    <th className="px-3.5 py-2.5 text-center">Chart</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
                  {recentTrades.map(t => {
                    const classification = classifyTradeOutcome(t, user?.be_tolerance || 1.0);
                    const outcomeStyle = getOutcomeBadgeClasses(classification.outcome);
                    const isBuy = (t.direction || '').toLowerCase() === 'buy';
                    const hasChart = Boolean(t.tv_before || t.tv_after || t.image_before || t.image_after || t.image || t.image_url);
                    const hasDetails = Boolean(hasChart || t.reason || t.notes);

                    return (
                      <tr
                        key={t.id}
                        onClick={() => setDetailTrade(t)}
                        className="hover:bg-slate-50 dark:hover:bg-zinc-800/50 transition-colors cursor-pointer"
                      >
                        <td className="px-3.5 py-3 text-slate-500 dark:text-zinc-400">
                          {safeFormatDate(t.created_at, 'dd MMM, HH:mm')}
                        </td>
                        <td className="px-3.5 py-3 font-bold text-slate-900 dark:text-slate-50">
                          {t.pair || 'XAUUSD'}
                        </td>
                        <td className="px-3.5 py-3">
                          <span className={cn(
                            "text-[10px] font-extrabold uppercase px-2 py-0.5 rounded tracking-wider",
                            isBuy
                              ? "bg-slate-100 text-slate-900 border border-slate-300 dark:bg-zinc-800 dark:text-white dark:border-zinc-700"
                              : "bg-rose-50 text-rose-700 border border-rose-200 dark:bg-red-950/60 dark:text-red-400 dark:border-red-500/40"
                          )}>
                            {t.direction}
                          </span>
                        </td>
                        <td className="px-3.5 py-3 text-slate-900 dark:text-slate-50 tabular-nums font-medium">
                          {t.position_size ? t.position_size.toFixed(2) : '--'}
                        </td>
                        <td className="px-3.5 py-3 text-right text-slate-500 dark:text-zinc-400 tabular-nums">
                          {t.pips !== null && t.pips !== undefined && Number(t.pips) !== 0
                            ? `${Number(t.pips) > 0 ? '+' : ''}${Number(t.pips).toFixed(1)}p` 
                            : '-'}
                        </td>
                        <td className={cn(
                          "px-3.5 py-3 text-right font-extrabold tabular-nums",
                          classification.netPL < 0 
                            ? "text-red-600 dark:text-red-500" 
                            : classification.netPL > 0 
                            ? "text-emerald-600 dark:text-emerald-400" 
                            : "text-slate-500 dark:text-zinc-400"
                        )}>
                          {classification.netPL > 0 ? '+' : ''}{formatCurrency(classification.netPL, user?.currency)}
                        </td>
                        <td className="px-3.5 py-3 text-center">
                          <span className={cn(
                            "text-[10px] font-bold uppercase px-2 py-0.5 rounded border inline-block tracking-wider",
                            outcomeStyle.badge
                          )}>
                            {classification.label}
                          </span>
                        </td>
                        <td className="px-3.5 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                          {hasDetails ? (
                            <button
                              type="button"
                              onClick={() => setDetailTrade(t)}
                              className={cn(
                                "text-[10px] font-mono inline-flex items-center gap-1 mx-auto px-2 py-1 rounded transition-colors cursor-pointer",
                                hasChart
                                  ? "text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 bg-red-50 dark:bg-red-950/40"
                                  : "text-slate-600 hover:text-slate-900 dark:text-zinc-300 dark:hover:text-white bg-slate-100 dark:bg-zinc-800"
                              )}
                              title="Lihat Alasan Entry & Chart Before-After"
                            >
                              <Eye size={12} />
                              {hasChart && <Camera size={11} />}
                              <span>Detail</span>
                            </button>
                          ) : (
                            <span className="text-slate-300 dark:text-zinc-600">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

      </div>

      {/* ======================================================== */}
      {/* Milestone Detail Modal (Triggered by Account Growth Card) */}
      {/* ======================================================== */}
      {showMilestoneModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 dark:bg-black/80 backdrop-blur-xs">
          <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl relative animate-in fade-in zoom-in-95 duration-150 text-slate-900 dark:text-slate-50">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <Target size={16} className="text-red-600 dark:text-red-500" />
                <h3 className="text-sm font-extrabold uppercase tracking-tight text-slate-900 dark:text-slate-50 font-mono">
                  Account Growth Milestone Detail
                </h3>
              </div>
              <button 
                onClick={() => setShowMilestoneModal(false)}
                className="text-slate-400 hover:text-slate-900 hover:bg-slate-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800 p-1 rounded transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="mt-4 space-y-4 font-mono text-xs">
              {/* Progress Summary Card */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-500 dark:text-zinc-400">Phase:</span>
                  <span className="text-slate-900 dark:text-slate-50 font-bold">{growthPhase.phaseName}</span>
                </div>
                
                {/* Glowing Progress bar */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-slate-500 dark:text-zinc-400">Progress:</span>
                    <span className="text-red-600 dark:text-red-500 font-bold">{growthPhase.percent}% Reached</span>
                  </div>
                  <div className="w-full bg-slate-200 dark:bg-zinc-800 h-2.5 rounded-full overflow-hidden">
                    <div 
                      className="bg-red-600 dark:bg-red-500 h-full rounded-full transition-all duration-300 shadow-[0_0_12px_rgba(220,38,38,0.4)] dark:shadow-[0_0_12px_rgba(239,68,68,0.6)]"
                      style={{ width: `${Math.min(100, Math.max(2, growthPhase.percent))}%` }}
                    ></div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-zinc-800 text-[11px]">
                  <div>
                    <span className="text-slate-500 dark:text-zinc-400">Starting Balance:</span>
                    <div className="text-slate-900 dark:text-slate-50 font-bold">{formatCurrency(startingBalance, user?.currency)}</div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-zinc-400">Current Equity:</span>
                    <div className="text-slate-900 dark:text-slate-50 font-bold">{formatCurrency(currentEquity, user?.currency)}</div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-zinc-400">Target Balance:</span>
                    <div className="text-red-600 dark:text-red-500 font-bold">{formatCurrency(growthPhase.targetBalance, user?.currency)}</div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-zinc-400">Remaining Needed:</span>
                    <div className="text-slate-900 dark:text-slate-50 font-bold">{formatCurrency(growthPhase.remaining, user?.currency)}</div>
                  </div>
                </div>
              </div>

              {/* Edit Target Form */}
              <form onSubmit={handleSaveTarget} className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-50">Ubah Target Balance Akun</span>
                  <span className="text-[10px] text-slate-500 dark:text-zinc-400">Tersinkron ke Telegram &amp; Dashboard</span>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="100"
                    min="100"
                    required
                    value={editingTargetValue}
                    onChange={(e) => setEditingTargetValue(e.target.value)}
                    placeholder="Contoh: 15000"
                    className="flex-1 px-3 py-2 rounded-lg bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-700 text-slate-900 dark:text-slate-50 text-sm font-bold focus:border-red-600 dark:focus:border-red-500 focus:outline-hidden"
                  />
                  <button
                    type="submit"
                    disabled={isSavingTarget}
                    className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-600 text-white text-xs font-bold cursor-pointer transition-colors shrink-0 disabled:opacity-50 shadow-sm"
                  >
                    {isSavingTarget ? 'Menyimpan...' : 'Simpan'}
                  </button>
                </div>

                {/* Quick Presets */}
                <div className="flex items-center gap-1.5 flex-wrap pt-1 text-[10px]">
                  <span className="text-slate-400 dark:text-zinc-500">Quick presets:</span>
                  {[1.1, 1.2, 1.5, 2.0].map(multiplier => {
                    const presetVal = Math.round(startingBalance * multiplier);
                    return (
                      <button
                        type="button"
                        key={multiplier}
                        onClick={() => setEditingTargetValue(String(presetVal))}
                        className="px-2 py-0.5 rounded bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 hover:text-slate-900 dark:bg-zinc-800 dark:hover:bg-zinc-750 dark:border-zinc-700 dark:text-zinc-300 dark:hover:text-white cursor-pointer transition-colors"
                      >
                        +{Math.round((multiplier - 1) * 100)}% ({formatCurrency(presetVal, user?.currency)})
                      </button>
                    );
                  })}
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* Trade Detail & Before-After Gallery Modal                */}
      {/* ======================================================== */}
      {detailTrade && (
        <TradeDetailModal
          trade={detailTrade}
          user={user}
          onClose={() => setDetailTrade(null)}
        />
      )}

    </div>
  );
}
