import React, { useState, useMemo, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { cn } from '../lib/utils';
import { Clock, PlusCircle, Link as LinkIcon, Image as ImageIcon, Check, RefreshCw, Upload } from 'lucide-react';
import { resizeImage, authFetch, detectTradingSession, formatImageUrl, getChartSource } from '../utils';
import { User } from '../types';

type FormValues = {
  pair: string;
  direction: 'Buy' | 'Sell';
  setup_name: string;
  entry_price?: number | string;
  sl?: number | string;
  tp?: number | string;
  account_balance: number;
  risk_percentage: number;
  position_size: number;
  pips: number | string | null;
  realized_pl: number | string | null;
  notes: string;
  result: 'Pending' | 'Win' | 'Loss' | 'Breakeven';
  image_before?: string | null;
  image_after?: string | null;
  trade_time?: string;
  session?: string;
};

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      "border border-slate-200 dark:border-zinc-800 p-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-red-600 dark:focus:border-red-500 w-full rounded-lg placeholder:text-slate-400 dark:placeholder:text-zinc-500 bg-white dark:bg-zinc-950 transition-colors shadow-2xs",
      className
    )}
    {...props}
  />
));
Input.displayName = "Input";

export const Label = ({ children, className }: { children: React.ReactNode, className?: string }) => (
  <label className={cn("text-[10px] uppercase font-bold text-slate-600 dark:text-zinc-400 block font-mono tracking-wider", className)}>
    {children}
  </label>
);

