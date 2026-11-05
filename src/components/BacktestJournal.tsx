import React, { useState, useEffect, useMemo } from 'react';
import { 
  BacktestSession, 
  BacktestSetup, 
  BacktestAttachment, 
  BacktestStats,
  HypotheticalOutcome,
  SetupValidity,
  BacktestStage,
  User 
} from '../types';
import { cn } from '../lib/utils';
import { authFetch, safeParseDate, formatImageUrl, resizeImage, getChartSource } from '../utils';
import { 
  Plus, 
  Search, 
  Filter, 
  Calendar, 
  Image as ImageIcon, 
  Trash2, 
  Edit3, 
  Copy, 
  ExternalLink, 
  X, 
  Check, 
  Maximize2, 
  TrendingUp, 
  TrendingDown, 
  Layers, 
  Sparkles,
  BookOpen,
  Sliders,
  ChevronRight,
  Info,
  Link as LinkIcon,
  Upload
} from 'lucide-react';

interface BacktestJournalProps {
  user: User | null;
}

export default function BacktestJournal({ user }: BacktestJournalProps) {
  const [sessions, setSessions] = useState<BacktestSession[]>([]);
  const [stats, setStats] = useState<BacktestStats | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState('');
  const [selectedPair, setSelectedPair] = useState('all');
  const [selectedTimeframe, setSelectedTimeframe] = useState('all');
  const [selectedSession, setSelectedSession] = useState('all');
  const [selectedStrategy, setSelectedStrategy] = useState('all');

  // Modals
  const [showWorkspace, setShowWorkspace] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState<number | null>(null);
  const [viewingSession, setViewingSession] = useState<BacktestSession | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; caption?: string; stage?: string } | null>(null);

  // Form State for Workspace
  const [sessionName, setSessionName] = useState('');
  const [backtestDate, setBacktestDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [instrument, setInstrument] = useState('XAUUSD');
  const [timeframe, setTimeframe] = useState('M15');
  const [tradingSession, setTradingSession] = useState('New York');
  const [strategyName, setStrategyName] = useState('Breakout Retest');
  const [marketBias, setMarketBias] = useState('Bullish');
  const [setupType, setSetupType] = useState('Trend Continuation');
  const [marketContext, setMarketContext] = useState('');
  const [detailedEvaluation, setDetailedEvaluation] = useState('');
  const [mistakesLearning, setMistakesLearning] = useState('');
  const [initialNotes, setInitialNotes] = useState('');
  const [attachments, setAttachments] = useState<BacktestAttachment[]>([]);
  const [attachmentInputMode, setAttachmentInputMode] = useState<'upload' | 'tv_link'>('tv_link');
  const [tvAttachmentUrl, setTvAttachmentUrl] = useState<string>('');
  const [tvAttachmentStage, setTvAttachmentStage] = useState<BacktestStage>('Entry Setup');
  const [tvAttachmentCaption, setTvAttachmentCaption] = useState<string>('');
  const [setups, setSetups] = useState<BacktestSetup[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchSessionsAndStats = async () => {
    setLoading(true);
    try {
      const queryParams = new URLSearchParams();
      if (search) queryParams.append('search', search);
      if (selectedPair !== 'all') queryParams.append('instrument', selectedPair);
      if (selectedTimeframe !== 'all') queryParams.append('timeframe', selectedTimeframe);
      if (selectedSession !== 'all') queryParams.append('trading_session', selectedSession);
      if (selectedStrategy !== 'all') queryParams.append('strategy_name', selectedStrategy);

      const [sessRes, statsRes] = await Promise.all([
        authFetch(`/api/backtests?${queryParams.toString()}&t=${Date.now()}`),
        authFetch(`/api/backtests/stats?t=${Date.now()}`)
      ]);

      if (sessRes.ok) {
        const data = await sessRes.json();
        setSessions(data.sessions || []);
      }
      if (statsRes.ok) {
        const statsData = await statsRes.json();
        setStats(statsData);
      }
    } catch (err) {
      console.error('Failed to load backtests:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSessionsAndStats();
  }, [search, selectedPair, selectedTimeframe, selectedSession, selectedStrategy]);

  // Open Create Modal
  const handleOpenCreate = () => {
    setEditingSessionId(null);
    setSessionName(`XAUUSD ${tradingSession} Setup Review`);
    setBacktestDate(new Date().toISOString().split('T')[0]);
    setInstrument('XAUUSD');
    setTimeframe('M15');
    setTradingSession('New York');
    setStrategyName('Breakout Retest');
    setMarketBias('Bullish');
    setSetupType('Trend Continuation');
    setMarketContext('');
    setDetailedEvaluation('');
    setMistakesLearning('');
    setInitialNotes('');
    setAttachments([]);
    setSetups([
      {
        setup_title: 'Setup 1: Retest Level',
        direction: 'Buy',
        entry_price: 2750.50,
        sl_price: 2746.00,
        tp_price: 2764.00,
        risk_reward_ratio: 3.0,
        validity: 'Valid',
        outcome: 'Hypothetical Win',
        notes: 'Price respected higher timeframe demand and swept liquidity before expansion.'
      }
    ]);
    setFormError(null);
    setShowWorkspace(true);
  };

  // Open Edit Modal
  const handleOpenEdit = async (session: BacktestSession) => {
    try {
      const res = await authFetch(`/api/backtests/${session.id}`);
      if (res.ok) {
        const data = await res.json();
        const s = data.session;
        setEditingSessionId(s.id);
        setSessionName(s.session_name || '');
        setBacktestDate(s.backtest_date || new Date().toISOString().split('T')[0]);
        setInstrument(s.instrument || 'XAUUSD');
        setTimeframe(s.timeframe || 'M15');
        setTradingSession(s.trading_session || 'New York');
        setStrategyName(s.strategy_name || 'Breakout Retest');
        setMarketBias(s.market_bias || 'Bullish');
        setSetupType(s.setup_type || 'Trend Continuation');
        setMarketContext(s.market_context || '');
        setDetailedEvaluation(s.detailed_evaluation || '');
        setMistakesLearning(s.mistakes_learning || '');
        setInitialNotes(s.initial_notes || '');
        setAttachments(data.attachments || []);
        setSetups(data.setups || []);
        setFormError(null);
        setShowWorkspace(true);
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Open View Modal
  const handleOpenView = async (session: BacktestSession) => {
    try {
      const res = await authFetch(`/api/backtests/${session.id}`);
      if (res.ok) {
        const data = await res.json();
        setViewingSession({
          ...data.session,
          attachments: data.attachments,
          setups: data.setups
        });
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Duplicate Session
  const handleDuplicate = async (id: number) => {
    try {
      const res = await authFetch(`/api/backtests/${id}/duplicate`, { method: 'POST' });
      if (res.ok) {
        fetchSessionsAndStats();
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Delete Session
  const handleDelete = async (id: number) => {
    if (!confirm('Hapus sesi backtest ini secara permanen? Data transaksi real tidak akan terpengaruh.')) return;
    try {
      const res = await authFetch(`/api/backtests/${id}`, { method: 'DELETE' });
      if (res.ok) {
        if (viewingSession?.id === id) setViewingSession(null);
        fetchSessionsAndStats();
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Handle Image Upload for Attachments
  const handleAddAttachment = async (e: React.ChangeEvent<HTMLInputElement>, stage: BacktestStage = 'Entry Setup') => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const compressed = await resizeImage(file);
      setAttachments(prev => [
        ...prev,
        {
          stage,
          image_url: compressed,
          caption: `${stage} - ${file.name}`
        }
      ]);
    } catch (err) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const base64 = event.target?.result as string;
        setAttachments(prev => [
          ...prev,
          {
            stage,
            image_url: base64,
            caption: `${stage} - ${file.name}`
          }
        ]);
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  // Handle Add Chart Link (TradingView / Traders Casa / Snapshot URL) for Attachments
  const handleAddTvLinkAttachment = () => {
    if (!tvAttachmentUrl.trim()) return;
    const raw = tvAttachmentUrl.trim();
    const formattedUrl = formatImageUrl(raw);
    const source = getChartSource(raw);
    const sourceLabel = source.name || 'Link Chart';
    setAttachments(prev => [
      ...prev,
      {
        stage: tvAttachmentStage,
        image_url: formattedUrl,
        caption: tvAttachmentCaption.trim() || `${tvAttachmentStage} (${sourceLabel})`
      }
    ]);
    setTvAttachmentUrl('');
    setTvAttachmentCaption('');
  };

  // Remove Attachment
  const handleRemoveAttachment = (index: number) => {
    setAttachments(prev => prev.filter((_, i) => i !== index));
  };

  // Add Hypothetical Setup
  const handleAddSetup = () => {
    setSetups(prev => [
      ...prev,
      {
        setup_title: `Setup ${prev.length + 1}`,
        direction: 'Buy',
        entry_price: undefined,
        sl_price: undefined,
        tp_price: undefined,
        risk_reward_ratio: 2.0,
        validity: 'Valid',
        outcome: 'Hypothetical Win',
        notes: ''
      }
    ]);
  };

  // Update Setup field
  const handleUpdateSetup = (index: number, field: keyof BacktestSetup, val: any) => {
    setSetups(prev => {
      const updated = [...prev];
      const current = { ...updated[index], [field]: val };

      // Auto-compute R:R if entry, sl, tp provided
      if (field === 'entry_price' || field === 'sl_price' || field === 'tp_price' || field === 'direction') {
        const entry = Number(field === 'entry_price' ? val : current.entry_price);
        const sl = Number(field === 'sl_price' ? val : current.sl_price);
        const tp = Number(field === 'tp_price' ? val : current.tp_price);
        const dir = field === 'direction' ? val : current.direction;

        if (entry > 0 && sl > 0 && tp > 0 && entry !== sl) {
          const risk = Math.abs(entry - sl);
          const reward = Math.abs(tp - entry);
          if (risk > 0) {
            current.risk_reward_ratio = Number((reward / risk).toFixed(2));
          }
        }
      }

      updated[index] = current;
      return updated;
    });
  };

  // Remove Setup
  const handleRemoveSetup = (index: number) => {
    setSetups(prev => prev.filter((_, i) => i !== index));
  };

  // Save Session (Create or Update)
  const handleSaveSession = async () => {
    if (!sessionName.trim()) {
      setFormError('Nama sesi wajib diisi.');
      return;
    }
    if (!instrument.trim()) {
      setFormError('Pair / Instrumen wajib diisi.');
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    const payload = {
      session_name: sessionName.trim(),
      backtest_date: backtestDate,
      instrument: instrument.trim().toUpperCase(),
      timeframe,
      trading_session: tradingSession,
      strategy_name: strategyName.trim(),
      market_bias: marketBias,
      setup_type: setupType,
      market_context: marketContext.trim(),
      detailed_evaluation: detailedEvaluation.trim(),
      mistakes_learning: mistakesLearning.trim(),
      initial_notes: initialNotes.trim(),
      attachments,
      setups
    };

    try {
      const url = editingSessionId ? `/api/backtests/${editingSessionId}` : '/api/backtests';
      const method = editingSessionId ? 'PUT' : 'POST';

      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        setShowWorkspace(false);
        fetchSessionsAndStats();
      } else {
        const d = await res.json();
        setFormError(d.error || 'Gagal menyimpan sesi backtest.');
      }
    } catch (e: any) {
      setFormError(e?.message || 'Terjadi kesalahan sistem.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Outcome color helper
  const getOutcomeBadge = (outcome: HypotheticalOutcome) => {
    switch (outcome) {
      case 'Hypothetical Win':
        return 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-[#0F291E] dark:text-[#22C55E] dark:border-[#22C55E]/40';
      case 'Hypothetical BE':
        return 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-[#1A1A1A] dark:text-[#A3A3A3] dark:border-[#333333]';
      case 'Hypothetical Loss':
        return 'bg-rose-50 text-rose-700 border-rose-300 dark:bg-[#251010] dark:text-[#FF3333] dark:border-[#FF3333]/40';
      case 'Missed Opportunity':
        return 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-[#2A1D0D] dark:text-[#FB923C] dark:border-[#FB923C]/40';
      case 'Invalid Setup':
      default:
        return 'bg-zinc-100 text-zinc-600 border-zinc-300 dark:bg-[#181818] dark:text-zinc-400 dark:border-zinc-700';
    }
  };

  return (
    <div className="flex-1 flex flex-col p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full gap-6 overflow-y-auto">
      
      {/* 1. Header & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-zinc-200 dark:border-[#262626]">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-[#141414] border border-zinc-300 dark:border-[#262626] flex items-center justify-center text-[#DC2626] dark:text-[#FF3333]">
              <BookOpen size={16} />
            </div>
            <h1 className="text-xl sm:text-2xl font-black font-mono tracking-tight text-zinc-900 dark:text-white">
              Backtest Journal
            </h1>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full font-bold uppercase tracking-wider bg-zinc-200 text-zinc-700 dark:bg-[#1A1A1A] dark:text-[#A3A3A3] border border-zinc-300 dark:border-[#262626]">
              Simulasi Mandiri
            </span>
          </div>
          <p className="text-xs text-zinc-500 dark:text-[#A3A3A3] mt-1 font-mono">
            Dokumentasi chart historis dan pengujian strategi. Data terpisah 100% dari transaksi live & equity riil.
          </p>
        </div>

        <button
          onClick={handleOpenCreate}
          className="px-4 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] dark:bg-[#FF3333] dark:hover:bg-[#E62E2E] text-white font-mono text-xs font-bold transition-all flex items-center gap-2 cursor-pointer shadow-sm self-start sm:self-auto"
        >
          <Plus size={15} />
          <span>New Backtest Session</span>
        </button>
      </div>

      {/* 2. Top Statistics KPI Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Total Sessions */}
        <div className="p-3.5 rounded-xl bg-white dark:bg-[#141414] border border-zinc-200 dark:border-[#262626] flex flex-col shadow-xs">
          <span className="text-[10px] font-mono uppercase text-zinc-500 dark:text-[#A3A3A3] font-semibold tracking-wider">
            Total Sesi
          </span>
          <span className="text-xl font-mono font-black text-zinc-900 dark:text-white mt-1 tabular-nums">
            {stats?.totalSessions || 0}
          </span>
          <span className="text-[10px] text-zinc-400 dark:text-[#737373] mt-0.5">arsip sesi chart</span>
        </div>

        {/* Total Setups Tested */}
        <div className="p-3.5 rounded-xl bg-white dark:bg-[#141414] border border-zinc-200 dark:border-[#262626] flex flex-col shadow-xs">
          <span className="text-[10px] font-mono uppercase text-zinc-500 dark:text-[#A3A3A3] font-semibold tracking-wider">
            Total Setup
          </span>
          <span className="text-xl font-mono font-black text-zinc-900 dark:text-white mt-1 tabular-nums">
            {stats?.totalSetups || 0}
          </span>
          <span className="text-[10px] text-zinc-400 dark:text-[#737373] mt-0.5">setup diuji</span>
        </div>

        {/* Simulated Win Rate */}
        <div className="p-3.5 rounded-xl bg-white dark:bg-[#141414] border border-zinc-200 dark:border-[#262626] flex flex-col shadow-xs">
          <span className="text-[10px] font-mono uppercase text-zinc-500 dark:text-[#A3A3A3] font-semibold tracking-wider">
            Sim. Win Rate
          </span>
          <span className="text-xl font-mono font-black text-emerald-600 dark:text-[#22C55E] mt-1 tabular-nums">
            {stats?.simWinRate ?? 0}%
          </span>
          <span className="text-[10px] text-zinc-400 dark:text-[#737373] mt-0.5">Win/(Win+Loss)</span>
        </div>

        {/* Hypo Wins & Losses */}
        <div className="p-3.5 rounded-xl bg-white dark:bg-[#141414] border border-zinc-200 dark:border-[#262626] flex flex-col shadow-xs">
          <span className="text-[10px] font-mono uppercase text-zinc-500 dark:text-[#A3A3A3] font-semibold tracking-wider">
            Win / Loss
          </span>
          <div className="flex items-baseline gap-1.5 mt-1 font-mono font-black text-lg tabular-nums">
            <span className="text-emerald-600 dark:text-[#22C55E]">{stats?.hypoWins || 0}W</span>
            <span className="text-zinc-400">/</span>
            <span className="text-rose-600 dark:text-[#FF3333]">{stats?.hypoLosses || 0}L</span>
          </div>
          <span className="text-[10px] text-zinc-400 dark:text-[#737373] mt-0.5">hasil simulasi</span>
        </div>

        {/* BE & Missed */}
        <div className="p-3.5 rounded-xl bg-white dark:bg-[#141414] border border-zinc-200 dark:border-[#262626] flex flex-col shadow-xs">
          <span className="text-[10px] font-mono uppercase text-zinc-500 dark:text-[#A3A3A3] font-semibold tracking-wider">
            BE / Missed
          </span>
          <div className="flex items-baseline gap-1.5 mt-1 font-mono font-black text-lg tabular-nums">
            <span className="text-zinc-600 dark:text-zinc-300">{stats?.hypoBEs || 0} BE</span>
            <span className="text-zinc-400">/</span>
            <span className="text-amber-600 dark:text-[#FB923C]">{stats?.missed || 0} M</span>
          </div>
          <span className="text-[10px] text-zinc-400 dark:text-[#737373] mt-0.5">breakeven & lolos</span>
        </div>

        {/* Avg R:R Ratio */}
        <div className="p-3.5 rounded-xl bg-white dark:bg-[#141414] border border-zinc-200 dark:border-[#262626] flex flex-col shadow-xs">
          <span className="text-[10px] font-mono uppercase text-zinc-500 dark:text-[#A3A3A3] font-semibold tracking-wider">
            Rata R:R
          </span>
          <span className="text-xl font-mono font-black text-zinc-900 dark:text-white mt-1 tabular-nums">
            1:{stats?.avgRR ? stats.avgRR.toFixed(1) : '0.0'}
          </span>
          <span className="text-[10px] text-zinc-400 dark:text-[#737373] mt-0.5">risk-to-reward</span>
        </div>
      </div>

      {/* 3. Search & Filter Bar */}
      <div className="p-3 rounded-xl bg-white dark:bg-[#141414] border border-zinc-200 dark:border-[#262626] flex flex-wrap items-center gap-2.5 font-mono text-xs">
        {/* Search */}
        <div className="flex-1 min-w-[200px] relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 dark:text-[#737373]" />
          <input
            type="text"
            placeholder="Cari sesi, strategi, catatan..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-zinc-50 dark:bg-[#0D0D0D] border border-zinc-200 dark:border-[#262626] text-zinc-900 dark:text-white placeholder-zinc-400 dark:placeholder-zinc-600 focus:outline-hidden focus:border-[#DC2626] dark:focus:border-[#FF3333] transition-colors"
          />
        </div>

        {/* Pair Filter */}
        <select
          value={selectedPair}
          onChange={(e) => setSelectedPair(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-[#0D0D0D] border border-zinc-200 dark:border-[#262626] text-zinc-800 dark:text-white cursor-pointer focus:outline-hidden"
        >
          <option value="all">Semua Pair</option>
          <option value="XAUUSD">XAUUSD</option>
          <option value="EURUSD">EURUSD</option>
          <option value="GBPUSD">GBPUSD</option>
          <option value="USDJPY">USDJPY</option>
          <option value="BTCUSD">BTCUSD</option>
        </select>

        {/* Timeframe Filter */}
        <select
          value={selectedTimeframe}
          onChange={(e) => setSelectedTimeframe(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-[#0D0D0D] border border-zinc-200 dark:border-[#262626] text-zinc-800 dark:text-white cursor-pointer focus:outline-hidden"
        >
          <option value="all">Semua TF</option>
          <option value="M1">M1</option>
          <option value="M5">M5</option>
          <option value="M15">M15</option>
          <option value="M30">M30</option>
          <option value="H1">H1</option>
          <option value="H4">H4</option>
          <option value="D1">D1</option>
        </select>

        {/* Session Filter */}
        <select
          value={selectedSession}
          onChange={(e) => setSelectedSession(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-[#0D0D0D] border border-zinc-200 dark:border-[#262626] text-zinc-800 dark:text-white cursor-pointer focus:outline-hidden"
        >
          <option value="all">Semua Sesi</option>
          <option value="Asia">Asia</option>
          <option value="London">London</option>
          <option value="New York">New York</option>
          <option value="Overlap">Overlap</option>
        </select>

        {/* Strategy Filter */}
        <select
          value={selectedStrategy}
          onChange={(e) => setSelectedStrategy(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-[#0D0D0D] border border-zinc-200 dark:border-[#262626] text-zinc-800 dark:text-white cursor-pointer focus:outline-hidden"
        >
          <option value="all">Semua Strategi</option>
          <option value="Breakout Retest">Breakout Retest</option>
          <option value="Order Block">Order Block</option>
          <option value="FVG Mitigation">FVG Mitigation</option>
          <option value="Liquidity Sweep">Liquidity Sweep</option>
          <option value="Price Action">Price Action</option>
        </select>

        {/* Reset Filter Button */}
        {(search || selectedPair !== 'all' || selectedTimeframe !== 'all' || selectedSession !== 'all' || selectedStrategy !== 'all') && (
          <button
            onClick={() => {
              setSearch('');
              setSelectedPair('all');
              setSelectedTimeframe('all');
              setSelectedSession('all');
              setSelectedStrategy('all');
            }}
            className="px-2.5 py-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:text-[#A3A3A3] dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-[#1A1A1A] transition-colors cursor-pointer"
          >
            Reset
          </button>
        )}
      </div>

      {/* 4. Session Cards Grid / Empty State */}
      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center text-zinc-400 font-mono text-xs gap-3">
          <div className="w-5 h-5 border-2 border-[#DC2626] dark:border-[#FF3333] border-t-transparent rounded-full animate-spin"></div>
          <span>Memuat arsip sesi backtest...</span>
        </div>
      ) : sessions.length === 0 ? (
        <div className="py-20 px-4 rounded-xl border border-dashed border-zinc-300 dark:border-[#262626] bg-white dark:bg-[#141414] text-center flex flex-col items-center justify-center">
          <div className="w-12 h-12 rounded-xl bg-zinc-100 dark:bg-[#1A1A1A] border border-zinc-300 dark:border-[#262626] flex items-center justify-center text-zinc-400 mb-3">
            <BookOpen size={24} />
          </div>
          <h3 className="text-base font-bold font-mono text-zinc-900 dark:text-white">
            Belum Ada Sesi Backtest
          </h3>
          <p className="text-xs text-zinc-500 dark:text-[#A3A3A3] mt-1 max-w-md font-mono">
            Mulai uji setup trading Anda pada data historis secara manual. Unggah screenshot analisis dan pantau win rate strategi Anda.
          </p>
          <button
            onClick={handleOpenCreate}
            className="mt-4 px-4 py-2 rounded-lg bg-[#DC2626] dark:bg-[#FF3333] text-white font-mono text-xs font-bold transition-all flex items-center gap-2 cursor-pointer shadow-sm"
          >
            <Plus size={15} />
            <span>Mulai Backtest Pertama</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {sessions.map(session => {
            const dateStr = session.backtest_date || session.created_at?.split('T')[0];
            const primaryImg = session.primary_image || session.attachments?.[0]?.image_url;
            const setupStats = session.stats || {
              hypoWins: session.setups?.filter(s => s.outcome === 'Hypothetical Win').length || 0,
              hypoLosses: session.setups?.filter(s => s.outcome === 'Hypothetical Loss').length || 0,
              hypoBEs: session.setups?.filter(s => s.outcome === 'Hypothetical BE').length || 0,
              simWinRate: 0
            };

            return (
              <div
                key={session.id}
                className="group rounded-xl bg-white dark:bg-[#141414] border border-zinc-200 dark:border-[#262626] hover:border-zinc-300 dark:hover:border-[#3D3D3D] transition-all flex flex-col overflow-hidden shadow-xs"
              >
                {/* Thumbnail / Header Area */}
                {primaryImg ? (
                  <div 
                    className="relative h-40 bg-zinc-950 overflow-hidden cursor-pointer group-hover:opacity-95 transition-opacity"
                    onClick={() => handleOpenView(session)}
                  >
                    <img 
                      src={primaryImg} 
                      alt={session.session_name} 
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent"></div>
                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-black/80 text-white backdrop-blur-xs border border-white/20">
                        {session.instrument}
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-black/80 text-zinc-300 backdrop-blur-xs border border-white/10">
                        {session.timeframe}
                      </span>
                    </div>
                    <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between text-white text-xs font-mono">
                      <span className="text-[11px] font-semibold truncate drop-shadow-sm">
                        {session.strategy_name}
                      </span>
                      <span className="text-[10px] text-zinc-300 bg-black/60 px-1.5 py-0.5 rounded">
                        {session.attachments?.length || 1} gambar
                      </span>
                    </div>
                  </div>
                ) : (
                  <div 
                    className="h-24 bg-zinc-50 dark:bg-[#181818] border-b border-zinc-200 dark:border-[#262626] p-4 flex flex-col justify-between cursor-pointer"
                    onClick={() => handleOpenView(session)}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-zinc-200 dark:bg-[#222222] text-zinc-900 dark:text-white border border-zinc-300 dark:border-[#333333]">
                        {session.instrument}
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-zinc-100 dark:bg-[#1A1A1A] text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-[#262626]">
                        {session.timeframe}
                      </span>
                      <span className="text-[10px] font-mono text-zinc-400 dark:text-zinc-500 ml-auto">
                        Tanpa Screenshot
                      </span>
                    </div>
                    <span className="text-xs font-mono font-bold text-zinc-800 dark:text-zinc-200 truncate">
                      {session.strategy_name || 'Strategi Umum'}
                    </span>
                  </div>
                )}

                {/* Session Card Content */}
                <div className="p-4 flex-1 flex flex-col justify-between gap-3 font-mono">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-500 dark:text-[#A3A3A3] mb-1">
                      <div className="flex items-center gap-1">
                        <Calendar size={12} />
                        <span>{dateStr}</span>
                      </div>
                      <span className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1A1A1A] text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-[#262626]">
                        {session.trading_session}
                      </span>
                    </div>

                    <h4 
                      onClick={() => handleOpenView(session)}
                      className="text-sm font-bold text-zinc-900 dark:text-white line-clamp-1 cursor-pointer hover:text-[#DC2626] dark:hover:text-[#FF3333] transition-colors"
                    >
                      {session.session_name}
                    </h4>

                    {session.market_context && (
                      <p className="text-xs text-zinc-500 dark:text-[#888888] line-clamp-2 mt-1.5 font-sans leading-relaxed">
                        {session.market_context}
                      </p>
                    )}
                  </div>

                  {/* Setups Breakdown Badge Summary */}
                  <div className="pt-3 border-t border-zinc-100 dark:border-[#202020] flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] text-zinc-400 dark:text-[#737373]">Setup:</span>
                      <span className="font-bold text-zinc-800 dark:text-white tabular-nums">
                        {session.setups?.length || session.setups_count || 0}
                      </span>
                      {setupStats.hypoWins > 0 && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded font-bold bg-emerald-50 text-emerald-700 dark:bg-[#0F291E] dark:text-[#22C55E]">
                          {setupStats.hypoWins}W
                        </span>
                      )}
                      {setupStats.hypoLosses > 0 && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded font-bold bg-rose-50 text-rose-700 dark:bg-[#251010] dark:text-[#FF3333]">
                          {setupStats.hypoLosses}L
                        </span>
                      )}
                    </div>

                    {/* Actions Menu */}
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleDuplicate(session.id)}
                        className="p-1.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-[#1F1F1F] rounded transition-colors cursor-pointer"
                        title="Duplikasi Sesi"
                      >
                        <Copy size={13} />
                      </button>
                      <button
                        onClick={() => handleOpenEdit(session)}
                        className="p-1.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-[#1F1F1F] rounded transition-colors cursor-pointer"
                        title="Edit Sesi"
                      >
                        <Edit3 size={13} />
                      </button>
                      <button
                        onClick={() => handleDelete(session.id)}
                        className="p-1.5 text-zinc-400 hover:text-rose-600 dark:hover:text-[#FF3333] hover:bg-rose-50 dark:hover:bg-[#251010] rounded transition-colors cursor-pointer"
                        title="Hapus Sesi"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 5. Create / Edit Backtest Session Workspace Modal */}
      {showWorkspace && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div 
            className="fixed inset-0 bg-black/80 backdrop-blur-xs transition-opacity" 
            onClick={() => setShowWorkspace(false)}
          ></div>

          <div className="relative w-full max-w-4xl bg-white dark:bg-[#121212] border border-zinc-300 dark:border-[#262626] rounded-2xl shadow-2xl z-50 flex flex-col max-h-[92vh] overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="h-14 px-5 border-b border-zinc-200 dark:border-[#262626] flex items-center justify-between shrink-0 bg-zinc-50 dark:bg-[#141414]">
              <div className="flex items-center gap-2">
                <BookOpen size={17} className="text-[#DC2626] dark:text-[#FF3333]" />
                <h3 className="text-sm font-bold font-mono text-zinc-900 dark:text-white">
                  {editingSessionId ? 'Edit Sesi Backtest' : 'Workspace Sesi Backtest Baru'}
                </h3>
              </div>
              <button
                onClick={() => setShowWorkspace(false)}
                className="text-zinc-400 hover:text-zinc-700 dark:hover:text-white p-1 rounded-md hover:bg-zinc-100 dark:hover:bg-[#1A1A1A] cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 p-5 overflow-y-auto space-y-6 font-mono text-xs">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-[#2A1010] border border-rose-200 dark:border-[#FF3333]/40 text-rose-700 dark:text-[#FF3333]">
                  {formError}
                </div>
              )}

              {/* Section 1: Session Information */}
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-[#A3A3A3] mb-3 block">
                  1. Informasi Dasar Sesi
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] text-zinc-500 dark:text-[#888888] mb-1">Nama Sesi / Judul</label>
                    <input
                      type="text"
                      value={sessionName}
                      onChange={(e) => setSessionName(e.target.value)}
                      placeholder="Contoh: XAUUSD NY Session Liquidity Sweep"
                      className="w-full px-3 py-2 rounded-lg bg-zinc-50 dark:bg-[#0D0D0D] border border-zinc-300 dark:border-[#262626] text-zinc-900 dark:text-white font-mono focus:border-[#DC2626] dark:focus:border-[#FF3333] focus:outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-zinc-500 dark:text-[#888888] mb-1">Tanggal Historis</label>
                    <input
                      type="date"
                      value={backtestDate}
                      onChange={(e) => setBacktestDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-zinc-50 dark:bg-[#0D0D0D] border border-zinc-300 dark:border-[#262626] text-zinc-900 dark:text-white font-mono focus:border-[#DC2626] dark:focus:border-[#FF3333] focus:outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-zinc-500 dark:text-[#888888] mb-1">Instrumen / Pair</label>
                    <input
                      type="text"
                      value={instrument}
                      onChange={(e) => setInstrument(e.target.value.toUpperCase())}
                      placeholder="XAUUSD"
                      className="w-full px-3 py-2 rounded-lg bg-zinc-50 dark:bg-[#0D0D0D] border border-zinc-300 dark:border-[#262626] text-zinc-900 dark:text-white font-mono font-bold focus:border-[#DC2626] dark:focus:border-[#FF3333] focus:outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-zinc-500 dark:text-[#888888] mb-1">Timeframe Analisis</label>
                    <select
                      value={timeframe}
                      onChange={(e) => setTimeframe(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-zinc-50 dark:bg-[#0D0D0D] border border-zinc-300 dark:border-[#262626] text-zinc-900 dark:text-white font-mono focus:border-[#DC2626] dark:focus:border-[#FF3333] focus:outline-hidden"
                    >
                      <option value="M1">M1</option>
                      <option value="M5">M5</option>
                      <option value="M15">M15</option>
                      <option value="M30">M30</option>
                      <option value="H1">H1</option>
                      <option value="H4">H4</option>
                      <option value="D1">D1</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-zinc-500 dark:text-[#888888] mb-1">Trading Session</label>
                    <select
                      value={tradingSession}
                      onChange={(e) => setTradingSession(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-zinc-50 dark:bg-[#0D0D0D] border border-zinc-300 dark:border-[#262626] text-zinc-900 dark:text-white font-mono focus:border-[#DC2626] dark:focus:border-[#FF3333] focus:outline-hidden"
                    >
                      <option value="Asia">Asia</option>
                      <option value="London">London</option>
                      <option value="New York">New York</option>
                      <option value="Overlap">Overlap (London/NY)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-zinc-500 dark:text-[#888888] mb-1">Nama Strategi</label>
                    <input
                      type="text"
                      value={strategyName}
                      onChange={(e) => setStrategyName(e.target.value)}
                      placeholder="Breakout Retest, FVG, dll."
                      className="w-full px-3 py-2 rounded-lg bg-zinc-50 dark:bg-[#0D0D0D] border border-zinc-300 dark:border-[#262626] text-zinc-900 dark:text-white font-mono focus:border-[#DC2626] dark:focus:border-[#FF3333] focus:outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-zinc-500 dark:text-[#888888] mb-1">Market Bias</label>
                    <select
                      value={marketBias}
                      onChange={(e) => setMarketBias(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-zinc-50 dark:bg-[#0D0D0D] border border-zinc-300 dark:border-[#262626] text-zinc-900 dark:text-white font-mono focus:border-[#DC2626] dark:focus:border-[#FF3333] focus:outline-hidden"
                    >
                      <option value="Bullish">Bullish</option>
                      <option value="Bearish">Bearish</option>
                      <option value="Neutral / Range">Neutral / Range</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Section 2: Manual Chart Screenshots Documentation (TradingView / Traders Casa Link & File Upload) */}
              <div className="pt-4 border-t border-slate-200 dark:border-zinc-800 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 block">
                      2. Dokumentasi Screenshot Chart (Before, After, &amp; Tahapan Analisis)
                    </span>
                    <p className="text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5">
                      Tempel link snapshot TradingView (/x/...) atau Traders Casa (Alt+S) atau unggah file gambar screenshot chart
                    </p>
                  </div>

                  {/* Mode Toggle Switch */}
                  <div className="flex p-0.5 rounded-lg bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 text-xs font-bold shrink-0 self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setAttachmentInputMode('tv_link')}
                      className={cn(
                        "px-3 py-1 rounded-md transition-colors cursor-pointer flex items-center gap-1.5",
                        attachmentInputMode === 'tv_link'
                          ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-2xs"
                          : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
                      )}
                    >
                      <LinkIcon size={12} />
                      <span>Link TV / Traders Casa</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAttachmentInputMode('upload')}
                      className={cn(
                        "px-3 py-1 rounded-md transition-colors cursor-pointer flex items-center gap-1.5",
                        attachmentInputMode === 'upload'
                          ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-2xs"
                          : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
                      )}
                    >
                      <Upload size={12} />
                      <span>Upload File Gambar</span>
                    </button>
                  </div>
                </div>

                {/* Input Panel for Selected Mode */}
                {attachmentInputMode === 'tv_link' ? (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-5 space-y-1">
                        <div className="flex items-center justify-between">
                          <label className="text-[10px] uppercase font-bold text-slate-600 dark:text-zinc-400 block">
                            URL / Link Chart (TradingView / Traders Casa)
                          </label>
                          <span className="text-[9px] text-emerald-600 dark:text-emerald-400 font-mono font-bold">
                            Free &amp; Direct
                          </span>
                        </div>
                        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 focus-within:border-red-600 dark:focus-within:border-red-500 shadow-2xs">
                          <LinkIcon size={13} className="text-slate-400 dark:text-zinc-500 shrink-0" />
                          <input
                            type="text"
                            value={tvAttachmentUrl}
                            onChange={(e) => setTvAttachmentUrl(e.target.value)}
                            placeholder="https://www.tradingview.com/x/... atau traderscasa.com/..."
                            className="w-full bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-zinc-600 outline-none font-mono"
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddTvLinkAttachment();
                              }
                            }}
                          />
                        </div>
                      </div>

                      <div className="sm:col-span-3 space-y-1">
                        <label className="text-[10px] uppercase font-bold text-slate-600 dark:text-zinc-400 block">
                          Tahapan Analisis
                        </label>
                        <select
                          value={tvAttachmentStage}
                          onChange={(e) => setTvAttachmentStage(e.target.value as BacktestStage)}
                          className="w-full px-3 py-2 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-red-600 dark:focus:border-red-500 cursor-pointer shadow-2xs font-mono"
                        >
                          <option value="Entry Setup">Before: Entry Setup</option>
                          <option value="Price Movement After Setup">After: Outcome / Reaction</option>
                          <option value="Market Overview">Market Overview (HTF)</option>
                          <option value="Key Level Identification">Key Level Identification</option>
                          <option value="Hypothetical Entry">Hypo Execution</option>
                          <option value="Final Evaluation">Final Evaluation</option>
                          <option value="General Chart">General Chart</option>
                        </select>
                      </div>

                      <div className="sm:col-span-4 flex items-center gap-2">
                        <div className="flex-1 space-y-1">
                          <label className="text-[10px] uppercase font-bold text-slate-600 dark:text-zinc-400 block">
                            Catatan / Keterangan (Opsional)
                          </label>
                          <input
                            type="text"
                            value={tvAttachmentCaption}
                            onChange={(e) => setTvAttachmentCaption(e.target.value)}
                            placeholder="Keterangan singkat..."
                            className="w-full px-3 py-2 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none shadow-2xs font-mono"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={handleAddTvLinkAttachment}
                          disabled={!tvAttachmentUrl.trim()}
                          className="px-4 py-2 mt-auto bg-red-600 hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-600 text-white font-bold text-xs rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-50 shadow-sm font-mono"
                        >
                          + Tambah
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800">
                    <label className="flex flex-col sm:flex-row items-center justify-center gap-3 p-5 rounded-xl border-2 border-dashed border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-850 hover:border-red-500 dark:hover:border-red-500 transition-all cursor-pointer text-center sm:text-left">
                      <div className="w-10 h-10 rounded-full bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-500/30 flex items-center justify-center text-red-600 dark:text-red-400 shrink-0">
                        <Upload size={18} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100 block">
                          Pilih File Screenshot Chart dari Komputer / HP
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 block truncate">
                          Format PNG, JPG, atau WEBP. Gambar otomatis dikompres agar loading cepat.
                        </span>
                      </div>
                      <span className="px-3.5 py-1.5 rounded-lg bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 text-xs font-bold text-slate-700 dark:text-zinc-200 shrink-0 border border-slate-200 dark:border-zinc-700 font-mono">
                        Browse File
                      </span>
                      <input
                        type="file"
                        accept="image/png, image/jpeg, image/webp"
                        className="hidden"
                        onChange={(e) => handleAddAttachment(e, 'Entry Setup')}
                      />
                    </label>
                  </div>
                )}

                {attachments.length === 0 ? (
                  <div className="p-6 border border-dashed border-slate-300 dark:border-zinc-800 rounded-xl text-center bg-slate-50 dark:bg-zinc-950">
                    <ImageIcon size={24} className="mx-auto text-slate-400 dark:text-zinc-600 mb-2" />
                    <p className="text-slate-600 dark:text-zinc-400 text-xs font-bold">Belum ada screenshot yang ditambahkan.</p>
                    <p className="text-[10px] text-slate-400 dark:text-zinc-500 mt-0.5">Tempel link TradingView snapshot atau unggah file gambar untuk tahapan Entry, Before, After, atau Market Structure.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {attachments.map((att, idx) => (
                      <div key={idx} className="p-2.5 rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-col gap-2 shadow-2xs">
                        <div className="relative h-28 rounded-lg overflow-hidden bg-slate-950 group">
                          <img 
                            src={formatImageUrl(att.image_url)} 
                            alt={att.caption || 'Chart'} 
                            className="w-full h-full object-cover" 
                          />
                          <button
                            type="button"
                            onClick={() => setLightboxImage({ url: formatImageUrl(att.image_url), caption: att.caption, stage: att.stage })}
                            className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white"
                          >
                            <Maximize2 size={18} />
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <select
                            value={att.stage}
                            onChange={(e) => {
                              const val = e.target.value as BacktestStage;
                              setAttachments(prev => {
                                const next = [...prev];
                                next[idx] = { ...next[idx], stage: val };
                                return next;
                              });
                            }}
                            className="flex-1 px-2 py-1 rounded bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 text-[10px] font-bold text-slate-800 dark:text-zinc-200 font-mono"
                          >
                            <option value="Market Overview">Market Overview (HTF)</option>
                            <option value="Key Level Identification">Key Level</option>
                            <option value="Entry Setup">Before: Entry Setup</option>
                            <option value="Hypothetical Entry">Hypo Execution</option>
                            <option value="Price Movement After Setup">After: Outcome / Reaction</option>
                            <option value="Final Evaluation">Final Evaluation</option>
                            <option value="General Chart">General Chart</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => handleRemoveAttachment(idx)}
                            className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors cursor-pointer"
                            title="Hapus gambar"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={att.caption || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setAttachments(prev => {
                              const next = [...prev];
                              next[idx] = { ...next[idx], caption: val };
                              return next;
                            });
                          }}
                          placeholder="Catatan pada chart ini..."
                          className="w-full px-2 py-1 rounded bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 text-[11px] text-slate-800 dark:text-zinc-200 font-mono"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Section 3: Hypothetical Setup Testing */}
              <div className="pt-4 border-t border-zinc-200 dark:border-[#262626]">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-[#A3A3A3]">
                    3. Pengujian Setup Hipotetis (Multiple Setups per Sesi)
                  </span>
                  <button
                    type="button"
                    onClick={handleAddSetup}
                    className="px-3 py-1.5 rounded bg-zinc-100 hover:bg-zinc-200 dark:bg-[#1A1A1A] dark:hover:bg-[#252525] border border-zinc-300 dark:border-[#262626] text-zinc-800 dark:text-white font-mono text-[11px] font-bold transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <Plus size={13} />
                    <span>Tambah Setup Hipotetis</span>
                  </button>
                </div>

                <div className="space-y-3">
                  {setups.map((st, sIdx) => (
                    <div 
                      key={sIdx} 
                      className="p-3.5 rounded-xl border border-zinc-200 dark:border-[#262626] bg-zinc-50 dark:bg-[#141414] space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-1">
                          <span className="w-5 h-5 rounded-full bg-zinc-200 dark:bg-[#222222] text-zinc-700 dark:text-zinc-300 font-bold flex items-center justify-center text-[10px]">
                            {sIdx + 1}
                          </span>
                          <input
                            type="text"
                            value={st.setup_title || ''}
                            onChange={(e) => handleUpdateSetup(sIdx, 'setup_title', e.target.value)}
                            placeholder="Judul Setup (contoh: Setup 1: Retest Level)"
                            className="flex-1 font-bold bg-transparent border-b border-dashed border-zinc-300 dark:border-zinc-700 focus:outline-hidden text-zinc-900 dark:text-white"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveSetup(sIdx)}
                          className="text-zinc-400 hover:text-rose-600 p-1"
                          title="Hapus Setup"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
                        {/* Direction */}
                        <div>
                          <label className="block text-[9px] text-zinc-500 mb-0.5">Arah</label>
                          <select
                            value={st.direction}
                            onChange={(e) => handleUpdateSetup(sIdx, 'direction', e.target.value)}
                            className="w-full px-2 py-1.5 rounded bg-white dark:bg-[#0D0D0D] border border-zinc-300 dark:border-[#262626] font-bold"
                          >
                            <option value="Buy">BUY</option>
                            <option value="Sell">SELL</option>
                          </select>
                        </div>

                        {/* Entry Price */}
                        <div>
                          <label className="block text-[9px] text-zinc-500 mb-0.5">Entry Hipotetis</label>
                          <input
                            type="number"
                            step="any"
                            value={st.entry_price ?? ''}
                            onChange={(e) => handleUpdateSetup(sIdx, 'entry_price', e.target.value)}
                            placeholder="2750.50"
                            className="w-full px-2 py-1.5 rounded bg-white dark:bg-[#0D0D0D] border border-zinc-300 dark:border-[#262626] tabular-nums"
                          />
                        </div>

                        {/* Stop Loss */}
                        <div>
                          <label className="block text-[9px] text-zinc-500 mb-0.5">Stop Loss (SL)</label>
                          <input
                            type="number"
                            step="any"
                            value={st.sl_price ?? ''}
                            onChange={(e) => handleUpdateSetup(sIdx, 'sl_price', e.target.value)}
                            placeholder="2746.00"
                            className="w-full px-2 py-1.5 rounded bg-white dark:bg-[#0D0D0D] border border-zinc-300 dark:border-[#262626] tabular-nums"
                          />
                        </div>

                        {/* Take Profit */}
                        <div>
                          <label className="block text-[9px] text-zinc-500 mb-0.5">Take Profit (TP)</label>
                          <input
                            type="number"
                            step="any"
                            value={st.tp_price ?? ''}
                            onChange={(e) => handleUpdateSetup(sIdx, 'tp_price', e.target.value)}
                            placeholder="2764.00"
                            className="w-full px-2 py-1.5 rounded bg-white dark:bg-[#0D0D0D] border border-zinc-300 dark:border-[#262626] tabular-nums"
                          />
                        </div>

                        {/* Auto R:R Ratio */}
                        <div>
                          <label className="block text-[9px] text-zinc-500 mb-0.5">Risk : Reward</label>
                          <div className="px-2 py-1.5 rounded bg-zinc-100 dark:bg-[#1A1A1A] border border-zinc-300 dark:border-[#262626] font-bold text-center tabular-nums">
                            {st.risk_reward_ratio ? `1:${st.risk_reward_ratio}` : '-'}
                          </div>
                        </div>

                        {/* Outcome */}
                        <div>
                          <label className="block text-[9px] text-zinc-500 mb-0.5">Hasil Evaluasi</label>
                          <select
                            value={st.outcome}
                            onChange={(e) => handleUpdateSetup(sIdx, 'outcome', e.target.value)}
                            className="w-full px-2 py-1.5 rounded bg-white dark:bg-[#0D0D0D] border border-zinc-300 dark:border-[#262626] font-bold text-xs"
                          >
                            <option value="Hypothetical Win">Hypo WIN</option>
                            <option value="Hypothetical Loss">Hypo LOSS</option>
                            <option value="Hypothetical BE">Hypo BE</option>
                            <option value="Missed Opportunity">Missed</option>
                            <option value="Invalid Setup">Invalid</option>
                          </select>
                        </div>
                      </div>

                      {/* Setup Notes */}
                      <div>
                        <input
                          type="text"
                          value={st.notes || ''}
                          onChange={(e) => handleUpdateSetup(sIdx, 'notes', e.target.value)}
                          placeholder="Catatan setup: respon harga, konfirmasi candle, likuiditas..."
                          className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-[#0D0D0D] border border-zinc-200 dark:border-[#262626] text-[11px]"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Section 4: Structured Market Notes & Lessons */}
              <div className="pt-4 border-t border-zinc-200 dark:border-[#262626] space-y-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-[#A3A3A3] block">
                  4. Evaluasi & Catatan Pembelajaran
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] text-zinc-500 dark:text-[#888888] mb-1">
                      Kondisi / Konteks Market (Market Structure & Liquidity)
                    </label>
                    <textarea
                      rows={3}
                      value={marketContext}
                      onChange={(e) => setMarketContext(e.target.value)}
                      placeholder="Bagaimana kondisi market saat setup terbentuk? (Trending, range, news aftermath, dll.)"
                      className="w-full p-2.5 rounded-lg bg-zinc-50 dark:bg-[#0D0D0D] border border-zinc-300 dark:border-[#262626] text-zinc-900 dark:text-white font-sans text-xs focus:border-[#DC2626] dark:focus:border-[#FF3333] focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] text-zinc-500 dark:text-[#888888] mb-1">
                      Evaluasi Mengapa Setup Berhasil / Gagal
                    </label>
                    <textarea
                      rows={3}
                      value={detailedEvaluation}
                      onChange={(e) => setDetailedEvaluation(e.target.value)}
                      placeholder="Analisis respon harga terhadap key level, follow-through candle..."
                      className="w-full p-2.5 rounded-lg bg-zinc-50 dark:bg-[#0D0D0D] border border-zinc-300 dark:border-[#262626] text-zinc-900 dark:text-white font-sans text-xs focus:border-[#DC2626] dark:focus:border-[#FF3333] focus:outline-hidden"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] text-zinc-500 dark:text-[#888888] mb-1">
                    Kesalahan & Pelajaran untuk Eksekusi Riil
                  </label>
                  <textarea
                    rows={2}
                    value={mistakesLearning}
                    onChange={(e) => setMistakesLearning(e.target.value)}
                    placeholder="Apa yang bisa diperbaiki saat menemui pola ini di market live?"
                    className="w-full p-2.5 rounded-lg bg-zinc-50 dark:bg-[#0D0D0D] border border-zinc-300 dark:border-[#262626] text-zinc-900 dark:text-white font-sans text-xs focus:border-[#DC2626] dark:focus:border-[#FF3333] focus:outline-hidden"
                  />
                </div>
              </div>

            </div>

            {/* Modal Footer */}
            <div className="h-16 px-5 border-t border-zinc-200 dark:border-[#262626] flex items-center justify-between shrink-0 bg-zinc-50 dark:bg-[#141414]">
              <button
                type="button"
                onClick={() => setShowWorkspace(false)}
                className="px-4 py-2 rounded-lg text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white font-mono text-xs transition-colors cursor-pointer"
              >
                Batal
              </button>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleSaveSession}
                className="px-5 py-2 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] dark:bg-[#FF3333] dark:hover:bg-[#E62E2E] text-white font-mono text-xs font-bold transition-all flex items-center gap-2 cursor-pointer shadow-sm disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <>
                    <Check size={14} />
                    <span>{editingSessionId ? 'Simpan Perubahan' : 'Simpan Sesi Backtest'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. View Session Detail Modal */}
      {viewingSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div 
            className="fixed inset-0 bg-black/80 backdrop-blur-xs transition-opacity" 
            onClick={() => setViewingSession(null)}
          ></div>

          <div className="relative w-full max-w-4xl bg-white dark:bg-[#121212] border border-zinc-300 dark:border-[#262626] rounded-2xl shadow-2xl z-50 flex flex-col max-h-[92vh] overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
            {/* View Header */}
            <div className="h-14 px-5 border-b border-zinc-200 dark:border-[#262626] flex items-center justify-between shrink-0 bg-zinc-50 dark:bg-[#141414]">
              <div className="flex items-center gap-2 font-mono">
                <span className="px-2 py-0.5 rounded font-bold text-xs bg-zinc-200 text-zinc-900 dark:bg-[#222222] dark:text-white">
                  {viewingSession.instrument}
                </span>
                <span className="text-sm font-bold text-zinc-900 dark:text-white truncate">
                  {viewingSession.session_name}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    const s = viewingSession;
                    setViewingSession(null);
                    handleOpenEdit(s);
                  }}
                  className="px-2.5 py-1.5 rounded bg-zinc-100 hover:bg-zinc-200 dark:bg-[#1A1A1A] dark:hover:bg-[#252525] border border-zinc-300 dark:border-[#262626] text-xs font-mono text-zinc-800 dark:text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit3 size={12} />
                  <span>Edit</span>
                </button>
                <button
                  onClick={() => setViewingSession(null)}
                  className="text-zinc-400 hover:text-zinc-700 dark:hover:text-white p-1 rounded-md hover:bg-zinc-100 dark:hover:bg-[#1A1A1A] cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* View Body */}
            <div className="flex-1 p-6 overflow-y-auto space-y-6 font-mono text-xs">
              {/* Meta Pills */}
              <div className="flex flex-wrap gap-2 text-[11px]">
                <div className="px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-[#181818] border border-zinc-200 dark:border-[#262626]">
                  <span className="text-zinc-400">Tanggal:</span> <strong className="text-zinc-800 dark:text-white">{viewingSession.backtest_date}</strong>
                </div>
                <div className="px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-[#181818] border border-zinc-200 dark:border-[#262626]">
                  <span className="text-zinc-400">Timeframe:</span> <strong className="text-zinc-800 dark:text-white">{viewingSession.timeframe}</strong>
                </div>
                <div className="px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-[#181818] border border-zinc-200 dark:border-[#262626]">
                  <span className="text-zinc-400">Sesi:</span> <strong className="text-zinc-800 dark:text-white">{viewingSession.trading_session}</strong>
                </div>
                <div className="px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-[#181818] border border-zinc-200 dark:border-[#262626]">
                  <span className="text-zinc-400">Strategi:</span> <strong className="text-zinc-800 dark:text-white">{viewingSession.strategy_name}</strong>
                </div>
                <div className="px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-[#181818] border border-zinc-200 dark:border-[#262626]">
                  <span className="text-zinc-400">Bias:</span> <strong className="text-zinc-800 dark:text-white">{viewingSession.market_bias}</strong>
                </div>
              </div>

              {/* Attachments Gallery */}
              {viewingSession.attachments && viewingSession.attachments.length > 0 && (
                <div>
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#A3A3A3] mb-3">
                    Screenshot & Chart Analysis ({viewingSession.attachments.length})
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {viewingSession.attachments.map((att, i) => {
                      const displayImgUrl = formatImageUrl(att.image_url);
                      const source = getChartSource(att.image_url);
                      const isWebLink = source.type === 'tradingview' || source.type === 'traderscasa' || source.type === 'link';
                      return (
                        <div 
                          key={i} 
                          className="rounded-xl border border-slate-200 dark:border-zinc-800 overflow-hidden bg-slate-100 dark:bg-zinc-950 flex flex-col group cursor-pointer"
                          onClick={() => setLightboxImage({ url: displayImgUrl, caption: att.caption, stage: att.stage })}
                        >
                          <div className="relative h-48 overflow-hidden bg-slate-200 dark:bg-zinc-900">
                            <img src={displayImgUrl} alt={att.caption || 'Chart'} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                            <div className="absolute top-2 left-2 px-2 py-0.5 rounded text-[10px] font-bold bg-black/75 text-white border border-white/20 backdrop-blur-xs">
                              {att.stage}
                            </div>
                            {isWebLink && (
                              <a
                                href={att.image_url}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className={cn(
                                  "absolute top-2 right-2 px-2 py-0.5 rounded text-[10px] font-mono font-medium text-white flex items-center gap-1 shadow-xs transition-colors",
                                  source.type === 'traderscasa'
                                    ? "bg-emerald-600/90 hover:bg-emerald-600"
                                    : source.type === 'tradingview'
                                    ? "bg-blue-600/90 hover:bg-blue-600"
                                    : "bg-slate-700/90 hover:bg-slate-600"
                                )}
                              >
                                <span>{source.name}</span>
                                <ExternalLink size={10} />
                              </a>
                            )}
                            <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white pointer-events-none">
                              <Maximize2 size={24} />
                            </div>
                          </div>
                          {att.caption && (
                            <div className="p-2.5 bg-white dark:bg-zinc-900 border-t border-slate-200 dark:border-zinc-800 text-[11px] text-slate-700 dark:text-zinc-300 font-sans">
                              {att.caption}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Setups List Table */}
              {viewingSession.setups && viewingSession.setups.length > 0 && (
                <div>
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-[#A3A3A3] mb-3">
                    Daftar Setup yang Diuji ({viewingSession.setups.length})
                  </h4>
                  <div className="border border-zinc-200 dark:border-[#262626] rounded-xl overflow-hidden">
                    <table className="w-full text-left font-mono text-xs">
                      <thead className="bg-zinc-50 dark:bg-[#161616] border-b border-zinc-200 dark:border-[#262626] text-zinc-500 dark:text-[#A3A3A3] text-[10px] uppercase">
                        <tr>
                          <th className="py-2.5 px-3">Setup</th>
                          <th className="py-2.5 px-3">Arah</th>
                          <th className="py-2.5 px-3">Entry</th>
                          <th className="py-2.5 px-3">SL</th>
                          <th className="py-2.5 px-3">TP</th>
                          <th className="py-2.5 px-3">R:R</th>
                          <th className="py-2.5 px-3">Hasil Evaluasi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-200 dark:divide-[#202020] bg-white dark:bg-[#121212]">
                        {viewingSession.setups.map((st, i) => (
                          <tr key={i} className="hover:bg-zinc-50 dark:hover:bg-[#181818] transition-colors">
                            <td className="py-2.5 px-3 font-bold text-zinc-900 dark:text-white">
                              {st.setup_title || `Setup ${i + 1}`}
                            </td>
                            <td className="py-2.5 px-3">
                              <span className={cn(
                                "px-2 py-0.5 rounded text-[10px] font-bold",
                                st.direction === 'Buy' ? 'bg-emerald-50 text-emerald-700 dark:bg-[#0F291E] dark:text-[#22C55E]' : 'bg-rose-50 text-rose-700 dark:bg-[#251010] dark:text-[#FF3333]'
                              )}>
                                {st.direction}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 tabular-nums">{st.entry_price ?? '-'}</td>
                            <td className="py-2.5 px-3 tabular-nums text-rose-600 dark:text-[#FF3333]">{st.sl_price ?? '-'}</td>
                            <td className="py-2.5 px-3 tabular-nums text-emerald-600 dark:text-[#22C55E]">{st.tp_price ?? '-'}</td>
                            <td className="py-2.5 px-3 tabular-nums font-bold">
                              {st.risk_reward_ratio ? `1:${st.risk_reward_ratio}` : '-'}
                            </td>
                            <td className="py-2.5 px-3">
                              <span className={cn("px-2 py-0.5 rounded text-[10px] font-bold border", getOutcomeBadge(st.outcome))}>
                                {st.outcome}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Analysis Notes */}
              {(viewingSession.market_context || viewingSession.detailed_evaluation || viewingSession.mistakes_learning) && (
                <div className="space-y-4 pt-4 border-t border-zinc-200 dark:border-[#262626]">
                  {viewingSession.market_context && (
                    <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#161616] border border-zinc-200 dark:border-[#262626]">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-[#888888] block mb-1">
                        Konteks Market & Struktur Harga
                      </span>
                      <p className="text-xs text-zinc-800 dark:text-zinc-200 font-sans leading-relaxed whitespace-pre-wrap">
                        {viewingSession.market_context}
                      </p>
                    </div>
                  )}

                  {viewingSession.detailed_evaluation && (
                    <div className="p-4 rounded-xl bg-zinc-50 dark:bg-[#161616] border border-zinc-200 dark:border-[#262626]">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-[#888888] block mb-1">
                        Evaluasi Hasil
                      </span>
                      <p className="text-xs text-zinc-800 dark:text-zinc-200 font-sans leading-relaxed whitespace-pre-wrap">
                        {viewingSession.detailed_evaluation}
                      </p>
                    </div>
                  )}

                  {viewingSession.mistakes_learning && (
                    <div className="p-4 rounded-xl bg-amber-50/50 dark:bg-[#20180D] border border-amber-200 dark:border-[#FB923C]/30">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-[#FB923C] block mb-1">
                        Kesalahan & Pelajaran untuk Eksekusi Riil
                      </span>
                      <p className="text-xs text-amber-900 dark:text-amber-200 font-sans leading-relaxed whitespace-pre-wrap">
                        {viewingSession.mistakes_learning}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 7. Full-Screen Image Lightbox */}
      {lightboxImage && (
        <div 
          className="fixed inset-0 z-50 bg-black/95 flex flex-col items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setLightboxImage(null)}
        >
          <div className="absolute top-4 right-4 flex items-center gap-3 text-white">
            <span className="text-xs font-mono bg-white/10 px-2 py-1 rounded">ESC atau Klik di Luar untuk Tutup</span>
            <button 
              onClick={() => setLightboxImage(null)}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors"
            >
              <X size={20} />
            </button>
          </div>
          <div className="max-w-5xl max-h-[85vh] flex flex-col items-center gap-3" onClick={(e) => e.stopPropagation()}>
            <img 
              src={lightboxImage.url} 
              alt="Fullscreen chart" 
              className="max-h-[78vh] max-w-full rounded-lg shadow-2xl object-contain border border-white/10" 
            />
            {(lightboxImage.stage || lightboxImage.caption) && (
              <div className="text-center font-mono">
                {lightboxImage.stage && (
                  <span className="inline-block px-2.5 py-0.5 rounded text-xs font-bold bg-[#DC2626] dark:bg-[#FF3333] text-white mb-1">
                    {lightboxImage.stage}
                  </span>
                )}
                {lightboxImage.caption && (
                  <p className="text-xs text-zinc-300 font-sans max-w-2xl">{lightboxImage.caption}</p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  );
}
