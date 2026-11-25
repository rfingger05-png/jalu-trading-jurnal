import React, { useState, useEffect } from 'react';
import { User } from '../types';
import { Check, AlertCircle, Trash2, Shield, Sliders, Send, Scale, X } from 'lucide-react';
import { authFetch } from '../utils';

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

  const [initialBalance, setInitialBalance] = useState(
    user?.initial_balance !== null && user?.initial_balance !== undefined ? String(user.initial_balance) : ''
  );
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

  // Telegram Bot Integration
  const [telegramTag, setTelegramTag] = useState(user?.telegram_tag || '');
  const [telegramIdInput, setTelegramIdInput] = useState(user?.telegram_id || '');
  const [telegramSaving, setTelegramSaving] = useState(false);
  const [telegramSuccess, setTelegramSuccess] = useState(false);
  const [botStatus, setBotStatus] = useState<{
    configured: boolean;
    authenticated: boolean;
    username: string | null;
    error: string | null;
  } | null>(null);

  // Reset Data Modal state
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [resetSuccess, setResetSuccess] = useState(false);

  useEffect(() => {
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
    fetchBotStatus();
  }, []);

  useEffect(() => {
    if (!showResetModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !resetting) setShowResetModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showResetModal, resetting]);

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

  const handleResetData = async () => {
    setResetting(true);
    try {
      const res = await authFetch('/api/trades/reset-all', { method: 'POST' });
      if (res.ok) {
        setResetSuccess(true);
        setShowResetModal(false);
        onUserUpdate();
        setTimeout(() => setResetSuccess(false), 4000);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setResetting(false);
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
      <div className="max-w-3xl mx-auto space-y-5">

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
            Konfigurasi saldo awal, profil risiko XAUUSD, koneksi Telegram, dan batas toleransi Smart Break Even.
          </p>
        </div>

        {error && (
          <div className="bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-400 p-4 rounded-xl border border-red-200 dark:border-red-500/30 flex items-center gap-2 text-xs font-mono">
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
        )}

        {resetSuccess && (
          <div className="bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 p-4 rounded-xl border border-emerald-200 dark:border-emerald-500/30 flex items-center gap-2 text-xs font-mono font-bold">
            <Check size={15} />
            <span>Seluruh data akun berhasil direset bersih!</span>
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

        {/* Section 3: Telegram Bot Integration (Compact) */}
        <div className="bg-white dark:bg-zinc-900 rounded-xl border border-slate-200 dark:border-zinc-800 p-5 sm:p-6 space-y-4 shadow-sm">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-zinc-800">
            <div className="flex items-center gap-2">
              <Send size={16} className="text-red-600 dark:text-red-500" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 font-mono">
                Telegram Bot Integration
              </h2>
            </div>

            {botStatus?.authenticated ? (
              <span className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-500/30 flex items-center gap-1.5 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                Connected (@{botStatus.username})
              </span>
            ) : (
              <span className="text-[11px] font-mono text-slate-600 dark:text-zinc-400 bg-slate-100 dark:bg-zinc-800 px-2.5 py-0.5 rounded-full border border-slate-200 dark:border-zinc-700 shrink-0">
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
                  className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-red-600 dark:focus:border-red-500 focus:outline-hidden"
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
                  className="w-full bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-red-600 dark:focus:border-red-500 focus:outline-hidden"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={telegramSaving}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white dark:bg-zinc-800 dark:hover:bg-zinc-700 text-xs font-mono font-bold uppercase rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 shadow-2xs disabled:opacity-50"
            >
              <span>{telegramSaving ? 'Menyimpan...' : 'Simpan Koneksi Telegram'}</span>
              {telegramSuccess && <Check size={13} className="text-emerald-400" />}
            </button>
          </form>
        </div>

        {/* Section 4: Smart Break Even (BE) Classification (Compact) */}
        <div className="bg-white dark:bg-zinc-900 rounded-xl border border-slate-200 dark:border-zinc-800 p-5 sm:p-6 space-y-4 shadow-sm">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100 dark:border-zinc-800">
            <Scale size={16} className="text-amber-500" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 font-mono">
              Smart Break Even (BE) Classification
            </h2>
          </div>

          <div className="space-y-1.5">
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
                type="button"
                onClick={saveBeTolerance}
                disabled={beSaving}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white dark:bg-zinc-800 dark:hover:bg-zinc-700 text-xs font-mono font-bold uppercase rounded-lg transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1.5 shrink-0"
              >
                <span>{beSaving ? 'Menyimpan...' : 'Simpan Toleransi'}</span>
                {beSuccess && <Check size={13} className="text-emerald-400" />}
              </button>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400 font-mono leading-tight">
              Default: <b>$1.00</b>. Trade dengan Net P/L di dalam rentang ini diklasifikasikan sebagai BE+ / BE / BE-.
            </p>
          </div>
        </div>

        {/* Footer Actions: Small Red Reset Text Button & Logout */}
        <div className="pt-2 pb-4 flex items-center justify-between gap-4 border-t border-slate-200/80 dark:border-zinc-800/80">
          <button
            type="button"
            onClick={() => setShowResetModal(true)}
            className="inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 hover:underline transition-colors cursor-pointer"
          >
            <Trash2 size={13} />
            <span>Reset Data Akun</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="px-5 py-2 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 hover:border-red-500 text-slate-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 text-xs font-mono font-bold uppercase rounded-lg transition-colors cursor-pointer shadow-2xs"
          >
            Logout Session
          </button>
        </div>

      </div>

      {/* Confirmation Popup for Reset Data Akun */}
      {showResetModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 dark:bg-black/80 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => !resetting && setShowResetModal(false)}
        >
          <div
            className="bg-white dark:bg-[#121212] border border-slate-200 dark:border-[#262626] rounded-xl w-full max-w-md p-5 sm:p-6 shadow-2xl space-y-4 text-slate-900 dark:text-slate-50"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-500/30 flex items-center justify-center text-red-600 dark:text-red-400 shrink-0">
                  <Trash2 size={16} />
                </div>
                <div>
                  <h3 className="text-sm font-mono font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                    Reset Data Akun?
                  </h3>
                  <p className="text-[11px] font-mono text-slate-500 dark:text-zinc-400">
                    Tindakan ini tidak dapat dibatalkan
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={resetting}
                onClick={() => setShowResetModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                aria-label="Tutup konfirmasi"
              >
                <X size={16} />
              </button>
            </div>

            <p className="text-xs font-mono text-slate-600 dark:text-zinc-300 leading-relaxed">
              Seluruh riwayat trade log, deposit, dan withdrawal pada akun ini akan dihapus permanen untuk memulai lembaran baru.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-zinc-800">
              <button
                type="button"
                disabled={resetting}
                onClick={() => setShowResetModal(false)}
                className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-300 text-xs font-mono font-bold uppercase cursor-pointer transition-colors disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={handleResetData}
                className="px-4 py-2 rounded-lg bg-[#ef4444] hover:bg-[#dc2626] text-white text-xs font-mono font-bold uppercase cursor-pointer transition-colors disabled:opacity-50 shadow-xs"
              >
                {resetting ? 'Mereset...' : 'Ya, Hapus Semua'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