export default function TradeForm({ 
  onTradeAdded, 
  currentEquity = 10000, 
  user 
}: { 
  onTradeAdded: () => void; 
  currentEquity?: number; 
  user?: User | null; 
}) {
  const getNowWibTime = () => {
    const nowWib = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }));
    const h = String(nowWib.getHours()).padStart(2, '0');
    const m = String(nowWib.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  };

  const [tradeTime, setTradeTime] = useState<string>(getNowWibTime());
  const detectedSession = useMemo(() => detectTradingSession(tradeTime), [tradeTime]);
  const [customSession, setCustomSession] = useState<string>('');

  const activeSession = customSession || detectedSession.name;

  // Dual Image State: Before & After (either base64 data or TradingView URL)
  const [imageBefore, setImageBefore] = useState<string>('');
  const [imageAfter, setImageAfter] = useState<string>('');
  const [tvInputBefore, setTvInputBefore] = useState<string>('');
  const [tvInputAfter, setTvInputAfter] = useState<string>('');
  const [activeBeforeTab, setActiveBeforeTab] = useState<'upload' | 'link'>('link');
  const [activeAfterTab, setActiveAfterTab] = useState<'upload' | 'link'>('link');

  const { register, handleSubmit, watch, reset, setValue, formState: { isValid } } = useForm<FormValues>({
    defaultValues: {
      pair: 'XAUUSD',
      direction: 'Buy',
      setup_name: 'Price Action XAUUSD',
      account_balance: currentEquity,
      risk_percentage: user?.default_risk ? Number(user.default_risk) : 1.5,
      position_size: 0.01,
      realized_pl: null,
      result: 'Win',
      notes: ''
    },
    mode: 'onChange'
  });

  useEffect(() => {
    setValue('account_balance', Number(currentEquity.toFixed(2)));
  }, [currentEquity, setValue]);

  const accountBalance = watch('account_balance') || 0;
  const riskPercentage = watch('risk_percentage') || 1.5;
  const entryPrice = parseFloat(String(watch('entry_price') || '')) || 0;
  const sl = parseFloat(String(watch('sl') || '')) || 0;
  const nominalRisk = (accountBalance * riskPercentage) / 100;
  
  // Position size auto calculation
  const pipValue = user?.currency === 'NANO' ? 1 : 10;
  const calculatedLot = useMemo(() => {
    if (entryPrice > 0 && sl > 0 && Math.abs(entryPrice - sl) > 0) {
      const slPips = Math.abs(entryPrice - sl) * 10;
      const lot = nominalRisk / (slPips * pipValue);
      return Math.max(0.01, Number(lot.toFixed(2)));
    }
    return 0.01;
  }, [nominalRisk, entryPrice, sl, pipValue]);

  useEffect(() => {
    if (calculatedLot > 0.01) {
      setValue('position_size', calculatedLot);
    }
  }, [calculatedLot, setValue]);

  const onSubmit = async (data: FormValues) => {
    let finalPL: number | null = null;
    if (data.realized_pl !== null && data.realized_pl !== '' && data.realized_pl !== undefined) {
      finalPL = parseFloat(String(data.realized_pl));
    }

    if (data.result === 'Pending') {
      finalPL = null;
    } else if (data.result === 'Breakeven') {
      finalPL = 0;
    }

    // Auto calculate pips if entry & sl/tp or realized_pl exist
    let calcPips: number | null = null;
    const lot = parseFloat(String(data.position_size)) || 0.01;
    if (finalPL !== null) {
      calcPips = Number((finalPL / (lot * pipValue)).toFixed(1));
    }

    const payload = {
      pair: data.pair,
      direction: data.direction,
      setup_name: data.setup_name || 'Price Action XAUUSD',
      entry_price: data.entry_price ? parseFloat(String(data.entry_price)) : null,
      sl: data.sl ? parseFloat(String(data.sl)) : null,
      tp: data.tp ? parseFloat(String(data.tp)) : null,
      account_balance: parseFloat(String(data.account_balance)),
      risk_percentage: parseFloat(String(data.risk_percentage)),
      position_size: lot,
      pips: calcPips,
      realized_pl: finalPL,
      result: data.result,
      notes: data.notes || '',
      image_before: tvInputBefore ? tvInputBefore.trim() : (imageBefore || null),
      image_after: tvInputAfter ? tvInputAfter.trim() : (imageAfter || null),
      image: tvInputBefore || imageBefore || tvInputAfter || imageAfter || null,
      trade_time: tradeTime,
      close_time: data.result !== 'Pending' ? tradeTime : null,
      session: activeSession
    };

    try {
      const res = await authFetch('/api/trades', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        reset();
        setImageBefore('');
        setImageAfter('');
        setTvInputBefore('');
        setTvInputAfter('');
        setTradeTime(getNowWibTime());
        setCustomSession('');
        onTradeAdded();
      }
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-5 flex flex-col font-mono text-xs">
      
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-zinc-800">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-red-600 dark:bg-red-500 animate-pulse"></span>
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100">
            Catat Jurnal Trade (XAUUSD)
          </h2>
        </div>
        <span className="text-[10px] text-red-600 dark:text-red-400 px-2 py-0.5 rounded bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-500/30 font-bold">
          XAUUSD AUTO-LOCKED
        </span>
      </div>

      {/* Grid Fields */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
        
        {/* Pair: Auto XAUUSD */}
        <div className="flex flex-col gap-1">
          <Label>Instrumen (Pair)</Label>
          <div className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-slate-100 font-bold flex items-center justify-between">
            <span>XAUUSD</span>
            <span className="text-[10px] text-red-600 dark:text-red-400 font-semibold uppercase">Gold Spot</span>
          </div>
          <input type="hidden" {...register('pair')} value="XAUUSD" />
        </div>

        {/* Direction: BUY or SELL */}
        <div className="flex flex-col gap-1">
          <Label>Arah Posisi (Direction)</Label>
          <select
            {...register('direction', { required: true })}
            className="border border-slate-200 dark:border-zinc-800 p-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-red-600 dark:focus:border-red-500 w-full rounded-lg bg-white dark:bg-zinc-950 cursor-pointer font-bold shadow-2xs"
          >
            <option value="Buy">🟢 BUY (Long)</option>
            <option value="Sell">🔴 SELL (Short)</option>
          </select>
        </div>

        {/* Lot Size */}
        <div className="flex flex-col gap-1">
          <Label>Ukuran Lot</Label>
          <Input 
            type="number" 
            step="0.01" 
            {...register('position_size')} 
            placeholder={calculatedLot.toFixed(2)} 
          />
        </div>

        {/* Execution Time (Jam Transaksi WIB) */}
        <div className="flex flex-col gap-1 col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between">
            <Label>Jam Eksekusi (WIB)</Label>
            <button
              type="button"
              onClick={() => setTradeTime(getNowWibTime())}
              className="text-[9px] text-red-600 dark:text-red-400 hover:underline flex items-center gap-1 cursor-pointer font-bold"
            >
              <RefreshCw size={10} /> Sekarang
            </button>
          </div>
          <div className="flex items-center gap-1">
            <Input
              type="text"
              value={tradeTime}
              onChange={(e) => setTradeTime(e.target.value)}
              placeholder="HH:mm (cth: 15:30)"
              className="font-bold"
            />
            <span className="text-[10px] px-2 py-2 rounded bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-slate-600 dark:text-zinc-400 whitespace-nowrap">
              {activeSession}
            </span>
          </div>
        </div>

        {/* Outcome: Win / Loss / Breakeven / Pending */}
        <div className="flex flex-col gap-1">
          <Label>Hasil Trade (Outcome)</Label>
          <select
            {...register('result')}
            className="border border-slate-200 dark:border-zinc-800 p-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:border-red-600 dark:focus:border-red-500 w-full rounded-lg bg-white dark:bg-zinc-950 cursor-pointer font-bold shadow-2xs"
          >
            <option value="Win">🏆 Win (Profit)</option>
            <option value="Loss">❌ Loss (Rugi)</option>
            <option value="Breakeven">⚖️ Breakeven ($0)</option>
            <option value="Pending">⏳ Running (Open)</option>
          </select>
        </div>

        {/* Realized P/L */}
        <div className="flex flex-col gap-1">
          <Label>Realized P/L ($ USD)</Label>
          <Input 
            type="number" 
            step="any" 
            {...register('realized_pl')} 
            placeholder="cth: +150 atau -45" 
          />
        </div>

        {/* Setup Name (Auto default) */}
        <div className="flex flex-col gap-1 col-span-2 sm:col-span-3">
          <Label>Nama Setup / Strategi</Label>
          <Input 
            {...register('setup_name')} 
            placeholder="Price Action XAUUSD (Retest H1 / FVG)" 
          />
        </div>

        {/* Entry Price (Optional) */}
        <div className="flex flex-col gap-1">
          <Label>Entry Price (Opsional)</Label>
          <Input type="number" step="any" {...register('entry_price')} placeholder="cth: 2650.50" />
        </div>

        {/* SL (Optional) */}
        <div className="flex flex-col gap-1">
          <Label>Stop Loss (Opsional)</Label>
          <Input type="number" step="any" {...register('sl')} placeholder="cth: 2645.00" />
        </div>

        {/* TP (Optional) */}
        <div className="flex flex-col gap-1">
          <Label>Take Profit (Opsional)</Label>
          <Input type="number" step="any" {...register('tp')} placeholder="cth: 2665.00" />
        </div>

      </div>

      {/* ======================================================== */}
      {/* DUAL SCREENSHOT INPUT: BEFORE & AFTER (Upload / TV Link) */}
      {/* ======================================================== */}
      <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 space-y-4 shadow-sm">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-zinc-800">
          <div className="flex items-center gap-2">
            <ImageIcon size={14} className="text-red-600 dark:text-red-500" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100">
              Screenshot Chart (Before &amp; After)
            </span>
          </div>
          <span className="text-[10px] text-slate-500 dark:text-zinc-400">
            Upload File atau Tempel Link Chart (TradingView / Traders Casa)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          
          {/* 1. BEFORE (Entry Setup) */}
          <div className="space-y-3 p-3.5 rounded-lg bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase text-red-600 dark:text-red-400 px-2 py-0.5 rounded bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-500/30">
                1. BEFORE (ENTRY)
              </span>
              {(imageBefore || tvInputBefore) && (
                <div className="flex items-center gap-1.5">
                  {tvInputBefore && (
                    <span className={cn(
                      "text-[9px] font-mono px-1.5 py-0.2 rounded font-bold uppercase",
                      tvInputBefore.includes('traderscasa.com') 
                        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-700" 
                        : "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400 border border-blue-300 dark:border-blue-700"
                    )}>
                      {getChartSource(tvInputBefore).name}
                    </span>
                  )}
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                    <Check size={12} /> Terpasang
                  </span>
                </div>
              )}
            </div>

            {/* Toggle Tab: TradingView / Traders Casa Link vs Upload File */}
            <div className="flex rounded-md p-0.5 bg-slate-200/80 dark:bg-zinc-900 text-[10px] font-bold">
              <button
                type="button"
                onClick={() => setActiveBeforeTab('link')}
                className={cn(
                  "flex-1 py-1 rounded transition-colors text-center cursor-pointer",
                  activeBeforeTab === 'link'
                    ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-2xs"
                    : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
                )}
              >
                Link TV / Traders Casa
              </button>
              <button
                type="button"
                onClick={() => setActiveBeforeTab('upload')}
                className={cn(
                  "flex-1 py-1 rounded transition-colors text-center cursor-pointer",
                  activeBeforeTab === 'upload'
                    ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-2xs"
                    : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
                )}
              >
                Upload Gambar
              </button>
            </div>

            {activeBeforeTab === 'link' ? (
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
                <LinkIcon size={12} className="text-slate-400 dark:text-zinc-500 shrink-0" />
                <input
                  type="text"
                  placeholder="https://www.tradingview.com/x/... atau traderscasa.com/..."
                  value={tvInputBefore}
                  onChange={(e) => {
                    setTvInputBefore(e.target.value);
                    if (e.target.value) setImageBefore('');
                  }}
                  className="w-full bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-zinc-600 outline-none font-mono"
                />
              </div>
            ) : (
              <label className="flex items-center justify-center gap-2 p-2.5 rounded-lg border border-dashed border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-850 cursor-pointer text-slate-600 dark:text-zinc-300 transition-colors">
                <Upload size={13} className="text-red-600 dark:text-red-500 shrink-0" />
                <span className="text-[11px] font-semibold truncate">
                  {imageBefore ? 'Ganti File Gambar' : 'Pilih File Screenshot'}
                </span>
                <input 
                  type="file" 
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const compressed = await resizeImage(file);
                      setImageBefore(compressed);
                      setTvInputBefore('');
                    }
                  }}
                />
              </label>
            )}

            {/* Preview Before */}
            {(imageBefore || tvInputBefore) && (
              <div className="relative aspect-16/9 bg-slate-950 rounded-lg overflow-hidden border border-slate-200 dark:border-zinc-800 mt-2">
                <img 
                  src={formatImageUrl(tvInputBefore || imageBefore)} 
                  alt="Preview Before" 
                  className="w-full h-full object-cover"
                />
              </div>
            )}
          </div>

          {/* 2. AFTER (Outcome / Exit) */}
          <div className="space-y-3 p-3.5 rounded-lg bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase text-slate-700 dark:text-zinc-300 px-2 py-0.5 rounded bg-slate-200 dark:bg-zinc-800 border border-slate-300 dark:border-zinc-700">
                2. AFTER (OUTCOME)
              </span>
              {(imageAfter || tvInputAfter) && (
                <div className="flex items-center gap-1.5">
                  {tvInputAfter && (
                    <span className={cn(
                      "text-[9px] font-mono px-1.5 py-0.2 rounded font-bold uppercase",
                      tvInputAfter.includes('traderscasa.com') 
                        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-700" 
                        : "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400 border border-blue-300 dark:border-blue-700"
                    )}>
                      {getChartSource(tvInputAfter).name}
                    </span>
                  )}
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                    <Check size={12} /> Terpasang
                  </span>
                </div>
              )}
            </div>

            {/* Toggle Tab: TradingView / Traders Casa Link vs Upload File */}
            <div className="flex rounded-md p-0.5 bg-slate-200/80 dark:bg-zinc-900 text-[10px] font-bold">
              <button
                type="button"
                onClick={() => setActiveAfterTab('link')}
                className={cn(
                  "flex-1 py-1 rounded transition-colors text-center cursor-pointer",
                  activeAfterTab === 'link'
                    ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-2xs"
                    : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
                )}
              >
                Link TV / Traders Casa
              </button>
              <button
                type="button"
                onClick={() => setActiveAfterTab('upload')}
                className={cn(
                  "flex-1 py-1 rounded transition-colors text-center cursor-pointer",
                  activeAfterTab === 'upload'
                    ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-2xs"
                    : "text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white"
                )}
              >
                Upload Gambar
              </button>
            </div>

            {activeAfterTab === 'link' ? (
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
                <LinkIcon size={12} className="text-slate-400 dark:text-zinc-500 shrink-0" />
                <input
                  type="text"
                  placeholder="https://www.tradingview.com/x/... atau traderscasa.com/..."
                  value={tvInputAfter}
                  onChange={(e) => {
                    setTvInputAfter(e.target.value);
                    if (e.target.value) setImageAfter('');
                  }}
                  className="w-full bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-zinc-600 outline-none font-mono"
                />
              </div>
            ) : (
              <label className="flex items-center justify-center gap-2 p-2.5 rounded-lg border border-dashed border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-850 cursor-pointer text-slate-600 dark:text-zinc-300 transition-colors">
                <Upload size={13} className="text-red-600 dark:text-red-500 shrink-0" />
                <span className="text-[11px] font-semibold truncate">
                  {imageAfter ? 'Ganti File Gambar' : 'Pilih File Screenshot'}
                </span>
                <input 
                  type="file" 
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const compressed = await resizeImage(file);
                      setImageAfter(compressed);
                      setTvInputAfter('');
                    }
                  }}
                />
              </label>
            )}

            {/* Preview After */}
            {(imageAfter || tvInputAfter) && (
              <div className="relative aspect-16/9 bg-slate-950 rounded-lg overflow-hidden border border-slate-200 dark:border-zinc-800 mt-2">
                <img 
                  src={formatImageUrl(tvInputAfter || imageAfter)} 
                  alt="Preview After" 
                  className="w-full h-full object-cover"
                />
              </div>
            )}
          </div>

        </div>
      </div>

      {/* Psychology / Reason Notes (Optional at the end) */}
      <div className="space-y-1">
        <Label>Alasan Eksekusi &amp; Catatan Psikologi (Opsional)</Label>
        <textarea
          {...register('notes')}
          rows={2}
          className="w-full border border-slate-200 dark:border-zinc-800 p-2.5 text-xs font-mono focus:outline-none focus:border-red-600 dark:focus:border-red-500 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 bg-white dark:bg-zinc-950 resize-none shadow-2xs"
          placeholder="Alasan open posisi, konfirmasi timeframe, atau catatan psikologi trader (opsional)..."
        />
      </div>

      {/* Submit Button in Crimson Red */}
      <button
        type="submit"
        disabled={!isValid}
        className="w-full py-3 bg-red-600 hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-600 text-white text-xs font-black uppercase tracking-wider rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm cursor-pointer flex items-center justify-center gap-2"
      >
        <PlusCircle size={15} />
        <span>Simpan Transaksi ke Jurnal</span>
      </button>

    </form>
  );
}
