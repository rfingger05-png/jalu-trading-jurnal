import React, { useState, useEffect } from 'react';
import { User } from '../types';
import { Check, AlertCircle, Trash2, Shield, Sliders, Send, Moon, Sun, Monitor, Copy, Key, Eye, EyeOff, RefreshCw, Zap, Code, ExternalLink, Scale, Palette } from 'lucide-react';
import { cn } from '../lib/utils';
import { authFetch } from '../utils';
import { ThemeMode, applyTheme, getStoredTheme } from '../lib/theme';

interface SettingsProps {
  user: User | null;
  onUserUpdate: () => void;
  onLocalUpdate?: (updates: Partial<User>) => void;
  onModeChange?: () => void;
  onLogout: () => void;
}

export default function Settings({ user, onUserUpdate, onLocalUpdate, onLogout }: SettingsProps) {
  const [error, setError] = useState<string | null>(null);

  const [currency, setCurrency] = useState(user?.currency || 'USD');
  const [currencySaving, setCurrencySaving] = useState(false);
  const [currencySuccess, setCurrencySuccess] = useState(false);

  const [initialBalance, setInitialBalance] = useState(user?.initial_balance !== null && user?.initial_balance !== undefined ? String(user.initial_balance) : '');
  const [balanceSaving, setBalanceSaving] = useState(false);
  const [balanceSuccess, setBalanceSuccess] = useState(false);

  // Risk profile defaults (saved to localStorage)
  const [defaultRisk, setDefaultRisk] = useState<string>(() => localStorage.getItem('jurnalku_default_risk') || '1.0');
  const [defaultSl, setDefaultSl] = useState<string>(() => localStorage.getItem('jurnalku_default_sl') || '30');
  const [riskSuccess, setRiskSuccess] = useState(false);

  // Smart Break Even tolerance
  const [beTolerance, setBeTolerance] = useState<string>(String(user?.be_tolerance ?? 1.0));
  const [beSaving, setBeSaving] = useState(false);
  const [beSuccess, setBeSuccess] = useState(false);

  const [telegramTag, setTelegramTag] = useState(user?.telegram_tag || '');
  const [telegramIdInput, setTelegramIdInput] = useState(user?.telegram_id || '');
  const [telegramSaving, setTelegramSaving] = useState(false);
  const [telegramSuccess, setTelegramSuccess] = useState(false);

  const [linkCopied, setLinkCopied] = useState(false);
  const [botStatus, setBotStatus] = useState<{ configured: boolean; authenticated: boolean; username: string | null; error: string | null } | null>(null);

  // API Key & External Web Integration state
  const [apiKey, setApiKey] = useState<string | null>(user?.api_key || null);
  const [showApiKey, setShowApiKey] = useState<boolean>(false);
  const [isGeneratingKey, setIsGeneratingKey] = useState<boolean>(false);
  const [apiKeyCopied, setApiKeyCopied] = useState<boolean>(false);
  const [testApiLoading, setTestApiLoading] = useState<boolean>(false);
  const [testApiResult, setTestApiResult] = useState<any | null>(null);
  const [testApiError, setTestApiError] = useState<string | null>(null);
  const [activeCodeTab, setActiveCodeTab] = useState<'fetch' | 'curl'>('fetch');
  const [copiedCommand, setCopiedCommand] = useState<string | null>(null);

  const handleCopyCommand = (cmd: string) => {
    navigator.clipboard.writeText(cmd);
    setCopiedCommand(cmd);
    setTimeout(() => {
      setCopiedCommand((curr) => (curr === cmd ? null : curr));
    }, 2000);
  };

  // 3-way Theme (Dark, Light, System)
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    return (user?.theme_preference as ThemeMode) || getStoredTheme();
  });

  const handleThemeChange = async (mode: ThemeMode) => {
    setThemeMode(mode);
    applyTheme(mode);
    try {
      await authFetch('/api/user/theme', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme: mode })
      });
      if (onLocalUpdate) onLocalUpdate({ theme_preference: mode });
    } catch (e) {
      console.error('Failed to persist theme:', e);
    }
  };

  const saveBeTolerance = async () => {
    setBeSaving(true);
    setBeSuccess(false);
    try {
      const val = Math.max(0, parseFloat(beTolerance) || 1.0);
      const res = await authFetch('/api/user/be-tolerance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tolerance: val })
      });
      if (res.ok) {
        setBeSuccess(true);
        if (onLocalUpdate) onLocalUpdate({ be_tolerance: val });
        onUserUpdate();
        setTimeout(() => setBeSuccess(false), 3000);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setBeSaving(false);
    }
  };

  // Reset data state
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetSuccess, setResetSuccess] = useState(false);

  const handleResetData = async () => {
    setResetting(true);
    try {
      const res = await authFetch('/api/trades/reset-all', { method: 'POST' });
      if (res.ok) {
        setResetSuccess(true);
        setConfirmReset(false);
        onUserUpdate();
        setTimeout(() => setResetSuccess(false), 4000);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setResetting(false);
    }
  };

  // Fetch Telegram bot status
  const fetchBotStatus = async () => {
    try {
      const res = await authFetch('/api/telegram/status');
      if (res.ok) {
        const data = await res.json();
        setBotStatus(data);
      }
    } catch (e) {
      console.error('Failed to fetch bot status:', e);
    }
  };

  useEffect(() => {
    fetchBotStatus();
  }, []);

  const handleGenerateApiKey = async () => {
    try {
      setIsGeneratingKey(true);
      setError(null);
      const res = await authFetch('/api/auth/api-key', { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        setApiKey(data.api_key);
        setShowApiKey(true);
        if (onLocalUpdate) onLocalUpdate({ api_key: data.api_key });
      } else {
        const err = await res.json();
        setError(err.error || 'Gagal generate API Key');
      }
    } catch (e: any) {
      setError(e?.message || 'Gagal menghubungi server');
    } finally {
      setIsGeneratingKey(false);
    }
  };

  const handleRevokeApiKey = async () => {
    if (!confirm('Apakah Anda yakin ingin mencabut API Key ini? Web eksternal Anda tidak akan bisa mengakses API sampai Anda membuat key baru.')) return;
    try {
      const res = await authFetch('/api/auth/api-key', { method: 'DELETE' });
      if (res.ok) {
        setApiKey(null);
        setTestApiResult(null);
        if (onLocalUpdate) onLocalUpdate({ api_key: null as any });
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleTestApi = async () => {
    if (!apiKey) return;
    try {
      setTestApiLoading(true);
      setTestApiError(null);
      setTestApiResult(null);

      const res = await fetch('/api/v1/account-status', {
        headers: {
          'Authorization': `Bearer ${apiKey}`
        }
      });
      const data = await res.json();
      if (res.ok) {
        setTestApiResult(data);
      } else {
        setTestApiError(data.error || 'Autentikasi API Key gagal.');
      }
    } catch (e: any) {
      setTestApiError(e?.message || 'Gagal menghubungi server.');
    } finally {
      setTestApiLoading(false);
    }
  };

  const handleSaveTelegramTag = async (e: React.FormEvent) => {
    e.preventDefault();
    setTelegramSaving(true);
    setTelegramSuccess(false);
    setError(null);
    try {
      const res = await authFetch('/api/auth/telegram-tag', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          telegram_tag: telegramTag.trim(),
          telegram_id: telegramIdInput.trim() || undefined
        })
      });
      if (res.ok) {
        setTelegramSuccess(true);
        if (onLocalUpdate) {
          onLocalUpdate({ 
            telegram_tag: telegramTag.trim().replace(/^@/, ''),
            telegram_id: telegramIdInput.trim() || user?.telegram_id 
          });
        }
        onUserUpdate();
        setTimeout(() => setTelegramSuccess(false), 3000);
      } else {
        const err = await res.json();
        setError(err.error || 'Gagal menyimpan tag telegram');
      }
    } catch (e: any) {
      setError(e.message || 'Gagal menyimpan tag telegram');
    } finally {
      setTelegramSaving(false);
    }
  };

  const saveBalance = async () => {
    setBalanceSaving(true);
    setBalanceSuccess(false);
    try {
      await authFetch('/api/auth/balance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ initial_balance: initialBalance === '' ? null : Number(initialBalance) })
      });
      setBalanceSuccess(true);
      if (onLocalUpdate) {
        onLocalUpdate({ initial_balance: initialBalance === '' ? null : Number(initialBalance) });
      }
      setTimeout(() => setBalanceSuccess(false), 3000);
    } catch (e) {
      console.error(e);
    } finally {
      setBalanceSaving(false);
    }
  };

  const saveCurrency = async () => {
    setCurrencySaving(true);
    setCurrencySuccess(false);
    try {
      await authFetch('/api/auth/currency', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currency })
      });
      setCurrencySuccess(true);
      if (onLocalUpdate) {
        onLocalUpdate({ currency: currency as any });
      }
      setTimeout(() => setCurrencySuccess(false), 3000);
    } catch (e) {
      console.error(e);
    } finally {
      setCurrencySaving(false);
    }
  };

  const saveRiskDefaults = (e: React.FormEvent) => {
    e.preventDefault();
    localStorage.setItem('jurnalku_default_risk', defaultRisk);
    localStorage.setItem('jurnalku_default_sl', defaultSl);
    setRiskSuccess(true);
    setTimeout(() => setRiskSuccess(false), 3000);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 text-slate-900 dark:bg-zinc-950 dark:text-slate-50 p-4 sm:p-6 lg:p-8 font-sans selection:bg-red-500/20">
      <div className="max-w-3xl mx-auto space-y-6">

        {/* Header */}
        <div className="pb-4 border-b border-slate-200 dark:border-zinc-800">
          <div className="flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-zinc-400">
            <span className="uppercase tracking-wider">SETTINGS</span>
            <span className="text-slate-300 dark:text-zinc-600">/</span>
            <span className="text-red-600 dark:text-red-500 font-bold">LIVE ACCOUNT CONFIGURATION</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-slate-50 mt-1 font-mono">
            Trading System Preferences
          </h1>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
            Konfigurasi saldo awal, profil risiko XAUUSD, toleransi Smart Break Even (BE), preferensi tema, dan integrasi API.
          </p>
        </div>

        {error && (
          <div className="bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-400 p-4 rounded-xl border border-red-200 dark:border-red-500/30 flex items-center gap-2 text-xs font-mono">
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
        )}

        {/* Section 1: Starting Balance & Currency */}
        <div className="bg-white dark:bg-zinc-900 rounded-xl border border-slate-200 dark:border-zinc-800 p-5 sm:p-6 space-y-5 shadow-sm">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-zinc-800">
            <Shield size={16} className="text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 font-mono">
              Account Starting Balance &amp; Currency
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {/* Initial Balance */}
            <div className="space-y-2">
              <label className="text-xs font-mono font-semibold text-slate-700 dark:text-zinc-300 block">
                Starting Capital / Balance
              </label>
              <input
                type="number"
                step="any"
                value={initialBalance}
                onChange={(e) => setInitialBalance(e.target.value)}
                placeholder="10000"
                className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-red-600 dark:focus:border-red-500 focus:outline-hidden"
              />
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 font-mono leading-tight">
                Saldo awal akun sebagai baseline kalkulasi profit % dan equity curve.
              </p>
              <button
                onClick={saveBalance}
                disabled={balanceSaving}
                className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white dark:bg-zinc-800 dark:hover:bg-zinc-700 text-[11px] font-mono font-bold uppercase rounded-lg transition-colors cursor-pointer disabled:opacity-50 mt-1 flex items-center gap-1.5"
              >
                {balanceSaving ? 'Saving...' : 'Save Balance'}
                {balanceSuccess && <Check size={12} className="text-emerald-400" />}
              </button>
            </div>

            {/* Currency */}
            <div className="space-y-2">
              <label className="text-xs font-mono font-semibold text-slate-700 dark:text-zinc-300 block">
                Account Base Currency &amp; Unit
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-red-600 dark:focus:border-red-500 focus:outline-hidden cursor-pointer"
              >
                <option value="USD">USD ($) — Standard Account ($10/pip per 1 lot)</option>
                <option value="USC">USC (¢) — Cent Account (10¢/pip per 1 lot)</option>
                <option value="NANO">NANO (¢) — Nano Account (1¢/pip per 1 lot)</option>
                <option value="IDR">IDR (Rp) — Indonesian Rupiah</option>
              </select>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 font-mono leading-tight">
                Mempengaruhi konversi pip value pada Lot Size Calculator dan P/L.
              </p>
              <button
                onClick={saveCurrency}
                disabled={currencySaving}
                className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white dark:bg-zinc-800 dark:hover:bg-zinc-700 text-[11px] font-mono font-bold uppercase rounded-lg transition-colors cursor-pointer disabled:opacity-50 mt-1 flex items-center gap-1.5"
              >
                {currencySaving ? 'Saving...' : 'Save Currency'}
                {currencySuccess && <Check size={12} className="text-emerald-400" />}
              </button>
            </div>
          </div>
        </div>

        {/* Section 2: Default Risk Parameters (XAUUSD) */}
        <div className="bg-white dark:bg-zinc-900 rounded-xl border border-slate-200 dark:border-zinc-800 p-5 sm:p-6 space-y-4 shadow-sm">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-zinc-800">
            <Sliders size={16} className="text-red-600 dark:text-red-500" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 font-mono">
              Default Risk Parameters (XAUUSD)
            </h2>
          </div>

          <form onSubmit={saveRiskDefaults} className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label className="text-xs font-mono font-semibold text-slate-700 dark:text-zinc-300 block">
                Default Risk per Trade (%)
              </label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                max="10"
                value={defaultRisk}
                onChange={(e) => setDefaultRisk(e.target.value)}
                className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-red-600 dark:focus:border-red-500 focus:outline-hidden"
              />
              <span className="text-[10px] text-slate-500 dark:text-zinc-400 font-mono">Rekomendasi profesional: 1.0% per setup.</span>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-mono font-semibold text-slate-700 dark:text-zinc-300 block">
                Default Stop Loss (pips)
              </label>
              <input
                type="number"
                step="1"
                min="5"
                max="200"
                value={defaultSl}
                onChange={(e) => setDefaultSl(e.target.value)}
                className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-red-600 dark:focus:border-red-500 focus:outline-hidden"
              />
              <span className="text-[10px] text-slate-500 dark:text-zinc-400 font-mono">30 pips setara 300 points pada XAUUSD (Gold).</span>
            </div>

            <div className="sm:col-span-2 flex items-center gap-3">
              <button
                type="submit"
                className="px-4 py-2 bg-red-600 hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-600 text-white text-xs font-mono font-bold uppercase rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 shadow-xs"
              >
                <span>Save Risk Defaults</span>
                {riskSuccess && <Check size={13} />}
              </button>
              {riskSuccess && (
                <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400">
                  Parameter tersimpan! Digunakan pada bar Quick Trade Setup dashboard.
                </span>
              )}
            </div>
          </form>
        </div>

        {/* Section 3: Telegram Bot Integration */}
        <div className="bg-white dark:bg-zinc-900 rounded-xl border border-slate-200 dark:border-zinc-800 p-5 sm:p-6 space-y-4 shadow-sm">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-zinc-800">
            <div className="flex items-center gap-2">
              <Send size={16} className="text-sky-500" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 font-mono">
                Telegram Bot Integration
              </h2>
            </div>

            {botStatus?.authenticated ? (
              <span className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-500/30 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                Connected (@{botStatus.username})
              </span>
            ) : (
              <span className="text-[11px] font-mono text-slate-600 dark:text-zinc-400 bg-slate-100 dark:bg-zinc-800 px-2.5 py-0.5 rounded-full border border-slate-200 dark:border-zinc-700">
                Standby
              </span>
            )}
          </div>

          <form onSubmit={handleSaveTelegramTag} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-mono font-semibold text-slate-700 dark:text-zinc-300 block">
                  Username Telegram Anda (@username)
                </label>
                <input
                  type="text"
                  value={telegramTag}
                  onChange={(e) => setTelegramTag(e.target.value)}
                  placeholder="@yourusername"
                  className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-hidden"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-mono font-semibold text-slate-700 dark:text-zinc-300 block">
                  Chat ID Telegram (Opsional)
                </label>
                <input
                  type="text"
                  value={telegramIdInput}
                  onChange={(e) => setTelegramIdInput(e.target.value)}
                  placeholder="12345678"
                  className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-hidden"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={telegramSaving}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white dark:bg-zinc-800 dark:hover:bg-zinc-750 text-xs font-mono font-bold uppercase rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs"
            >
              {telegramSaving ? 'Menyimpan...' : 'Simpan Koneksi Telegram'}
              {telegramSuccess && <Check size={13} className="text-emerald-400" />}
            </button>
          </form>

          {/* Quick command reference & 1-Click Copy Guide */}
          <div className="bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl p-4 text-xs font-mono space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Send size={13} className="text-sky-500" />
                Format Perintah Pencatatan Cepat Telegram:
              </span>
              <span className="text-[10px] text-slate-500 dark:text-zinc-400">
                Klik tombol copy untuk langsung pakai
              </span>
            </div>

            <div className="space-y-1.5">
              {[
                { cmd: '/sell XAUUSD 0.83 +60', status: 'WIN', desc: 'Profit bersih murni di atas toleransi', color: 'emerald' },
                { cmd: '/sell XAUUSD 0.83 +5 BE+', status: 'BE+', desc: 'Profit tipis di dalam batas toleransi BE', color: 'teal' },
                { cmd: '/sell XAUUSD 0.83 0 BE', status: 'BE', desc: 'Impas 0 (tanpa profit atau loss)', color: 'slate' },
                { cmd: '/sell XAUUSD 0.83 -5 BE-', status: 'BE-', desc: 'Loss tipis karena spread/komisi dalam toleransi', color: 'amber' },
                { cmd: '/sell XAUUSD 0.83 -30', status: 'LOSS', desc: 'Loss murni melampaui batas toleransi', color: 'rose' },
                { cmd: '/closed', status: 'RUNNING', desc: 'Quick wizard menutup posisi berjalan yang open', color: 'blue' },
                { cmd: '/rekap', status: 'REPORT', desc: 'Rekapitulasi lengkap 5 outcome hari ini', color: 'indigo' },
                { cmd: '/gold', status: 'HELPER', desc: 'Info pasar emas, sesi aktif & rumus pips XAUUSD', color: 'amber' },
              ].map((item) => (
                <div
                  key={item.cmd}
                  className="flex items-center justify-between p-2 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 hover:border-slate-300 dark:hover:border-zinc-700 transition-colors"
                >
                  <div className="flex items-center gap-2 overflow-hidden">
                    <span
                      className={cn(
                        "text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider shrink-0",
                        item.color === 'emerald' && "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/50",
                        item.color === 'teal' && "bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400 border border-teal-200 dark:border-teal-800/50",
                        item.color === 'slate' && "bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700",
                        item.color === 'amber' && "bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800/50",
                        item.color === 'rose' && "bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800/50",
                        item.color === 'blue' && "bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 border border-sky-200 dark:border-sky-800/50",
                        item.color === 'indigo' && "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800/50",
                      )}
                    >
                      {item.status}
                    </span>
                    <code className="text-slate-900 dark:text-slate-100 font-bold text-[11px] truncate">
                      {item.cmd}
                    </code>
                    <span className="hidden md:inline text-[10px] text-slate-400 dark:text-zinc-500 truncate">
                      ({item.desc})
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleCopyCommand(item.cmd)}
                    className={cn(
                      "shrink-0 ml-2 px-2.5 py-1 rounded text-[10px] font-mono font-bold flex items-center gap-1 transition-all cursor-pointer",
                      copiedCommand === item.cmd
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-zinc-700 border border-slate-200 dark:border-zinc-700"
                    )}
                  >
                    {copiedCommand === item.cmd ? (
                      <>
                        <Check size={11} />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy size={11} />
                        <span>Salin</span>
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Section 4: Smart Break Even (BE) Classification */}
        <div className="bg-white dark:bg-zinc-900 rounded-xl border border-slate-200 dark:border-zinc-800 p-5 sm:p-6 space-y-4 shadow-sm">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-zinc-800">
            <div>
              <div className="flex items-center gap-2">
                <Scale size={16} className="text-amber-500" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 font-mono">
                  Smart Break Even (BE) Classification
                </h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                Klasifikasi netral otomatis berdasarkan <b>Net Realized P/L</b> (Gross P/L + Swap - Komisi - Fee)
              </p>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30 font-bold">
              Engine v2
            </span>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
              <div className="sm:col-span-2 space-y-1.5">
                <label className="text-xs font-mono font-semibold text-slate-700 dark:text-zinc-300 block">
                  Batas Toleransi BE (± Dollar / Saldo)
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-slate-400 dark:text-zinc-500">± $</span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={beTolerance}
                    onChange={(e) => setBeTolerance(e.target.value)}
                    placeholder="1.0"
                    className="flex-1 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-red-600 dark:focus:border-red-500 focus:outline-hidden"
                  />
                  <button
                    onClick={saveBeTolerance}
                    disabled={beSaving}
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white dark:bg-zinc-800 dark:hover:bg-zinc-700 text-xs font-mono font-bold uppercase rounded-lg transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1.5 shrink-0"
                  >
                    {beSaving ? 'Menyimpan...' : 'Simpan Toleransi'}
                    {beSuccess && <Check size={13} className="text-emerald-400" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 font-mono leading-tight">
                  Default: <b>$1.00</b>. Trade dengan Net P/L di rentang ini tidak dihitung sebagai kalah mutlak atau menang murni.
                </p>
              </div>

              <div className="bg-slate-50 dark:bg-zinc-950 p-3 rounded-xl border border-slate-200 dark:border-zinc-800 text-[11px] font-mono space-y-1">
                <div className="text-slate-500 dark:text-zinc-400">Win Rate Formula:</div>
                <div className="text-slate-900 dark:text-slate-100 font-bold">
                  WIN / (WIN + LOSS) × 100%
                </div>
                <div className="text-[10px] text-slate-400 dark:text-zinc-500">
                  *BE+, BE, &amp; BE- dikecualikan dari denominator
                </div>
              </div>
            </div>

            {/* Matrix Rule Preview */}
            <div className="rounded-xl border border-slate-200 dark:border-zinc-800 overflow-hidden text-xs font-mono shadow-2xs">
              <div className="bg-slate-100 dark:bg-zinc-950 px-3 py-2 font-bold text-slate-700 dark:text-zinc-300 text-[11px] border-b border-slate-200 dark:border-zinc-800">
                Kategori Outcome Berdasarkan Toleransi Saat Ini (±${parseFloat(beTolerance) || 1.0}):
              </div>
              <div className="divide-y divide-slate-200 dark:divide-zinc-800 bg-white dark:bg-zinc-900">
                <div className="px-3.5 py-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">WIN</span>
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400">Profit bersih melampaui batas toleransi</span>
                  </div>
                  <span className="text-[11px] text-slate-900 dark:text-zinc-200 font-bold">&gt; +${parseFloat(beTolerance) || 1.0}</span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400"></span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-300">BE+</span>
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400">Profit kecil di dalam batas toleransi</span>
                  </div>
                  <span className="text-[11px] text-slate-900 dark:text-zinc-200 font-bold">$0.00 &lt; Net ≤ +${parseFloat(beTolerance) || 1.0}</span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-slate-400"></span>
                    <span className="font-bold text-slate-700 dark:text-zinc-300">BE</span>
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400">Net P/L tepat nol</span>
                  </div>
                  <span className="text-[11px] text-slate-900 dark:text-zinc-200 font-bold">$0.00</span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
                    <span className="font-bold text-amber-600 dark:text-amber-400">BE-</span>
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400">Loss tipis karena komisi/spread di dalam toleransi</span>
                  </div>
                  <span className="text-[11px] text-slate-900 dark:text-zinc-200 font-bold">-${parseFloat(beTolerance) || 1.0} ≤ Net &lt; $0.00</span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-red-500"></span>
                    <span className="font-bold text-red-600 dark:text-red-400">LOSS</span>
                    <span className="text-[11px] text-slate-500 dark:text-zinc-400">Kerugian melampaui batas toleransi</span>
                  </div>
                  <span className="text-[11px] text-slate-900 dark:text-zinc-200 font-bold">&lt; -${parseFloat(beTolerance) || 1.0}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Section 5: Theme Appearance & Public Link */}
        <div className="bg-white dark:bg-zinc-900 rounded-xl border border-slate-200 dark:border-zinc-800 p-5 sm:p-6 space-y-4 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-zinc-800">
            <div>
              <div className="flex items-center gap-2">
                <Palette size={16} className="text-red-600 dark:text-red-500" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 font-mono">
                  Theme Appearance &amp; Public Share
                </h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                Pilih tema visual aplikasi (Dark Mode, Light Mode, atau Ikuti Sistem) dan kelola link profil publik
              </p>
            </div>

            {/* 3-State Theme Selector */}
            <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg">
              <button
                type="button"
                onClick={() => handleThemeChange('dark')}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono font-bold transition-all cursor-pointer",
                  themeMode === 'dark'
                    ? "bg-zinc-800 text-white shadow-xs border border-zinc-700"
                    : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
                )}
              >
                <Moon size={13} className="text-sky-400" />
                <span>Dark</span>
              </button>
              <button
                type="button"
                onClick={() => handleThemeChange('light')}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono font-bold transition-all cursor-pointer",
                  themeMode === 'light'
                    ? "bg-white text-slate-900 shadow-xs border border-slate-200"
                    : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
                )}
              >
                <Sun size={13} className="text-amber-500" />
                <span>Light</span>
              </button>
              <button
                type="button"
                onClick={() => handleThemeChange('system')}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-mono font-bold transition-all cursor-pointer",
                  themeMode === 'system'
                    ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-xs border border-slate-200 dark:border-zinc-700"
                    : "text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
                )}
              >
                <Monitor size={13} className="text-slate-500 dark:text-zinc-400" />
                <span>System</span>
              </button>
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <label className="text-xs font-mono font-semibold text-slate-700 dark:text-zinc-300 block">
              Public Profile &amp; Journal URL
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={`${typeof window !== 'undefined' ? window.location.origin : ''}/p/${user?.username}`}
                className="flex-1 text-xs px-3 py-2 border border-slate-200 dark:border-zinc-800 rounded-lg bg-slate-50 dark:bg-zinc-950 font-mono text-slate-700 dark:text-zinc-300 outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(`${window.location.origin}/p/${user?.username}`);
                  setLinkCopied(true);
                  setTimeout(() => setLinkCopied(false), 2000);
                }}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white dark:bg-zinc-800 dark:hover:bg-zinc-750 text-xs font-mono font-bold uppercase rounded-lg transition-colors shrink-0 flex items-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <Copy size={13} />
                <span>{linkCopied ? 'Copied!' : 'Copy Public Link'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Section 6: Integrasi API & Web Baru (AI Money Management) */}
        <div className="bg-white dark:bg-zinc-900 rounded-xl border border-slate-200 dark:border-zinc-800 p-5 sm:p-6 space-y-5 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-zinc-800">
            <div>
              <div className="flex items-center gap-2">
                <Key size={16} className="text-red-600 dark:text-red-500" />
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 font-mono">
                  Integrasi API &amp; Web Baru (AI Money Management)
                </h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 font-bold">
                  REST API v1
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5 font-mono">
                Hubungkan web baru Anda dengan database jurnal ini. Web baru Anda bisa membaca saldo, mengecek toleransi Drawdown secara realtime, dan mencatat trade otomatis.
              </p>
            </div>
          </div>

          {/* API Key Box */}
          <div className="space-y-3">
            <label className="text-[11px] font-mono uppercase tracking-wider text-slate-700 dark:text-zinc-300 font-bold block">
              Personal Access API Key
            </label>

            {apiKey ? (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <input
                      type={showApiKey ? "text" : "password"}
                      readOnly
                      value={apiKey}
                      className="w-full text-xs px-3.5 py-2.5 border border-slate-200 dark:border-zinc-800 rounded-lg bg-slate-50 dark:bg-zinc-950 font-mono text-slate-900 dark:text-slate-100 tracking-wider outline-hidden select-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey(!showApiKey)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                      title={showApiKey ? "Sembunyikan" : "Tampilkan"}
                    >
                      {showApiKey ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  </div>

                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(apiKey);
                      setApiKeyCopied(true);
                      setTimeout(() => setApiKeyCopied(false), 2000);
                    }}
                    className="px-3.5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white dark:bg-zinc-800 dark:hover:bg-zinc-750 text-xs font-mono font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 shadow-2xs"
                  >
                    <Copy size={13} />
                    <span>{apiKeyCopied ? 'Tersalin!' : 'Copy Key'}</span>
                  </button>

                  <button
                    onClick={handleTestApi}
                    disabled={testApiLoading}
                    className="px-3.5 py-2.5 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30 hover:bg-emerald-100 text-xs font-mono font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <Zap size={13} />
                    <span>{testApiLoading ? 'Menguji...' : 'Test Koneksi'}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 dark:text-zinc-400 pt-1">
                  <span>Simpan API Key ini di file <code className="text-slate-900 dark:text-slate-200 font-bold">.env</code> web baru Anda. Jangan bagikan ke orang lain.</span>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={handleGenerateApiKey}
                      disabled={isGeneratingKey}
                      className="text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <RefreshCw size={11} className={isGeneratingKey ? "animate-spin" : ""} />
                      <span>Buat Ulang</span>
                    </button>
                    <button
                      onClick={handleRevokeApiKey}
                      className="text-red-600 dark:text-red-400 hover:underline cursor-pointer transition-colors"
                    >
                      Cabut Kunci
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 bg-slate-50 dark:bg-zinc-950 border border-dashed border-slate-300 dark:border-zinc-800 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 font-mono">
                <div>
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 block">Belum ada API Key aktif</span>
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                    Generate API Key untuk mengizinkan web AI eksternal Anda mengakses database jurnal ini.
                  </span>
                </div>
                <button
                  onClick={handleGenerateApiKey}
                  disabled={isGeneratingKey}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-600 text-white text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 shadow-sm"
                >
                  <Key size={13} />
                  <span>{isGeneratingKey ? 'Membuat...' : 'Generate API Key'}</span>
                </button>
              </div>
            )}
          </div>

          {/* Test API Live Response Box */}
          {testApiResult && (
            <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-500/30 rounded-xl p-4 font-mono text-xs space-y-2.5">
              <div className="flex items-center justify-between text-emerald-800 dark:text-emerald-400 font-bold">
                <div className="flex items-center gap-1.5">
                  <Check size={14} />
                  <span>Koneksi API Berhasil! (HTTP 200 OK)</span>
                </div>
                <span className="text-[10px] text-emerald-600 dark:text-emerald-500">GET /api/v1/account-status</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] pt-1 border-t border-emerald-200 dark:border-emerald-500/20 text-slate-900 dark:text-slate-100">
                <div>
                  <span className="text-slate-500 dark:text-zinc-400 block text-[10px]">Equity Terkini:</span>
                  <strong>${testApiResult.account?.current_equity}</strong>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-zinc-400 block text-[10px]">Status Drawdown:</span>
                  <strong className={cn(
                    testApiResult.account?.drawdown?.status === 'SAFE' ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"
                  )}>
                    {testApiResult.account?.drawdown?.status}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-zinc-400 block text-[10px]">Sisa Buffer DD:</span>
                  <strong>${testApiResult.account?.drawdown?.today_remaining_buffer}</strong>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-zinc-400 block text-[10px]">Izin Buka Posisi:</span>
                  <strong className={cn(
                    testApiResult.account?.recommendations_for_ai?.allowed_to_trade ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"
                  )}>
                    {testApiResult.account?.recommendations_for_ai?.allowed_to_trade ? "DIIZINKAN" : "DITOLAK"}
                  </strong>
                </div>
              </div>
            </div>
          )}

          {testApiError && (
            <div className="bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-500/30 rounded-xl p-3 font-mono text-xs text-red-700 dark:text-red-400 flex items-center gap-2">
              <AlertCircle size={14} />
              <span>Gagal menguji API: {testApiError}</span>
            </div>
          )}

          {/* Quick API Documentation & Endpoints */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-zinc-800 font-mono">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100 uppercase">
                <Code size={14} className="text-red-600 dark:text-red-500" />
                <span>Dokumentasi Endpoint &amp; Contoh Kode</span>
              </div>
              <div className="flex bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setActiveCodeTab('fetch')}
                  className={cn(
                    "px-2.5 py-1 rounded font-bold transition-colors cursor-pointer",
                    activeCodeTab === 'fetch'
                      ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-2xs"
                      : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
                  )}
                >
                  JavaScript (Fetch)
                </button>
                <button
                  type="button"
                  onClick={() => setActiveCodeTab('curl')}
                  className={cn(
                    "px-2.5 py-1 rounded font-bold transition-colors cursor-pointer",
                    activeCodeTab === 'curl'
                      ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-2xs"
                      : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
                  )}
                >
                  cURL
                </button>
              </div>
            </div>

            {/* Endpoints List */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 space-y-1">
                <div className="flex items-center gap-1.5">
                  <span className="px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-500/20 text-sky-700 dark:text-sky-400 font-bold text-[9px]">GET</span>
                  <span className="text-slate-900 dark:text-slate-100 font-bold text-[11px]">/api/v1/account-status</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
                  Baca saldo, equity, status DD, dan rekomendasi AI apakah boleh trading.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 space-y-1">
                <div className="flex items-center gap-1.5">
                  <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 font-bold text-[9px]">POST</span>
                  <span className="text-slate-900 dark:text-slate-100 font-bold text-[11px]">/api/v1/validate-trade</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
                  Cek lot &amp; SL sebelum open posisi apakah melanggar batas Drawdown.
                </p>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 space-y-1">
                <div className="flex items-center gap-1.5">
                  <span className="px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 font-bold text-[9px]">POST</span>
                  <span className="text-slate-900 dark:text-slate-100 font-bold text-[11px]">/api/v1/trades</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-zinc-400 leading-relaxed">
                  Kirim &amp; simpan hasil trade otomatis ke jurnal + notifikasi Telegram.
                </p>
              </div>
            </div>

            {/* Code Snippet Box */}
            <div className="relative rounded-xl bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 p-3.5 text-[11px] overflow-x-auto shadow-2xs">
              <pre className="text-slate-800 dark:text-zinc-200 leading-relaxed">
                {activeCodeTab === 'fetch' ? (
`// 1. Ambil status akun & sisa drawdown
const res = await fetch("${typeof window !== 'undefined' ? window.location.origin : ''}/api/v1/account-status", {
  headers: { "Authorization": "Bearer ${apiKey || 'YOUR_API_KEY'}" }
});
const { account } = await res.json();
console.log("Sisa buffer DD:", account.drawdown.today_remaining_buffer);

// 2. Simpan trade otomatis dari web AI baru
await fetch("${typeof window !== 'undefined' ? window.location.origin : ''}/api/v1/trades", {
  method: "POST",
  headers: {
    "Authorization": "Bearer ${apiKey || 'YOUR_API_KEY'}",
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    pair: "XAUUSD",
    direction: "BUY",
    lot: 0.05,
    entry_price: 2720.50,
    sl: 2715.00,
    tp: 2732.00,
    realized_pl: 125.00,
    result: "WIN",
    notes: "Trade tervalidasi AI Money Management"
  })
});`
                ) : (
`# 1. Cek status akun & sisa drawdown
curl -X GET "${typeof window !== 'undefined' ? window.location.origin : ''}/api/v1/account-status" \\
  -H "Authorization: Bearer ${apiKey || 'YOUR_API_KEY'}"

# 2. Catat trade otomatis
curl -X POST "${typeof window !== 'undefined' ? window.location.origin : ''}/api/v1/trades" \\
  -H "Authorization: Bearer ${apiKey || 'YOUR_API_KEY'}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "pair": "XAUUSD",
    "direction": "BUY",
    "lot": 0.05,
    "entry_price": 2720.50,
    "sl": 2715.00,
    "tp": 2732.00,
    "realized_pl": 125.00,
    "result": "WIN",
    "notes": "Trade tervalidasi AI"
  }'`
                )}
              </pre>
            </div>
          </div>
        </div>

        {/* Section 7: Data Management / Reset */}
        <div className="bg-white dark:bg-zinc-900 rounded-xl border border-red-200 dark:border-red-900/40 p-5 sm:p-6 space-y-4 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-red-600 dark:text-red-400 font-mono flex items-center gap-2">
                <Trash2 size={16} />
                Reset Data Akun
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                Hapus seluruh riwayat trade log, deposit, dan withdrawal secara permanen untuk memulai lembaran bersih.
              </p>
              {resetSuccess && (
                <span className="text-xs text-emerald-600 dark:text-emerald-400 font-mono font-bold mt-2 flex items-center gap-1">
                  <Check size={14} /> Seluruh data akun berhasil direset bersih!
                </span>
              )}
            </div>

            {confirmReset ? (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={handleResetData}
                  disabled={resetting}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-mono font-bold text-xs uppercase rounded-lg transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  {resetting ? 'Mereset...' : 'Ya, Hapus Semua'}
                </button>
                <button
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-zinc-800 dark:hover:bg-zinc-700 dark:text-zinc-300 font-mono font-bold text-xs uppercase rounded-lg transition-colors cursor-pointer"
                >
                  Batal
                </button>
              </div>
            ) : (
              <button
                onClick={() => setConfirmReset(true)}
                className="px-4 py-2 border border-red-300 dark:border-red-500/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 font-mono font-bold text-xs uppercase rounded-lg transition-colors shrink-0 cursor-pointer"
              >
                Reset Data
              </button>
            )}
          </div>
        </div>

        {/* Logout */}
        <div className="pt-2 flex justify-end">
          <button
            onClick={onLogout}
            className="px-5 py-2 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 hover:border-red-500 text-slate-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 text-xs font-mono font-bold uppercase rounded-lg transition-colors cursor-pointer shadow-2xs"
          >
            Logout Session
          </button>
        </div>

      </div>
    </div>
  );
}
