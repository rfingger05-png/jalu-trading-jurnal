import React, { useState, useEffect } from 'react';
import { Trade, User } from '../types';
import {
  X,
  ExternalLink,
  ImageOff,
  Maximize2,
  Clock,
  FileText,
  Edit3,
  Camera
} from 'lucide-react';
import { cn } from '../lib/utils';
import {
  formatCurrency,
  formatImageUrl,
  getExternalChartUrl,
  getChartSource,
  formatWibDate,
  formatWibTime,
  formatTradeDateTimeWib,
  detectTradingSession
} from '../utils';
import { classifyTradeOutcome, getOutcomeBadgeClasses } from '../lib/tradeClassification';

interface TradeDetailModalProps {
  trade: Trade;
  user?: User | null;
  onClose: () => void;
  onEdit?: (trade: Trade) => void;
}

interface ChartPanelProps {
  label: string;
  sublabel: string;
  rawUrl?: string | null;
  onZoom: (src: string, title: string) => void;
}

function resolveDisplayExternalUrl(rawUrl?: string | null): string | null {
  const safe = getExternalChartUrl(rawUrl);
  if (!safe) return null;
  // Reconstruct interactive TradingView /x/{ID}/ URL if stored as snapshot PNG
  const s3Match = safe.match(/^https?:\/\/s3\.tradingview\.com\/snapshots\/[a-z0-9]\/([a-zA-Z0-9]+)\.png/i);
  if (s3Match && s3Match[1]) {
    return `https://www.tradingview.com/x/${s3Match[1]}/`;
  }
  return safe;
}

