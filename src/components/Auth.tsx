import React, { useState, useEffect } from 'react';
import { User } from '../types';
import { setAuthToken } from '../utils';
import { ThemeMode, applyTheme, getStoredTheme, getSystemPrefersDark } from '../lib/theme';
import { Lock, User as UserIcon, Eye, EyeOff, ArrowRight, AlertCircle, Ticket, Shield, Sun, Moon } from 'lucide-react';

interface AuthProps {
  onLogin: (user: User) => void;
  themeMode?: ThemeMode;
  onToggleTheme?: (mode: 'dark' | 'light') => void;
}

export default function Auth({ onLogin, themeMode, onToggleTheme }: AuthProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const [isDark, setIsDark] = useState<boolean>(() => {
    const current = themeMode || getStoredTheme();
    return current === 'dark' || (current === 'system' && getSystemPrefersDark());
  });

  useEffect(() => {
    if (themeMode) {
      setIsDark(themeMode === 'dark' || (themeMode === 'system' && getSystemPrefersDark()));
    }
  }, [themeMode]);

  const handleToggleTheme = () => {
    const next: 'dark' | 'light' = isDark ? 'light' : 'dark';
    setIsDark(next === 'dark');
    applyTheme(next);
    if (onToggleTheme) {
      onToggleTheme(next);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanUsername = username.trim();
    const cleanPassword = password;

    if (!cleanUsername) {
      setError('Silakan masukkan username.');
      return;
    }

    if (!cleanPassword) {
      setError('Silakan masukkan password.');
      return;
    }

    if (mode === 'register') {
      if (cleanPassword.length < 4) {
        setError('Password minimal 4 karakter.');
        return;
      }
      if (!inviteCode.trim()) {
        setError('Kode khusus pendaftaran dari Admin wajib diisi.');
        return;
      }
    }

    setLoading(true);

    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body: Record<string, string> = { username: cleanUsername, password: cleanPassword };
      if (mode === 'register') {
        body.inviteCode = inviteCode.trim().toUpperCase();
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });

      let data: any = null;
      try {
        const text = await res.text();
        if (text) data = JSON.parse(text);
      } catch {
        // Non-JSON response
      }

      if (!res.ok) {
        if (data?.error) {
          throw new Error(data.error);
        }
        if (res.status === 401) {
          throw new Error('Username atau password salah.');
        }
        throw new Error('Gagal menghubungkan ke server. Silakan coba lagi.');
      }

      if (!data || !data.user) {
        throw new Error('Format respon server tidak valid.');
      }

      if (data.token) {
        setAuthToken(data.token);
      }

      onLogin(data.user);
    } catch (err: any) {
      setError(err?.message || 'Terjadi kesalahan sistem.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-[#f8fafc] dark:bg-[#0a0a0a] text-slate-900 dark:text-slate-100 flex items-center justify-center p-4 sm:p-6 transition-colors duration-150 selection:bg-[#ef4444]/20 selection:text-[#ef4444]">
      {/* Top-Right Compact Theme Switcher */}
      <button
        type="button"
        onClick={handleToggleTheme}
        className="fixed top-4 right-4 sm:top-6 sm:right-6 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#e2e8f0] dark:border-[#262626] bg-white dark:bg-[#121212] text-slate-700 dark:text-zinc-300 hover:border-[#ef4444] dark:hover:border-[#ef4444] text-[11px] font-mono font-semibold uppercase tracking-wider shadow-xs transition-colors cursor-pointer"
        aria-label={isDark ? 'Aktifkan Light Mode' : 'Aktifkan Dark Mode'}
        title={isDark ? 'Ganti ke Light Mode' : 'Ganti ke Dark Mode'}
      >
        {isDark ? (
          <>
            <Sun size={13} className="text-amber-500" />
            <span>Light</span>
          </>
        ) : (
          <>
            <Moon size={13} className="text-[#ef4444]" />
            <span>Dark</span>
          </>
        )}
      </button>

      <div className="w-full max-w-md">
        {/* Official JURNALKU Branding Header */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="flex items-center gap-3 mb-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#ef4444] text-white font-mono font-black text-sm tracking-tighter flex items-center justify-center shadow-sm shadow-[#ef4444]/25">
              JK
            </div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-black uppercase tracking-tight font-mono">
                <span className="text-slate-900 dark:text-white">JURNAL</span>
                <span className="text-[#ef4444]">KU</span>
              </h1>
              <span className="text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-white dark:bg-[#121212] text-slate-600 dark:text-zinc-400 border border-[#e2e8f0] dark:border-[#262626]">
                XAUUSD
              </span>
            </div>
          </div>
          <p className="text-[11px] font-mono uppercase tracking-[0.16em] text-slate-500 dark:text-zinc-400">
            TERMINAL AUTHENTICATION // PRIVATE ACCESS
          </p>
        </div>

        {/* Minimalist Terminal Card */}
        <div className="bg-white dark:bg-[#121212] border border-[#e2e8f0] dark:border-[#262626] rounded-xl shadow-sm dark:shadow-2xl dark:shadow-black/60 overflow-hidden">
          {/* Integrated Terminal Tab Switcher */}
          <div className="grid grid-cols-2 border-b border-[#e2e8f0] dark:border-[#262626] bg-slate-50/70 dark:bg-[#0e0e0e]">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`py-3 text-xs font-mono font-bold uppercase tracking-wider border-b-2 transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'border-[#ef4444] text-slate-900 dark:text-white bg-white dark:bg-[#121212]'
                  : 'border-transparent text-slate-500 dark:text-zinc-500 hover:text-slate-900 dark:hover:text-zinc-200'
              }`}
            >
              Masuk
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`py-3 text-xs font-mono font-bold uppercase tracking-wider border-b-2 transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'border-[#ef4444] text-slate-900 dark:text-white bg-white dark:bg-[#121212]'
                  : 'border-transparent text-slate-500 dark:text-zinc-500 hover:text-slate-900 dark:hover:text-zinc-200'
              }`}
            >
              Daftar
            </button>
          </div>

          <div className="p-6 sm:p-7">
            {/* Error Alert */}
            {error && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 text-xs font-mono flex items-start gap-2.5">
                <AlertCircle size={15} className="text-[#ef4444] shrink-0 mt-0.5" />
                <span className="leading-relaxed">{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Username */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-400 block">
                  Username
                </label>
                <div className="relative group">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 dark:text-zinc-500 group-focus-within:text-[#ef4444] transition-colors">
                    <UserIcon size={14} />
                  </div>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Masukkan username"
                    autoComplete="username"
                    className="w-full bg-[#f8fafc] dark:bg-[#0a0a0a] border border-[#e2e8f0] dark:border-[#262626] focus:border-[#ef4444] dark:focus:border-[#ef4444] focus:ring-1 focus:ring-[#ef4444]/30 rounded-lg py-2.5 pl-9 pr-3.5 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-zinc-600 outline-none transition-colors"
                  />
                </div>
              </div>

              {/* Password */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-400 block">
                  Password
                </label>
                <div className="relative group">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 dark:text-zinc-500 group-focus-within:text-[#ef4444] transition-colors">
                    <Lock size={14} />
                  </div>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password"
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    className="w-full bg-[#f8fafc] dark:bg-[#0a0a0a] border border-[#e2e8f0] dark:border-[#262626] focus:border-[#ef4444] dark:focus:border-[#ef4444] focus:ring-1 focus:ring-[#ef4444]/30 rounded-lg py-2.5 pl-9 pr-10 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-zinc-600 outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 dark:text-zinc-500 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                    tabIndex={-1}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  >
                    {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>

              {/* Invite Code (Register mode only) */}
              {mode === 'register' && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-400 block">
                      Kode Khusus Admin <span className="text-[#ef4444]">*</span>
                    </label>
                    <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#ef4444]">
                      Wajib Diisi
                    </span>
                  </div>

                  <div className="relative group">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 dark:text-zinc-500 group-focus-within:text-[#ef4444] transition-colors">
                      <Ticket size={14} />
                    </div>
                    <input
                      type="text"
                      value={inviteCode}
                      onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                      placeholder="KODE AKSES ADMIN"
                      className="w-full bg-[#f8fafc] dark:bg-[#0a0a0a] border border-[#e2e8f0] dark:border-[#262626] focus:border-[#ef4444] dark:focus:border-[#ef4444] focus:ring-1 focus:ring-[#ef4444]/30 rounded-lg py-2.5 pl-9 pr-3.5 text-xs font-mono font-bold tracking-wider text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-600 outline-none uppercase transition-colors"
                    />
                  </div>

                  <div className="p-2.5 rounded-lg bg-[#f8fafc] dark:bg-[#0a0a0a] border border-[#e2e8f0] dark:border-[#262626] text-[11px] font-mono text-slate-500 dark:text-zinc-400 leading-relaxed flex items-start gap-2">
                    <Shield size={13} className="shrink-0 mt-0.5 text-[#ef4444]" />
                    <p>
                      Registrasi membutuhkan kode akses dari Admin untuk menjaga keamanan terminal.
                    </p>
                  </div>
                </div>
              )}

              {/* Solid Crimson CTA Button */}
              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 py-2.5 px-4 bg-[#ef4444] hover:bg-[#dc2626] active:bg-[#b91c1c] text-white font-mono font-bold text-xs uppercase tracking-wider rounded-lg flex items-center justify-center gap-2 transition-colors shadow-xs disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
              >
                {loading ? (
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <span>{mode === 'login' ? 'Masuk' : 'Buat Akun'}</span>
                    <ArrowRight size={14} />
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
