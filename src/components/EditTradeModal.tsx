import React, { useState, useMemo } from 'react';
import { Trade } from '../types';
import { X, Clock, Link as LinkIcon, Upload, ImageIcon } from 'lucide-react';
import { Input, Label } from './TradeForm';
import { resizeImage, formatImageUrl, authFetch, detectTradingSession, getChartSource } from '../utils';
import { cn } from '../lib/utils';

export default function EditTradeModal({ trade, onClose, onUpdated }: { trade: Trade, onClose: () => void, onUpdated: () => void }) {
  const [result, setResult] = useState(trade.result);
  const [realizedPL, setRealizedPL] = useState<string>(trade.realized_pl !== null ? String(trade.realized_pl) : '');
  const [notes, setNotes] = useState(trade.notes || '');
  const [image, setImage] = useState<string | null>(trade.image || trade.image_url || null);
  const [tvUrl, setTvUrl] = useState<string>(
    trade.image && trade.image.startsWith('http') ? trade.image : (trade.image_url || '')
  );
  const [imageInputMode, setImageInputMode] = useState<'upload' | 'link'>('link');
  const [tradeTime, setTradeTime] = useState<string>(trade.trade_time || '12:00');
  const [closeTime, setCloseTime] = useState<string>(trade.close_time || '');
  const detectedSession = useMemo(() => detectTradingSession(tradeTime), [tradeTime]);
  const [customSession, setCustomSession] = useState<string>(trade.session || '');
  const activeSession = customSession || detectedSession.name;
  const [loading, setLoading] = useState(false);

  const handleSave = async () => {
    setLoading(true);
    
    let realized_pl = realizedPL !== '' && !isNaN(Number(realizedPL)) ? Number(realizedPL) : null;
    if (result === 'Pending') {
      realized_pl = null;
    } else if (result === 'Breakeven') {
      realized_pl = 0;
    }

    const finalImage = tvUrl.trim() ? tvUrl.trim() : image;

    try {
      await authFetch(`/api/trades/${trade.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          result,
          realized_pl,
          notes,
          image: finalImage,
          image_url: finalImage,
          trade_time: tradeTime,
          close_time: result !== 'Pending' ? (closeTime || tradeTime) : null,
          session: activeSession
        })
      });
      onUpdated();
      onClose();
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 dark:bg-black/80 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-white dark:bg-zinc-900 max-w-lg w-full shadow-2xl rounded-2xl flex flex-col max-h-[90vh] overflow-hidden border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-slate-50 font-mono text-xs">
        
        {/* Header */}
        <div className="flex justify-between items-center px-5 py-3.5 border-b border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-red-600 dark:bg-red-500"></span>
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100">
              Edit Trade: {trade.pair || 'XAUUSD'}
            </h2>
          </div>
          <button 
            onClick={onClose} 
            className="text-slate-400 hover:text-slate-900 dark:hover:text-white p-1 rounded-md transition-colors cursor-pointer"
          >
            <X size={17} />
          </button>
        </div>
        
        <div className="p-5 overflow-y-auto flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label>Realized Profit / Loss ($)</Label>
              <Input 
                type="number" 
                step="any"
                value={realizedPL}
                onChange={e => setRealizedPL(e.target.value)}
                placeholder="0.00"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Hasil Trade (Outcome)</Label>
              <div className="grid grid-cols-2 gap-1.5">
                {(['Pending', 'Win', 'Loss', 'Breakeven'] as const).map(res => (
                  <button
                    key={res}
                    type="button"
                    onClick={() => setResult(res)}
                    className={cn(
                      "py-2 text-[10px] font-bold uppercase tracking-wider rounded-lg border transition-all cursor-pointer",
                      result === res 
                        ? res === 'Win' 
                          ? "bg-emerald-600 text-white border-emerald-600 shadow-2xs"
                          : res === 'Loss'
                          ? "bg-red-600 text-white border-red-600 shadow-2xs"
                          : "bg-slate-900 text-white dark:bg-zinc-100 dark:text-zinc-900 border-transparent shadow-2xs"
                        : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 dark:bg-zinc-950 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800"
                    )}
                  >
                    {res}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Jam Entry & Deteksi Sesi Otomatis */}
          <div className="p-3.5 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <Label className="flex items-center gap-1.5 text-slate-700 dark:text-zinc-300">
                <Clock size={12} className="text-red-600 dark:text-red-500" />
                <span>Jam Entry &amp; Deteksi Sesi</span>
              </Label>
              <span className="text-[10px] font-mono text-slate-500 dark:text-zinc-400 font-semibold">{detectedSession.timeRange}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
              <input
                type="text"
                value={tradeTime}
                onChange={e => setTradeTime(e.target.value)}
                placeholder="HH:mm"
                className="border border-slate-200 dark:border-zinc-800 p-2 text-xs font-mono font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-red-600 dark:focus:border-red-500 rounded-lg bg-white dark:bg-zinc-900 w-full"
              />
              <div className={cn("w-full px-3 py-1.5 border rounded-lg flex items-center justify-between text-xs font-semibold", detectedSession.color)}>
                <span className="flex items-center gap-1.5">
                  <span>{detectedSession.icon}</span>
                  <span>{detectedSession.displayName}</span>
                </span>
              </div>
            </div>
            {result !== 'Pending' && (
              <div className="pt-2 border-t border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-2">
                <Label className="flex items-center gap-1.5 text-slate-600 dark:text-zinc-400 whitespace-nowrap">
                  <Clock size={12} />
                  <span>Jam Tutup (Close Time)</span>
                </Label>
                <input
                  type="text"
                  value={closeTime}
                  onChange={e => setCloseTime(e.target.value)}
                  placeholder="HH:mm"
                  className="border border-slate-200 dark:border-zinc-800 p-1.5 text-xs font-mono font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-red-600 rounded-lg bg-white dark:bg-zinc-900 max-w-[140px]"
                />
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>Notes &amp; Psychology</Label>
            <textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              className="w-full border border-slate-200 dark:border-zinc-800 p-2.5 text-xs font-mono focus:outline-none focus:border-red-600 dark:focus:border-red-500 rounded-lg bg-white dark:bg-zinc-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 min-h-[70px] resize-none"
              placeholder="Catatan analisis atau evaluasi..."
            />
          </div>

          {/* Screenshot Section: Link TradingView / File Upload */}
          <div className="flex flex-col gap-2 p-3.5 bg-slate-50 dark:bg-zinc-950 border border-slate-200 dark:border-zinc-800 rounded-xl">
            <div className="flex items-center justify-between">
              <Label className="flex items-center gap-1.5">
                <ImageIcon size={12} className="text-red-600 dark:text-red-500" />
                <span>Trade Chart (Screenshot / Link)</span>
              </Label>
              <div className="flex rounded-md p-0.5 bg-slate-200/80 dark:bg-zinc-900 text-[10px] font-bold">
                <button
                  type="button"
                  onClick={() => setImageInputMode('link')}
                  className={cn(
                    "px-2 py-0.5 rounded transition-colors cursor-pointer",
                    imageInputMode === 'link' ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-2xs" : "text-slate-500"
                  )}
                >
                  Link TV / Traders Casa
                </button>
                <button
                  type="button"
                  onClick={() => setImageInputMode('upload')}
                  className={cn(
                    "px-2 py-0.5 rounded transition-colors cursor-pointer",
                    imageInputMode === 'upload' ? "bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-2xs" : "text-slate-500"
                  )}
                >
                  Upload
                </button>
              </div>
            </div>

            {imageInputMode === 'link' ? (
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800">
                <LinkIcon size={12} className="text-slate-400 dark:text-zinc-500 shrink-0" />
                <input
                  type="text"
                  placeholder="https://www.tradingview.com/x/... atau traderscasa.com/..."
                  value={tvUrl}
                  onChange={(e) => {
                    setTvUrl(e.target.value);
                    if (e.target.value) setImage(null);
                  }}
                  className="w-full bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 outline-none font-mono"
                />
              </div>
            ) : (
              <label className="flex items-center justify-center gap-2 p-2.5 rounded-lg border border-dashed border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-slate-50 dark:hover:bg-zinc-850 cursor-pointer text-slate-600 dark:text-zinc-300 transition-colors">
                <Upload size={13} className="text-red-600 dark:text-red-500 shrink-0" />
                <span className="text-[11px] font-semibold truncate">
                  {image ? 'Ganti File Gambar' : 'Pilih File Screenshot'}
                </span>
                <input 
                  type="file" 
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      const compressed = await resizeImage(file);
                      setImage(compressed);
                      setTvUrl('');
                    }
                  }}
                />
              </label>
            )}

            {(image || tvUrl) && (
              <div className="mt-1 aspect-video bg-slate-950 rounded-lg overflow-hidden border border-slate-200 dark:border-zinc-800 relative">
                <img 
                  src={formatImageUrl(tvUrl || image)} 
                  className="w-full h-full object-contain" 
                  alt="Chart Preview" 
                />
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 flex justify-end gap-2 shrink-0">
          <button 
            onClick={onClose} 
            className="px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-lg text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            Batal
          </button>
          <button 
            onClick={handleSave} 
            disabled={loading} 
            className="px-5 py-2 bg-red-600 hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-600 text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors disabled:opacity-50 cursor-pointer shadow-sm"
          >
            {loading ? 'Menyimpan...' : 'Simpan Perubahan'}
          </button>
        </div>
      </div>
    </div>
  );
}