function ChartPanel({ label, sublabel, rawUrl, onZoom }: ChartPanelProps) {
  const imgSrc = rawUrl ? formatImageUrl(rawUrl) : '';
  const externalUrl = resolveDisplayExternalUrl(rawUrl);
  const source = getChartSource(rawUrl);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [imgSrc]);

  return (
    <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 overflow-hidden flex flex-col">
      {/* Panel Header */}
      <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/80 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100">
            {label}
          </span>
          <span className="text-[10px] font-mono text-slate-500 dark:text-zinc-400 truncate">
            · {sublabel}
          </span>
        </div>

        {externalUrl && (
          <a
            href={externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 shrink-0 transition-colors"
            title={`Buka ${source.name || 'Link'} di tab baru`}
          >
            <span>Buka Link</span>
            <ExternalLink size={11} />
          </a>
        )}
      </div>

      {/* Preview Body */}
      <div className="relative bg-slate-100 dark:bg-zinc-950 flex items-center justify-center overflow-hidden group">
        {!imgSrc ? (
          <div className="aspect-video w-full flex flex-col items-center justify-center text-center p-4 text-slate-400 dark:text-zinc-600">
            <Camera size={22} className="mb-1.5 opacity-60" />
            <span className="text-[11px] font-mono font-medium">
              Tidak ada chart {label.toLowerCase()}
            </span>
          </div>
        ) : imgError ? (
          <div className="aspect-video w-full flex flex-col items-center justify-center text-center p-5 gap-2.5">
            <div className="w-10 h-10 rounded-full bg-slate-200/80 dark:bg-zinc-800 flex items-center justify-center text-slate-500 dark:text-zinc-400">
              <ImageOff size={18} />
            </div>
            <div className="space-y-0.5">
              <p className="text-xs font-mono font-semibold text-slate-700 dark:text-zinc-300">
                Preview gambar gagal dimuat
              </p>
              <p className="text-[10px] font-mono text-slate-500 dark:text-zinc-500 max-w-[240px] truncate">
                {rawUrl}
              </p>
            </div>
            {externalUrl && (
              <a
                href={externalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#ef4444] hover:bg-[#dc2626] text-white text-[11px] font-mono font-bold transition-colors shadow-xs"
              >
                <span>
                  {source.type === 'traderscasa'
                    ? 'Buka Chart di Traders Casa'
                    : 'Buka Chart di TradingView'}
                </span>
                <ExternalLink size={12} />
              </a>
            )}
          </div>
        ) : (
          <>
            <img
              src={imgSrc}
              alt={`${label} Chart`}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              onClick={() => onZoom(imgSrc, `${label} — ${sublabel}`)}
              className="w-full h-auto max-h-[60vh] object-contain cursor-zoom-in transition-transform duration-200 group-hover:scale-[1.01] block"
            />
            <button
              type="button"
              onClick={() => onZoom(imgSrc, `${label} — ${sublabel}`)}
              className="absolute bottom-2.5 right-2.5 p-1.5 rounded-lg bg-slate-900/75 hover:bg-slate-900 text-white opacity-85 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer shadow-md"
              title="Perbesar gambar"
            >
              <Maximize2 size={13} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export default function TradeDetailModal({ trade, user, onClose, onEdit }: TradeDetailModalProps) {
  const [zoomedImage, setZoomedImage] = useState<{ src: string; title: string } | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (zoomedImage) setZoomedImage(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomedImage, onClose]);

  const tolerance =
    user?.be_tolerance !== undefined && user?.be_tolerance !== null
      ? Number(user.be_tolerance)
      : 1.0;
  const classification = classifyTradeOutcome(trade, tolerance);
  const outcomeStyle = getOutcomeBadgeClasses(classification.outcome);
  const isBuy = (trade.direction || '').toLowerCase() === 'buy';
  const sessInfo = detectTradingSession(trade.trade_time || trade.created_at);
  const sessName = trade.session || sessInfo.name;

  const reasonText = (trade.reason || trade.notes || '').trim();
  const secondaryNotes =
    trade.reason && trade.notes && trade.reason.trim() !== trade.notes.trim()
      ? trade.notes.trim()
      : '';

  const beforeSource = trade.tv_before || trade.image_before || trade.image || trade.image_url || null;
  const afterSource = trade.tv_after || trade.image_after || null;

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/65 dark:bg-black/80 backdrop-blur-xs animate-in fade-in duration-150"
        onClick={onClose}
      >
        <div
          className="bg-white dark:bg-[#121212] border border-[#e2e8f0] dark:border-[#262626] rounded-xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl text-slate-900 dark:text-slate-50"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-5 py-4 border-b border-[#e2e8f0] dark:border-[#262626] bg-[#f8fafc] dark:bg-[#0a0a0a] flex items-center justify-between gap-3 shrink-0">
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <span className="font-mono font-extrabold text-sm sm:text-base tracking-tight text-slate-900 dark:text-white">
                {trade.pair || 'XAUUSD'}
              </span>

              <span
                className={cn(
                  'text-[10px] font-mono font-black uppercase px-2 py-0.5 rounded tracking-wider border',
                  isBuy
                    ? 'bg-slate-100 text-slate-900 border-slate-300 dark:bg-zinc-800 dark:text-white dark:border-zinc-700'
                    : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-red-950/50 dark:text-red-400 dark:border-red-500/40'
                )}
              >
                {trade.direction}
              </span>

              <span className="text-xs font-mono font-semibold text-slate-600 dark:text-zinc-300 tabular-nums">
                {trade.position_size ? Number(trade.position_size).toFixed(2) : '0.01'} Lot
              </span>

              <span
                className={cn(
                  'text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded border tracking-wider',
                  outcomeStyle.badge
                )}
              >
                {classification.label}
              </span>

              <span className="inline-flex items-center gap-1 text-[11px] font-mono font-medium text-slate-600 dark:text-zinc-300 bg-slate-100 dark:bg-zinc-800/90 border border-slate-200 dark:border-zinc-700 px-2 py-0.5 rounded">
                <Clock size={11} className="text-red-600 dark:text-red-400 shrink-0" />
                <span>{formatTradeDateTimeWib(trade)}</span>
              </span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div
                className={cn(
                  'font-mono font-extrabold text-sm sm:text-base tabular-nums',
                  classification.netPL < 0
                    ? 'text-red-600 dark:text-red-500'
                    : classification.netPL > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-600 dark:text-zinc-300'
                )}
              >
                {trade.realized_pl !== null && trade.realized_pl !== undefined
                  ? `${classification.netPL > 0 ? '+' : ''}${formatCurrency(classification.netPL, user?.currency)}`
                  : '-'}
              </div>

              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                aria-label="Tutup detail trade"
              >
                <X size={17} />
              </button>
            </div>
          </div>

          {/* Scrollable Content */}
          <div className="p-5 overflow-y-auto space-y-5">
            {/* Meta Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-500 dark:text-zinc-400 pb-3 border-b border-slate-100 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <Clock size={13} className="text-red-600 dark:text-red-500" />
                <span>{formatWibDate(trade.created_at, 'short')}</span>
                <span>·</span>
                <span className="font-semibold text-slate-800 dark:text-zinc-200">
                  {formatWibTime(trade.created_at, trade.trade_time)} WIB
                  {trade.close_time ? ` → ${trade.close_time}` : ''}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-zinc-800 text-[10px] font-semibold text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700">
                  {sessName}
                </span>
              </div>

              {trade.pips !== null && trade.pips !== undefined && Number(trade.pips) !== 0 && (
                <div className="tabular-nums">
                  Pips:{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {Number(trade.pips) > 0 ? '+' : ''}
                    {Number(trade.pips).toFixed(1)}p
                  </strong>
                </div>
              )}
            </div>

            {/* Alasan Entry Box */}
            <div className="p-4 rounded-xl bg-[#f8fafc] dark:bg-[#0a0a0a] border border-[#e2e8f0] dark:border-[#262626] space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                <FileText size={13} className="text-[#ef4444]" />
                <span>ALASAN ENTRY</span>
              </div>
              <p className="text-sm text-slate-900 dark:text-slate-100 leading-relaxed whitespace-pre-wrap">
                {reasonText || 'Tidak ada catatan alasan entry.'}
              </p>
              {secondaryNotes && (
                <p className="text-xs text-slate-500 dark:text-zinc-400 pt-1.5 border-t border-slate-200/80 dark:border-zinc-800 whitespace-pre-wrap">
                  {secondaryNotes}
                </p>
              )}
            </div>

            {/* Before & After Chart Gallery */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                  Galeri Chart Before &amp; After
                </h3>
                <span className="text-[11px] font-mono text-slate-400 dark:text-zinc-500">
                  Klik gambar untuk memperbesar
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <ChartPanel
                  label="Before"
                  sublabel="Entry Setup"
                  rawUrl={beforeSource}
                  onZoom={(src, title) => setZoomedImage({ src, title })}
                />
                <ChartPanel
                  label="After"
                  sublabel="Outcome / Reaction"
                  rawUrl={afterSource}
                  onZoom={(src, title) => setZoomedImage({ src, title })}
                />
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-5 py-3.5 border-t border-[#e2e8f0] dark:border-[#262626] bg-[#f8fafc] dark:bg-[#0a0a0a] flex items-center justify-end gap-2 shrink-0">
            {onEdit && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(trade);
                }}
                className="px-3.5 py-2 rounded-lg border border-[#e2e8f0] dark:border-[#262626] bg-white dark:bg-[#121212] hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-700 dark:text-zinc-200 text-xs font-mono font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Edit3 size={13} />
                <span>Edit Trade</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-[#ef4444] hover:bg-[#dc2626] text-white text-xs font-mono font-bold cursor-pointer transition-colors"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>

      {/* Fullscreen Image Lightbox */}
      {zoomedImage && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-150"
          onClick={() => setZoomedImage(null)}
        >
          <div
            className="relative max-w-5xl max-h-[92vh] bg-white dark:bg-zinc-900 p-2.5 rounded-2xl border border-slate-200 dark:border-zinc-800 shadow-2xl flex flex-col gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-2 pt-1">
              <span className="text-xs font-mono font-bold text-slate-700 dark:text-zinc-200">
                {zoomedImage.title}
              </span>
              <button
                type="button"
                onClick={() => setZoomedImage(null)}
                className="w-7 h-7 rounded-full bg-red-600 hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-600 text-white flex items-center justify-center cursor-pointer shadow-sm transition-colors"
              >
                <X size={15} />
              </button>
            </div>
            <img
              src={zoomedImage.src}
              alt={zoomedImage.title}
              referrerPolicy="no-referrer"
              className="max-h-[82vh] w-auto rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </>
  );
}
