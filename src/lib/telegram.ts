import { Telegraf, Markup } from 'telegraf';
import { message } from 'telegraf/filters';
import bcrypt from 'bcryptjs';
import cron from 'node-cron';
import {
  getXauusdEconomicNews,
  fetchLiveMonitoredUsdNews,
  EconomicNewsItem,
  evaluateNewsEventImpact,
  calculateGroupOverallBias,
  groupNewsByReleaseTime,
  formatWibDateTimeParts,
  GroupedNewsBatch
} from './newsService.js';

export function escapeHtml(text: any): string {
  if (text === null || text === undefined) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const sendOrEdit = async (ctx: any, msg: string, useBackButton: boolean = false, customButtons?: any[]) => {
  try {
    if (ctx.callbackQuery) {
      ctx.answerCbQuery().catch(() => {});
    }

    const extra: any = { parse_mode: 'HTML' };
    const rows: any[] = [];
    if (customButtons && customButtons.length > 0) {
      rows.push(...customButtons);
    }
    if (useBackButton) {
      rows.push([{ text: '🔙 Kembali ke Menu Utama', callback_data: 'cmd_menu' }]);
    }
    if (rows.length > 0) {
      extra.reply_markup = { inline_keyboard: rows };
    }

    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, extra).catch((err: any) => {
        const errMsg = err?.description || err?.message || '';
        // If content is not modified or query is obsolete, avoid duplicate messages
        if (errMsg.includes('message is not modified') || errMsg.includes('query is too old')) {
          return;
        }
        return ctx.reply(msg, extra).catch(() => {});
      });
    } else {
      await ctx.reply(msg, extra);
    }
  } catch (err: any) {
    const errMsg = err?.description || err?.message || '';
    if (!errMsg.includes('message is not modified')) {
      console.error("sendOrEdit error:", err);
    }
  }
};

// Calculate pips for trade accurately (Gold XAUUSD: $1.00 move = 100 pips / 0.01 = 1 pip)
export function calculatePips(
  pair: string,
  entry: number,
  exitPrice: number,
  pl: number,
  lot: number,
  isWin: boolean,
  isNano: boolean = false
): number {
  const p = (pair || 'XAUUSD').toUpperCase();
  const safeLot = lot > 0 ? lot : 0.01;

  // 1. If Realized P&L is explicitly provided (!== 0), calculate directly from actual Realized P&L:
  // Standard Pip Value per 1.00 Lot:
  // - NANO Account: 1 pip = 1¢ ($0.01) per lot.
  //   Formula: Pips = P/L (in cents) / (Lot * 1¢)
  //   Example: 61.31¢ profit on 0.61 lot => 61.31 / (0.61 * 1) = 100.5 Pips!
  // - CENT (USC) Account: 1 pip = 10¢ ($0.10) per lot.
  //   Formula: Pips = P/L (in cents) / (Lot * 10¢)
  // - STANDARD (USD) Account: 1 pip = $10.00 per lot for Gold & major forex.
  //   Formula: Pips = P/L (in dollars) / (Lot * $10)
  if (pl !== 0 && safeLot > 0) {
    let pipValuePerLot = isNano ? 1 : 10;
    if (p.includes('BTC') || p.includes('ETH')) {
      pipValuePerLot = isNano ? 0.1 : 1;
    } else if (p.includes('JPY')) {
      pipValuePerLot = isNano ? 0.85 : 8.5;
    }

    const pipWorth = safeLot * pipValuePerLot;
    if (pipWorth > 0) {
      const calculatedPips = Math.round((Math.abs(pl) / pipWorth) * 10) / 10;
      if (calculatedPips > 0 && calculatedPips < 50000) {
        return pl >= 0 ? calculatedPips : -calculatedPips;
      }
    }
  }

  // 2. Direct price difference (if entry & exit price are given)
  // For XAUUSD (Gold): In MT4/MT5 brokers (Exness/XM/OctaFX), $1.00 price move = 100 pips (0.01 price move = 1 pip)
  if (entry > 0 && exitPrice > 0 && Math.abs(exitPrice - entry) > 0) {
    let multiplier = 100; // XAUUSD: 1.00 move = 100 pips, 0.01 = 1 pip
    if (p.includes('JPY')) multiplier = 100;
    else if (p.includes('EUR') || p.includes('GBP') || p.includes('AUD') || p.includes('NZD') || p.includes('CAD') || p.includes('CHF') || (p.includes('USD') && !p.includes('XAU') && !p.includes('BTC') && !p.includes('ETH'))) {
      multiplier = 10000;
    } else if (p.includes('BTC') || p.includes('ETH')) multiplier = 1;

    const diff = Math.round(Math.abs(exitPrice - entry) * multiplier * 10) / 10;
    if (diff > 0 && diff < 50000) return isWin ? diff : -diff;
  }

  return Math.round(pl);
}

// Forex & Economic News types and caching
export interface ForexNewsItem {
  title: string;
  country: string;
  date: string;
  impact: string; // 'High' | 'Medium' | 'Low' | 'Holiday'
  forecast?: string;
  previous?: string;
}

let cachedNews: { data: ForexNewsItem[]; fetchedAt: number } | null = null;

export async function fetchForexNews(force = false): Promise<ForexNewsItem[]> {
  const now = Date.now();
  if (!force && cachedNews && (now - cachedNews.fetchedAt < 10 * 60 * 1000)) {
    return cachedNews.data;
  }
  try {
    const res = await fetch('https://nfs.faireconomy.media/ff_calendar_thisweek.json', {
      headers: { 'User-Agent': 'Mozilla/5.0 (TelegramTradingJournalBot)' }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json() as ForexNewsItem[];
    if (Array.isArray(data) && data.length > 0) {
      cachedNews = { data, fetchedAt: now };
      return data;
    }
  } catch (err) {
    console.warn('Could not fetch live ForexFactory news, using cache or fallback:', err);
  }
  return cachedNews?.data || [];
}

const getCurrencyFlag = (country: string) => {
  switch ((country || '').toUpperCase()) {
    case 'USD': return '🇺🇸';
    case 'EUR': return '🇪🇺';
    case 'GBP': return '🇬🇧';
    case 'JPY': return '🇯🇵';
    case 'AUD': return '🇦🇺';
    case 'CAD': return '🇨🇦';
    case 'CHF': return '🇨🇭';
    case 'NZD': return '🇳🇿';
    case 'CNY': return '🇨🇳';
    default: return '🌐';
  }
};

const getNewsImpactBadge = (impact: string) => {
  switch ((impact || '').toLowerCase()) {
    case 'high': return '🔴 <b>[HIGH]</b>';
    case 'medium': return '🟠 <b>[MED]</b>';
    case 'low': return '🟡 <b>[LOW]</b>';
    default: return '⚪ <b>[HOLIDAY]</b>';
  }
};

// Parse caption or string format trade
export function parseTradeData(content: string) {
  try {
    let parsedPips: number | null = null;
    const pMatch = content.match(/pips?[:\s=]+([+-]?\d+(?:\.\d+)?)/i);
    if (pMatch) {
      parsedPips = parseFloat(pMatch[1]);
    }

    const isJson = content.trim().startsWith('{');
    if (isJson) {
      const json = JSON.parse(content);
      if (json.pips !== undefined && !isNaN(parseFloat(json.pips))) {
        parsedPips = parseFloat(json.pips);
      }
      return {
        dateStr: json.date ? `${json.date}T${json.time || '00:00'}:00` : '',
        pair: json.pair || 'XAUUSD',
        direction: json.direction || 'Buy',
        setup_name: json.setup_name || json.setup || 'Telegram Quick Log',
        entry: parseFloat(json.entry_price || json.entry) || 0,
        sl: parseFloat(json.sl) || 0,
        tp: parseFloat(json.tp) || 0,
        size: parseFloat(json.position_size || json.size) || 0.01,
        result: json.result || 'WIN',
        pl: parseFloat(json.pl || json.realized_pl) || 0,
        pips: parsedPips,
        emotionScore: 2,
        notes: json.notes || json.reason || ''
      };
    } else {
      const parts = content.split(',').map(s => s.trim());
      if (parts.length >= 11) {
        const date = parts[0] || '';
        const time = parts[1] || '';
        let combinedDate = '';
        if (date && time) {
          const cleanDate = date.replace(/\//g, '-').replace(/\./g, '-');
          combinedDate = `${cleanDate}T${time}:00`;
        }

        const rawNotes = parts.length > 12 ? parts.slice(12).join(', ').trim() : '';

        return {
          dateStr: combinedDate,
          pair: parts[2]?.toUpperCase() || 'XAUUSD',
          direction: parts[3]?.toUpperCase().includes('SELL') ? 'Sell' : 'Buy',
          setup_name: parts[4] || 'CSV Import',
          entry: parseFloat(parts[5]) || 0,
          sl: parseFloat(parts[6]) || 0,
          tp: parseFloat(parts[7]) || 0,
          size: parseFloat(parts[8]) || 0.01,
          result: parts[9] || 'WIN',
          pl: parseFloat(parts[10]) || 0,
          pips: parsedPips,
          emotionScore: 2,
          notes: rawNotes || ''
        };
      }
    }
  } catch (e) {
    console.error("Failed to parse trade data:", e);
  }
  return null;
}

export let botStatus = {
  configured: false,
  authenticated: false,
  username: null as string | null,
  error: null as string | null
};

// Session & WIB Time Helper for Automatic Market Session Detection
export function getWibTimeAndSession(customTime?: string) {
  let hour: number;
  let minStr: string;
  let timeStr: string;

  if (customTime && customTime.includes(':')) {
    const parts = customTime.split(':');
    hour = parseInt(parts[0], 10);
    minStr = (parts[1] || '00').padStart(2, '0');
    timeStr = `${String(hour).padStart(2, '0')}:${minStr}`;
  } else {
    // Current time in WIB (Asia/Jakarta, UTC+7)
    const nowWib = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }));
    hour = nowWib.getHours();
    minStr = String(nowWib.getMinutes()).padStart(2, '0');
    timeStr = `${String(hour).padStart(2, '0')}:${minStr}`;
  }

  // Indonesian / standard market session hours (WIB, UTC+7)
  // Asian (Tokyo/Sydney): 06:00 - 14:00 WIB
  // London (European): 14:00 - 19:00 WIB
  // Overlap London - New York (Peak Volatility for XAUUSD): 19:00 - 23:00 WIB
  // New York (US): 23:00 - 06:00 WIB
  let sessionName = 'New York';
  let sessionDisplay = '🗽 Sesi New York (US)';
  let sessionBadge = '🗽 New York';
  let timeRange = '23:00 - 06:00 WIB';

  if (hour >= 6 && hour < 14) {
    sessionName = 'Asian';
    sessionDisplay = '🌏 Sesi Asia (Tokyo/Sydney)';
    sessionBadge = '🌏 Asia';
    timeRange = '06:00 - 14:00 WIB';
  } else if (hour >= 14 && hour < 19) {
    sessionName = 'London';
    sessionDisplay = '🏛️ Sesi London (Eropa)';
    sessionBadge = '🏛️ London';
    timeRange = '14:00 - 19:00 WIB';
  } else if (hour >= 19 && hour < 23) {
    sessionName = 'Overlap';
    sessionDisplay = '⚡ Overlap London-NY (High Volatility XAUUSD)';
    sessionBadge = '⚡ Overlap (LDN-NY)';
    timeRange = '19:00 - 23:00 WIB';
  }

  return { timeStr, sessionName, sessionDisplay, sessionBadge, timeRange };
}

// Helper to normalize TradingView and Traders Casa share links to direct snapshot images
export function normalizeTradingViewUrl(url: string): string {
  if (!url) return '';
  const trimmed = url.trim();

  // TradingView snapshot link (/x/...)
  if (trimmed.includes('tradingview.com/x/')) {
    const parts = trimmed.split('/x/');
    if (parts[1]) {
      const id = parts[1].split(/[/?#]/)[0]?.replace(/[^a-zA-Z0-9]/g, '');
      if (id && id.length > 0) {
        const firstChar = id.charAt(0).toLowerCase();
        return `https://s3.tradingview.com/snapshots/${firstChar}/${id}.png`;
      }
    }
  }

  // Traders Casa snapshot link
  if (trimmed.includes('traderscasa.com')) {
    if (trimmed.includes('/x/')) {
      const parts = trimmed.split('/x/');
      if (parts[1]) {
        const id = parts[1].split(/[/?#]/)[0]?.replace(/[^a-zA-Z0-9]/g, '');
        if (id && id.length > 0) {
          const firstChar = id.charAt(0).toLowerCase();
          return `https://s3.tradingview.com/snapshots/${firstChar}/${id}.png`;
        }
      }
    }
    return trimmed;
  }

  return trimmed;
}

// Interactive Journaling Session per Telegram ID (Step-by-Step 1 per 1)
interface JournalSession {
  step: 'direction' | 'lot' | 'entry' | 'sl' | 'tp' | 'open_time' | 'notes' | 'position_status' | 'image_before_running' | 'result' | 'pnl' | 'close_time' | 'close_notes' | 'image_before' | 'image_after';
  pair: string;
  direction?: 'BUY' | 'SELL';
  lot?: number;
  entry?: number;
  sl?: number;
  tp?: number;
  result?: 'WIN' | 'LOSS' | 'BE' | 'BE+' | 'BE-' | 'Pending' | string;
  pnl?: number;
  setup: string;
  trade_time?: string;  // Jam Buka (Open Time)
  close_time?: string;  // Jam Tutup (Close Time)
  session?: string;
  image_before?: string;
  image_after?: string;
  tv_before?: string;   // Raw link TradingView / Traders Casa Before
  tv_after?: string;    // Raw link TradingView / Traders Casa After
  image?: string;
  notes?: string;       // Alasan Buka / Entry Reason
  close_notes?: string; // Alasan Tutup / Exit Reason
  timestamp: number;
}
const journalSessions = new Map<string, JournalSession>();

// Interactive Trade Close Session (/closed step-by-step 1 per 1)
interface CloseSession {
  step: 'result' | 'pnl' | 'close_time' | 'close_notes' | 'image_after';
  tradeId: number;
  pair: string;
  direction: 'BUY' | 'SELL';
  lot: number;
  entry: number;
  sl: number;
  tp: number;
  result?: 'WIN' | 'LOSS' | 'BE' | 'BE+' | 'BE-' | string;
  pnl?: number;
  open_time?: string;
  close_time?: string;  // Jam Tutup
  close_notes?: string; // Alasan Tutup
  image_after?: string;
  tv_after?: string;    // Raw link TradingView / Traders Casa After
  notes?: string;
  timestamp: number;
}
const closeSessions = new Map<string, CloseSession>();
const pendingPhotos = new Map<string, { image: string; timestamp: number }>();
const recentBulkBatches = new Map<string, { tradeIds: number[]; userId: number; timestamp: number }>();

// Visual progress bar generator for goal tracking in Telegram messages
export function renderProgressBar(pct: number, length: number = 10): string {
  const clamped = Math.max(0, Math.min(100, pct));
  const filled = Math.round((clamped / 100) * length);
  const empty = length - filled;
  return '▰'.repeat(filled) + '▱'.repeat(empty);
}

// Bulk trade line parser
export interface ParsedTradeLine {
  pair: string;
  direction: 'BUY' | 'SELL';
  lot: number;
  entry: number;
  sl: number;
  tp: number;
  pnl: number;
  result: 'WIN' | 'LOSS' | 'BE' | 'BE+' | 'BE-' | 'Pending';
  notes: string;
  reason?: string;
  tv_before?: string;
  tv_after?: string;
  created_at?: string;
  trade_time?: string;
  session?: string;
  wib_display?: string;
}

function parseTradeStatusToken(raw?: string): 'WIN' | 'LOSS' | 'BE' | 'BE+' | 'BE-' | 'Pending' | null {
  if (!raw) return null;
  const upper = raw.trim().toUpperCase();
  if (upper === 'WIN' || upper === 'PROFIT' || upper === 'W') return 'WIN';
  if (upper === 'LOSS' || upper === 'LOSE' || upper === 'RUGI' || upper === 'MC' || upper === 'L') return 'LOSS';
  if (upper === 'BE+' || upper === 'BEPLUS' || upper === 'BE_PLUS' || upper === '+BE') return 'BE+';
  if (upper === 'BE-' || upper === 'BEMINUS' || upper === 'BE_MINUS' || upper === '-BE') return 'BE-';
  if (upper === 'BE' || upper === 'BREAKEVEN' || upper === 'EVEN' || upper === 'IMPAS') return 'BE';
  if (upper === 'RUNNING' || upper === 'OPEN' || upper === 'PENDING') return 'Pending';
  return null;
}

function parseTradeDirectionToken(raw?: string): 'BUY' | 'SELL' | null {
  if (!raw) return null;
  const upper = raw.trim().toUpperCase();
  if (upper === 'BUY' || upper === 'LONG' || upper === 'B') return 'BUY';
  if (upper === 'SELL' || upper === 'SHORT' || upper === 'S') return 'SELL';
  return null;
}

function normalizePairToken(raw?: string): string {
  const upper = (raw || '').trim().toUpperCase();
  if (!upper) return 'XAUUSD';
  if (upper === 'GOLD') return 'XAUUSD';
  if (upper === 'BTC') return 'BTCUSD';
  return upper;
}

function cleanOptionalPipeText(raw?: string): string | undefined {
  if (!raw) return undefined;
  const v = raw.trim();
  if (!v || v === '-' || v.toLowerCase() === 'none' || v.toLowerCase() === 'null') return undefined;
  return v;
}

function cleanOptionalPipeUrl(raw?: string): string | undefined {
  const v = cleanOptionalPipeText(raw);
  if (!v) return undefined;
  if (/^https?:\/\/\S+/i.test(v)) return v;
  return undefined;
}

const BULK_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function getTodayWibYmd(): { year: number; month: number; day: number } {
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
    const parts = fmt.formatToParts(new Date());
    const map: Record<string, string> = {};
    for (const p of parts) map[p.type] = p.value;
    return {
      year: parseInt(map.year, 10),
      month: parseInt(map.month, 10),
      day: parseInt(map.day, 10)
    };
  } catch {
    const now = new Date(Date.now() + 7 * 60 * 60 * 1000);
    return {
      year: now.getUTCFullYear(),
      month: now.getUTCMonth() + 1,
      day: now.getUTCDate()
    };
  }
}

export function parseBulkTimestampToken(raw?: string): {
  created_at: string;
  trade_time: string;
  session: string;
  wib_display: string;
} | null {
  const clean = cleanOptionalPipeText(raw);
  if (!clean) return null;

  const stripped = clean.replace(/\s*(WIB|WITA|WIT)\s*$/i, '').trim();
  const pad = (n: number) => String(n).padStart(2, '0');

  // Format 0: Full ISO-8601 with explicit timezone offset or Z (e.g. 2026-11-25T23:48:00+07:00 or ...Z)
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/i.test(stripped)) {
    const isoInstant = new Date(stripped);
    if (!isNaN(isoInstant.getTime())) {
      try {
        const fmt = new Intl.DateTimeFormat('en-US', {
          timeZone: 'Asia/Jakarta',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23'
        });
        const parts = fmt.formatToParts(isoInstant);
        const map: Record<string, string> = {};
        for (const p of parts) map[p.type] = p.value;
        const y = parseInt(map.year, 10);
        const m = parseInt(map.month, 10);
        const d = parseInt(map.day, 10);
        const h = parseInt(map.hour, 10) % 24;
        const min = parseInt(map.minute, 10);
        const trade_time = `${pad(h)}:${pad(min)}`;
        const { sessionName } = getWibTimeAndSession(trade_time);
        return {
          created_at: isoInstant.toISOString(),
          trade_time,
          session: sessionName,
          wib_display: `${pad(d)} ${BULK_MONTH_NAMES[m - 1]} ${y} • ${trade_time} WIB`
        };
      } catch {}
    }
  }

  let year: number;
  let month: number;
  let day: number;
  let hour: number;
  let minute: number;
  let second = 0;

  // Format 1: YYYY-MM-DD HH:mm[:ss] or YYYY/MM/DD HH.mm or YYYY-MM-DD, HH:mm or YYYY-MM-DDTHH:mm[:ss]
  const ymdMatch = stripped.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T]+|,\s*)(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?$/);
  // Format 2: DD-MM-YYYY HH:mm[:ss] or DD/MM/YYYY HH:mm[:ss]
  const dmyMatch = !ymdMatch ? stripped.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[ T]+|,\s*)(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?$/) : null;
  // Format 3: HH:mm[:ss] or HH.mm only (combine with today's WIB date)
  const hmMatch = !ymdMatch && !dmyMatch ? stripped.match(/^(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?$/) : null;

  if (ymdMatch) {
    year = parseInt(ymdMatch[1], 10);
    month = parseInt(ymdMatch[2], 10);
    day = parseInt(ymdMatch[3], 10);
    hour = parseInt(ymdMatch[4], 10);
    minute = parseInt(ymdMatch[5], 10);
    second = ymdMatch[6] ? parseInt(ymdMatch[6], 10) : 0;
  } else if (dmyMatch) {
    day = parseInt(dmyMatch[1], 10);
    month = parseInt(dmyMatch[2], 10);
    year = parseInt(dmyMatch[3], 10);
    hour = parseInt(dmyMatch[4], 10);
    minute = parseInt(dmyMatch[5], 10);
    second = dmyMatch[6] ? parseInt(dmyMatch[6], 10) : 0;
  } else if (hmMatch) {
    const todayWib = getTodayWibYmd();
    year = todayWib.year;
    month = todayWib.month;
    day = todayWib.day;
    hour = parseInt(hmMatch[1], 10);
    minute = parseInt(hmMatch[2], 10);
    second = hmMatch[3] ? parseInt(hmMatch[3], 10) : 0;
  } else {
    return null;
  }

  if (
    year < 2000 || year > 2100 ||
    month < 1 || month > 12 ||
    day < 1 || day > 31 ||
    hour < 0 || hour > 23 ||
    minute < 0 || minute > 59 ||
    second < 0 || second > 59
  ) {
    return null;
  }

  // Validate calendar day (e.g. reject Feb 30)
  const checkCal = new Date(Date.UTC(year, month - 1, day));
  if (
    checkCal.getUTCFullYear() !== year ||
    checkCal.getUTCMonth() !== month - 1 ||
    checkCal.getUTCDate() !== day
  ) {
    return null;
  }

  // Explicitly convert WIB (+07:00) to UTC ISO string
  const wibIso = `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:${pad(second)}+07:00`;
  const instant = new Date(wibIso);
  if (isNaN(instant.getTime())) return null;

  const created_at = instant.toISOString();
  const trade_time = `${pad(hour)}:${pad(minute)}`;
  const { sessionName } = getWibTimeAndSession(trade_time);
  const wib_display = `${pad(day)} ${BULK_MONTH_NAMES[month - 1]} ${year} • ${trade_time} WIB`;

  return {
    created_at,
    trade_time,
    session: sessionName,
    wib_display
  };
}

export function parseBulkTradeLine(line: string): ParsedTradeLine | null {
  const cleanLine = line.trim();
  if (!cleanLine || cleanLine.startsWith('#') || cleanLine.startsWith('//')) return null;

  // 1. Pipe-delimited 8/9-column format:
  // PAIR | TYPE | LOT | PNL | STATUS | REASON | TV_BEFORE | TV_AFTER | TIMESTAMP
  if (cleanLine.includes('|')) {
    const cols = cleanLine.split('|').map(s => s.trim());
    if (cols.length > 1 && cleanLine.startsWith('|') && cols[0] === '') {
      cols.shift();
    }
    if (cols.length > 1 && cleanLine.endsWith('|') && cols[cols.length - 1] === '') {
      cols.pop();
    }

    let offset = 0;
    let pair = 'XAUUSD';

    // Allow shortcut when pair is omitted and col[0] is BUY/SELL
    const firstAsDir = parseTradeDirectionToken(cols[0]);
    let direction: 'BUY' | 'SELL' | null = null;

    if (firstAsDir) {
      direction = firstAsDir;
      offset = -1;
    } else {
      pair = normalizePairToken(cols[0]);
      direction = parseTradeDirectionToken(cols[1]);
    }

    if (!direction) return null;

    const lotCol = cols[2 + offset] || '';
    const pnlCol = cols[3 + offset] || '';
    const statusCol = cols[4 + offset] || '';
    const col5 = cols[5 + offset];
    const col6 = cols[6 + offset];
    const col7 = cols[7 + offset];
    const col8 = cols[8 + offset];

    const lotNum = parseFloat(lotCol.replace(/lots?/i, '').replace(',', '.').trim());
    const lot = Number.isFinite(lotNum) && lotNum > 0 ? lotNum : 0.01;

    const cleanPnlStr = pnlCol.replace(/[$¢\s]/g, '').replace(/^rp/i, '');
    const parsedPnl = parseFloat(cleanPnlStr);
    const parsedStatus = parseTradeStatusToken(statusCol);

    if (!Number.isFinite(parsedPnl) && !parsedStatus) return null;

    let pnl = Number.isFinite(parsedPnl) ? parsedPnl : 0;
    let result: 'WIN' | 'LOSS' | 'BE' | 'BE+' | 'BE-' | 'Pending' = parsedStatus || (pnl >= 0 ? 'WIN' : 'LOSS');

    if (result === 'Pending') pnl = 0;
    if (result === 'LOSS' && pnl > 0) pnl = -pnl;
    if (result === 'WIN' && pnl < 0) pnl = Math.abs(pnl);
    if (result === 'BE+' && pnl < 0) pnl = Math.abs(pnl);
    if (result === 'BE-' && pnl > 0) pnl = -pnl;

    let reason: string | undefined;
    let tv_before: string | undefined;
    let tv_after: string | undefined;
    let parsedTs = parseBulkTimestampToken(col8);

    // If extra pipe columns exist beyond index 8+offset and col8 didn't hold a timestamp, check trailing column
    if (!parsedTs && cols.length > 9 + offset) {
      for (let idx = cols.length - 1; idx > 8 + offset; idx--) {
        const candidateTs = parseBulkTimestampToken(cols[idx]);
        if (candidateTs) {
          parsedTs = candidateTs;
          break;
        }
      }
    }

    // Backward-compatible mapping for shorter pipe lines + optional trailing timestamp
    if (col8 !== undefined) {
      reason = cleanOptionalPipeText(col5);
      tv_before = cleanOptionalPipeUrl(col6);
      tv_after = cleanOptionalPipeUrl(col7);
    } else if (col7 !== undefined) {
      const col7Url = cleanOptionalPipeUrl(col7);
      const col7Ts = !col7Url ? parseBulkTimestampToken(col7) : null;
      reason = cleanOptionalPipeText(col5);
      tv_before = cleanOptionalPipeUrl(col6);
      if (col7Ts) {
        parsedTs = col7Ts;
      } else {
        tv_after = col7Url;
      }
    } else if (col6 !== undefined) {
      const col5Url = cleanOptionalPipeUrl(col5);
      const col6Url = cleanOptionalPipeUrl(col6);
      const col6Ts = !col6Url ? parseBulkTimestampToken(col6) : null;
      if (col5Url && (col6Url || col6Ts || !cleanOptionalPipeText(col6))) {
        tv_before = col5Url;
        if (col6Ts) parsedTs = col6Ts;
        else tv_after = col6Url;
      } else {
        reason = cleanOptionalPipeText(col5);
        if (col6Ts) parsedTs = col6Ts;
        else tv_before = col6Url;
      }
    } else if (col5 !== undefined) {
      const col5Url = cleanOptionalPipeUrl(col5);
      const col5Ts = !col5Url ? parseBulkTimestampToken(col5) : null;
      if (col5Url) {
        tv_before = col5Url;
      } else if (col5Ts) {
        parsedTs = col5Ts;
      } else {
        reason = cleanOptionalPipeText(col5);
      }
    }

    const notes = reason || 'Bulk Quick Trade';

    return {
      pair,
      direction,
      lot,
      entry: 0,
      sl: 0,
      tp: 0,
      pnl,
      result,
      notes,
      reason,
      tv_before,
      tv_after,
      ...(parsedTs ? parsedTs : {})
    };
  }

  // 2. Normalize delimiters: comma, semicolon, or whitespace
  const isCsv = cleanLine.includes(',');
  const tokens = isCsv 
    ? cleanLine.split(',').map(s => s.trim()).filter(Boolean)
    : cleanLine.split(/\s+/).map(s => s.trim()).filter(Boolean);

  if (tokens.length === 0) return null;

  let pair = 'XAUUSD';
  let direction: 'BUY' | 'SELL' = 'BUY';
  let lot = 0.01;
  let entry = 0;
  let sl = 0;
  let tp = 0;
  let pnl = 0;
  let result: 'WIN' | 'LOSS' | 'BE' | 'BE+' | 'BE-' | 'Pending' = 'WIN';
  let explicitResult = false;
  let explicitLot = false;
  const notesArr: string[] = [];

  for (let i = 0; i < tokens.length; i++) {
    const raw = tokens[i];
    const upper = raw.toUpperCase();

    // Direction
    if (upper === 'BUY' || upper === 'LONG' || upper === 'B') {
      direction = 'BUY';
      continue;
    }
    if (upper === 'SELL' || upper === 'SHORT' || upper === 'S') {
      direction = 'SELL';
      continue;
    }

    // Result
    if (upper === 'WIN' || upper === 'PROFIT' || upper === 'W') {
      result = 'WIN';
      explicitResult = true;
      continue;
    }
    if (upper === 'LOSS' || upper === 'LOSE' || upper === 'RUGI' || upper === 'MC' || upper === 'L') {
      result = 'LOSS';
      explicitResult = true;
      continue;
    }
    if (upper === 'BE+' || upper === 'BEPLUS' || upper === 'BE_PLUS' || upper === '+BE') {
      result = 'BE+';
      explicitResult = true;
      continue;
    }
    if (upper === 'BE-' || upper === 'BEMINUS' || upper === 'BE_MINUS' || upper === '-BE') {
      result = 'BE-';
      explicitResult = true;
      continue;
    }
    if (upper === 'BE' || upper === 'BREAKEVEN' || upper === 'EVEN' || upper === 'IMPAS') {
      result = 'BE';
      explicitResult = true;
      continue;
    }
    if (upper === 'RUNNING' || upper === 'OPEN' || upper === 'PENDING') {
      result = 'Pending';
      pnl = 0;
      explicitResult = true;
      continue;
    }

    // SL / TP / Entry keywords
    if (raw.toLowerCase().startsWith('sl=')) {
      sl = parseFloat(raw.slice(3)) || 0;
      continue;
    }
    if (raw.toLowerCase().startsWith('tp=')) {
      tp = parseFloat(raw.slice(3)) || 0;
      continue;
    }
    if (raw.toLowerCase().startsWith('entry=')) {
      entry = parseFloat(raw.slice(6)) || 0;
      continue;
    }

    // Explicit PnL with sign (+150, -45)
    if (/^[+-]\d+(\.\d+)?$/.test(raw)) {
      pnl = parseFloat(raw);
      if (!explicitResult) {
        result = pnl >= 0 ? 'WIN' : 'LOSS';
      }
      continue;
    }

    // Currency / Asset Pairs
    if (/^[A-Z]{6}$/.test(upper) || upper === 'GOLD' || upper === 'BTC' || upper === 'ETH' || upper === 'US30' || upper === 'NAS100') {
      pair = upper === 'GOLD' ? 'XAUUSD' : (upper === 'BTC' ? 'BTCUSD' : upper);
      continue;
    }

    // Numbers (Lot / PnL / Entry)
    const num = parseFloat(raw.replace('$', '').replace('¢', ''));
    if (!isNaN(num)) {
      // Lot size detection (e.g. 0.01, 0.05, 0.10, 0.5, 1.0, 2.0)
      if (!explicitLot && num > 0 && num <= 50 && (raw.includes('.') || num <= 1)) {
        lot = num;
        explicitLot = true;
        continue;
      }
      // Gold price level detection (e.g. 2650.50)
      if (entry === 0 && num > 1000) {
        entry = num;
        continue;
      }
      // PNL detection if not set
      if (pnl === 0) {
        pnl = num;
        if (!explicitResult) {
          result = pnl >= 0 ? 'WIN' : 'LOSS';
        }
        continue;
      }
    }

    // Any other string token is part of setup / notes
    notesArr.push(raw);
  }

  // Ensure PNL sign aligns with LOSS/WIN/BE
  if (result === 'LOSS' && pnl > 0) pnl = -pnl;
  if (result === 'WIN' && pnl < 0) pnl = Math.abs(pnl);
  if (result === 'BE+' && pnl < 0) pnl = Math.abs(pnl);
  if (result === 'BE-' && pnl > 0) pnl = -pnl;

  const notes = notesArr.length > 0 ? notesArr.join(' ') : 'Bulk Quick Trade';

  return {
    pair,
    direction,
    lot,
    entry,
    sl,
    tp,
    pnl,
    result,
    notes
  };
}

export async function getTelegramImageBase64(fileLinkUrl: string): Promise<string> {
  try {
    const res = await fetch(fileLinkUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const contentType = res.headers.get('content-type') || 'image/jpeg';
    return `data:${contentType};base64,${buffer.toString('base64')}`;
  } catch (e) {
    console.error("Failed to convert Telegram image to base64, returning url:", e);
    return fileLinkUrl;
  }
}

// Cleanup stale sessions after 15 minutes
const cleanupInterval = setInterval(() => {
  const now = Date.now();
  for (const [id, session] of journalSessions.entries()) {
    if (now - session.timestamp > 15 * 60 * 1000) {
      journalSessions.delete(id);
    }
  }
  for (const [id, photo] of pendingPhotos.entries()) {
    if (now - photo.timestamp > 15 * 60 * 1000) {
      pendingPhotos.delete(id);
    }
  }
  for (const [id, batch] of recentBulkBatches.entries()) {
    if (now - batch.timestamp > 30 * 60 * 1000) {
      recentBulkBatches.delete(id);
    }
  }
}, 60 * 1000);
if (typeof cleanupInterval.unref === 'function') {
  cleanupInterval.unref();
}

let botReadyPromise: Promise<void> = Promise.resolve();
let newsCronTask: any = null;
let newsTickInFlight = false;

const NUMBER_BADGES = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟'];

export async function ensureNewsTables(db: any): Promise<void> {
  await db.execute(`
    CREATE TABLE IF NOT EXISTS news_schedules (
      event_key TEXT PRIMARY KEY,
      release_group_key TEXT NOT NULL,
      title TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT 'USD',
      impact TEXT,
      release_at TEXT NOT NULL,
      date_key_wib TEXT,
      date_wib TEXT,
      time_wib TEXT,
      forecast TEXT,
      previous TEXT,
      actual TEXT,
      color_status TEXT,
      status_emoji TEXT,
      bias TEXT,
      group_bias TEXT,
      pre_notified INTEGER DEFAULT 0,
      post_notified INTEGER DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await db.execute(`
    CREATE TABLE IF NOT EXISTS news_notifications_log (
      notify_key TEXT PRIMARY KEY,
      notify_type TEXT NOT NULL,
      summary TEXT,
      sent_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
}

export async function syncNewsSchedulesToDb(db: any, events: EconomicNewsItem[]): Promise<void> {
  if (!events || events.length === 0) return;
  await ensureNewsTables(db);

  for (const ev of events) {
    const evalRes = evaluateNewsEventImpact(ev.title, ev.actual, ev.forecast);
    await db.execute({
      sql: `INSERT INTO news_schedules (
              event_key, release_group_key, title, country, impact,
              release_at, date_key_wib, date_wib, time_wib,
              forecast, previous, actual, color_status, status_emoji, bias, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(event_key) DO UPDATE SET
              release_group_key = excluded.release_group_key,
              title = excluded.title,
              country = excluded.country,
              impact = excluded.impact,
              release_at = excluded.release_at,
              date_key_wib = excluded.date_key_wib,
              date_wib = excluded.date_wib,
              time_wib = excluded.time_wib,
              forecast = CASE WHEN NULLIF(TRIM(excluded.forecast), '') IS NOT NULL THEN excluded.forecast ELSE news_schedules.forecast END,
              previous = CASE WHEN NULLIF(TRIM(excluded.previous), '') IS NOT NULL THEN excluded.previous ELSE news_schedules.previous END,
              actual = COALESCE(NULLIF(TRIM(excluded.actual), ''), news_schedules.actual),
              color_status = CASE WHEN NULLIF(TRIM(excluded.actual), '') IS NOT NULL THEN excluded.color_status ELSE news_schedules.color_status END,
              status_emoji = CASE WHEN NULLIF(TRIM(excluded.actual), '') IS NOT NULL THEN excluded.status_emoji ELSE news_schedules.status_emoji END,
              bias = CASE WHEN NULLIF(TRIM(excluded.actual), '') IS NOT NULL THEN excluded.bias ELSE news_schedules.bias END,
              updated_at = CURRENT_TIMESTAMP`,
      args: [
        ev.event_key,
        ev.release_group_key,
        ev.title,
        ev.country || 'USD',
        ev.impact || '',
        ev.release_at || ev.date,
        ev.date_key_wib,
        ev.date_wib,
        ev.time_wib,
        ev.forecast || '',
        ev.previous || '',
        ev.actual || '',
        evalRes.color_status,
        evalRes.status_emoji,
        evalRes.xauusd_bias,
      ]
    });
  }
}

export function isDataEventExpectingActual(ev: { title: string; forecast?: string | null }): boolean {
  if (String(ev.forecast || '').trim() !== '') {
    return true;
  }
  return !/(speaks|speech|testifies|press\s+conference|minutes|statement)/i.test(String(ev.title || ''));
}

export function areGroupActualsReady(events: Array<{ title: string; forecast?: string | null; actual?: string | null }>): boolean {
  if (!events || events.length === 0) return false;
  const expected = events.filter((ev) => isDataEventExpectingActual(ev));
  if (expected.length > 0) {
    return expected.every((ev) => String(ev.actual || '').trim() !== '');
  }
  return events.some((ev) => String(ev.actual || '').trim() !== '');
}

export function formatGroupedPostReleaseMessage(batch: GroupedNewsBatch): string {
  const lines: string[] = [
    '🚨 [HASIL RILIS NEWS]',
    `📅 ${batch.date_wib} - ${batch.time_wib}`,
    ''
  ];

  batch.events.forEach((ev, idx) => {
    const badge = NUMBER_BADGES[idx] || `${idx + 1}.`;
    const evalRes = evaluateNewsEventImpact(ev.title, ev.actual, ev.forecast);
    const emoji = evalRes.status_emoji || ev.status_emoji || '⬜';
    const subParts: string[] = [];
    if (String(ev.forecast || '').trim()) {
      subParts.push(`Forecast: ${String(ev.forecast).trim()}`);
    }
    if (String(ev.previous || '').trim()) {
      subParts.push(`Prev: ${String(ev.previous).trim()}`);
    }
    const subStr = subParts.length > 0 ? ` (${subParts.join(' | ')})` : '';
    const actualVal = String(ev.actual || '').trim() || '-';

    lines.push(`${badge} ${ev.title}`);
    lines.push(`Actual: ${actualVal} ${emoji}${subStr}`);
    lines.push('');
  });

  lines.push(`📊 Kesimpulan: ${batch.summary.conclusionText}`);
  return lines.join('\n');
}

export function formatDailyNewsScheduleMessage(dateWib: string, batches: GroupedNewsBatch[]): string {
  const lines: string[] = [
    '📅 [JADWAL NEWS USD HARI INI]',
    `🗓️ ${dateWib}`,
    ''
  ];

  batches.forEach((batch) => {
    lines.push(`⏰ ${batch.time_wib}`);
    batch.events.forEach((ev, idx) => {
      const badge = NUMBER_BADGES[idx] || `${idx + 1}.`;
      const subParts: string[] = [];
      if (String(ev.forecast || '').trim()) subParts.push(`Forecast: ${String(ev.forecast).trim()}`);
      if (String(ev.previous || '').trim()) subParts.push(`Prev: ${String(ev.previous).trim()}`);
      const subStr = subParts.length > 0 ? ` (${subParts.join(' | ')})` : '';
      lines.push(`${badge} ${ev.title}${subStr}`);
    });
    lines.push('');
  });

  return lines.join('\n').trim();
}

export async function getAllSubscribedTelegramChatIds(db: any): Promise<string[]> {
  const ids = new Set<string>();
  const collect = async (sql: string, col: string) => {
    try {
      const res = await db.execute(sql);
      for (const row of res.rows as any[]) {
        const val = String(row[col] || '').trim();
        if (val) ids.add(val);
      }
    } catch {}
  };

  await collect("SELECT DISTINCT telegram_id FROM telegram_sessions WHERE telegram_id IS NOT NULL AND TRIM(telegram_id) != ''", 'telegram_id');
  await collect("SELECT DISTINCT telegram_id FROM telegram_accounts WHERE telegram_id IS NOT NULL AND TRIM(telegram_id) != ''", 'telegram_id');
  await collect("SELECT DISTINCT telegram_id FROM users WHERE telegram_id IS NOT NULL AND TRIM(telegram_id) != ''", 'telegram_id');
  return Array.from(ids);
}

function dbRowToNewsItem(row: any): EconomicNewsItem {
  const title = String(row.title || '');
  const actual = String(row.actual || '');
  const forecast = String(row.forecast || '');
  const evalRes = evaluateNewsEventImpact(title, actual, forecast);
  const wib = formatWibDateTimeParts(String(row.release_at || ''));

  return {
    id: String(row.event_key || ''),
    event_key: String(row.event_key || ''),
    release_group_key: String(row.release_group_key || wib.release_group_key),
    title,
    country: String(row.country || 'USD'),
    date: String(row.release_at || ''),
    release_at: String(row.release_at || ''),
    impact: String(row.impact || ''),
    forecast,
    previous: String(row.previous || ''),
    actual,
    is_passed: new Date(String(row.release_at || '')).getTime() <= Date.now(),
    time_wib: String(row.time_wib || wib.time_wib),
    time_hhmm_wib: wib.time_hhmm_wib,
    date_wib: String(row.date_wib || wib.date_wib),
    date_key_wib: String(row.date_key_wib || wib.date_key_wib),
    is_xauusd: true,
    color_status: evalRes.color_status,
    status_emoji: evalRes.status_emoji,
    xauusd_bias: evalRes.xauusd_bias,
  };
}

export async function runEconomicNewsSchedulerTick(
  db: any,
  bot: any,
  options?: {
    nowMs?: number;
    fetcher?: (forceRefresh: boolean) => Promise<EconomicNewsItem[]>;
    sendFn?: (chatId: string, text: string) => Promise<any>;
    includeDailyDigest?: boolean;
  }
): Promise<{
  syncedCount: number;
  dailySent: boolean;
  postReleasedGroups: string[];
  waitingGroups: string[];
}> {
  if (newsTickInFlight && !options?.nowMs) {
    return { syncedCount: 0, dailySent: false, postReleasedGroups: [], waitingGroups: [] };
  }
  newsTickInFlight = true;

  try {
    await ensureNewsTables(db);
    const nowMs = options?.nowMs ?? Date.now();
    const minReleaseIso = new Date(nowMs - 30 * 60 * 1000).toISOString();
    const maxReleaseIso = new Date(nowMs - 60 * 1000).toISOString();

    // Check if there are pending groups in the post-release window (+1m to +30m)
    const pendingCheck = await db.execute({
      sql: `SELECT DISTINCT release_group_key, release_at FROM news_schedules
            WHERE post_notified = 0
              AND release_at <= ?
              AND release_at >= ?`,
      args: [maxReleaseIso, minReleaseIso]
    });

    const hasPendingPostRelease = pendingCheck.rows.length > 0;
    const fetcher = options?.fetcher || fetchLiveMonitoredUsdNews;
    const liveEvents = await fetcher(hasPendingPostRelease);
    if (liveEvents && liveEvents.length > 0) {
      await syncNewsSchedulesToDb(db, liveEvents);
    }

    const sendText = options?.sendFn || (async (chatId: string, text: string) => {
      if (!bot) return;
      await bot.telegram.sendMessage(chatId, text).catch((err: any) => {
        console.warn(`Failed to send news alert to ${chatId}:`, err?.message || err);
      });
    });

    let dailySent = false;
    const postReleasedGroups: string[] = [];
    const waitingGroups: string[] = [];

    const chatIds = await getAllSubscribedTelegramChatIds(db);

    // 1. Morning Daily Schedule Recap (once per WIB day starting 06:00 WIB)
    if (options?.includeDailyDigest !== false && chatIds.length > 0) {
      const wibNow = formatWibDateTimeParts(new Date(nowMs));
      const wibHour = parseInt(wibNow.time_hhmm_wib.split(':')[0] || '0', 10);
      const dailyKey = `daily_${wibNow.date_key_wib}`;

      if (wibHour >= 6) {
        const logCheck = await db.execute({
          sql: "SELECT notify_key FROM news_notifications_log WHERE notify_key = ?",
          args: [dailyKey]
        });

        if (logCheck.rows.length === 0) {
          const todayRes = await db.execute({
            sql: "SELECT * FROM news_schedules WHERE date_key_wib = ? ORDER BY release_at ASC, rowid ASC",
            args: [wibNow.date_key_wib]
          });
          const todayItems = (todayRes.rows as any[])
            .map(dbRowToNewsItem)
            .filter((ev) => new Date(ev.release_at).getTime() > nowMs);

          if (todayItems.length > 0) {
            const claim = await db.execute({
              sql: "INSERT OR IGNORE INTO news_notifications_log (notify_key, notify_type, summary) VALUES (?, 'daily_schedule', ?)",
              args: [dailyKey, `${todayItems.length} events`]
            });
            if ((claim.rowsAffected ?? 0) > 0) {
              const batches = groupNewsByReleaseTime(todayItems);
              const msg = formatDailyNewsScheduleMessage(wibNow.date_wib, batches);
              for (const chatId of chatIds) {
                await sendText(chatId, msg);
              }
              await db.execute({
                sql: "UPDATE news_schedules SET pre_notified = 1, updated_at = CURRENT_TIMESTAMP WHERE date_key_wib = ?",
                args: [wibNow.date_key_wib]
              });
              dailySent = true;
            }
          }
        }
      }
    }

    // 2. Post-Release Check (+1m, +2m, +3m retry until all Actuals in the group are ready)
    const pendingRes = await db.execute({
      sql: `SELECT * FROM news_schedules
            WHERE post_notified = 0
              AND release_at <= ?
              AND release_at >= ?
            ORDER BY release_at ASC, rowid ASC`,
      args: [maxReleaseIso, minReleaseIso]
    });

    const rowsByGroup = new Map<string, any[]>();
    for (const r of pendingRes.rows as any[]) {
      const gKey = String(r.release_group_key);
      const list = rowsByGroup.get(gKey) || [];
      list.push(r);
      rowsByGroup.set(gKey, list);
    }

    for (const [groupKey, rows] of rowsByGroup.entries()) {
      const postKey = `post_${groupKey}`;
      const sentCheck = await db.execute({
        sql: "SELECT notify_key FROM news_notifications_log WHERE notify_key = ?",
        args: [postKey]
      });
      if (sentCheck.rows.length > 0) {
        await db.execute({
          sql: "UPDATE news_schedules SET post_notified = 1, updated_at = CURRENT_TIMESTAMP WHERE release_group_key = ?",
          args: [groupKey]
        });
        continue;
      }

      const items = rows.map(dbRowToNewsItem);
      if (!areGroupActualsReady(items)) {
        waitingGroups.push(groupKey);
        continue;
      }

      const summary = calculateGroupOverallBias(items);
      const batch: GroupedNewsBatch = {
        release_group_key: groupKey,
        release_at: items[0].release_at,
        date_key_wib: items[0].date_key_wib,
        date_wib: items[0].date_wib,
        time_wib: items[0].time_wib,
        time_hhmm_wib: items[0].time_hhmm_wib,
        events: items,
        summary,
      };

      const claim = await db.execute({
        sql: "INSERT OR IGNORE INTO news_notifications_log (notify_key, notify_type, summary) VALUES (?, 'post_release', ?)",
        args: [postKey, summary.conclusionText]
      });

      if ((claim.rowsAffected ?? 0) === 0) {
        await db.execute({
          sql: "UPDATE news_schedules SET post_notified = 1, updated_at = CURRENT_TIMESTAMP WHERE release_group_key = ?",
          args: [groupKey]
        });
        continue;
      }

      for (const item of items) {
        await db.execute({
          sql: `UPDATE news_schedules
                SET color_status = ?, status_emoji = ?, bias = ?, group_bias = ?, post_notified = 1, updated_at = CURRENT_TIMESTAMP
                WHERE event_key = ?`,
          args: [item.color_status, item.status_emoji, item.xauusd_bias, summary.bias, item.event_key]
        });
      }

      if (chatIds.length > 0) {
        const msg = formatGroupedPostReleaseMessage(batch);
        for (const chatId of chatIds) {
          await sendText(chatId, msg);
        }
      }
      postReleasedGroups.push(groupKey);
    }

    return {
      syncedCount: liveEvents?.length || 0,
      dailySent,
      postReleasedGroups,
      waitingGroups,
    };
  } finally {
    newsTickInFlight = false;
  }
}

export function ensureTelegramBotReady(): Promise<void> {
  return botReadyPromise;
}

export function initTelegramBot(db: any) {
  const cleanToken = (val?: string | null) =>
    (val || '').trim().replace(/^["']|["']$/g, '').trim();

  const envToken = cleanToken(process.env.TELEGRAM_BOT_TOKEN);
  const recoveryToken = '8443526888:AAGo2G6wdKwfGtD7Iw-CZnHRFrqsiC6S734';
  const candidateTokens = Array.from(new Set([envToken, recoveryToken].filter(Boolean)));

  if (candidateTokens.length === 0) {
    botStatus.configured = false;
    botStatus.authenticated = false;
    botStatus.error = 'Token not configured';
    botReadyPromise = Promise.resolve();
    return null;
  }

  botStatus.configured = true;
  const bot = new Telegraf(candidateTokens[0]);

  // Global middleware to always acknowledge callback queries immediately to prevent button hangs
  bot.use(async (ctx, next) => {
    if (ctx.callbackQuery) {
      ctx.answerCbQuery().catch(() => {});
    }
    return next();
  });

  // Global update error handler - prevent polling crash & suppress benign telegram warnings
  bot.catch((err: any, ctx: any) => {
    const errText = err?.description || err?.message || '';
    if (
      errText.includes('message is not modified') ||
      errText.includes('query is too old') ||
      errText.includes('message to edit not found')
    ) {
      return;
    }
    console.error(`Telegram Bot Error for ${ctx?.updateType || 'update'}:`, errText);
  });

  // Verify candidate tokens with Telegram and initialize bot
  const verifyAndStartBot = async () => {
    let authenticatedInfo: any = null;
    let lastAuthErr: any = null;

    for (let i = 0; i < candidateTokens.length; i++) {
      const candidate = candidateTokens[i];
      (bot.telegram as any).token = candidate;
      try {
        authenticatedInfo = await bot.telegram.getMe();
        (bot as any).botInfo = authenticatedInfo;
        break;
      } catch (err: any) {
        lastAuthErr = err;
        const is401 = err?.response?.error_code === 401 || err?.message?.includes('401') || err?.message?.includes('Unauthorized');
        if (is401 && i < candidateTokens.length - 1) {
          console.info('ℹ️ Configured TELEGRAM_BOT_TOKEN returned 401 (revoked/invalid); switching to active recovery token.');
          continue;
        }
        break;
      }
    }

    if (!authenticatedInfo) {
      botStatus.authenticated = false;
      const is401 = lastAuthErr?.response?.error_code === 401 || lastAuthErr?.message?.includes('401') || lastAuthErr?.message?.includes('Unauthorized');
      botStatus.error = is401 ? 'Unauthorized (401): Token is invalid or revoked' : (lastAuthErr?.message || 'Authentication failed');
      console.warn('⚠️ Telegram Bot auth failed:', botStatus.error);
      return;
    }

    const botInfo = authenticatedInfo;
    botStatus.authenticated = true;
    botStatus.username = botInfo.username;
    botStatus.error = null;
    console.log(`🚀 Telegram Bot authenticated successfully as @${botInfo.username}`);

    // Register clean, organized command list to Telegram's built-in command menu
    bot.telegram.setMyCommands([
      { command: 'menu', description: '📱 Control Panel JURNALKU (navigasi cepat)' },
      { command: 'jurnal', description: '📝 Wizard catat trade + Before-After chart' },
      { command: 'bulk', description: '🚀 Input banyak trade (Before-After & Jam WIB)' },
      { command: 'quick', description: '⚡ Catat 1 trade cepat + link TradingView' },
      { command: 'buy', description: '🟢 Shortcut BUY: /buy XAUUSD 0.10 +60 WIN' },
      { command: 'sell', description: '🔴 Shortcut SELL: /sell XAUUSD 0.10 +5 BE+' },
      { command: 'closed', description: '⚡ Tutup trade running (wizard / shorthand)' },
      { command: 'running', description: '⏳ Lihat & kelola posisi masih berjalan' },
      { command: 'rekap', description: '📑 Rekap harian Smart BE (WIN, BE+, BE, BE-, LOSS)' },
      { command: 'be', description: '⚖️ Kelola posisi & toleransi Break Even' },
      { command: 'gold', description: '🪙 XAUUSD Hub: nilai pip, sesi WIB & news' },
      { command: 'today', description: '📊 Performa hari ini & progress target' },
      { command: 'analytic', description: '📈 Ringkasan Analytics Harian / Weekly' },
      { command: 'saldo', description: '💰 Cek modal, equity & status drawdown' },
      { command: 'lot', description: '🧮 Kalkulator lot otomatis sesuai risiko' },
      { command: 'setrisk', description: '🛡️ Atur risiko per trade: /setrisk [%]' },
      { command: 'setgoal', description: '🎯 Atur target equity akun: /setgoal [jumlah]' },
      { command: 'news', description: '📰 Kalender berita ekonomi Forex & XAUUSD' },
      { command: 'undo', description: '↩️ Batalkan / hapus trade terakhir' },
      { command: 'help', description: '💡 Panduan lengkap format & fitur bot' }
    ]).catch((cmdErr: any) => {
      console.warn('⚠️ Could not set Telegram commands:', cmdErr?.message || cmdErr);
    });

    // Start Webhook or Long Polling safely
    const setupBotRunner = async () => {
      const prodUrl = process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null));

      if (process.env.VERCEL || process.env.NOW_REGION) {
        console.log('⚡ Running in Vercel Serverless: Webhook mode active');
        if (prodUrl) {
          let clean = prodUrl.trim();
          if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
            clean = `https://${clean}`;
          }
          if (clean.startsWith('http://') && !clean.includes('localhost')) {
            clean = clean.replace('http://', 'https://');
          }
          const webhookUrl = `${clean.replace(/\/+$/, '')}/api/webhook`;
          try {
            const currentInfo = await bot.telegram.getWebhookInfo();
            if (currentInfo.url !== webhookUrl) {
              await bot.telegram.setWebhook(webhookUrl, {
                allowed_updates: ['message', 'callback_query']
              });
              console.log(`🌐 Telegram Webhook auto-registered: ${webhookUrl}`);
            }
          } catch (whErr: any) {
            console.warn('⚠️ Webhook auto-setup notice:', whErr?.message || whErr);
          }
        }
        return;
      }

      // Outside Vercel: preserve active production webhook if already registered (avoid breaking live deployment)
      try {
        const currentInfo = await bot.telegram.getWebhookInfo();
        if (
          currentInfo?.url &&
          !currentInfo.url.includes('localhost') &&
          !currentInfo.url.includes('127.0.0.1') &&
          process.env.TELEGRAM_FORCE_POLLING !== 'true'
        ) {
          console.log(`🌐 Production webhook active (${currentInfo.url}); skipping local polling to preserve live bot.`);
          return;
        }
      } catch {}

      // Otherwise run Long Polling
      bot.telegram.deleteWebhook({ drop_pending_updates: false })
        .catch(() => {})
        .finally(() => {
          bot.launch({
            allowedUpdates: ['message', 'callback_query']
          }).then(() => {
            console.log('🚀 Telegram Bot is actively running (Long Polling)!');
          }).catch((launchErr: any) => {
            console.warn('⚠️ Telegram Bot launch warning:', launchErr?.message || launchErr);
            setTimeout(setupBotRunner, 5000);
          });
        });
    };

    setupBotRunner();

    // Start automated Economic News Scheduler (daily recap + 1m/2m/3m+ post-release check)
    const isServerless = !!(
      process.env.VERCEL ||
      process.env.NOW_REGION ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.VERCEL_ENV
    );
    if (!isServerless && !newsCronTask) {
      newsCronTask = cron.schedule('* * * * *', () => {
        runEconomicNewsSchedulerTick(db, bot).catch((err: any) => {
          console.warn('⚠️ Economic news cron tick warning:', err?.message || err);
        });
      });
      setTimeout(() => {
        runEconomicNewsSchedulerTick(db, bot).catch((err: any) => {
          console.warn('⚠️ Initial news sync warning:', err?.message || err);
        });
      }, 4000);
    }
  };

  botReadyPromise = verifyAndStartBot().catch((err: any) => {
    console.warn('⚠️ Telegram Bot startup error:', err?.message || err);
  });

  // Ensure helper tables exist
  const ensureTables = async () => {
    try {
      await ensureNewsTables(db);
      await db.execute(`
        CREATE TABLE IF NOT EXISTS telegram_sessions (
          telegram_id TEXT PRIMARY KEY,
          active_user_id INTEGER,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);
      await db.execute(`
        CREATE TABLE IF NOT EXISTS telegram_accounts (
          telegram_id TEXT,
          user_id INTEGER,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (telegram_id, user_id)
        )
      `);
      try {
        await db.execute("ALTER TABLE users ADD COLUMN default_risk REAL DEFAULT 2.5");
      } catch (_) {}
    } catch (e) {
      console.error("ensureTables error:", e);
    }
  };
  ensureTables();

  // Helper: Retrieve Active User for Telegram ID with Multi-Account support & Fallbacks
  const getActiveUser = async (telegramId: string | undefined, telegramUsername?: string | undefined) => {
    if (!telegramId) return null;
    await ensureTables();

    // 1. Check active session
    try {
      const sessionRes = await db.execute({
        sql: `SELECT users.* FROM telegram_sessions 
              JOIN users ON telegram_sessions.active_user_id = users.id 
              WHERE telegram_sessions.telegram_id = ?`,
        args: [telegramId]
      });
      if (sessionRes.rows.length > 0) {
        return sessionRes.rows[0];
      }
    } catch (e) {}

    // 2. Check direct link in users table by telegram_id
    try {
      const userRes = await db.execute({
        sql: "SELECT * FROM users WHERE telegram_id = ?",
        args: [telegramId]
      });
      if (userRes.rows.length > 0) {
        const u = userRes.rows[0];
        const uId = Number(u.id);
        await db.execute({
          sql: "INSERT OR REPLACE INTO telegram_sessions (telegram_id, active_user_id) VALUES (?, ?)",
          args: [telegramId, uId]
        }).catch(() => {});
        await db.execute({
          sql: "INSERT OR IGNORE INTO telegram_accounts (telegram_id, user_id) VALUES (?, ?)",
          args: [telegramId, uId]
        }).catch(() => {});
        return u;
      }
    } catch (e) {}

    // 3. Check link by telegram_tag if username provided
    if (telegramUsername) {
      try {
        const cleanTag = telegramUsername.replace(/^@/, '').toLowerCase().trim();
        const tagRes = await db.execute({
          sql: "SELECT * FROM users WHERE LOWER(TRIM(telegram_tag)) = ? OR LOWER(TRIM(telegram_tag)) = ?",
          args: [cleanTag, '@' + cleanTag]
        });
        if (tagRes.rows.length > 0) {
          const u = tagRes.rows[0];
          const uId = Number(u.id);
          await db.execute({
            sql: "UPDATE users SET telegram_id = ? WHERE id = ?",
            args: [telegramId, uId]
          }).catch(() => {});
          await db.execute({
            sql: "INSERT OR REPLACE INTO telegram_sessions (telegram_id, active_user_id) VALUES (?, ?)",
            args: [telegramId, uId]
          }).catch(() => {});
          await db.execute({
            sql: "INSERT OR IGNORE INTO telegram_accounts (telegram_id, user_id) VALUES (?, ?)",
            args: [telegramId, uId]
          }).catch(() => {});
          return u;
        }
      } catch (e) {}
    }

    // 4. If only 1 user exists or primary user match
    try {
      const allUsers = await db.execute("SELECT * FROM users ORDER BY id ASC");
      if (allUsers.rows.length === 1) {
        const u = allUsers.rows[0];
        const uId = Number(u.id);
        await db.execute({
          sql: "UPDATE users SET telegram_id = ? WHERE id = ?",
          args: [telegramId, uId]
        }).catch(() => {});
        await db.execute({
          sql: "INSERT OR REPLACE INTO telegram_sessions (telegram_id, active_user_id) VALUES (?, ?)",
          args: [telegramId, uId]
        }).catch(() => {});
        return u;
      }
    } catch (e) {}

    return null;
  };

  // Helper to send Unlinked Account notification with 1-click link buttons
  const sendUnlinkedPrompt = async (ctx: any) => {
    try {
      const usersRes = await db.execute("SELECT id, username FROM users WHERE LOWER(username) != 'aurel' ORDER BY id ASC LIMIT 5");
      const userButtons: any[] = [];
      const rows = usersRes.rows as any[];
      
      const btnRow: any[] = [];
      rows.forEach((u) => {
        btnRow.push(Markup.button.callback(`👤 ${u.username}`, `quick_link_${u.id}`));
      });
      if (btnRow.length > 0) {
        userButtons.push(btnRow);
      }

      const msg = `⚠️ <b>AKUN TELEGRAM BELUM TERHUBUNG</b>\n` +
                  `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                  `Akun Telegram Anda belum ditautkan ke akun web trading.\n\n` +
                  `<b>Cara Cepat Menghubungkan:</b>\n` +
                  `1. Klik salah satu akun Anda di tombol bawah untuk langsung menautkan:\n` +
                  `2. Atau ketik perintah: <code>/link username</code> (cth: <code>/link jalu</code>)\n` +
                  `3. Atau login resmi: <code>/login username password</code>`;

      await ctx.reply(msg, {
        parse_mode: 'HTML',
        reply_markup: userButtons.length > 0 ? { inline_keyboard: userButtons } : undefined
      });
    } catch (e) {
      await ctx.reply('⚠️ Akun belum terhubung. Gunakan: <code>/link [username]</code> atau <code>/login [username] [password]</code>', { parse_mode: 'HTML' });
    }
  };

  // Helper: Calculate complete user account balance and statistics
  const getUserEquityData = async (userId: number, userData: any) => {
    const isProp = !!userData.prop_firm_enabled;
    const initialBal = isProp ? (userData.prop_firm_balance || 1000) : (userData.initial_balance || 1000);

    const tradesRes = await db.execute({
      sql: "SELECT realized_pl, result, entry_price, sl, tp, pair, position_size, created_at FROM trades WHERE user_id = ? AND result != 'Pending'",
      args: [userId]
    });
    const trades = tradesRes.rows;

    let totalPL = 0;
    let wins = 0;
    let totalPips = 0;
    let winningPips = 0;

    trades.forEach((t: any) => {
      const pl = t.realized_pl || 0;
      totalPL += pl;
      const isWin = (t.result || '').toUpperCase() === 'WIN';
      if (isWin) wins++;

      const pips = (t.pips !== null && t.pips !== undefined && !isNaN(Number(t.pips)))
        ? Number(t.pips)
        : calculatePips(t.pair || 'XAUUSD', t.entry_price || 0, t.tp || 0, pl, t.position_size || 0.1, isWin, userData?.currency === 'NANO');
      totalPips += pips;
      if (pips > 0) winningPips += pips;
    });

    const txRes = await db.execute({
      sql: "SELECT type, amount FROM transactions WHERE user_id = ?",
      args: [userId]
    });
    let totalDeposit = 0;
    let totalWithdraw = 0;
    txRes.rows.forEach((tx: any) => {
      if (tx.type === 'deposit') totalDeposit += (tx.amount || 0);
      if (tx.type === 'withdrawal') totalWithdraw += (tx.amount || 0);
    });

    let currentEquity = initialBal + totalDeposit - totalWithdraw + totalPL;
    if (isProp && userData.prop_firm_payout_total) {
      currentEquity -= (userData.prop_firm_payout_total || 0);
    }

    // Daily Drawdown Check
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    let todayLoss = 0;
    let todayTradesCount = 0;
    let todayWins = 0;
    let todayPL = 0;

    trades.forEach((t: any) => {
      let d = t.created_at || '';
      if (!d.includes('Z')) d += 'Z';
      try {
        if (new Date(d).toISOString().split('T')[0] === todayStr) {
          todayTradesCount++;
          const pl = t.realized_pl || 0;
          todayPL += pl;
          if (pl < 0) todayLoss += Math.abs(pl);
          if ((t.result || '').toUpperCase() === 'WIN') todayWins++;
        }
      } catch (e) {}
    });

    const dailyDDPct = userData.prop_firm_daily_dd || 5;
    const dailyMaxLoss = Math.max(25, (initialBal * dailyDDPct) / 100);
    const ddRemaining = Math.max(0, dailyMaxLoss - todayLoss);

    return {
      initialBal,
      totalDeposit,
      totalWithdraw,
      totalPL,
      currentEquity,
      tradesCount: trades.length,
      winRate: trades.length > 0 ? ((wins / trades.length) * 100).toFixed(1) : '0.0',
      totalPips,
      winningPips,
      dailyMaxLoss,
      todayLoss,
      ddRemaining,
      todayTradesCount,
      todayWins,
      todayPL,
      todayWinRate: todayTradesCount > 0 ? ((todayWins / todayTradesCount) * 100).toFixed(1) : '0.0'
    };
  };

  // 1-Click Link Button Callback
  bot.action(/quick_link_(\d+)/, async (ctx) => {
    try {
      const targetUserId = parseInt(ctx.match[1], 10);
      const telegramId = ctx.from?.id?.toString();
      if (!telegramId) return;

      const userRes = await db.execute({
        sql: "SELECT * FROM users WHERE id = ?",
        args: [targetUserId]
      });

      if (userRes.rows.length === 0) {
        return ctx.reply('❌ Akun tidak ditemukan.');
      }

      const u = userRes.rows[0] as any;
      await ensureTables();
      await db.execute({
        sql: "UPDATE users SET telegram_id = ? WHERE id = ?",
        args: [telegramId, targetUserId]
      });
      await db.execute({
        sql: "INSERT OR REPLACE INTO telegram_sessions (telegram_id, active_user_id) VALUES (?, ?)",
        args: [telegramId, targetUserId]
      });
      await db.execute({
        sql: "INSERT OR IGNORE INTO telegram_accounts (telegram_id, user_id) VALUES (?, ?)",
        args: [telegramId, targetUserId]
      });

      await ctx.editMessageText(
        `✅ <b>AKUN BERHASIL DITAUTKAN!</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `Akun aktif sekarang: <code>${u.username}</code>\n\n` +
        `Sekarang Anda dapat langsung mencatat trade dengan /jurnal atau /quick!`,
        {
          parse_mode: 'HTML',
          reply_markup: {
            inline_keyboard: [
              [{ text: '📝 Mulai Jurnal Trade', callback_data: 'cmd_start_journal' }],
              [{ text: '💰 Cek Saldo & Equity', callback_data: 'cmd_saldo' }]
            ]
          }
        }
      );
    } catch (e) {
      console.error(e);
      await ctx.reply('❌ Gagal menautkan akun.');
    }
  });

  // START & WELCOME COMMAND
  const handleStart = async (ctx: any) => {
    const telegramId = ctx.from?.id?.toString();
    const user = await getActiveUser(telegramId, ctx.from?.username);

    let welcome = `📊 <b>PRO TRADING JOURNAL BOT</b>\n` +
                  `🌐 <b>Web:</b> <a href="https://jalu-trading-jurnal.vercel.app/">jalu-trading-jurnal.vercel.app</a>\n` +
                  `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                  `Selamat datang di asisten pencatatan trading otomatis.\n\n`;

    if (user) {
      const stats = await getUserEquityData(user.id, user);
      welcome += `👤 <b>Akun Aktif:</b> <code>${user.username}</code> (${user.current_mode || 'backtest'})\n` +
                 `💰 <b>Equity Terkini:</b> $${stats.currentEquity.toFixed(2)}\n` +
                 `🎯 <b>Total Trades:</b> ${stats.tradesCount} trades | Win Rate: ${stats.winRate}%\n\n`;
    } else {
      welcome += `⚠️ <b>Status Akun:</b> Belum terhubung ke dashboard web.\n` +
                 `Tautkan akun dengan: <code>/link username</code> atau <code>/login user pass</code>\n\n`;
    }

    welcome += `📋 <b>Fitur & Perintah Utama:</b>\n` +
               `• <code>/jurnal</code> — 📝 Wizard trade lengkap (Alasan + Before/After)\n` +
               `• <code>/bulk</code> — 🚀 Catat banyak trade + 9 kolom Before-After &amp; Timestamp WIB\n` +
               `• <code>/quick</code>, <code>/buy</code>, <code>/sell</code> — ⚡ Catat cepat (WIN/BE+/BE/BE-/LOSS + link chart)\n` +
               `• <code>/running</code> & <code>/closed</code> — ⏳ Pantau & tutup trade berjalan\n` +
               `• <code>/rekap</code> & <code>/be</code> — 📑 Rekap Smart BE harian\n` +
               `• <code>/gold</code> & <code>/news</code> — 🪙 XAUUSD Hub & Kalender Berita\n` +
               `• <code>/saldo</code> & <code>/lot</code> — 💰 Equity, Drawdown & Kalkulator Lot\n` +
               `• <code>/menu</code> — 📱 Control Panel tombol cepat\n` +
               `• <code>/help</code> — 💡 Panduan lengkap & contoh format`;

    const buttons = [
      [Markup.button.callback('📝 Jurnal Baru', 'cmd_start_journal'), Markup.button.callback('🚀 Jurnal Bulk', 'cmd_bulk_prompt')],
      [Markup.button.callback('📑 Rekap Smart BE', 'cmd_rekap'), Markup.button.callback('🪙 Gold Hub', 'cmd_gold')],
      [Markup.button.callback('💰 Cek Saldo', 'cmd_saldo'), Markup.button.callback('📱 Control Panel', 'cmd_menu')],
      [Markup.button.url('🌐 Buka Web JURNALKU', 'https://jalu-trading-jurnal.vercel.app/')]
    ];

    await ctx.reply(welcome, {
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: buttons }
    });
  };
  bot.start(handleStart);

  // INTERACTIVE JOURNAL WIZARD (Step-by-Step 1 per 1, Auto Pair XAUUSD & Setup Pribadi)
  const startJournalWizard = async (ctx: any) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const telegramId = ctx.from?.id?.toString();
    const user = await getActiveUser(telegramId, ctx.from?.username);
    if (!user) {
      return sendUnlinkedPrompt(ctx);
    }

    journalSessions.set(telegramId, {
      pair: 'XAUUSD',
      setup: 'Setup Pribadi',
      step: 'direction',
      timestamp: Date.now()
    });

    const msg = `📝 <b>JURNAL TRADE XAUUSD (Langkah 1/8 - Arah Posisi)</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `👤 Akun: <code>${user.username}</code>\n` +
                `📈 Pair: <b>XAUUSD (Gold)</b> <i>(Otomatis)</i>\n` +
                `🎯 Setup: <b>Setup Pribadi</b> <i>(Otomatis)</i>\n\n` +
                `Pilih arah posisi trade Anda:`;

    const dirKeyboard = [
      [Markup.button.callback('🟢 BUY (Long)', 'jd_BUY'), Markup.button.callback('🔴 SELL (Short)', 'jd_SELL')],
      [Markup.button.callback('❌ Batalkan Jurnal', 'cmd_cancel_journal')]
    ];

    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: dirKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: dirKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: dirKeyboard } });
    }
  };
  bot.command(['jurnal', 'journal', 'trade', 'catat', 'input'], startJournalWizard);
  bot.action('cmd_start_journal', startJournalWizard);

  // Wizard Action: Direction chosen
  bot.action(/jd_(BUY|SELL)/, async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const direction = ctx.match[1] as 'BUY' | 'SELL';
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply('Sesi jurnal telah berakhir. Ketik /jurnal untuk mulai baru.');

    session.direction = direction;
    session.step = 'lot';
    session.timestamp = Date.now();

    const dirBadge = direction === 'BUY' ? '🟢 BUY' : '🔴 SELL';
    const msg = `📝 <b>JURNAL TRADE XAUUSD (Langkah 2/8 - Ukuran Lot)</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `📈 <b>XAUUSD</b> (${dirBadge}) | 🎯 <b>Setup Pribadi</b>\n\n` +
                `Pilih tombol lot atau ketik angka lot di chat (cth: <i>0.05</i>):`;

    const lotKeyboard = [
      [Markup.button.callback('0.01 Lot', 'jl_0.01'), Markup.button.callback('0.05 Lot', 'jl_0.05'), Markup.button.callback('0.10 Lot', 'jl_0.10')],
      [Markup.button.callback('0.20 Lot', 'jl_0.20'), Markup.button.callback('0.50 Lot', 'jl_0.50'), Markup.button.callback('1.00 Lot', 'jl_1.00')],
      [Markup.button.callback('❌ Batalkan', 'cmd_cancel_journal')]
    ];

    await ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: lotKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: lotKeyboard } }));
  });

  // Wizard Action: Lot chosen
  bot.action(/jl_([0-9.]+)/, async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const lot = parseFloat(ctx.match[1]);
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply('Sesi jurnal telah berakhir. Ketik /jurnal untuk mulai baru.');

    session.lot = lot;
    session.step = 'entry';
    session.timestamp = Date.now();

    const dirBadge = session.direction === 'BUY' ? '🟢 BUY' : '🔴 SELL';
    const msg = `📝 <b>JURNAL TRADE XAUUSD (Langkah 3/8 - Harga Entry)</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `📈 <b>XAUUSD</b> (${dirBadge}) | Lot: <b>${lot}</b>\n\n` +
                `Ketik harga <b>Entry</b> Anda di chat (cth: <code>2650.50</code>):\n` +
                `<i>Atau klik tombol lewati jika open market atau tanpa harga entry.</i>`;

    const skipKeyboard = [
      [Markup.button.callback('⏩ Lewati Entry Price', 'js_skip_entry')],
      [Markup.button.callback('❌ Batalkan', 'cmd_cancel_journal')]
    ];

    await ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: skipKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: skipKeyboard } }));
  });

  // Step 4: Stop Loss (SL) Step
  const promptSlStep = async (ctx: any, session: JournalSession) => {
    session.step = 'sl';
    session.timestamp = Date.now();

    const dirBadge = session.direction === 'BUY' ? '🟢 BUY' : '🔴 SELL';
    const msg = `🛑 <b>HARGA STOP LOSS / SL (Langkah 4/8)</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `📈 <b>XAUUSD</b> (${dirBadge}) | Lot: <b>${session.lot}</b>\n` +
                `🎯 Entry: <b>${session.entry && session.entry > 0 ? session.entry : 'Market Price'}</b>\n\n` +
                `Ketik harga <b>Stop Loss (SL)</b> Anda di chat (cth: <code>2645.00</code>):\n` +
                `<i>Atau klik tombol lewati jika open tanpa SL.</i>`;

    const slKeyboard = [
      [Markup.button.callback('⏩ Lewati SL', 'js_skip_sl')],
      [Markup.button.callback('❌ Batalkan', 'cmd_cancel_journal')]
    ];

    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: slKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: slKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: slKeyboard } });
    }
  };

  // Step 5: Take Profit (TP) Step
  const promptTpStep = async (ctx: any, session: JournalSession) => {
    session.step = 'tp';
    session.timestamp = Date.now();

    const dirBadge = session.direction === 'BUY' ? '🟢 BUY' : '🔴 SELL';
    const msg = `🎯 <b>HARGA TAKE PROFIT / TP (Langkah 5/8)</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `📈 <b>XAUUSD</b> (${dirBadge}) | Lot: <b>${session.lot}</b>\n` +
                `🎯 Entry: <b>${session.entry && session.entry > 0 ? session.entry : 'Market'}</b> | 🛑 SL: <b>${session.sl && session.sl > 0 ? session.sl : 'Tanpa SL'}</b>\n\n` +
                `Ketik harga <b>Take Profit (TP)</b> Anda di chat (cth: <code>2665.00</code>):\n` +
                `<i>Atau klik tombol lewati jika open tanpa TP.</i>`;

    const tpKeyboard = [
      [Markup.button.callback('⏩ Lewati TP', 'js_skip_tp')],
      [Markup.button.callback('❌ Batalkan', 'cmd_cancel_journal')]
    ];

    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: tpKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: tpKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: tpKeyboard } });
    }
  };

  // Step 6: Jam Buka / Open Time Step (WIB)
  const promptOpenTimeStep = async (ctx: any, session: JournalSession) => {
    session.step = 'open_time';
    session.timestamp = Date.now();

    const nowWib = getWibTimeAndSession();
    const dirBadge = session.direction === 'BUY' ? '🟢 BUY' : '🔴 SELL';
    const msg = `⏰ <b>JAM BUKA / ENTRY TRADE (Langkah 6/8)</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `📈 <b>XAUUSD</b> (${dirBadge}) | Lot: <b>${session.lot}</b>\n` +
                `🕒 Waktu saat ini: <b>${nowWib.timeStr} WIB</b> (${nowWib.sessionName})\n\n` +
                `Pilih tombol di bawah untuk menggunakan jam sekarang,\n` +
                `atau ketik jam buka manual di chat (format <i>HH:mm</i>, cth: <code>09:15</code>):`;

    const openTimeKeyboard = [
      [Markup.button.callback(`⏰ Gunakan Jam Sekarang (${nowWib.timeStr} WIB)`, 'js_open_time_now')],
      [Markup.button.callback('❌ Batalkan Jurnal', 'cmd_cancel_journal')]
    ];

    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: openTimeKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: openTimeKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: openTimeKeyboard } });
    }
  };

  // Step 7: Alasan Entry / Setup Reason Step
  const promptOpenNotesStep = async (ctx: any, session: JournalSession) => {
    session.step = 'notes';
    session.timestamp = Date.now();

    const dirBadge = session.direction === 'BUY' ? '🟢 BUY' : '🔴 SELL';
    const msg = `📝 <b>ALASAN ENTRY / SETUP TRADE (Langkah 7/8)</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `📈 <b>XAUUSD</b> (${dirBadge}) | Jam Buka: <b>${session.trade_time || 'Sekarang'} WIB</b>\n\n` +
                `Ketik <b>alasan open posisi</b> atau konfirmasi setup di chat\n` +
                `(cth: <i>Reject SnR H4 + Konfirmasi Candle M15</i>):\n\n` +
                `<i>Atau klik tombol lewati jika tidak ingin mencantumkan alasan:</i>`;

    const openNotesKeyboard = [
      [Markup.button.callback('⏩ Lewati Alasan Entry', 'js_skip_open_notes')],
      [Markup.button.callback('❌ Batalkan Jurnal', 'cmd_cancel_journal')]
    ];

    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: openNotesKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: openNotesKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: openNotesKeyboard } });
    }
  };

  // Step 8: Position Status Step (Running / Open vs Already Closed)
  const promptPositionStatusStep = async (ctx: any, session: JournalSession) => {
    session.step = 'position_status';
    session.timestamp = Date.now();

    const dirBadge = session.direction === 'BUY' ? '🟢 BUY' : '🔴 SELL';
    const msg = `⚡ <b>STATUS POSISI SAAT INI (Langkah 8/8)</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `📈 <b>XAUUSD</b> (${dirBadge}) | Lot: <b>${session.lot}</b>\n` +
                `🎯 Entry: <b>${session.entry && session.entry > 0 ? session.entry : 'Market'}</b> | ⏰ Jam: <b>${session.trade_time || 'Sekarang'} WIB</b>\n` +
                `🛑 SL: <b>${session.sl && session.sl > 0 ? session.sl : 'Tanpa SL'}</b> | 🎯 TP: <b>${session.tp && session.tp > 0 ? session.tp : 'Tanpa TP'}</b>\n` +
                `📝 Alasan: <i>${session.notes || 'Tanpa catatan khusus'}</i>\n\n` +
                `Apakah posisi ini <b>masih berjalan (Running) sekarang</b>,\n` +
                `atau <b>sudah selesai (Closed)</b>?`;

    const statusKeyboard = [
      [Markup.button.callback('⏳ Masih Running (Buka Posisi)', 'js_pos_running')],
      [Markup.button.callback('✅ Sudah Closed (Input Hasil)', 'js_pos_closed')],
      [Markup.button.callback('❌ Batalkan Jurnal', 'cmd_cancel_journal')]
    ];

    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: statusKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: statusKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: statusKeyboard } });
    }
  };

  // Wizard Action: Skip Entry -> go to SL
  bot.action('js_skip_entry', async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply('Sesi jurnal telah berakhir. Ketik /jurnal.');

    session.entry = 0;
    return promptSlStep(ctx, session);
  });

  // Wizard Action: Skip SL -> go to TP
  bot.action('js_skip_sl', async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply('Sesi jurnal telah berakhir. Ketik /jurnal.');

    session.sl = 0;
    return promptTpStep(ctx, session);
  });

  // Wizard Action: Skip TP -> go to Open Time
  bot.action('js_skip_tp', async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply('Sesi jurnal telah berakhir. Ketik /jurnal.');

    session.tp = 0;
    return promptOpenTimeStep(ctx, session);
  });

  // Wizard Action: Use Current Time for Open Time
  bot.action('js_open_time_now', async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply('Sesi jurnal telah berakhir. Ketik /jurnal.');

    const sess = getWibTimeAndSession();
    session.trade_time = sess.timeStr;
    session.session = sess.sessionName;
    return promptOpenNotesStep(ctx, session);
  });

  // Wizard Action: Skip Open Notes -> go to Position Status
  bot.action('js_skip_open_notes', async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply('Sesi jurnal telah berakhir. Ketik /jurnal.');

    session.notes = 'Setup Pribadi XAUUSD';
    return promptPositionStatusStep(ctx, session);
  });

  // Wizard Action: Selected [Masih Running]
  bot.action('js_pos_running', async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply('Sesi jurnal telah berakhir. Ketik /jurnal.');

    session.step = 'image_before_running';
    session.timestamp = Date.now();

    const msg = `📸 <b>CHART BEFORE - Analisis Sebelum Entry (Opsional)</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `Kirim <b>Foto Screenshot</b> analisa entry langsung di chat\n` +
                `<b>ATAU</b> tempelkan link chart <b>TradingView / Traders Casa</b> (cth: <code>https://www.tradingview.com/x/...</code> atau <code>https://app.traderscasa.com/...</code>)\n\n` +
                `<i>Atau klik tombol lewati untuk langsung mencatat posisi running:</i>`;

    const imgKeyboard = [
      [Markup.button.callback('⏩ Lewati Foto & Simpan Trade Running', 'js_save_running_now')],
      [Markup.button.callback('❌ Batalkan Jurnal', 'cmd_cancel_journal')]
    ];

    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: imgKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: imgKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: imgKeyboard } });
    }
  });

  // Wizard Action: Save Running Trade Now (from button)
  bot.action('js_save_running_now', async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply('Sesi jurnal telah berakhir. Ketik /jurnal.');
    await saveRunningTrade(ctx, telegramId, session);
  });

  // Wizard Action: Selected [Sudah Closed] -> ask for Result
  bot.action('js_pos_closed', async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply('Sesi jurnal telah berakhir. Ketik /jurnal.');

    session.step = 'result';
    session.timestamp = Date.now();

    const msg = `📝 <b>JURNAL TRADE XAUUSD (Status Hasil Selesai)</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `📈 <b>XAUUSD</b> (${session.direction}) | Lot: <b>${session.lot}</b>\n\n` +
                `Pilih status hasil dari trade ini:`;

    const resKeyboard = [
      [Markup.button.callback('🏆 WIN (Profit)', 'jr_WIN'), Markup.button.callback('❌ LOSS (Rugi)', 'jr_LOSS')],
      [
        Markup.button.callback('⚖️ BE+ (+Small Profit)', 'jr_BE_PLUS'),
        Markup.button.callback('⚖️ BE (Impas 0)', 'jr_BE'),
        Markup.button.callback('⚖️ BE- (-Small Loss)', 'jr_BE_MINUS')
      ],
      [Markup.button.callback('❌ Batalkan', 'cmd_cancel_journal')]
    ];

    await ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: resKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: resKeyboard } }));
  });

  // Wizard Action: Result status chosen (for closed trade)
  bot.action(/jr_(WIN|LOSS|BE|BE_PLUS|BE_MINUS)/, async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const rawRes = ctx.match[1];
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply('Sesi jurnal telah berakhir. Ketik /jurnal.');

    let mappedRes = 'WIN';
    if (rawRes === 'BE_PLUS') mappedRes = 'BE+';
    else if (rawRes === 'BE_MINUS') mappedRes = 'BE-';
    else if (rawRes === 'BE') mappedRes = 'BE';
    else if (rawRes === 'LOSS') mappedRes = 'LOSS';

    session.result = mappedRes as any;
    session.timestamp = Date.now();

    if (mappedRes === 'BE') {
      session.pnl = 0;
      return promptCloseTimeStep(ctx, session);
    }

    session.step = 'pnl';
    let statusLabel = '🏆 <b>WIN (Profit)</b>';
    if (mappedRes === 'BE+') statusLabel = '⚖️ <b>BE+ (Profit Tipis Sesuai Batas BE)</b>';
    else if (mappedRes === 'BE-') statusLabel = '⚖️ <b>BE- (Loss Tipis Sesuai Batas BE)</b>';
    else if (mappedRes === 'LOSS') statusLabel = '❌ <b>LOSS (Rugi)</b>';

    const msg = `💵 <b>JURNAL TRADE XAUUSD (Realized P/L)</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `Status: ${statusLabel}\n\n` +
                `Ketik nominal Realized P/L dalam USD / USC di chat:\n` +
                `• Contoh jika untung: <code>+125.50</code> atau <code>+5.00</code>\n` +
                `• Contoh jika rugi: <code>-45.00</code> atau <code>-5.00</code>`;

    await ctx.editMessageText(msg, { parse_mode: 'HTML' }).catch(() => ctx.reply(msg, { parse_mode: 'HTML' }));
  });

  // Step for Closed Trade: Jam Tutup / Close Time Step (WIB)
  const promptCloseTimeStep = async (ctx: any, session: JournalSession) => {
    session.step = 'close_time';
    session.timestamp = Date.now();

    const nowWib = getWibTimeAndSession();
    const msg = `⏰ <b>JAM SELESAI / TUTUP TRADE (Close Time)</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `🕒 Waktu saat ini: <b>${nowWib.timeStr} WIB</b> (${nowWib.sessionName})\n\n` +
                `Pilih tombol di bawah untuk menggunakan jam sekarang,\n` +
                `atau ketik jam tutup manual di chat (format <i>HH:mm</i>, cth: <code>17:30</code>):`;

    const timeKeyboard = [
      [Markup.button.callback(`⏰ Gunakan Jam Sekarang (${nowWib.timeStr} WIB)`, 'js_close_time_now')],
      [Markup.button.callback('❌ Batalkan Jurnal', 'cmd_cancel_journal')]
    ];

    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: timeKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: timeKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: timeKeyboard } });
    }
  };

  bot.action('js_close_time_now', async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply('Sesi jurnal telah berakhir. Ketik /jurnal.');

    const sess = getWibTimeAndSession();
    session.close_time = sess.timeStr;
    return promptCloseNotesStep(ctx, session);
  });

  // Step for Closed Trade: Alasan Tutup / Evaluasi Step (Optional)
  const promptCloseNotesStep = async (ctx: any, session: JournalSession) => {
    session.step = 'close_notes';
    session.timestamp = Date.now();

    const msg = `📝 <b>ALASAN CLOSE / EVALUASI HASIL (Opsional)</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `Ketik alasan penutupan trade ini di chat\n` +
                `(cth: <i>Kena TP 1</i> atau <i>Manual cut karena news High Impact</i>):\n\n` +
                `<i>Atau klik tombol lewati jika tidak ingin mengisi:</i>`;

    const closeNotesKeyboard = [
      [Markup.button.callback('⏩ Lewati Alasan Close', 'js_skip_close_notes')],
      [Markup.button.callback('❌ Batalkan Jurnal', 'cmd_cancel_journal')]
    ];

    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: closeNotesKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: closeNotesKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: closeNotesKeyboard } });
    }
  };

  bot.action('js_skip_close_notes', async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply('Sesi jurnal telah berakhir. Ketik /jurnal.');

    session.close_notes = '';
    return promptBeforeImageStep(ctx, session);
  });

  // Chart Before Step (Photo Upload OR TradingView URL)
  const promptBeforeImageStep = async (ctx: any, session: JournalSession) => {
    session.step = 'image_before';
    session.timestamp = Date.now();

    const msg = `📸 <b>CHART BEFORE - Analisis Sebelum Entry (Opsional)</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `Kirim <b>Foto Screenshot</b> analisa sebelum entry langsung di chat\n` +
                `<b>ATAU</b> tempelkan link chart <b>TradingView / Traders Casa</b> (cth: <code>https://www.tradingview.com/x/...</code> atau <code>https://app.traderscasa.com/...</code>)\n\n` +
                `<i>Atau klik tombol lewati:</i>`;

    const imgKeyboard = [
      [Markup.button.callback('⏩ Lewati Foto Before', 'js_skip_before')],
      [Markup.button.callback('❌ Batalkan Jurnal', 'cmd_cancel_journal')]
    ];

    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: imgKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: imgKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: imgKeyboard } });
    }
  };

  bot.action('js_skip_before', async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply('Sesi jurnal telah berakhir. Ketik /jurnal.');
    session.image_before = '';
    return promptAfterImageStep(ctx, session);
  });

  // Chart After Step (Photo Upload OR TradingView URL)
  const promptAfterImageStep = async (ctx: any, session: JournalSession) => {
    session.step = 'image_after';
    session.timestamp = Date.now();

    const msg = `📸 <b>CHART AFTER - Hasil Sesudah Selesai (Opsional)</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `Kirim <b>Foto Screenshot</b> hasil trade langsung di chat\n` +
                `<b>ATAU</b> tempelkan link chart <b>TradingView / Traders Casa</b> (cth: <code>https://www.tradingview.com/x/...</code> atau <code>https://app.traderscasa.com/...</code>)\n\n` +
                `<i>Atau klik tombol lewati untuk langsung menyelesaikan & simpan:</i>`;

    const imgKeyboard = [
      [Markup.button.callback('⏩ Lewati & Simpan Trade', 'js_save_trade')],
      [Markup.button.callback('❌ Batalkan Jurnal', 'cmd_cancel_journal')]
    ];

    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: imgKeyboard } }).catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: imgKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: imgKeyboard } });
    }
  };

  bot.action('js_skip_after', async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply('Sesi jurnal telah berakhir. Ketik /jurnal.');
    session.image_after = '';
    return completeInteractiveJournal(ctx, telegramId, session);
  });

  bot.action('js_save_trade', async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const telegramId = ctx.from?.id?.toString();
    const session = journalSessions.get(telegramId);
    if (!session) return ctx.reply('Sesi jurnal telah berakhir. Ketik /jurnal.');
    await completeInteractiveJournal(ctx, telegramId, session);
  });

  // Cancel Wizard
  bot.action('cmd_cancel_journal', async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const telegramId = ctx.from?.id?.toString();
    if (telegramId) journalSessions.delete(telegramId);
    await ctx.editMessageText('❌ Pencatatan jurnal dibatalkan.', {
      reply_markup: {
        inline_keyboard: [[{ text: '📱 Buka Menu', callback_data: 'cmd_menu' }]]
      }
    }).catch(() => ctx.reply('Pencatatan jurnal dibatalkan.'));
  });

  // Save running trade when user marks trade as [Masih Running]
  const saveRunningTrade = async (ctx: any, telegramId: string, s: JournalSession) => {
    try {
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return ctx.reply('❌ Akun tidak ditemukan.');

      journalSessions.delete(telegramId);

      const pair = 'XAUUSD';
      const direction = s.direction || 'BUY';
      const lot = s.lot || 0.01;
      const entry = s.entry || 0;
      const sl = s.sl || 0;
      const tp = s.tp || 0;
      const setup = 'Setup Pribadi';
      const mode = user.current_mode || 'backtest';

      const sess = getWibTimeAndSession(s.trade_time);
      const rawTvBefore = s.tv_before || (s.image_before && !s.image_before.startsWith('data:') ? s.image_before : null);
      const finalBefore = s.image_before ? normalizeTradingViewUrl(s.image_before) : null;
      const cleanReason = (s.notes && s.notes.trim()) ? s.notes.trim() : null;
      const finalNotes = cleanReason || 'Posisi Running XAUUSD';

      const insertRes = await db.execute({
        sql: `INSERT INTO trades (
          user_id, pair, direction, setup_name, entry_price, sl, tp,
          account_balance, position_size, result, realized_pl, pips,
          anxiety_level, notes, reason, image, image_url, image_before, image_after,
          tv_before, tv_after, has_image, run_mode,
          session, trade_time, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
        args: [
          user.id, pair, direction, setup, entry, sl, tp,
          0, lot, 'Pending', 0, 0,
          2, finalNotes, cleanReason,
          finalBefore || null,
          rawTvBefore || finalBefore || null,
          finalBefore,
          null,
          rawTvBefore,
          null,
          (finalBefore || rawTvBefore) ? 1 : 0,
          mode,
          sess.sessionName,
          sess.timeStr
        ]
      });

      const tradeId = Number(insertRes.lastInsertRowid);
      const dirBadge = direction === 'BUY' ? '🟢 BUY' : '🔴 SELL';

      const card =
        `⏳ <b>POSISI TRADE RUNNING BERHASIL DICATAT!</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `🆔 <b>Trade ID:</b> <code>#${tradeId}</code>\n` +
        `👤 <b>Akun:</b> <code>${user.username}</code> (${mode})\n` +
        `📈 <b>Pair:</b> <b>XAUUSD</b> (${dirBadge})\n` +
        `📦 <b>Lot:</b> <b>${lot}</b>\n` +
        (entry > 0 ? `🎯 <b>Entry Price:</b> <code>${entry}</code>\n` : `🎯 <b>Entry Price:</b> <i>Market Execution</i>\n`) +
        (sl > 0 ? `🛑 <b>Stop Loss:</b> <code>${sl}</code>\n` : `🛑 <b>Stop Loss:</b> <i>Tanpa SL</i>\n`) +
        (tp > 0 ? `🎯 <b>Take Profit:</b> <code>${tp}</code>\n` : `🎯 <b>Take Profit:</b> <i>Tanpa TP</i>\n`) +
        `⏰ <b>Waktu Buka:</b> <b>${sess.timeStr} WIB</b> (${sess.sessionDisplay})\n` +
        (cleanReason ? `📝 <b>Alasan Entry:</b> <i>${escapeHtml(cleanReason)}</i>\n` : '') +
        `📸 <b>Chart Before:</b> ${finalBefore ? '✅ Terlampir' : '—'}\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `💡 <b>PANDUAN PENUTUPAN SORE / MALAM:</b>\n` +
        `Nanti saat posisi ini sudah selesai/ditutup (kena TP/SL atau manual close):\n` +
        `👉 Cukup ketik: <code>/closed</code>\n` +
        `Atau klik tombol <b>[⚡ Tutup Trade Ini]</b> di bawah!`;

      const btns = [
        [Markup.button.callback(`⚡ Tutup Trade Ini (#${tradeId})`, `cls_start_${tradeId}`)],
        [Markup.button.callback('⏳ Lihat Semua Running', 'cmd_running'), Markup.button.callback('📱 Menu Utama', 'cmd_menu')]
      ];

      if (ctx.callbackQuery) {
        await ctx.editMessageText(card, { parse_mode: 'HTML', reply_markup: { inline_keyboard: btns } })
          .catch(() => ctx.reply(card, { parse_mode: 'HTML', reply_markup: { inline_keyboard: btns } }));
      } else {
        await ctx.reply(card, { parse_mode: 'HTML', reply_markup: { inline_keyboard: btns } });
      }
    } catch (e) {
      console.error('saveRunningTrade error:', e);
      await ctx.reply('❌ Terjadi kesalahan saat menyimpan trade running.');
    }
  };

  // Complete and save interactive trade
  const completeInteractiveJournal = async (ctx: any, telegramId: string, s: JournalSession) => {
    try {
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return ctx.reply('❌ Akun tidak ditemukan.');

      journalSessions.delete(telegramId);

      const pair = 'XAUUSD';
      const direction = s.direction || 'BUY';
      const lot = s.lot || 0.01;
      const entry = s.entry || 0;
      const sl = s.sl || 0;
      const tp = s.tp || 0;
      const result = s.result || 'WIN';
      const pnl = s.pnl || 0;
      const setup = 'Setup Pribadi';
      const mode = user.current_mode || 'backtest';
      const upperRes = result.toUpperCase();
      const isWinOrBePlus = upperRes === 'WIN' || upperRes === 'BE+';
      const isNano = user?.currency === 'NANO';
      const pips = (upperRes === 'BE' && pnl === 0)
        ? 0
        : calculatePips(pair, entry, tp, pnl, lot, isWinOrBePlus, isNano);

      const openSess = getWibTimeAndSession(s.trade_time);
      const closeSess = getWibTimeAndSession(s.close_time || openSess.timeStr);
      const rawTvBefore = s.tv_before || (s.image_before && !s.image_before.startsWith('data:') ? s.image_before : null);
      const rawTvAfter = s.tv_after || (s.image_after && !s.image_after.startsWith('data:') ? s.image_after : null);
      const finalBefore = s.image_before ? normalizeTradingViewUrl(s.image_before) : null;
      const finalAfter = s.image_after ? normalizeTradingViewUrl(s.image_after) : null;
      const primaryImg = finalBefore || finalAfter || null;
      const primaryUrl = rawTvBefore || rawTvAfter || primaryImg || null;

      const cleanReason = (s.notes && s.notes.trim() && s.notes.trim() !== 'Setup Pribadi XAUUSD') ? s.notes.trim() : null;
      let finalNotes = cleanReason || 'Setup Pribadi XAUUSD';
      if (s.close_notes && s.close_notes.trim()) {
        finalNotes = `${finalNotes} | Close: ${s.close_notes.trim()}`;
      }

      const insertRes = await db.execute({
        sql: `INSERT INTO trades (
          user_id, pair, direction, setup_name, entry_price, sl, tp,
          account_balance, position_size, result, realized_pl, pips,
          anxiety_level, notes, reason, image, image_url, image_before, image_after,
          tv_before, tv_after, has_image, run_mode,
          session, trade_time, close_time, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
        args: [
          user.id, pair, direction, setup, entry, sl, tp,
          0, lot, result, pnl, pips,
          2, finalNotes, cleanReason,
          primaryImg,
          primaryUrl,
          finalBefore,
          finalAfter,
          rawTvBefore,
          rawTvAfter,
          (primaryImg || primaryUrl) ? 1 : 0,
          mode,
          openSess.sessionName,
          openSess.timeStr,
          closeSess.timeStr
        ]
      });

      const tradeId = insertRes.lastInsertRowid;
      const equityData = await getUserEquityData(user.id, user);

      const isCent = user?.currency === 'USC' || isNano;
      const sym = isCent ? '¢' : (user?.currency === 'IDR' ? 'Rp ' : '$');
      const signPL = pnl >= 0 ? '+' : '';
      const signPips = pips >= 0 ? '+' : '';

      let statusBadge = '🏆 <b>WIN (Profit)</b>';
      if (upperRes === 'BE+') statusBadge = '⚖️ <b>BE+ (Profit Tipis)</b>';
      else if (upperRes === 'BE') statusBadge = '⚖️ <b>BE (Break Even Impas)</b>';
      else if (upperRes === 'BE-') statusBadge = '⚖️ <b>BE- (Loss Tipis)</b>';
      else if (upperRes === 'LOSS') statusBadge = '❌ <b>LOSS (Rugi)</b>';

      const card = `✅ <b>TRADE XAUUSD BERHASIL DICATAT!</b>\n` +
                   `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                   `🆔 <b>Trade ID:</b> #${tradeId}\n` +
                   `👤 <b>Akun:</b> <code>${user.username}</code> (${mode})\n` +
                   `📈 <b>Pair:</b> <b>XAUUSD</b> (${direction === 'BUY' ? '🟢 BUY' : '🔴 SELL'})\n` +
                   `📦 <b>Lot Size:</b> <b>${lot}</b>\n` +
                   (entry > 0 ? `🎯 <b>Entry:</b> <code>${entry}</code>\n` : '') +
                   (sl > 0 ? `🛑 <b>SL:</b> <code>${sl}</code> | 🎯 <b>TP:</b> <code>${tp}</code>\n` : '') +
                   `⏰ <b>Jam Buka:</b> <b>${openSess.timeStr} WIB</b> (${openSess.sessionDisplay})\n` +
                   `⏰ <b>Jam Tutup:</b> <b>${closeSess.timeStr} WIB</b>\n` +
                   `🏆 <b>Status:</b> ${statusBadge}\n` +
                   `💵 <b>Realized P/L:</b> <b>${signPL}${sym}${pnl.toFixed(2)}</b>\n` +
                   `📏 <b>Pips:</b> <b>${signPips}${pips} Pips</b>\n` +
                   (cleanReason ? `📝 <b>Alasan Entry:</b> <i>${escapeHtml(cleanReason)}</i>\n` : '') +
                   (s.close_notes ? `📝 <b>Alasan Close:</b> <i>${escapeHtml(s.close_notes)}</i>\n` : '') +
                   `📸 <b>Chart Before:</b> ${finalBefore ? '✅ Terlampir' : '—'}\n` +
                   `📸 <b>Chart After:</b> ${finalAfter ? '✅ Terlampir' : '—'}\n` +
                   `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                   `⚡ <b>Equity Terkini:</b> <b>${sym}${equityData.currentEquity.toFixed(2)}</b>\n` +
                   `🌐 <b>Web:</b> <a href="https://jalu-trading-jurnal.vercel.app/">jalu-trading-jurnal.vercel.app</a>\n` +
                   `<i>Data tersinkronisasi ke Galeri Before-After Web! ✨</i>`;

      const doneKeyboard = [
        [Markup.button.url('🌐 Buka di Web Dashboard', 'https://jalu-trading-jurnal.vercel.app/')],
        [Markup.button.callback('📝 Jurnal Lagi', 'cmd_start_journal'), Markup.button.callback('📑 Rekap Hari Ini', 'cmd_rekap')],
        [Markup.button.callback('💰 Cek Saldo', 'cmd_saldo'), Markup.button.callback('📱 Menu Utama', 'cmd_menu')]
      ];

      if (ctx.callbackQuery) {
        await ctx.editMessageText(card, { parse_mode: 'HTML', reply_markup: { inline_keyboard: doneKeyboard } }).catch(() => ctx.reply(card, { parse_mode: 'HTML', reply_markup: { inline_keyboard: doneKeyboard } }));
      } else {
        await ctx.reply(card, { parse_mode: 'HTML', reply_markup: { inline_keyboard: doneKeyboard } });
      }
    } catch (e) {
      console.error("completeInteractiveJournal error:", e);
      await ctx.reply('❌ Terjadi kesalahan saat menyimpan trade.');
    }
  };

  // ONE-LINE QUICK JOURNALING COMMANDS: /quick, /q, /buy, /sell
  const handleQuickTrade = async (ctx: any, forcedDirection?: 'BUY' | 'SELL') => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);

      const rawText = (ctx.message?.text || '').trim();
      const tokens = rawText.split(/\s+/).slice(1); // omit command

      if (tokens.length === 0) {
        const helpMsg =
          `⚡ <b>FORMAT PENCATATAN TRADE CEPAT (/quick, /buy, /sell)</b>\n` +
          `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
          `Catat trade 1 baris lengkap dengan <b>Smart BE (WIN, BE+, BE, BE-, LOSS)</b>, <b>Alasan Entry</b>, serta hingga <b>2 link chart (Before & After)</b>!\n\n` +
          `1️⃣ <b>Shortcut /buy & /sell (5 Kategori Outcome):</b>\n` +
          `• <code>/sell XAUUSD 0.83 +60</code> <i>(Otomatis WIN)</i>\n` +
          `• <code>/sell XAUUSD 0.83 +5 BE+</code> <i>(Profit tipis BE+)</i>\n` +
          `• <code>/sell XAUUSD 0.83 0 BE</code> <i>(Break Even impas)</i>\n` +
          `• <code>/sell XAUUSD 0.83 -5 BE-</code> <i>(Loss tipis BE-)</i>\n` +
          `• <code>/sell XAUUSD 0.83 -30</code> <i>(Otomatis LOSS)</i>\n\n` +
          `2️⃣ <b>Dengan Alasan + Link Before-After (TradingView / Traders Casa):</b>\n` +
          `• <code>/buy XAUUSD 0.25 +120 WIN PC M5 SND Retest https://www.tradingview.com/x/xxxx/ https://www.tradingview.com/x/yyyy/</code>\n\n` +
          `3️⃣ <b>Posisi Masih Berjalan (Running):</b>\n` +
          `• <code>/buy XAUUSD 0.10 entry=2650 sl=2645 tp=2665 RUNNING Sweep M15</code>\n\n` +
          `💡 <i>Tips:</i> Link ke-1 otomatis masuk <b>Chart Before</b>, link ke-2 masuk <b>Chart After</b>, dan langsung tampil di Modal Galeri Web!`;
        return ctx.reply(helpMsg, { parse_mode: 'HTML' });
      }

      // Smart parsing of tokens
      let pair = 'XAUUSD';
      let direction: 'BUY' | 'SELL' = forcedDirection || 'BUY';
      let lot = 0.01;
      let explicitLot = false;
      let entry = 0;
      let sl = 0;
      let tp = 0;
      let pnl = 0;
      let explicitPnl = false;
      let result = 'WIN';
      let explicitResult = false;
      let tvBeforeRaw: string | null = null;
      let tvAfterRaw: string | null = null;
      const notesArr: string[] = [];

      const assignChartLink = (rawUrl: string) => {
        let clean = rawUrl.trim();
        if (!clean.startsWith('http://') && !clean.startsWith('https://')) {
          clean = `https://${clean}`;
        }
        if (!tvBeforeRaw) tvBeforeRaw = clean;
        else if (!tvAfterRaw) tvAfterRaw = clean;
      };

      for (let i = 0; i < tokens.length; i++) {
        const rawToken = tokens[i];
        const lower = rawToken.toLowerCase();
        const t = rawToken.toUpperCase();

        // Explicit chart link prefixes
        if (lower.startsWith('before=')) {
          const val = rawToken.slice(7).trim();
          if (val) tvBeforeRaw = val.startsWith('http') ? val : `https://${val}`;
          continue;
        }
        if (lower.startsWith('after=')) {
          const val = rawToken.slice(6).trim();
          if (val) tvAfterRaw = val.startsWith('http') ? val : `https://${val}`;
          continue;
        }
        if (lower.startsWith('img=') || lower.startsWith('image=')) {
          const val = rawToken.split('=').slice(1).join('=').trim();
          if (val) assignChartLink(val);
          continue;
        }

        // Plain Chart URL (TradingView / Traders Casa / general HTTP URL)
        if (
          rawToken.startsWith('http://') ||
          rawToken.startsWith('https://') ||
          lower.includes('tradingview.com/') ||
          lower.includes('traderscasa.com/')
        ) {
          assignChartLink(rawToken);
          continue;
        }

        // Direction
        if (t === 'BUY' || t === 'LONG' || t === 'B') {
          direction = 'BUY';
          continue;
        }
        if (t === 'SELL' || t === 'SHORT' || t === 'S') {
          direction = 'SELL';
          continue;
        }

        // Result status (Explicit Outcome Tags)
        if (t === 'WIN' || t === 'PROFIT' || t === 'W') {
          result = 'WIN';
          explicitResult = true;
          continue;
        }
        if (t === 'LOSS' || t === 'LOSE' || t === 'RUGI' || t === 'MC' || t === 'L') {
          result = 'LOSS';
          explicitResult = true;
          continue;
        }
        if (t === 'BE+' || t === 'BEPLUS' || t === 'BE_PLUS' || t === '+BE') {
          result = 'BE+';
          explicitResult = true;
          continue;
        }
        if (t === 'BE-' || t === 'BEMINUS' || t === 'BE_MINUS' || t === '-BE') {
          result = 'BE-';
          explicitResult = true;
          continue;
        }
        if (t === 'BE' || t === 'BREAKEVEN' || t === 'EVEN' || t === 'IMPAS') {
          result = 'BE';
          explicitResult = true;
          continue;
        }
        if (t === 'RUNNING' || t === 'OPEN' || t === 'PENDING') {
          result = 'Pending';
          pnl = 0;
          explicitResult = true;
          continue;
        }

        // SL & TP keywords: sl=2640 tp=2670
        if (lower.startsWith('sl=')) {
          sl = parseFloat(rawToken.slice(3)) || 0;
          continue;
        }
        if (lower.startsWith('tp=')) {
          tp = parseFloat(rawToken.slice(3)) || 0;
          continue;
        }
        if (lower.startsWith('entry=')) {
          entry = parseFloat(rawToken.slice(6)) || 0;
          continue;
        }

        // PNL with sign (+60, -30, +5, -5, +0, -0)
        if (/^[+-]\d+(\.\d+)?$/.test(rawToken)) {
          pnl = parseFloat(rawToken);
          explicitPnl = true;
          continue;
        }

        // Check if token looks like a forex / crypto pair
        if (/^[A-Z]{6}$/.test(t) || t === 'GOLD' || t === 'BTC' || t === 'ETH' || t === 'US30' || t === 'NAS100') {
          pair = t === 'GOLD' ? 'XAUUSD' : (t === 'BTC' ? 'BTCUSD' : t);
          continue;
        }

        // Numbers detection (Lot, Gold price, or unsigned PnL)
        const cleanNum = rawToken.replace('$', '').replace('¢', '');
        const num = parseFloat(cleanNum);
        if (!isNaN(num)) {
          if (!explicitLot && num > 0 && num <= 100 && (rawToken.includes('.') || num <= 1)) {
            lot = num;
            explicitLot = true;
            continue;
          }
          if (entry === 0 && num > 100) {
            entry = num;
            continue;
          }
          if (!explicitPnl) {
            pnl = num;
            explicitPnl = true;
            continue;
          }
        }

        // Any other non-numerical token is part of reason/notes
        notesArr.push(rawToken);
      }

      // Determine outcome: Respect explicit result, otherwise classify by PnL vs tolerance
      const tolerance = Number(user.be_tolerance) || 1.0;

      if (!explicitResult) {
        if (result !== 'Pending') {
          if (pnl >= tolerance) {
            result = 'WIN';
          } else if (pnl > 0.0001 && pnl < tolerance) {
            result = 'BE+';
          } else if (Math.abs(pnl) <= 0.0001) {
            result = 'BE';
          } else if (pnl < -0.0001 && pnl >= -tolerance) {
            result = 'BE-';
          } else {
            result = 'LOSS';
          }
        }
      } else {
        // Explicit outcome provided by user: Align PnL sign
        if (result === 'WIN' && pnl < 0) pnl = Math.abs(pnl);
        if (result === 'LOSS' && pnl > 0) pnl = -pnl;
        if (result === 'BE+' && pnl < 0) pnl = Math.abs(pnl);
        if (result === 'BE-' && pnl > 0) pnl = -pnl;
        if (result === 'BE' && !explicitPnl) pnl = 0;
      }

      const cleanReason = notesArr.length > 0 ? notesArr.join(' ').trim() : null;
      const setupName = cleanReason || 'Quick Telegram Trade';
      const mode = user.current_mode || 'backtest';
      const isWinOrBePlus = result === 'WIN' || result === 'BE+';
      const isNano = user?.currency === 'NANO';
      const isCent = user?.currency === 'USC' || isNano;
      const sym = isCent ? '¢' : (user?.currency === 'IDR' ? 'Rp ' : '$');

      const pips = (result === 'BE' && pnl === 0) || result === 'Pending'
        ? 0
        : calculatePips(pair, entry, tp, pnl, lot, isWinOrBePlus, isNano);

      const sess = getWibTimeAndSession();
      const imgBefore = tvBeforeRaw ? normalizeTradingViewUrl(tvBeforeRaw) : null;
      const imgAfter = tvAfterRaw ? normalizeTradingViewUrl(tvAfterRaw) : null;
      const primaryImg = imgBefore || imgAfter || null;
      const primaryUrl = tvBeforeRaw || tvAfterRaw || null;
      const hasImg = (primaryImg || primaryUrl) ? 1 : 0;

      const ins = await db.execute({
        sql: `INSERT INTO trades (
          user_id, pair, direction, setup_name, entry_price, sl, tp,
          account_balance, position_size, result, realized_pl, pips,
          anxiety_level, notes, reason, image, image_url, image_before, image_after,
          tv_before, tv_after, has_image, run_mode,
          session, trade_time, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
        args: [
          user.id, pair, direction, setupName, entry, sl, tp,
          0, lot, result, pnl, pips,
          2, setupName, cleanReason, primaryImg, primaryUrl, imgBefore, imgAfter,
          tvBeforeRaw, tvAfterRaw, hasImg, mode,
          sess.sessionName, sess.timeStr
        ]
      });

      const tradeId = ins.lastInsertRowid;
      const s = await getUserEquityData(user.id, user);

      const signPL = pnl >= 0 ? '+' : '';
      const signPips = pips >= 0 ? '+' : '';

      let resultBadge = '🏆 <b>WIN (Profit)</b>';
      if (result === 'BE+') resultBadge = '⚖️ <b>BE+ (Profit Tipis)</b>';
      else if (result === 'BE') resultBadge = '⚖️ <b>BE (Break Even Impas)</b>';
      else if (result === 'BE-') resultBadge = '⚖️ <b>BE- (Loss Tipis)</b>';
      else if (result === 'LOSS') resultBadge = '❌ <b>LOSS (Rugi)</b>';
      else if (result === 'Pending') resultBadge = '⏳ <b>RUNNING (Posisi Terbuka)</b>';

      const msg = `⚡ <b>[QUICK TRADE RECORDED]</b>\n` +
                  `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                  `🆔 <b>ID:</b> #${tradeId} | 👤 <b>Akun:</b> <code>${user.username}</code> (${mode})\n` +
                  `📈 <b>Pair:</b> <b>${pair}</b> (${direction === 'BUY' ? '🟢 BUY' : '🔴 SELL'})\n` +
                  `📦 <b>Lot Size:</b> <b>${lot}</b>\n` +
                  (entry > 0 ? `🎯 <b>Entry:</b> <code>${entry}</code>\n` : '') +
                  (sl > 0 ? `🛑 <b>SL:</b> <code>${sl}</code> | ` : '') +
                  (tp > 0 ? `🎯 <b>TP:</b> <code>${tp}</code>\n` : (sl > 0 ? '\n' : '')) +
                  `🕒 <b>Waktu:</b> <b>${sess.timeStr} WIB</b> (${sess.sessionBadge})\n` +
                  `🏆 <b>Status Outcome:</b> ${resultBadge}\n` +
                  `💵 <b>Realized P/L:</b> <b>${signPL}${sym}${pnl.toFixed(2)}</b>\n` +
                  `📏 <b>Pips:</b> <b>${signPips}${pips} Pips</b>\n` +
                  (cleanReason ? `📝 <b>Alasan Entry:</b> <i>${escapeHtml(cleanReason)}</i>\n` : `🎯 <b>Setup:</b> <i>${escapeHtml(setupName)}</i>\n`) +
                  (imgBefore ? `📸 <b>Chart Before:</b> ✅ Terlampir\n` : '') +
                  (imgAfter ? `📸 <b>Chart After:</b> ✅ Terlampir\n` : '') +
                  `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                  `⚡ <b>Equity Terkini:</b> <b>${sym}${s.currentEquity.toFixed(2)}</b>\n` +
                  `🌐 <i>Data & galeri chart langsung tersinkron ke Web JURNALKU!</i>`;

      const quickKeys = [
        [Markup.button.callback('📑 Rekap Smart BE', 'cmd_rekap'), Markup.button.callback('💰 Cek Saldo', 'cmd_saldo')],
        [Markup.button.callback('📝 Jurnal Lagi', 'cmd_start_journal'), Markup.button.callback('↩️ Hapus Trade Ini', 'cmd_undo')]
      ];

      await ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: quickKeys } });
    } catch (e) {
      console.error("Quick trade error:", e);
      await ctx.reply('❌ Terjadi kesalahan saat mencatat quick trade.');
    }
  };

  bot.command(['quick', 'q'], (ctx) => handleQuickTrade(ctx));
  bot.command('buy', (ctx) => handleQuickTrade(ctx, 'BUY'));
  bot.command('sell', (ctx) => handleQuickTrade(ctx, 'SELL'));

  // BULK TRADE JOURNALING COMMANDS: /bulk, /batch, /jurnalbulk, /multitrade
  const handleBulkTrades = async (ctx: any) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);

      const rawText = (ctx.message?.text || '').trim();
      const rawLines = rawText
        .split('\n')
        .map((l: string) => l.trim())
        .filter((l: string) => l.length > 0);

      // Clean lines: strip command if on first line
      const lines: string[] = [];
      for (let i = 0; i < rawLines.length; i++) {
        const line = rawLines[i];
        if (i === 0 && line.startsWith('/')) {
          const stripped = line.replace(/^\/\w+(@\w+)?\s*/i, '').trim();
          if (stripped.length > 0) {
            lines.push(stripped);
          }
        } else {
          lines.push(line);
        }
      }

      // If no trade lines provided, send interactive guide & instant copy-paste templates
      if (lines.length === 0) {
        const isNano = user.currency === 'NANO';
        const isCent = user.currency === 'USC' || isNano;
        const sym = isCent ? '¢' : (user.currency === 'IDR' ? 'Rp ' : '$');

        const guideMsg =
          `🚀 <b>JURNAL TRADE BULK CEPAT (/bulk)</b>\n` +
          `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
          `Catat banyak posisi trade sekaligus dalam 1 pesan! Mendukung <b>Alasan Entry</b>, link chart <b>Before-After (TradingView / Traders Casa)</b>, dan <b>Jam/Tanggal Entry (WIB)</b>.\n\n` +
          `📋 <b>Format Lengkap 9 Kolom (Pemisah <code>|</code>):</b>\n` +
          `<code>PAIR | TYPE | LOT | PNL | STATUS | REASON | TV_BEFORE | TV_AFTER | TIMESTAMP</code>\n\n` +
          `📌 <b>Contoh 1 (9 Kolom Lengkap + Jam/Tanggal Entry):</b>\n` +
          `<code>/bulk\n` +
          `XAUUSD | SELL | 0.27 | +24.30 | WIN | PC M5 + SND retest | https://www.tradingview.com/x/xxxx/ | https://www.tradingview.com/x/yyyy/ | 2026-11-25 21:30\n` +
          `XAUUSD | BUY | 0.15 | -12.50 | LOSS | Sweep low gagal | https://www.tradingview.com/x/aaaa/ | https://www.tradingview.com/x/bbbb/ | 15:45</code>\n\n` +
          `📌 <b>Contoh 2 (Format Cepat / Shortcut):</b>\n` +
          `<code>/bulk\n` +
          `XAUUSD BUY 0.05 +120 WIN Retest H1\n` +
          `BUY 0.05 +80\n` +
          `SELL 0.10 -40 BE-</code>\n\n` +
          `🕒 <b>Format Kolom ke-9 (<code>TIMESTAMP</code> opsional):</b>\n` +
          `• <code>YYYY-MM-DD HH:mm</code> (misal <code>2026-11-25 21:30</code>)\n` +
          `• Atau <code>HH:mm</code> saja (misal <code>21:30</code> — otomatis digabung tanggal WIB hari ini)\n` +
          `• Jika dikosongkan, otomatis memakai waktu saat ini.\n\n` +
          `💡 <i>Tips:</i> Kolom <code>REASON</code>, <code>TV_BEFORE</code>, <code>TV_AFTER</code>, dan <code>TIMESTAMP</code> bersifat opsional. Link TradingView otomatis tampil di Galeri Before-After Web!`;

        const btns = [
          [Markup.button.callback('⚡ Catat 1 Trade (/quick)', 'cmd_start_journal'), Markup.button.callback('💰 Cek Saldo', 'cmd_saldo')],
          [Markup.button.callback('📱 Menu Utama', 'cmd_menu')]
        ];
        return sendOrEdit(ctx, guideMsg, false, btns);
      }

      // Parse every trade line
      const parsedTrades: ParsedTradeLine[] = [];
      const failedLines: string[] = [];

      for (const line of lines) {
        const item = parseBulkTradeLine(line);
        if (item) {
          parsedTrades.push(item);
        } else {
          failedLines.push(line);
        }
      }

      if (parsedTrades.length === 0) {
        return ctx.reply(
          `❌ <b>Format Trade Tidak Terbaca</b>\n` +
          `Pastikan setiap baris berisi arah posisi (BUY/SELL), lot, dan nominal P/L.\n\n` +
          `Contoh:\n<code>/bulk\nXAUUSD | SELL | 0.27 | +24.30 | WIN | PC M5 + SND retest | https://www.tradingview.com/x/xxxx/ | https://www.tradingview.com/x/yyyy/ | 2026-11-25 21:30</code>`,
          { parse_mode: 'HTML' }
        );
      }

      // Insert all trades into DB
      const mode = user.current_mode || 'live';
      const isNano = user.currency === 'NANO';
      const isCent = user.currency === 'USC' || isNano;
      const sym = isCent ? '¢' : (user.currency === 'IDR' ? 'Rp ' : '$');
      const sess = getWibTimeAndSession();

      const createdIds: number[] = [];
      let batchPL = 0;
      let batchWins = 0;
      let batchLosses = 0;
      let batchBEs = 0;
      let batchPips = 0;

      for (const t of parsedTrades) {
        const isWin = t.result === 'WIN';
        const safeLot = Number.isFinite(t.lot) && t.lot > 0 ? t.lot : 0.01;
        const safePnl = Number.isFinite(t.pnl) ? t.pnl : 0;
        const safeEntry = Number.isFinite(t.entry) ? t.entry : 0;
        const safeSl = Number.isFinite(t.sl) ? t.sl : 0;
        const safeTp = Number.isFinite(t.tp) ? t.tp : 0;
        const rawPips = calculatePips(t.pair, safeEntry, safeTp, safePnl, safeLot, isWin, isNano);
        const pips = Number.isFinite(rawPips) ? rawPips : 0;

        const tvBeforeRaw = t.tv_before || null;
        const tvAfterRaw = t.tv_after || null;
        const imgBefore = tvBeforeRaw ? normalizeTradingViewUrl(tvBeforeRaw) : null;
        const imgAfter = tvAfterRaw ? normalizeTradingViewUrl(tvAfterRaw) : null;
        const primaryImg = imgBefore || imgAfter || null;
        const primaryUrl = tvBeforeRaw || tvAfterRaw || null;
        const hasImg = (primaryImg || primaryUrl) ? 1 : 0;
        const finalReason = t.reason || null;
        const finalNotes = t.reason || t.notes || 'Bulk Quick Trade';
        
        batchPL += safePnl;
        if (t.result === 'WIN') batchWins++;
        else if (t.result === 'LOSS') batchLosses++;
        else batchBEs++;
        batchPips += pips;

        const tradeSession = t.session || sess.sessionName;
        const tradeTime = t.trade_time || sess.timeStr;
        const tradeCreatedAt = t.created_at || new Date().toISOString();

        const ins = await db.execute({
          sql: `INSERT INTO trades (
            user_id, pair, direction, setup_name, entry_price, sl, tp,
            account_balance, position_size, result, realized_pl, pips,
            anxiety_level, notes, reason, image, image_url, image_before, image_after,
            tv_before, tv_after, has_image, run_mode, session, trade_time, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            user.id, t.pair, t.direction, finalNotes, safeEntry, safeSl, safeTp,
            0, safeLot, t.result, safePnl, pips,
            2, finalNotes, finalReason, primaryImg, primaryUrl, imgBefore, imgAfter,
            tvBeforeRaw, tvAfterRaw, hasImg, mode, tradeSession, tradeTime, tradeCreatedAt
          ]
        });

        if (ins.lastInsertRowid) {
          createdIds.push(Number(ins.lastInsertRowid));
        }
      }

      // Store in memory for instant 1-click Undo rollback
      const batchKey = `${user.id}_${Date.now()}`;
      recentBulkBatches.set(batchKey, {
        tradeIds: createdIds,
        userId: user.id,
        timestamp: Date.now()
      });

      // Recalculate stats & Goal progress
      const s = await getUserEquityData(user.id, user);
      const targetGoal = user.target_balance ? Number(user.target_balance) : (s.initialBal > 0 ? Math.round(s.initialBal * 1.2) : 10800);
      const goalPct = targetGoal > 0 ? Math.min(100, Math.max(0, (s.currentEquity / targetGoal) * 100)) : 0;
      const pBar = renderProgressBar(goalPct, 10);
      const remainingGoal = Math.max(0, targetGoal - s.currentEquity);

      const batchWinRate = parsedTrades.length > 0 ? ((batchWins / parsedTrades.length) * 100).toFixed(1) : '0.0';
      const batchSignPL = batchPL >= 0 ? '+' : '';

      const pad2 = (n: number) => String(n).padStart(2, '0');
      const todayWib = getTodayWibYmd();
      const defaultWibDisplay = `${pad2(todayWib.day)} ${BULK_MONTH_NAMES[todayWib.month - 1]} ${todayWib.year} • ${sess.timeStr} WIB`;

      // Build itemized list (show up to 8 items nicely)
      let listText = '';
      const displayTrades = parsedTrades.slice(0, 8);
      displayTrades.forEach((t, idx) => {
        const dirIcon = t.direction === 'BUY' ? '🟢' : '🔴';
        const sign = t.pnl >= 0 ? '+' : '';
        const tradePips = calculatePips(t.pair, t.entry, t.tp, t.pnl, t.lot, t.result === 'WIN', isNano);
        const pipsSign = tradePips >= 0 ? '+' : '';
        const chartFlag = t.tv_before && t.tv_after ? ' 📸 Before/After' : (t.tv_before || t.tv_after ? ' 📸 Chart' : '');
        const timeFlag = t.wib_display ? ` | 🕒 ${t.wib_display}` : '';
        const reasonLine = t.reason ? `\n   📝 <i>${escapeHtml(t.reason)}</i>` : '';
        listText += `${idx + 1}. ${dirIcon} <b>${t.pair}</b> ${t.direction} | ${t.lot} Lot | <b>${sign}${sym}${t.pnl.toFixed(2)}</b> (${pipsSign}${tradePips}p) | <i>${t.result}</i>${timeFlag}${chartFlag}${reasonLine}\n`;
      });
      if (parsedTrades.length > 8) {
        listText += `   <i>... dan ${parsedTrades.length - 8} trade lainnya</i>\n`;
      }

      const hasCustomTimestamps = parsedTrades.some(t => Boolean(t.created_at));
      const headerTimeLabel = hasCustomTimestamps
        ? `${parsedTrades[0].wib_display || defaultWibDisplay}${parsedTrades.length > 1 ? ' (Sesuai Timestamp)' : ''}`
        : `${defaultWibDisplay} (${sess.sessionDisplay})`;

      let msg =
        `🚀 <b>[${parsedTrades.length} TRADE BULK BERHASIL DICATAT]</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `👤 <b>Akun:</b> <code>${user.username}</code> (${mode})\n` +
        `🕒 <b>Waktu Transaksi:</b> <b>${headerTimeLabel}</b>\n\n` +
        `📋 <b>Daftar Eksekusi:</b>\n` +
        `${listText}` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `📊 <b>Ringkasan Batch Ini:</b>\n` +
        `• Net Batch P/L: <b>${batchSignPL}${sym}${batchPL.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b>\n` +
        `• Win Rate: <b>${batchWinRate}%</b> (${batchWins}W · ${batchLosses}L${batchBEs > 0 ? ` · ${batchBEs}BE` : ''})\n` +
        `• Akumulasi Pips: <b>${batchPips >= 0 ? '+' : ''}${batchPips} Pips</b>\n` +
        `────────────────────────────\n` +
        `⚡ <b>Equity Terkini:</b> <b>${sym}${s.currentEquity.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b>\n` +
        `🎯 <b>Progress to Goal:</b> <b>${pBar} ${goalPct.toFixed(1)}%</b>\n` +
        `   <i>${s.currentEquity >= targetGoal ? '🏆 TARGET TERCAPAI!' : `Sisa ${sym}${remainingGoal.toLocaleString('en-US', { minimumFractionDigits: 2 })} menuju target ${sym}${targetGoal.toLocaleString('en-US', { minimumFractionDigits: 2 })}`}</i>`;

      if (failedLines.length > 0) {
        msg += `\n\n⚠️ <i>${failedLines.length} baris diabaikan karena format tidak sesuai.</i>`;
      }

      const buttons = [
        [Markup.button.callback('📊 Cek /today', 'cmd_today'), Markup.button.callback('💰 Cek Saldo', 'cmd_saldo')],
        [Markup.button.callback('↩️ Batalkan Batch Ini', `undo_batch_${batchKey}`)],
        [Markup.button.callback('📱 Menu Utama', 'cmd_menu')]
      ];

      await ctx.reply(msg, {
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: buttons }
      });
    } catch (e) {
      console.error("handleBulkTrades error:", e);
      await ctx.reply('❌ Terjadi kesalahan saat memproses trade bulk.');
    }
  };

  bot.command(['bulk', 'batch', 'jurnalbulk', 'multitrade', 'massal'], handleBulkTrades);
  bot.action('cmd_bulk_prompt', handleBulkTrades);

  // Undo entire bulk batch action
  bot.action(/^undo_batch_(.+)$/, async (ctx: any) => {
    try {
      const batchKey = ctx.match[1];
      const batch = recentBulkBatches.get(batchKey);
      if (!batch || batch.tradeIds.length === 0) {
        return ctx.reply('⚠️ Data batch tidak ditemukan atau sudah dibatalkan sebelumnya.');
      }

      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user || user.id !== batch.userId) {
        return ctx.reply('❌ Akses ditolak.');
      }

      for (const id of batch.tradeIds) {
        await db.execute({ sql: "DELETE FROM trades WHERE id = ?", args: [id] });
      }
      recentBulkBatches.delete(batchKey);

      const s = await getUserEquityData(user.id, user);
      const isCent = user.currency === 'USC' || user.currency === 'NANO';
      const sym = isCent ? '¢' : (user.currency === 'IDR' ? 'Rp ' : '$');

      const undoMsg =
        `↩️ <b>BATCH TRADE BERHASIL DIBATALKAN!</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `Sebanyak <b>${batch.tradeIds.length} trade</b> telah dihapus dari log akun <code>${user.username}</code>.\n` +
        `⚡ Equity dipulihkan ke: <b>${sym}${s.currentEquity.toFixed(2)}</b>`;

      const btns = [
        [Markup.button.callback('💰 Cek Saldo', 'cmd_saldo'), Markup.button.callback('📊 Hari Ini', 'cmd_today')],
        [Markup.button.callback('📱 Menu Utama', 'cmd_menu')]
      ];

      await sendOrEdit(ctx, undoMsg, false, btns);
    } catch (e) {
      console.error("undo batch error:", e);
      await ctx.reply('❌ Gagal membatalkan batch trade.');
    }
  });

  // RUNNING / PENDING ORDERS COMMANDS: /running, /open, /close
  const handleRunningTrades = async (ctx: any) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);

      const openRes = await db.execute({
        sql: "SELECT * FROM trades WHERE user_id = ? AND result = 'Pending' ORDER BY id DESC LIMIT 10",
        args: [user.id]
      });

      const openTrades = openRes.rows as any[];
      if (openTrades.length === 0) {
        const noTradeMsg = `⏳ <b>TIDAK ADA TRADE BERJALAN</b>\n` +
          `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
          `Semua trade Anda telah ditutup / realized.\n\n` +
          `Untuk mencatat posisi baru yang sedang berjalan, gunakan:\n` +
          `<code>/quick [pair] [buy/sell] [lot] [entry] RUNNING</code>\n` +
          `Contoh: <code>/quick XAUUSD BUY 0.10 2650 RUNNING</code>`;
        
        if (ctx.callbackQuery) {
          return ctx.editMessageText(noTradeMsg, {
            parse_mode: 'HTML',
            reply_markup: { inline_keyboard: [[{ text: '🔙 Menu Utama', callback_data: 'cmd_menu' }]] }
          }).catch(() => ctx.reply(noTradeMsg, { parse_mode: 'HTML' }));
        }
        return ctx.reply(noTradeMsg, { parse_mode: 'HTML' });
      }

      let msg = `⏳ <b>DAFTAR TRADE RUNNING / PENDING (${openTrades.length})</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `👤 Akun: <code>${user.username}</code>\n\n`;

      const buttons: any[] = [];
      openTrades.forEach((t) => {
        const dirBadge = t.direction === 'BUY' ? '🟢 BUY' : '🔴 SELL';
        const reasonDisplay = t.reason || t.notes || t.setup_name || '-';
        const chartFlag = (t.tv_before || t.image_before) ? ' | 📸 Before' : '';
        msg += `• <b>#${t.id} ${t.pair}</b> (${dirBadge}) | Lot: <b>${t.position_size || 0.01}</b>${chartFlag}\n` +
               `  Entry: <code>${t.entry_price || '-'}</code> | SL: <code>${t.sl || '-'}</code> | TP: <code>${t.tp || '-'}</code>\n` +
               `  📝 Alasan: <i>${escapeHtml(String(reasonDisplay))}</i>\n\n`;

        buttons.push([
          Markup.button.callback(`⚡ Tutup #${t.id} (${t.direction})`, `cls_start_${t.id}`),
          Markup.button.callback(`🏆 WIN`, `close_trade_${t.id}_WIN`),
          Markup.button.callback(`❌ LOSS`, `close_trade_${t.id}_LOSS`)
        ]);
      });

      msg += `💡 <i>Tutup posisi dengan perintah:</i>\n` +
             `• <code>/closed</code> (Wizard interaktif step-by-step 1/1)\n` +
             `• <code>/closed +120</code> (Langsung tutup WIN +$120)\n` +
             `• <code>/closed -45</code> (Langsung tutup LOSS -$45)\n` +
             `• Atau klik tombol <b>[⚡ Tutup]</b> di atas.`;

      buttons.push([{ text: '🔙 Menu Utama', callback_data: 'cmd_menu' }]);

      if (ctx.callbackQuery) {
        await ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: buttons } }).catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: buttons } }));
      } else {
        await ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: buttons } });
      }
    } catch (e) {
      console.error(e);
      await ctx.reply('❌ Terjadi kesalahan saat memuat trade running.');
    }
  };
  bot.command(['running', 'pending', 'open'], handleRunningTrades);

  // START CLOSE WIZARD FOR A SPECIFIC TRADE
  const startCloseWizardForTrade = async (ctx: any, user: any, trade: any) => {
    const telegramId = ctx.from?.id?.toString();
    if (!telegramId) return;

    closeSessions.set(telegramId, {
      step: 'result',
      tradeId: Number(trade.id),
      pair: trade.pair || 'XAUUSD',
      direction: trade.direction || 'BUY',
      lot: trade.position_size || 0.01,
      entry: trade.entry_price || 0,
      sl: trade.sl || 0,
      tp: trade.tp || 0,
      open_time: trade.trade_time || '',
      notes: trade.notes || '',
      timestamp: Date.now()
    });

    const dirBadge = trade.direction === 'BUY' ? '🟢 BUY' : '🔴 SELL';
    const msg =
      `⚡ <b>TUTUP TRADE RUNNING (Langkah 1/5 - Status Hasil)</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `🆔 <b>Trade ID:</b> <code>#${trade.id}</code>\n` +
      `📈 <b>${trade.pair || 'XAUUSD'}</b> (${dirBadge}) | Lot: <b>${trade.position_size || 0.01}</b>\n` +
      `🎯 Entry: <code>${trade.entry_price || '-'}</code> | 🛑 SL: <code>${trade.sl || '-'}</code> | 🎯 TP: <code>${trade.tp || '-'}</code>\n` +
      `⏰ Jam Buka: <b>${trade.trade_time || 'Pagi'} WIB</b>\n\n` +
      `Bagaimana hasil akhir trade ini saat ditutup?`;

    const btns = [
      [Markup.button.callback('🏆 WIN (Profit)', 'cls_res_WIN'), Markup.button.callback('❌ LOSS (Rugi)', 'cls_res_LOSS')],
      [
        Markup.button.callback('⚖️ BE+ (+Small Profit)', 'cls_res_BE_PLUS'),
        Markup.button.callback('⚖️ BE (Impas 0)', 'cls_res_BE'),
        Markup.button.callback('⚖️ BE- (-Small Loss)', 'cls_res_BE_MINUS')
      ],
      [Markup.button.callback('❌ Batalkan', 'cls_cancel')]
    ];

    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: btns } })
        .catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: btns } }));
    } else {
      await ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: btns } });
    }
  };

  // STEP 3: PROMPT CLOSE TIME FOR /closed
  const promptCloseTimeForClose = async (ctx: any, cs: CloseSession) => {
    cs.step = 'close_time';
    cs.timestamp = Date.now();

    const nowWib = getWibTimeAndSession();
    const sign = (cs.pnl || 0) >= 0 ? '+' : '';
    const resLabel =
      cs.result === 'WIN' ? '🏆 WIN' :
      cs.result === 'LOSS' ? '❌ LOSS' :
      cs.result === 'BE+' ? '⚖️ BE+' :
      cs.result === 'BE-' ? '⚖️ BE-' : '⚖️ BE';

    const msg =
      `⏰ <b>JAM TUTUP / CLOSE TRADE (Langkah 3/5)</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `🆔 <b>Trade ID:</b> <code>#${cs.tradeId}</code> (${cs.pair} ${cs.direction})\n` +
      `Hasil: <b>${resLabel}</b> | P/L: <b>${sign}$${(cs.pnl || 0).toFixed(2)}</b>\n` +
      `🕒 Waktu saat ini: <b>${nowWib.timeStr} WIB</b> (${nowWib.sessionName})\n\n` +
      `Pilih tombol di bawah untuk menggunakan jam sekarang,\n` +
      `atau ketik jam tutup manual di chat (format <i>HH:mm</i>, cth: <code>17:30</code>):`;

    const btns = [
      [Markup.button.callback(`⏰ Gunakan Jam Sekarang (${nowWib.timeStr} WIB)`, 'cls_close_time_now')],
      [Markup.button.callback('❌ Batalkan', 'cls_cancel')]
    ];

    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: btns } })
        .catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: btns } }));
    } else {
      await ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: btns } });
    }
  };

  // STEP 4: PROMPT CLOSE REASON / EVALUATION FOR /closed
  const promptCloseNotesForClose = async (ctx: any, cs: CloseSession) => {
    cs.step = 'close_notes';
    cs.timestamp = Date.now();

    const msg =
      `📝 <b>ALASAN CLOSE / EVALUASI (Langkah 4/5 - Opsional)</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `🆔 <b>Trade ID:</b> <code>#${cs.tradeId}</code> | Jam Tutup: <b>${cs.close_time || 'Sekarang'} WIB</b>\n\n` +
      `Ketik <b>alasan penutupan</b> atau evaluasi trading di chat\n` +
      `(cth: <i>Kena TP target 1</i>, <i>Trailing stop hit</i>, atau <i>Manual cut sebelum news</i>):\n\n` +
      `<i>Atau klik tombol lewati jika tidak ingin mengisi alasan:</i>`;

    const btns = [
      [Markup.button.callback('⏩ Lewati Alasan Close', 'cls_skip_close_notes')],
      [Markup.button.callback('❌ Batalkan', 'cls_cancel')]
    ];

    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: btns } })
        .catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: btns } }));
    } else {
      await ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: btns } });
    }
  };

  // STEP 5: PROMPT CLOSE AFTER IMAGE (OPTIONAL SCREENSHOT / TRADINGVIEW LINK)
  const promptCloseAfterImage = async (ctx: any, cs: CloseSession) => {
    cs.step = 'image_after';
    cs.timestamp = Date.now();

    const sign = (cs.pnl || 0) >= 0 ? '+' : '';
    const resLabel =
      cs.result === 'WIN' ? '🏆 WIN' :
      cs.result === 'LOSS' ? '❌ LOSS' :
      cs.result === 'BE+' ? '⚖️ BE+' :
      cs.result === 'BE-' ? '⚖️ BE-' : '⚖️ BE';

    const msg =
      `📸 <b>TUTUP TRADE #${cs.tradeId} (Langkah 5/5 - Chart After / Bukti)</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `Hasil: <b>${resLabel}</b> | P/L: <b>${sign}$${(cs.pnl || 0).toFixed(2)}</b>\n` +
      `⏰ Jam Tutup: <b>${cs.close_time || 'Sekarang'} WIB</b>\n\n` +
      `Kirim <b>Foto Screenshot</b> hasil penutupan trade langsung di chat\n` +
      `<b>ATAU</b> tempelkan link chart <b>TradingView / Traders Casa</b> (cth: <code>https://www.tradingview.com/x/...</code> atau <code>https://app.traderscasa.com/...</code>)\n\n` +
      `<i>Atau klik tombol di bawah untuk langsung menyelesaikan & menyimpan ke jurnal:</i>`;

    const btns = [
      [Markup.button.callback('⏩ Lewati & Selesai Simpan', 'cls_skip_after')],
      [Markup.button.callback('❌ Batalkan', 'cls_cancel')]
    ];

    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: btns } })
        .catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: btns } }));
    } else {
      await ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: btns } });
    }
  };

  // EXECUTE TRADE CLOSE IN DATABASE AND RETURN RICH SUMMARY
  const executeTradeClose = async (
    ctx: any,
    user: any,
    trade: any,
    result: 'WIN' | 'LOSS' | 'BE' | 'BE+' | 'BE-' | string,
    pnl: number,
    imageAfter?: string | null,
    closeNotes?: string | null,
    closeTime?: string | null,
    tvAfterRaw?: string | null
  ) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      if (telegramId) closeSessions.delete(telegramId);

      const isNano = user.currency === 'NANO';
      const upperRes = result.toUpperCase();
      const isWinOrBePlus = upperRes === 'WIN' || upperRes === 'BE+';
      const pips = (upperRes === 'BE' && pnl === 0)
        ? 0
        : calculatePips(trade.pair || 'XAUUSD', trade.entry_price || 0, trade.tp || 0, pnl, trade.position_size || 0.01, isWinOrBePlus, isNano);
      
      const cleanTvAfter = tvAfterRaw || (imageAfter && !imageAfter.startsWith('data:') ? imageAfter : null);
      const finalAfter = imageAfter ? normalizeTradingViewUrl(imageAfter) : null;
      const finalCloseTime = closeTime || getWibTimeAndSession().timeStr;

      const existingNotes = (trade.notes || '').trim();
      const entryReason = (trade.reason || existingNotes.replace(/\s*\|\s*Close:.*$/i, '')).trim();
      let appendedNotes = existingNotes;
      if (closeNotes && closeNotes.trim()) {
        appendedNotes = existingNotes ? `${existingNotes} | Close: ${closeNotes.trim()}` : `Close: ${closeNotes.trim()}`;
      }

      await db.execute({
        sql: `UPDATE trades SET 
          result = ?,
          realized_pl = ?,
          pips = ?,
          close_time = ?,
          image_after = COALESCE(?, image_after),
          tv_after = COALESCE(?, tv_after),
          image_url = COALESCE(?, image_after, image_url, image),
          image = COALESCE(?, image, image_url),
          reason = COALESCE(NULLIF(reason, ''), ?),
          has_image = CASE WHEN (? IS NOT NULL OR ? IS NOT NULL OR image IS NOT NULL OR image_before IS NOT NULL OR tv_before IS NOT NULL) THEN 1 ELSE 0 END,
          notes = ?
        WHERE id = ? AND user_id = ?`,
        args: [
          result, pnl, pips, finalCloseTime,
          finalAfter, cleanTvAfter,
          cleanTvAfter || finalAfter, finalAfter,
          entryReason || null,
          finalAfter, cleanTvAfter,
          appendedNotes, trade.id, user.id
        ]
      });

      const s = await getUserEquityData(user.id, user);
      const isCent = user.currency === 'USC' || isNano;
      const sym = isCent ? '¢' : (user.currency === 'IDR' ? 'Rp ' : '$');
      const targetGoal = user.target_balance ? Number(user.target_balance) : (s.initialBal > 0 ? Math.round(s.initialBal * 1.2) : 10800);
      const goalPct = targetGoal > 0 ? Math.min(100, Math.max(0, (s.currentEquity / targetGoal) * 100)) : 0;
      const pBar = renderProgressBar(goalPct, 10);
      const signPL = pnl >= 0 ? '+' : '';
      const signPips = pips >= 0 ? '+' : '';
      const dirBadge = trade.direction === 'BUY' ? '🟢 BUY' : '🔴 SELL';

      const cleanCloseReason = closeNotes?.trim() || '';

      let statusBadge = '🏆 <b>WIN (Profit)</b>';
      if (upperRes === 'BE+') statusBadge = '⚖️ <b>BE+ (Profit Tipis)</b>';
      else if (upperRes === 'BE') statusBadge = '⚖️ <b>BE (Break Even Impas)</b>';
      else if (upperRes === 'BE-') statusBadge = '⚖️ <b>BE- (Loss Tipis)</b>';
      else if (upperRes === 'LOSS') statusBadge = '❌ <b>LOSS (Rugi)</b>';

      const card =
        `🏁 <b>[TRADE #${trade.id} RESMI DITUTUP & TERSIMPAN]</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `👤 <b>Akun:</b> <code>${user.username}</code> (${user.current_mode || 'backtest'})\n` +
        `📈 <b>Pair:</b> <b>${trade.pair || 'XAUUSD'}</b> (${dirBadge})\n` +
        `📦 <b>Lot Size:</b> <b>${trade.position_size || 0.01}</b>\n` +
        (trade.entry_price > 0 ? `🎯 <b>Entry:</b> <code>${trade.entry_price}</code>\n` : '') +
        (trade.sl > 0 ? `🛑 <b>SL:</b> <code>${trade.sl}</code> | ` : '') +
        (trade.tp > 0 ? `🎯 <b>TP:</b> <code>${trade.tp}</code>\n` : (trade.sl > 0 ? '\n' : '')) +
        `⏰ <b>Jam Buka:</b> <b>${trade.trade_time || '09:00'} WIB</b>\n` +
        `⏰ <b>Jam Tutup:</b> <b>${finalCloseTime} WIB</b>\n` +
        `🏆 <b>Status Akhir:</b> ${statusBadge}\n` +
        `💵 <b>Realized P/L:</b> <b>${signPL}${sym}${pnl.toFixed(2)}</b>\n` +
        `📏 <b>Pips:</b> <b>${signPips}${pips} Pips</b>\n` +
        (entryReason ? `📝 <b>Alasan Entry:</b> <i>${escapeHtml(entryReason)}</i>\n` : '') +
        (cleanCloseReason ? `📝 <b>Alasan Close:</b> <i>${escapeHtml(cleanCloseReason)}</i>\n` : '') +
        ((trade.image_before || trade.tv_before) ? `📸 <b>Chart Before:</b> ✅ Terlampir\n` : '') +
        (finalAfter ? `📸 <b>Chart After:</b> ✅ Terlampir\n` : '') +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `⚡ <b>Equity Terkini:</b> <b>${sym}${s.currentEquity.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b>\n` +
        `🎯 <b>Progress to Goal:</b> <b>${pBar} ${goalPct.toFixed(1)}%</b>\n` +
        `🌐 <i>Galeri Before-After tersinkron ke Dashboard Web! ✨</i>`;

      const btns = [
        [Markup.button.url('🌐 Buka di Web Dashboard', 'https://jalu-trading-jurnal.vercel.app/')],
        [Markup.button.callback('📑 Rekap Smart BE', 'cmd_rekap'), Markup.button.callback('💰 Cek Saldo', 'cmd_saldo')],
        [Markup.button.callback('📝 Jurnal Trade Baru', 'cmd_start_journal'), Markup.button.callback('📱 Menu Utama', 'cmd_menu')]
      ];

      if (ctx.callbackQuery) {
        await ctx.editMessageText(card, { parse_mode: 'HTML', reply_markup: { inline_keyboard: btns } })
          .catch(() => ctx.reply(card, { parse_mode: 'HTML', reply_markup: { inline_keyboard: btns } }));
      } else {
        await ctx.reply(card, { parse_mode: 'HTML', reply_markup: { inline_keyboard: btns } });
      }
    } catch (e) {
      console.error('executeTradeClose error:', e);
      await ctx.reply('❌ Gagal menutup trade.');
    }
  };

  // COMMAND /closed /close: WIZARD + SHORTHAND HANDLER
  const handleClosedCommand = async (ctx: any) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);

      const rawText = (ctx.message?.text || '').trim();
      const parts = rawText.split(/\s+/).slice(1); // tokens after command
      
      const openRes = await db.execute({
        sql: "SELECT * FROM trades WHERE user_id = ? AND result = 'Pending' ORDER BY id DESC",
        args: [user.id]
      });
      const openTrades = openRes.rows as any[];

      if (openTrades.length === 0) {
        const msg =
          `⏳ <b>TIDAK ADA TRADE RUNNING</b>\n` +
          `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
          `Saat ini tidak ada posisi terbuka yang sedang berjalan di akun Anda.\n\n` +
          `Untuk mencatat posisi running:\n` +
          `• Ketik <code>/jurnal</code> lalu pilih <b>[⏳ Masih Running]</b>\n` +
          `• Atau <code>/buy XAUUSD 0.10 entry=2650 RUNNING</code>`;
        
        const noBtns = [
          [Markup.button.callback('📝 Jurnal Baru Sekarang', 'cmd_start_journal')],
          [Markup.button.callback('📱 Menu Utama', 'cmd_menu')]
        ];

        if (ctx.callbackQuery) {
          return ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: noBtns } })
            .catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: noBtns } }));
        }
        return ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: noBtns } });
      }

      // Check for shorthand parameters (e.g. /closed +120, /closed -45, /closed +5 BE+ https://tradingview.com/x/...)
      if (parts.length > 0) {
        let targetTrade: any = null;
        let argOffset = 0;
        const maybeId = parseInt(parts[0], 10);
        if (!isNaN(maybeId) && maybeId > 0 && parts.length > 1) {
          targetTrade = openTrades.find(t => t.id === maybeId);
          if (targetTrade) {
            argOffset = 1;
          }
        }
        
        if (!targetTrade) {
          targetTrade = openTrades[0];
        }

        const remainingTokens = parts.slice(argOffset);
        let pnlVal: number | null = null;
        let resultVal: 'WIN' | 'LOSS' | 'BE' | 'BE+' | 'BE-' | null = null;
        let tvAfterRaw: string | null = null;
        const closeNoteTokens: string[] = [];

        for (const tok of remainingTokens) {
          const u = tok.toUpperCase();
          const lower = tok.toLowerCase();
          if (tok.startsWith('http://') || tok.startsWith('https://') || lower.includes('tradingview.com/') || lower.includes('traderscasa.com/')) {
            tvAfterRaw = tok.startsWith('http') ? tok : `https://${tok}`;
            continue;
          }
          if (u === 'WIN' || u === 'PROFIT') resultVal = 'WIN';
          else if (u === 'LOSS' || u === 'RUGI') resultVal = 'LOSS';
          else if (u === 'BE+' || u === 'BEPLUS' || u === 'BE_PLUS' || u === '+BE') resultVal = 'BE+';
          else if (u === 'BE-' || u === 'BEMINUS' || u === 'BE_MINUS' || u === '-BE') resultVal = 'BE-';
          else if (u === 'BE' || u === 'BREAKEVEN' || u === 'IMPAS') resultVal = 'BE';
          else {
            const num = parseFloat(tok.replace('$', '').replace('+', ''));
            if (!isNaN(num) && /^[+-]?\$?\d+(\.\d+)?$/.test(tok)) {
              pnlVal = num;
              if (tok.startsWith('-') && !resultVal) resultVal = 'LOSS';
              else if (tok.startsWith('+') && !resultVal) resultVal = 'WIN';
            } else {
              closeNoteTokens.push(tok);
            }
          }
        }

        if (pnlVal !== null || resultVal !== null) {
          if (pnlVal === null) pnlVal = 0;
          const tol = Number(user.be_tolerance) || 1.0;
          if (!resultVal) {
            if (pnlVal >= tol) resultVal = 'WIN';
            else if (pnlVal > 0.0001 && pnlVal < tol) resultVal = 'BE+';
            else if (Math.abs(pnlVal) <= 0.0001) resultVal = 'BE';
            else if (pnlVal < -0.0001 && pnlVal >= -tol) resultVal = 'BE-';
            else resultVal = 'LOSS';
          }
          if (resultVal === 'LOSS' && pnlVal > 0) pnlVal = -pnlVal;
          if (resultVal === 'WIN' && pnlVal < 0) pnlVal = Math.abs(pnlVal);
          if (resultVal === 'BE+' && pnlVal < 0) pnlVal = Math.abs(pnlVal);
          if (resultVal === 'BE-' && pnlVal > 0) pnlVal = -pnlVal;
          if (resultVal === 'BE' && pnlVal === null) pnlVal = 0;

          const closeNotesJoined = closeNoteTokens.length > 0 ? closeNoteTokens.join(' ') : null;
          return await executeTradeClose(ctx, user, targetTrade, resultVal, pnlVal, tvAfterRaw, closeNotesJoined, null, tvAfterRaw);
        }
      }

      // Interactive 1/1 step-by-step closing wizard
      if (openTrades.length === 1) {
        return startCloseWizardForTrade(ctx, user, openTrades[0]);
      } else {
        let msg =
          `⚡ <b>PILIH TRADE RUNNING UNTUK DITUTUP</b>\n` +
          `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
          `Ditemukan <b>${openTrades.length} posisi berjalan</b>. Klik tombol trade yang ingin Anda tutup:\n\n`;

        const btns: any[] = [];
        openTrades.forEach((t) => {
          const dirBadge = t.direction === 'BUY' ? '🟢 BUY' : '🔴 SELL';
          msg += `• <b>#${t.id} ${t.pair}</b> (${dirBadge}) | Lot: <b>${t.position_size || 0.01}</b>\n` +
                 `  Entry: <code>${t.entry_price || '-'}</code> | SL: <code>${t.sl || '-'}</code> | TP: <code>${t.tp || '-'}</code>\n\n`;

          btns.push([
            Markup.button.callback(`⚡ Tutup #${t.id} ${t.pair} (${t.direction})`, `cls_start_${t.id}`)
          ]);
        });

        btns.push([Markup.button.callback('❌ Batalkan', 'cls_cancel')]);

        if (ctx.callbackQuery) {
          return ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: btns } })
            .catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: btns } }));
        }
        return ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: btns } });
      }
    } catch (e) {
      console.error('handleClosedCommand error:', e);
      await ctx.reply('❌ Terjadi kesalahan saat memproses penutupan trade.');
    }
  };

  bot.command(['closed', 'close', 'tutup', 'selesai'], handleClosedCommand);
  bot.action('cmd_closed', handleClosedCommand);

  // Close wizard actions
  bot.action(/^cls_start_(\d+)$/, async (ctx: any) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const tradeId = parseInt(ctx.match[1], 10);
    const telegramId = ctx.from?.id?.toString();
    const user = await getActiveUser(telegramId, ctx.from?.username);
    if (!user) return ctx.reply('❌ Akun tidak ditemukan.');
    
    const tradeRes = await db.execute({
      sql: "SELECT * FROM trades WHERE id = ? AND user_id = ?",
      args: [tradeId, user.id]
    });
    if (tradeRes.rows.length === 0) return ctx.reply(`❌ Trade #${tradeId} tidak ditemukan.`);
    await startCloseWizardForTrade(ctx, user, tradeRes.rows[0]);
  });

  bot.action(/cls_res_(WIN|LOSS|BE|BE_PLUS|BE_MINUS)/, async (ctx: any) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const rawRes = ctx.match[1];
    const telegramId = ctx.from?.id?.toString();
    const cs = closeSessions.get(telegramId);
    if (!cs) return ctx.reply('Sesi penutupan telah berakhir. Ketik /closed untuk mulai lagi.');

    let mappedRes: 'WIN' | 'LOSS' | 'BE' | 'BE+' | 'BE-' = 'WIN';
    if (rawRes === 'BE_PLUS') mappedRes = 'BE+';
    else if (rawRes === 'BE_MINUS') mappedRes = 'BE-';
    else if (rawRes === 'BE') mappedRes = 'BE';
    else if (rawRes === 'LOSS') mappedRes = 'LOSS';

    cs.result = mappedRes;
    cs.timestamp = Date.now();

    if (mappedRes === 'BE') {
      cs.pnl = 0;
      return promptCloseTimeForClose(ctx, cs);
    }

    cs.step = 'pnl';
    let statusLabel = '🏆 <b>WIN (Profit)</b>';
    if (mappedRes === 'BE+') statusLabel = '⚖️ <b>BE+ (Profit Tipis)</b>';
    else if (mappedRes === 'BE-') statusLabel = '⚖️ <b>BE- (Loss Tipis)</b>';
    else if (mappedRes === 'LOSS') statusLabel = '❌ <b>LOSS (Rugi)</b>';

    const msg =
      `💵 <b>TUTUP TRADE #${cs.tradeId} (Langkah 2/5 - Realized P/L)</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `Hasil: ${statusLabel}\n\n` +
      `Ketik nominal profit/rugi dalam USD / USC di chat:\n` +
      `• Contoh untung: <code>+125.50</code> atau <code>+5.00</code>\n` +
      `• Contoh rugi: <code>-45.00</code> atau <code>-5.00</code>`;

    await ctx.editMessageText(msg, { parse_mode: 'HTML' }).catch(() => ctx.reply(msg, { parse_mode: 'HTML' }));
  });

  bot.action('cls_close_time_now', async (ctx: any) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const telegramId = ctx.from?.id?.toString();
    const cs = closeSessions.get(telegramId);
    if (!cs) return ctx.reply('Sesi penutupan telah berakhir. Ketik /closed untuk mulai lagi.');

    const nowWib = getWibTimeAndSession();
    cs.close_time = nowWib.timeStr;
    return promptCloseNotesForClose(ctx, cs);
  });

  bot.action('cls_skip_close_notes', async (ctx: any) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const telegramId = ctx.from?.id?.toString();
    const cs = closeSessions.get(telegramId);
    if (!cs) return ctx.reply('Sesi penutupan telah berakhir. Ketik /closed untuk mulai lagi.');

    cs.close_notes = '';
    return promptCloseAfterImage(ctx, cs);
  });

  bot.action('cls_skip_after', async (ctx: any) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const telegramId = ctx.from?.id?.toString();
    const cs = closeSessions.get(telegramId);
    if (!cs) return ctx.reply('Sesi penutupan telah berakhir. Ketik /closed untuk mulai lagi.');
    const user = await getActiveUser(telegramId, ctx.from?.username);
    const tradeRes = await db.execute({ sql: "SELECT * FROM trades WHERE id = ?", args: [cs.tradeId] });
    return executeTradeClose(ctx, user, tradeRes.rows[0] || cs, cs.result || 'WIN', cs.pnl || 0, null, cs.close_notes, cs.close_time);
  });

  bot.action('cls_cancel', async (ctx: any) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const telegramId = ctx.from?.id?.toString();
    if (telegramId) closeSessions.delete(telegramId);
    await ctx.editMessageText('❌ Penutupan trade dibatalkan.', {
      reply_markup: {
        inline_keyboard: [[{ text: '📱 Buka Menu', callback_data: 'cmd_menu' }]]
      }
    }).catch(() => ctx.reply('Penutupan trade dibatalkan.'));
  });

  // Action callback: quick close from /running buttons
  bot.action(/close_trade_(\d+)_(WIN|LOSS)/, async (ctx: any) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const tradeId = parseInt(ctx.match[1], 10);
    const result = ctx.match[2] as 'WIN' | 'LOSS';
    const telegramId = ctx.from?.id?.toString();
    const user = await getActiveUser(telegramId, ctx.from?.username);
    if (!user) return ctx.reply('❌ Akun belum terhubung.');

    const tradeRes = await db.execute({
      sql: "SELECT * FROM trades WHERE id = ? AND user_id = ?",
      args: [tradeId, user.id]
    });
    if (tradeRes.rows.length === 0) return ctx.reply(`❌ Trade #${tradeId} tidak ditemukan.`);
    const trade = tradeRes.rows[0] as any;

    closeSessions.set(telegramId, {
      step: 'pnl',
      tradeId: Number(trade.id),
      pair: trade.pair || 'XAUUSD',
      direction: trade.direction || 'BUY',
      lot: trade.position_size || 0.01,
      entry: trade.entry_price || 0,
      sl: trade.sl || 0,
      tp: trade.tp || 0,
      result: result,
      timestamp: Date.now()
    });

    const isWin = result === 'WIN';
    const promptText = `💵 <b>TUTUP TRADE #${tradeId} (${isWin ? '🏆 WIN' : '❌ LOSS'})</b>\n` +
                       `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                       `Ketik nominal Realized P/L dalam USD ($) di chat (cth: <code>${isWin ? '125' : '-45'}</code>):\n` +
                       `<i>Atau ketik <code>/closed ${tradeId} ${isWin ? '+125' : '-45'}</code></i>`;

    await ctx.reply(promptText, { parse_mode: 'HTML' });
  });

  // COMMAND: /saldo /balance /stats
  const handleSaldo = async (ctx: any) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);

      const s = await getUserEquityData(user.id, user);
      const signPL = s.totalPL >= 0 ? '+' : '';
      const isCent = user.currency === 'USC' || user.currency === 'NANO';
      const sym = isCent ? '¢' : (user.currency === 'IDR' ? 'Rp ' : '$');
      const isNano = user.currency === 'NANO';
      const typeLabel = isNano ? 'Nano (1¢/lot)' : isCent ? 'Cent (10¢/lot)' : 'Standard ($10/lot)';

      let msg = `💰 <b>RINGKASAN SALDO & EQUITY TRADING</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `👤 <b>Akun:</b> <code>${user.username}</code>\n` +
                `🏷️ <b>Tipe:</b> <code>${typeLabel}</code> | <b>Mode:</b> <code>${user.current_mode || 'backtest'}</code>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `💵 <b>Modal Awal:</b> ${sym}${s.initialBal.toLocaleString('en-US', { minimumFractionDigits: 2 })}\n` +
                `📥 <b>Total Deposit:</b> +${sym}${s.totalDeposit.toLocaleString('en-US', { minimumFractionDigits: 2 })}\n` +
                `📤 <b>Total Penarikan (WD):</b> -${sym}${s.totalWithdraw.toLocaleString('en-US', { minimumFractionDigits: 2 })}\n` +
                `📊 <b>Net Realized P/L:</b> <b>${signPL}${sym}${s.totalPL.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b>\n` +
                `────────────────────────────\n` +
                `⚡ <b>CURRENT EQUITY:</b> <b>${sym}${s.currentEquity.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `🎯 <b>Performa Trading:</b>\n` +
                `• Win Rate: <b>${s.winRate}%</b> (${s.tradesCount} total trades)\n` +
                `• Akumulasi Pips: <b>${s.totalPips >= 0 ? '+' : ''}${s.totalPips} Pips</b>\n` +
                `• Sisa Buffer Drawdown Hari Ini: <b>${sym}${s.ddRemaining.toFixed(2)}</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `<i>💡 Gunakan <code>/setmodal [jumlah]</code> untuk mengubah modal awal akun.</i>`;

      const buttons = [
        [Markup.button.callback('📝 Jurnal Trade Baru', 'cmd_start_journal'), Markup.button.callback('📊 Hari Ini', 'cmd_today')],
        [Markup.button.callback('💰 Ubah Modal (/setmodal)', 'cmd_setmodal'), Markup.button.callback('🧮 Hitung Lot (/lot)', 'cmd_lot')],
        [Markup.button.callback('🔙 Menu Utama', 'cmd_menu')]
      ];

      await sendOrEdit(ctx, msg, false, buttons);
    } catch (e) {
      console.error(e);
      await ctx.reply('Terjadi kesalahan saat memuat saldo.');
    }
  };
  bot.command(['saldo', 'balance'], handleSaldo);
  bot.action('cmd_saldo', handleSaldo);

  // COMMAND: /today /weekly /monthly /stats
  const getStatsByTimeframe = async (ctx: any, timeframe: string) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);

      const s = await getUserEquityData(user.id, user);

      const tradesRes = await db.execute({
        sql: "SELECT * FROM trades WHERE user_id = ? AND result != 'Pending' ORDER BY created_at ASC",
        args: [user.id]
      });
      const allTrades = tradesRes.rows as any[];

      const now = new Date();
      let label = "HARI INI";
      let filteredTrades = allTrades;

      if (timeframe === 'today') {
        label = "HARI INI";
        const nowWib = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }));
        const todayWibStr = nowWib.toISOString().split('T')[0];
        const todayUtcStr = now.toISOString().split('T')[0];

        filteredTrades = allTrades.filter((t: any) => {
          let d = t.created_at || '';
          if (!d.includes('Z')) d += 'Z';
          try {
            const dt = new Date(d);
            const dtWibStr = new Date(dt.toLocaleString("en-US", { timeZone: "Asia/Jakarta" })).toISOString().split('T')[0];
            const dtUtcStr = dt.toISOString().split('T')[0];
            return dtWibStr === todayWibStr || dtUtcStr === todayUtcStr;
          } catch(e) { return false; }
        });
      } else if (timeframe === 'weekly') {
        label = "7 HARI TERAKHIR";
        const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        filteredTrades = allTrades.filter((t: any) => {
          let d = t.created_at || '';
          if (!d.includes('Z')) d += 'Z';
          try {
            return new Date(d) >= sevenDaysAgo;
          } catch(e) { return false; }
        });
      } else if (timeframe === 'monthly') {
        label = "BULAN INI";
        const currentMonth = now.getMonth();
        const currentYear = now.getFullYear();
        filteredTrades = allTrades.filter((t: any) => {
          let d = t.created_at || '';
          if (!d.includes('Z')) d += 'Z';
          try {
            const tDate = new Date(d);
            return tDate.getMonth() === currentMonth && tDate.getFullYear() === currentYear;
          } catch(e) { return false; }
        });
      }

      let totalPL = 0;
      let wins = 0;
      let losses = 0;
      let grossProfit = 0;
      let grossLoss = 0;
      let totalPeriodPips = 0;
      const isNano = user?.currency === 'NANO';
      const isCent = user?.currency === 'USC' || isNano;
      const sym = isCent ? '¢' : (user?.currency === 'IDR' ? 'Rp ' : '$');

      filteredTrades.forEach((t: any) => {
        const pl = t.realized_pl || 0;
        totalPL += pl;
        const isWin = (t.result || '').toUpperCase() === 'WIN';
        if (isWin) {
          wins++;
          grossProfit += Math.max(0, pl);
        } else if ((t.result || '').toUpperCase() === 'LOSS') {
          losses++;
          grossLoss += Math.abs(Math.min(0, pl));
        }

        const pips = (t.pips !== null && t.pips !== undefined && !isNaN(Number(t.pips)))
          ? Number(t.pips)
          : calculatePips(t.pair || 'XAUUSD', t.entry_price || 0, t.tp || 0, pl, t.position_size || 0.1, isWin, isNano);
        totalPeriodPips += pips;
      });

      const winRate = filteredTrades.length > 0 ? ((wins / filteredTrades.length) * 100).toFixed(1) : '0.0';
      const profitFactor = grossLoss > 0 ? (grossProfit / grossLoss).toFixed(2) : (grossProfit > 0 ? 'MAX' : '0.00');
      const signPL = totalPL >= 0 ? '+' : '';
      const signPips = totalPeriodPips >= 0 ? '+' : '';

      // Progress to Goal Calculation
      const targetGoal = user.target_balance ? Number(user.target_balance) : (s.initialBal > 0 ? Math.round(s.initialBal * 1.2) : 10800);
      const goalPct = targetGoal > 0 ? Math.min(100, Math.max(0, (s.currentEquity / targetGoal) * 100)) : 0;
      const pBar = renderProgressBar(goalPct, 10);
      const remainingGoal = Math.max(0, targetGoal - s.currentEquity);
      const isTargetReached = s.currentEquity >= targetGoal;

      // Contribution of this period to goal
      const growthNeeded = targetGoal - s.initialBal;
      const contrPct = growthNeeded > 0 ? (totalPL / growthNeeded) * 100 : (totalPL / targetGoal) * 100;
      const contrSign = contrPct >= 0 ? '+' : '';

      const msg = `📊 <b>RINGKASAN PERFORMA: ${label}</b>\n` +
                  `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                  `👤 <b>Akun:</b> <code>${user.username}</code> | 🏷️ <b>Tipe:</b> ${user.currency || 'USD'}\n\n` +
                  `🎯 <b>PROGRESS TO GOAL:</b>\n` +
                  `• Target Equity: <b>${sym}${targetGoal.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b>\n` +
                  `• Progres: <b>${pBar} ${goalPct.toFixed(1)}%</b>\n` +
                  `• Status: <b>${isTargetReached ? '🏆 TARGET TERCAPAI!' : `Sisa ${sym}${remainingGoal.toLocaleString('en-US', { minimumFractionDigits: 2 })} lagi`}</b>\n` +
                  `• Kontribusi ${label === 'HARI INI' ? 'Hari Ini' : 'Periode'}: <b>${signPL}${sym}${totalPL.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b> (${contrSign}${contrPct.toFixed(1)}% ke target)\n\n` +
                  `📈 <b>STATISTIK TRADING:</b>\n` +
                  `• Total Trades: <b>${filteredTrades.length}</b> (Menang: ${wins} | Kalah: ${losses})\n` +
                  `• Win Rate: <b>${winRate}%</b>\n` +
                  `• Profit Factor: <b>${profitFactor}</b>\n` +
                  `• Akumulasi Pips: <b>${signPips}${totalPeriodPips} Pips</b>\n` +
                  `• Net Realized P/L: <b>${signPL}${sym}${totalPL.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b>\n` +
                  `────────────────────────────\n` +
                  `⚡ <b>CURRENT EQUITY:</b> <b>${sym}${s.currentEquity.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b>\n` +
                  `🌐 <b>Web:</b> <a href="https://jalu-trading-jurnal.vercel.app/">jalu-trading-jurnal.vercel.app</a>\n` +
                  `<i>💡 Ubah target goal dengan: <code>/setgoal [jumlah]</code></i>`;

      const buttons = [
        [Markup.button.callback('📊 Hari Ini', 'cmd_today'), Markup.button.callback('📈 7 Hari', 'cmd_weekly')],
        [Markup.button.callback('📝 Jurnal Baru', 'cmd_start_journal'), Markup.button.callback('🚀 Jurnal Bulk', 'cmd_bulk_prompt')],
        [Markup.button.callback('🎯 Atur Target (/setgoal)', 'cmd_setgoal'), Markup.button.callback('💰 Cek Saldo', 'cmd_saldo')],
        [Markup.button.url('🌐 Buka Web Dashboard', 'https://jalu-trading-jurnal.vercel.app/'), Markup.button.callback('📱 Menu Utama', 'cmd_menu')]
      ];

      await sendOrEdit(ctx, msg, false, buttons);
    } catch (e) {
      console.error(e);
      await ctx.reply('Terjadi kesalahan saat memuat statistik.');
    }
  };

  bot.command('today', (ctx) => getStatsByTimeframe(ctx, 'today'));
  bot.command('weekly', (ctx) => getStatsByTimeframe(ctx, 'weekly'));
  bot.command('monthly', (ctx) => getStatsByTimeframe(ctx, 'monthly'));
  bot.command('stats', (ctx) => getStatsByTimeframe(ctx, 'all'));
  bot.action('cmd_today', (ctx) => getStatsByTimeframe(ctx, 'today'));
  bot.action('cmd_weekly', (ctx) => getStatsByTimeframe(ctx, 'weekly'));

  // ========================================================
  // COMMAND: /rekap /daily - Rekapitulasi Lengkap Hari Ini (5 Outcomes)
  // ========================================================
  const handleRekap = async (ctx: any) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);

      const isNano = user.currency === 'NANO';
      const isCent = user.currency === 'USC' || isNano;
      const sym = isCent ? '¢' : (user.currency === 'IDR' ? 'Rp ' : '$');

      const s = await getUserEquityData(user.id, user);

      // Fetch today's closed trades
      const tradesRes = await db.execute({
        sql: "SELECT id, pair, direction, setup_name, entry_price, sl, tp, position_size, result, realized_pl, pips, created_at, exit_time FROM trades WHERE user_id = ? AND result != 'Pending' ORDER BY created_at DESC",
        args: [user.id]
      });

      const now = new Date();
      const todayWibStr = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Jakarta" })).toISOString().split('T')[0];
      const todayUtcStr = now.toISOString().split('T')[0];

      const todayTrades = tradesRes.rows.filter((t: any) => {
        let d = t.created_at || '';
        if (!d.includes('Z')) d += 'Z';
        try {
          const dt = new Date(d);
          const dtWibStr = new Date(dt.toLocaleString("en-US", { timeZone: "Asia/Jakarta" })).toISOString().split('T')[0];
          const dtUtcStr = dt.toISOString().split('T')[0];
          return dtWibStr === todayWibStr || dtUtcStr === todayUtcStr;
        } catch { return false; }
      });

      let wins = 0;
      let bePlus = 0;
      let be = 0;
      let beMinus = 0;
      let losses = 0;
      let totalPL = 0;
      let totalPips = 0;

      todayTrades.forEach((t: any) => {
        const pl = Number(t.realized_pl) || 0;
        totalPL += pl;
        const res = (t.result || '').toUpperCase();
        if (res === 'WIN') wins++;
        else if (res === 'BE+') bePlus++;
        else if (res === 'BE') be++;
        else if (res === 'BE-') beMinus++;
        else if (res === 'LOSS') losses++;
        else if (pl > 0) wins++;
        else if (pl < 0) losses++;
        else be++;

        const isWin = res === 'WIN';
        const pips = (t.pips !== null && t.pips !== undefined && !isNaN(Number(t.pips)))
          ? Number(t.pips)
          : calculatePips(t.pair || 'XAUUSD', t.entry_price || 0, t.tp || 0, pl, t.position_size || 0.1, isWin, isNano);
        totalPips += pips;
      });

      const totalCount = todayTrades.length;
      const decisiveTrades = wins + losses;
      const strictWinRate = decisiveTrades > 0 ? ((wins / decisiveTrades) * 100).toFixed(1) : '0.0';
      const grossWinRate = totalCount > 0 ? ((wins / totalCount) * 100).toFixed(1) : '0.0';
      const signPL = totalPL >= 0 ? '+' : '';
      const signPips = totalPips >= 0 ? '+' : '';

      let listStr = '';
      if (todayTrades.length > 0) {
        listStr = '\n<b>📋 DAFTAR TRADE HARI INI:</b>\n';
        todayTrades.slice(0, 10).forEach((t: any, idx: number) => {
          const res = (t.result || 'WIN').toUpperCase();
          let icon = '🏆';
          if (res === 'BE+') icon = '⚖️';
          else if (res === 'BE') icon = '⚖️';
          else if (res === 'BE-') icon = '⚖️';
          else if (res === 'LOSS') icon = '❌';

          const pl = Number(t.realized_pl) || 0;
          const plSign = pl >= 0 ? '+' : '';
          const lot = Number(t.position_size) || 0.01;
          const pair = t.pair || 'XAUUSD';
          const dir = t.direction || 'BUY';
          const pips = t.pips ? `${Number(t.pips) >= 0 ? '+' : ''}${t.pips}p` : '';
          listStr += `${idx + 1}. ${icon} <b>${dir} ${pair}</b> (${lot} lot) : <code>${plSign}${sym}${pl.toFixed(2)}</code> ${pips} [${res}]\n`;
        });
        if (todayTrades.length > 10) {
          listStr += `<i>... dan ${todayTrades.length - 10} trade lainnya.</i>\n`;
        }
      } else {
        listStr = '\n<i>Belum ada trade yang dicatat/ditutup hari ini.</i>\n';
      }

      const msg = `📑 <b>REKAPITULASI TRADING HARI INI</b>\n` +
                  `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                  `👤 <b>Trader:</b> <code>${user.username}</code> | 📅 <b>Tanggal:</b> <code>${todayWibStr}</code>\n` +
                  `💰 <b>Current Equity:</b> <b>${sym}${s.currentEquity.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b>\n\n` +
                  `🎯 <b>HASIL & KLASIFIKASI OUTCOME:</b>\n` +
                  `• Total Trades: <b>${totalCount}</b> posisi\n` +
                  `• 🏆 WIN: <b>${wins}</b>\n` +
                  `• ⚖️ BE+: <b>${bePlus}</b>\n` +
                  `• ⚖️ BE: <b>${be}</b>\n` +
                  `• ⚖️ BE-: <b>${beMinus}</b>\n` +
                  `• ❌ LOSS: <b>${losses}</b>\n\n` +
                  `📊 <b>PERFORMA & AKUMULASI:</b>\n` +
                  `• Win Rate (Strict W/(W+L)): <b>${strictWinRate}%</b>\n` +
                  `• Win Rate (Total): <b>${grossWinRate}%</b>\n` +
                  `• Net Realized P/L: <b>${signPL}${sym}${totalPL.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b>\n` +
                  `• Akumulasi Pips: <b>${signPips}${totalPips} Pips</b>\n` +
                  listStr +
                  `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                  `<i>💡 Input cepat: <code>/sell XAUUSD 0.83 +60</code> atau <code>/closed</code></i>`;

      const buttons = [
        [Markup.button.callback('📝 Catat Trade Baru', 'cmd_start_journal'), Markup.button.callback('⚡ Quick Trade', 'cmd_bulk_prompt')],
        [Markup.button.callback('💰 Cek Saldo', 'cmd_saldo'), Markup.button.callback('📊 Detail Analytics', 'cmd_set_analytic_daily')],
        [Markup.button.url('🌐 Buka Web Dashboard', 'https://jalu-trading-jurnal.vercel.app/'), Markup.button.callback('📱 Menu Utama', 'cmd_menu')]
      ];

      await sendOrEdit(ctx, msg, false, buttons);
    } catch (e) {
      console.error("handleRekap error:", e);
      await ctx.reply('Terjadi kesalahan saat memuat rekapitulasi.');
    }
  };

  // ========================================================
  // COMMAND: /gold /xau - Helper & Sesi Pasar Emas (XAUUSD)
  // ========================================================
  const handleGold = async (ctx: any) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      const isNano = user?.currency === 'NANO';
      const isCent = user?.currency === 'USC' || isNano;
      const sym = isCent ? '¢' : (user?.currency === 'IDR' ? 'Rp ' : '$');

      // Current WIB time
      const now = new Date();
      const wibHours = (now.getUTCHours() + 7) % 24;
      const wibMinutes = now.getUTCMinutes();
      const timeStr = `${String(wibHours).padStart(2, '0')}:${String(wibMinutes).padStart(2, '0')} WIB`;

      let activeSession = '🌏 Sydney / Tokyo (Asia)';
      if (wibHours >= 14 && wibHours < 19) {
        activeSession = '🇬🇧 London Session (Volatilitas Sedang-Tinggi)';
      } else if (wibHours >= 19 && wibHours < 23) {
        activeSession = '🇺🇸 New York Overlap (Volatilitas Puncak & News USD)';
      } else if (wibHours >= 23 || wibHours < 4) {
        activeSession = '🇺🇸 Late New York Session';
      }

      const msg = `🪙 <b>XAUUSD (GOLD) TRADING HUB</b>\n` +
                  `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                  `🕒 <b>Waktu Saat Ini:</b> <code>${timeStr}</code>\n` +
                  `🌐 <b>Sesi Aktif:</b> <b>${activeSession}</b>\n\n` +
                  `📐 <b>ATURAN & RUMUS PIP EMAS:</b>\n` +
                  `• <b>1 Pip Emas</b> = Selisih harga $0.10 (cth: 2650.00 ➔ 2650.10)\n` +
                  `• <b>10 Pips (1 Point)</b> = Selisih $1.00 (cth: 2650.00 ➔ 2651.00)\n` +
                  `• <b>Nilai per 10 Pips (${sym}):</b>\n` +
                  `  - 0.01 Lot = ${sym}${isCent ? '100 USC' : '1.00 USD'}\n` +
                  `  - 0.10 Lot = ${sym}${isCent ? '1,000 USC' : '10.00 USD'}\n` +
                  `  - 0.83 Lot = ${sym}${isCent ? '8,300 USC' : '83.00 USD'}\n` +
                  `  - 1.00 Lot = ${sym}${isCent ? '10,000 USC' : '100.00 USD'}\n\n` +
                  `⚡ <b>COMMAND CEPAT XAUUSD (Copy & Kirim):</b>\n` +
                  `• <code>/sell XAUUSD 0.83 +60</code> (Hasil: WIN)\n` +
                  `• <code>/sell XAUUSD 0.83 +5 BE+</code> (Hasil: BE+)\n` +
                  `• <code>/sell XAUUSD 0.83 0 BE</code> (Hasil: BE)\n` +
                  `• <code>/sell XAUUSD 0.83 -5 BE-</code> (Hasil: BE-)\n` +
                  `• <code>/sell XAUUSD 0.83 -30</code> (Hasil: LOSS)\n` +
                  `• <code>/buy XAUUSD 0.05 RUNNING entry=2650 sl=2645 tp=2665</code>\n` +
                  `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                  `<i>Gunakan tombol di bawah untuk melihat news USD hari ini atau cek posisi running:</i>`;

      const buttons = [
        [Markup.button.callback('📰 Kalender Berita (/news)', 'news_xauusd'), Markup.button.callback('⏳ Posisi Running', 'cmd_running')],
        [Markup.button.callback('📊 Rekap Hari Ini', 'cmd_rekap'), Markup.button.callback('📱 Menu Utama', 'cmd_menu')]
      ];

      await sendOrEdit(ctx, msg, false, buttons);
    } catch (e) {
      console.error("handleGold error:", e);
      await ctx.reply('Terjadi kesalahan saat memuat info Gold.');
    }
  };

  // ========================================================
  // COMMAND: /be /breakeven - Helper Manajemen BE Posisi Terbuka
  // ========================================================
  const handleBe = async (ctx: any) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);

      const tolerance = Number(user.be_tolerance) || 1.0;
      const isCent = user.currency === 'USC' || user.currency === 'NANO';
      const sym = isCent ? '¢' : (user.currency === 'IDR' ? 'Rp ' : '$');

      // Check open / running positions
      const openTradesRes = await db.execute({
        sql: "SELECT * FROM trades WHERE user_id = ? AND result = 'Pending' ORDER BY created_at DESC",
        args: [user.id]
      });

      const openTrades = openTradesRes.rows;

      let msg = `⚖️ <b>MANAJEMEN BREAK EVEN (BE)</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `🎯 <b>Toleransi BE Akun Anda:</b> ±${sym}${tolerance.toFixed(2)}\n\n` +
                `📌 <b>Klasifikasi Status Break Even:</b>\n` +
                `• <b>BE+</b> : Profit tipis di bawah toleransi (+${sym}0.01 s/d +${sym}${tolerance.toFixed(2)})\n` +
                `• <b>BE</b>  : Impas murni ($0.00 / 0 pip)\n` +
                `• <b>BE-</b> : Slippage/komisi tipis (-${sym}0.01 s/d -${sym}${tolerance.toFixed(2)})\n\n`;

      const buttons: any[] = [];

      if (openTrades.length > 0) {
        msg += `<b>⏳ Posisi Running Saat Ini (${openTrades.length} Trade):</b>\n`;
        openTrades.forEach((t: any) => {
          msg += `<b>#${t.id}</b>: ${t.direction} ${t.pair} (${t.position_size} lot) @ ${t.entry_price || '-'}\n`;
          buttons.push([
            Markup.button.callback(`⚡ Tutup #${t.id} ${t.pair} (${t.direction})`, `cls_start_${t.id}`)
          ]);
        });
        msg += `\n<i>Klik tombol di bawah untuk langsung menutup posisi running ke status BE yang diinginkan!</i>`;
      } else {
        msg += `<i>Saat ini tidak ada trade yang berstatus 'Pending' / Running.</i>\n\n` +
               `<b>Cara Catat Langsung via Telegram:</b>\n` +
               `• <code>/sell XAUUSD 0.83 +5 BE+</code>\n` +
               `• <code>/sell XAUUSD 0.83 0 BE</code>\n` +
               `• <code>/sell XAUUSD 0.83 -5 BE-</code>\n` +
               `• Atau saat close posisi: <code>/closed</code>`;
      }

      buttons.push([
        Markup.button.callback('⏳ Cek Running Trades', 'cmd_running'),
        Markup.button.callback('📑 Rekap Hari Ini', 'cmd_rekap')
      ]);
      buttons.push([Markup.button.callback('📱 Menu Utama', 'cmd_menu')]);

      await sendOrEdit(ctx, msg, false, buttons);
    } catch (e) {
      console.error("handleBe error:", e);
      await ctx.reply('Terjadi kesalahan saat memuat manajemen BE.');
    }
  };

  bot.command(['rekap', 'daily', 'rekapitulasi'], (ctx) => handleRekap(ctx));
  bot.action('cmd_rekap', (ctx) => handleRekap(ctx));

  bot.command(['gold', 'xau', 'emas'], (ctx) => handleGold(ctx));
  bot.action('cmd_gold', (ctx) => handleGold(ctx));

  bot.command(['be', 'breakeven'], (ctx) => handleBe(ctx));
  bot.action('cmd_be', (ctx) => handleBe(ctx));

  // ========================================================
  // COMMAND: /analytic /analytics - Tampilan Analytics & Dropdown Sync
  // ========================================================
  const handleAnalytic = async (ctx: any, forcedMode?: 'daily' | 'weekly', bannerMsg?: string) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);

      const text = (ctx.message?.text || '').toLowerCase().trim();
      let mode: 'daily' | 'weekly' = forcedMode || (user.analytics_timeframe === 'daily' ? 'daily' : 'weekly');

      if (!forcedMode) {
        if (text.includes('harian') || text.includes('daily') || text.includes('hari')) {
          mode = 'daily';
          await db.execute({
            sql: "UPDATE users SET analytics_timeframe = 'daily' WHERE id = ?",
            args: [user.id]
          });
          user.analytics_timeframe = 'daily';
        } else if (text.includes('weekly') || text.includes('minggu') || text.includes('mingguan')) {
          mode = 'weekly';
          await db.execute({
            sql: "UPDATE users SET analytics_timeframe = 'weekly' WHERE id = ?",
            args: [user.id]
          });
          user.analytics_timeframe = 'weekly';
        }
      }

      const s = await getUserEquityData(user.id, user);
      const isNano = user.currency === 'NANO';
      const isCent = user.currency === 'USC' || isNano;
      const sym = isCent ? '¢' : (user.currency === 'IDR' ? 'Rp ' : '$');

      const tradesRes = await db.execute({
        sql: "SELECT id, pair, direction, setup_name, entry_price, sl, tp, position_size, result, realized_pl, pips, created_at FROM trades WHERE user_id = ? AND result != 'Pending' ORDER BY created_at DESC",
        args: [user.id]
      });
      const allTrades = tradesRes.rows;

      const now = new Date();
      let filteredTrades: any[] = [];
      let periodLabel = '';
      let dateRangeStr = '';

      if (mode === 'daily') {
        periodLabel = 'HARIAN (DAILY)';
        const todayWibStr = new Date(now.toLocaleString("en-US", { timeZone: "Asia/Jakarta" })).toISOString().split('T')[0];
        const todayUtcStr = now.toISOString().split('T')[0];
        dateRangeStr = todayWibStr;

        filteredTrades = allTrades.filter((t: any) => {
          let d = t.created_at || '';
          if (!d.includes('Z')) d += 'Z';
          try {
            const dt = new Date(d);
            const dtWibStr = new Date(dt.toLocaleString("en-US", { timeZone: "Asia/Jakarta" })).toISOString().split('T')[0];
            const dtUtcStr = dt.toISOString().split('T')[0];
            return dtWibStr === todayWibStr || dtUtcStr === todayUtcStr;
          } catch(e) { return false; }
        });
      } else {
        periodLabel = 'WEEKLY (MINGGUAN)';
        const dayOfWeek = now.getDay();
        const diffToMonday = (dayOfWeek + 6) % 7;
        const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMonday, 0, 0, 0, 0);
        const sunday = new Date(monday.getTime() + 7 * 24 * 60 * 60 * 1000 - 1);
        dateRangeStr = `${monday.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' })} – ${sunday.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })}`;

        filteredTrades = allTrades.filter((t: any) => {
          let d = t.created_at || '';
          if (!d.includes('Z')) d += 'Z';
          try {
            const tDate = new Date(d);
            return tDate >= monday && tDate <= sunday;
          } catch(e) { return false; }
        });
      }

      let totalPL = 0;
      let wins = 0;
      let losses = 0;
      let grossProfit = 0;
      let grossLoss = 0;
      let totalPips = 0;

      filteredTrades.forEach((t: any) => {
        const pl = Number(t.realized_pl) || 0;
        totalPL += pl;
        const isWin = (t.result || '').toUpperCase() === 'WIN';
        if (isWin) {
          wins++;
          grossProfit += Math.max(0, pl);
        } else if ((t.result || '').toUpperCase() === 'LOSS') {
          losses++;
          grossLoss += Math.abs(Math.min(0, pl));
        }

        const pips = (t.pips !== null && t.pips !== undefined && !isNaN(Number(t.pips)))
          ? Number(t.pips)
          : calculatePips(t.pair || 'XAUUSD', t.entry_price || 0, t.tp || 0, pl, t.position_size || 0.1, isWin, isNano);
        totalPips += pips;
      });

      const totalCount = filteredTrades.length;
      const winRate = totalCount > 0 ? ((wins / totalCount) * 100).toFixed(1) : '0.0';
      const profitFactor = grossLoss > 0 ? (grossProfit / grossLoss).toFixed(2) : (grossProfit > 0 ? 'MAX' : '0.00');
      const signPL = totalPL >= 0 ? '+' : '';
      const signPips = totalPips >= 0 ? '+' : '';

      // Drawdown calculations
      const dailyDDPct = user.prop_firm_daily_dd ? Number(user.prop_firm_daily_dd) : 5.0;
      const maxDDPct = user.prop_firm_max_dd ? Number(user.prop_firm_max_dd) : 10.0;
      const initialBal = s.initialBal || 1000;

      const dailyMaxLoss = Math.max(25, (initialBal * dailyDDPct) / 100);
      const todayLoss = s.todayLoss || 0;
      const dailyDDRemaining = Math.max(0, dailyMaxLoss - todayLoss);
      const dailyDDUsedPct = dailyMaxLoss > 0 ? Math.min(100, (todayLoss / dailyMaxLoss) * 100) : 0;

      const weeklyMaxLoss = Math.max(50, (initialBal * maxDDPct) / 100);
      const weekLoss = grossLoss;
      const weeklyDDRemaining = Math.max(0, weeklyMaxLoss - weekLoss);
      const weeklyDDUsedPct = weeklyMaxLoss > 0 ? Math.min(100, (weekLoss / weeklyMaxLoss) * 100) : 0;

      const activeLoss = mode === 'daily' ? todayLoss : weekLoss;
      const activeMaxLoss = mode === 'daily' ? dailyMaxLoss : weeklyMaxLoss;
      const activeDDPct = mode === 'daily' ? dailyDDPct : maxDDPct;
      const activeDDRemaining = mode === 'daily' ? dailyDDRemaining : weeklyDDRemaining;
      const activeDDUsedPct = mode === 'daily' ? dailyDDUsedPct : weeklyDDUsedPct;

      let ddStatusText = '🛡️ AMAN';
      if (activeDDUsedPct >= 100) ddStatusText = '🚨 LIMIT TERLAMPAUI!';
      else if (activeDDUsedPct >= 70) ddStatusText = '⚠️ WASPADA (Mendekati Limit)';

      let msg = '';
      if (bannerMsg) {
        msg += `${bannerMsg}\n\n`;
      }

      msg += `📊 <b>FITUR ANALYTICS: ${periodLabel}</b>\n` +
             `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
             `👤 <b>Akun:</b> <code>${user.username}</code> | 🌐 <b>Dropdown Web:</b> <code>${mode === 'daily' ? 'Harian' : 'Weekly'}</code>\n` +
             `📅 <b>Periode:</b> <b>${dateRangeStr}</b>\n` +
             `💰 <b>Equity Terkini:</b> <b>${sym}${s.currentEquity.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b>\n\n` +
             `📈 <b>METRIK UTAMA (${mode === 'daily' ? 'HARI INI' : 'MINGGU INI'}):</b>\n` +
             `• Net Realized P/L: <b>${signPL}${sym}${totalPL.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b>\n` +
             `• Win Rate: <b>${winRate}%</b> (${wins}W · ${losses}L)\n` +
             `• Total Trades: <b>${totalCount}</b> Closed\n` +
             `• Profit Factor: <b>${profitFactor}</b>\n` +
             `• Akumulasi Pips: <b>${signPips}${totalPips} Pips</b>\n\n` +
             `🛡️ <b>STATUS DRAWDOWN (DD) & BUFFER:</b>\n` +
             `• Batas DD (${mode === 'daily' ? 'Harian' : 'Weekly'}): <b>${activeDDPct}%</b> (Max Loss: ${sym}${activeMaxLoss.toLocaleString('en-US', { minimumFractionDigits: 2 })})\n` +
             `• Realized Loss: <b>-${sym}${activeLoss.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b> (${activeDDUsedPct.toFixed(1)}% terpakai)\n` +
             `• Sisa Buffer Aman: <b>${sym}${activeDDRemaining.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b>\n` +
             `• Status Evaluasi: <b>${ddStatusText}</b>\n` +
             `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
             `<i>💡 Atur dropdown tampilan atau ubah batas DD lewat tombol di bawah:</i>`;

      const buttons = [
        [
          mode === 'daily'
            ? Markup.button.callback('✅ 📅 Harian (Aktif)', 'cmd_noop')
            : Markup.button.callback('👉 📅 Set Dropdown: Harian', 'cmd_set_analytic_daily'),
          mode === 'weekly'
            ? Markup.button.callback('✅ 📆 Weekly (Aktif)', 'cmd_noop')
            : Markup.button.callback('👉 📆 Set Dropdown: Weekly', 'cmd_set_analytic_weekly')
        ],
        [
          Markup.button.callback('🛡️ Atur Batas Drawdown (DD)', 'cmd_open_setdd'),
          Markup.button.callback('🔄 Refresh Data', mode === 'daily' ? 'cmd_set_analytic_daily' : 'cmd_set_analytic_weekly')
        ],
        [
          Markup.button.callback('📝 Jurnal Baru', 'cmd_start_journal'),
          Markup.button.callback('💰 Cek Saldo', 'cmd_saldo')
        ],
        [
          Markup.button.url('🌐 Buka Web Analytics', 'https://jalu-trading-jurnal.vercel.app/'),
          Markup.button.callback('📱 Menu Utama', 'cmd_menu')
        ]
      ];

      await sendOrEdit(ctx, msg, false, buttons);
    } catch (e) {
      console.error("handleAnalytic error:", e);
      await ctx.reply('Terjadi kesalahan saat memuat analytics.');
    }
  };

  bot.command(['analytic', 'analytics'], (ctx) => handleAnalytic(ctx));
  bot.action('cmd_analytic', (ctx) => handleAnalytic(ctx));
  bot.action('cmd_set_analytic_daily', async (ctx: any) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (user) {
        await db.execute({
          sql: "UPDATE users SET analytics_timeframe = 'daily' WHERE id = ?",
          args: [user.id]
        });
        user.analytics_timeframe = 'daily';
      }
      await handleAnalytic(ctx, 'daily', '✅ <b>Dropdown Analytics di Web & Bot berhasil diatur ke: HARIAN (Daily)!</b>');
    } catch (e) {
      console.error(e);
      await handleAnalytic(ctx, 'daily');
    }
  });

  bot.action('cmd_set_analytic_weekly', async (ctx: any) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (user) {
        await db.execute({
          sql: "UPDATE users SET analytics_timeframe = 'weekly' WHERE id = ?",
          args: [user.id]
        });
        user.analytics_timeframe = 'weekly';
      }
      await handleAnalytic(ctx, 'weekly', '✅ <b>Dropdown Analytics di Web & Bot berhasil diatur ke: WEEKLY (Mingguan)!</b>');
    } catch (e) {
      console.error(e);
      await handleAnalytic(ctx, 'weekly');
    }
  });

  // ========================================================
  // COMMAND: /setdd /drawdown /setdrawdown - Atur Batas Drawdown (DD)
  // ========================================================
  const handleSetDD = async (ctx: any, customType?: 'daily' | 'weekly', customValue?: number) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);

      const isNano = user.currency === 'NANO';
      const isCent = user.currency === 'USC' || isNano;
      const sym = isCent ? '¢' : (user.currency === 'IDR' ? 'Rp ' : '$');
      const s = await getUserEquityData(user.id, user);

      let ddType = customType;
      let ddVal = customValue;

      if (!ddType && !ddVal) {
        const text = (ctx.message?.text || '').trim();
        const parts = text.split(/\s+/);
        if (parts.length === 2) {
          const val = parseFloat(parts[1].replace('%', ''));
          if (!isNaN(val) && val > 0 && val <= 50) {
            ddType = 'daily';
            ddVal = val;
          }
        } else if (parts.length >= 3) {
          const typeStr = parts[1].toLowerCase();
          const val = parseFloat(parts[2].replace('%', ''));
          if (!isNaN(val) && val > 0 && val <= 50) {
            ddType = (typeStr === 'weekly' || typeStr === 'mingguan' || typeStr === 'max') ? 'weekly' : 'daily';
            ddVal = val;
          }
        }
      }

      if (ddType && ddVal) {
        if (ddType === 'daily') {
          await db.execute({
            sql: "UPDATE users SET prop_firm_daily_dd = ? WHERE id = ?",
            args: [ddVal, user.id]
          });
          user.prop_firm_daily_dd = ddVal;
        } else {
          await db.execute({
            sql: "UPDATE users SET prop_firm_max_dd = ?, weekly_dd = ? WHERE id = ?",
            args: [ddVal, ddVal, user.id]
          });
          user.prop_firm_max_dd = ddVal;
          user.weekly_dd = ddVal;
        }

        const maxLoss = ((s.initialBal || 1000) * ddVal) / 100;
        const successMsg =
          `🛡️ <b>BATAS DRAWDOWN (DD) BERHASIL DIATUR!</b>\n` +
          `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
          `👤 Akun: <code>${user.username}</code>\n` +
          `⚙️ Parameter: <b>${ddType === 'daily' ? 'Daily DD (Harian)' : 'Weekly / Max DD'}</b>\n` +
          `🎯 Batas Persentase: <b>${ddVal}%</b>\n` +
          `💵 Toleransi Max Loss: <b>${sym}${maxLoss.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b> (dari modal ${sym}${s.initialBal.toLocaleString('en-US', { minimumFractionDigits: 2 })})\n` +
          `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
          `✅ <i>Tersinkronisasi otomatis dengan Web Analytics & peringatan Telegram!</i>`;

        const btns = [
          [Markup.button.callback('📊 Buka Analytics', 'cmd_analytic'), Markup.button.callback('🛡️ Atur DD Lain', 'cmd_open_setdd')],
          [Markup.button.callback('📱 Menu Utama', 'cmd_menu')]
        ];
        return sendOrEdit(ctx, successMsg, false, btns);
      }

      // Display Drawdown Configuration Menu
      const curDailyDD = user.prop_firm_daily_dd ? Number(user.prop_firm_daily_dd) : 5.0;
      const curMaxDD = user.prop_firm_max_dd ? Number(user.prop_firm_max_dd) : 10.0;
      const dailyMaxLoss = ((s.initialBal || 1000) * curDailyDD) / 100;
      const weeklyMaxLoss = ((s.initialBal || 1000) * curMaxDD) / 100;

      const msg =
        `🛡️ <b>PENGATURAN BATAS DRAWDOWN (DD)</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `👤 Akun: <code>${user.username}</code> | Modal Awal: <b>${sym}${s.initialBal.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b>\n\n` +
        `📊 <b>STATUS BATAS DD SAAT INI:</b>\n` +
        `• <b>Daily Drawdown (Harian):</b> <b>${curDailyDD}%</b> (Max Loss: ${sym}${dailyMaxLoss.toFixed(2)})\n` +
        `• <b>Weekly / Max Drawdown:</b> <b>${curMaxDD}%</b> (Max Loss: ${sym}${weeklyMaxLoss.toFixed(2)})\n\n` +
        `Pilih batas preset cepat di bawah atau ketik di chat:\n` +
        `• <code>/setdd daily [persen]</code> (cth: <code>/setdd daily 4</code>)\n` +
        `• <code>/setdd weekly [persen]</code> (cth: <code>/setdd weekly 12</code>)\n` +
        `• <code>/setdd [persen]</code> (cth: <code>/setdd 5</code>)`;

      const btns = [
        [Markup.button.callback(`📅 DD Harian: 3%`, 'cmd_setdd_daily_3'), Markup.button.callback(`📅 DD Harian: 5%`, 'cmd_setdd_daily_5'), Markup.button.callback(`📅 DD Harian: 8%`, 'cmd_setdd_daily_8')],
        [Markup.button.callback(`📆 DD Weekly: 8%`, 'cmd_setdd_weekly_8'), Markup.button.callback(`📆 DD Weekly: 10%`, 'cmd_setdd_weekly_10'), Markup.button.callback(`📆 DD Weekly: 15%`, 'cmd_setdd_weekly_15')],
        [Markup.button.callback('📊 Kembali ke Analytics', 'cmd_analytic'), Markup.button.callback('📱 Menu Utama', 'cmd_menu')]
      ];

      await sendOrEdit(ctx, msg, false, btns);
    } catch (e) {
      console.error("handleSetDD error:", e);
      await ctx.reply('Terjadi kesalahan saat memuat pengaturan drawdown.');
    }
  };

  bot.command(['setdd', 'drawdown', 'setdrawdown'], (ctx) => handleSetDD(ctx));
  bot.command('dd', (ctx) => handleAnalytic(ctx));
  bot.action('cmd_open_setdd', (ctx) => handleSetDD(ctx));
  bot.action(/cmd_setdd_daily_(\d+(\.\d+)?)/, async (ctx: any) => {
    const val = parseFloat(ctx.match[1]);
    await handleSetDD(ctx, 'daily', val);
  });
  bot.action(/cmd_setdd_weekly_(\d+(\.\d+)?)/, async (ctx: any) => {
    const val = parseFloat(ctx.match[1]);
    await handleSetDD(ctx, 'weekly', val);
  });
  bot.action('cmd_noop', (ctx: any) => ctx.answerCbQuery('Opsi ini sudah aktif.'));

  // COMMAND: /setgoal /goal /target - Configure target balance / equity goal
  const handleSetGoal = async (ctx: any, customValue?: number) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);

      let targetGoal = customValue;
      if (targetGoal === undefined) {
        const text = (ctx.message?.text || '').trim();
        const parts = text.split(/\s+/);
        if (parts.length > 1) {
          const parsed = parseFloat(parts[1].replace(/,/g, '').replace('$', '').replace('¢', ''));
          if (!isNaN(parsed) && parsed > 0) {
            targetGoal = parsed;
          }
        }
      }

      const isNano = user.currency === 'NANO';
      const isCent = user.currency === 'USC' || isNano;
      const sym = isCent ? '¢' : (user.currency === 'IDR' ? 'Rp ' : '$');

      if (targetGoal !== undefined && !isNaN(targetGoal) && targetGoal > 0) {
        await db.execute({
          sql: "UPDATE users SET target_balance = ? WHERE id = ?",
          args: [targetGoal, user.id]
        });
        user.target_balance = targetGoal;

        const s = await getUserEquityData(user.id, user);
        const remaining = Math.max(0, targetGoal - s.currentEquity);
        const pct = targetGoal > 0 ? Math.min(100, Math.max(0, (s.currentEquity / targetGoal) * 100)) : 0;
        const pBar = renderProgressBar(pct, 10);
        const isReached = s.currentEquity >= targetGoal;

        const successMsg =
          `🎯 <b>TARGET GOAL BERHASIL DIATUR!</b>\n` +
          `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
          `👤 Akun: <code>${user.username}</code>\n` +
          `🎯 Target Equity: <b>${sym}${targetGoal.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b>\n` +
          `⚡ Equity Terkini: <b>${sym}${s.currentEquity.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b>\n` +
          `📊 Progres: <b>${pBar} ${pct.toFixed(1)}%</b>\n` +
          `🏁 Status: <b>${isReached ? '🏆 TARGET TERCAPAI!' : `Sisa ${sym}${remaining.toLocaleString('en-US', { minimumFractionDigits: 2 })} lagi`}</b>\n\n` +
          `💡 <i>Kini setiap perintah <code>/today</code> otomatis memantau progres Anda menuju target goal ini!</i>`;

        const btns = [
          [Markup.button.callback('📊 Cek Progres Hari Ini', 'cmd_today'), Markup.button.callback('💰 Cek Saldo', 'cmd_saldo')],
          [Markup.button.callback('📱 Menu Utama', 'cmd_menu')]
        ];
        return sendOrEdit(ctx, successMsg, false, btns);
      }

      // Show current goal & quick preset buttons
      const currentGoal = user.target_balance ? Number(user.target_balance) : (user.initial_balance ? Number(user.initial_balance) * 1.2 : 10800);
      const s = await getUserEquityData(user.id, user);
      const remaining = Math.max(0, currentGoal - s.currentEquity);
      const pct = currentGoal > 0 ? Math.min(100, Math.max(0, (s.currentEquity / currentGoal) * 100)) : 0;
      const pBar = renderProgressBar(pct, 10);
      const isReached = s.currentEquity >= currentGoal;

      const msg =
        `🎯 <b>PENGATURAN TARGET GOAL TRADING (/setgoal)</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `👤 Akun: <code>${user.username}</code>\n` +
        `🎯 Target Saat Ini: <b>${sym}${currentGoal.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b>\n` +
        `⚡ Equity Saat Ini: <b>${sym}${s.currentEquity.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b>\n` +
        `📊 Progres: <b>${pBar} ${pct.toFixed(1)}%</b>\n` +
        `🏁 Status: <b>${isReached ? '🏆 TARGET TERCAPAI!' : `Sisa ${sym}${remaining.toLocaleString('en-US', { minimumFractionDigits: 2 })} lagi`}</b>\n\n` +
        `Pilih nominal target cepat di bawah atau ketik:\n` +
        `<code>/setgoal [jumlah]</code> (contoh: <code>/setgoal 20000</code>)`;

      const presets = isCent
        ? [10000, 25000, 50000, 100000, 200000, 500000]
        : [1500, 2000, 5000, 10000, 25000, 50000];

      const presetRows: any[] = [];
      let currentRow: any[] = [];
      presets.forEach(val => {
        currentRow.push(Markup.button.callback(`${sym}${val >= 1000 ? `${val/1000}k` : val}`, `cmd_setgoal_${val}`));
        if (currentRow.length === 3) {
          presetRows.push(currentRow);
          currentRow = [];
        }
      });
      if (currentRow.length > 0) presetRows.push(currentRow);
      presetRows.push([Markup.button.callback('📱 Kembali ke Menu', 'cmd_menu')]);

      return sendOrEdit(ctx, msg, false, presetRows);
    } catch (e) {
      console.error('handleSetGoal error:', e);
      await ctx.reply('❌ Terjadi kesalahan saat mengatur target goal.');
    }
  };

  bot.command(['setgoal', 'goal', 'target', 'settarget'], (ctx) => handleSetGoal(ctx));
  bot.action('cmd_setgoal', (ctx) => handleSetGoal(ctx));
  bot.action(/^cmd_setgoal_(\d+)$/, async (ctx: any) => {
    const val = parseFloat(ctx.match[1]);
    await handleSetGoal(ctx, val);
  });

  // COMMAND: /lot - Automatic position size calculator with custom risk integration
  const handleLotCalc = async (ctx: any) => {
    try {
      const parts = (ctx.message?.text || '').trim().split(/\s+/);
      const customPips = parts.length > 1 ? parseFloat(parts[1]) : null;

      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      const eq = user ? (await getUserEquityData(user.id, user)).currentEquity : 1000;
      const userRisk = (user && user.default_risk !== undefined && user.default_risk !== null && !isNaN(Number(user.default_risk)))
        ? Number(user.default_risk)
        : 2.5;

      const isNano = user?.currency === 'NANO';
      const isCent = user?.currency === 'USC';
      const pipMultiplier = isNano ? 1 : 10;
      const unitSym = isNano ? '¢' : (isCent ? '¢' : '$');
      const accountTypeName = isNano ? 'Nano (1 pip = 1¢/lot)' : (isCent ? 'Cent (1 pip = 10¢/lot)' : 'Standard (1 pip = $10/lot)');

      const userRiskNominal = (eq * (userRisk / 100));

      let msg = `🧮 <b>KALKULATOR LOT & RISK MANAGEMENT</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `👤 Akun: <b>${user?.username || 'Trader'}</b>\n` +
                `🏷️ Tipe Akun: <b>${accountTypeName}</b>\n` +
                `💰 Equity: <b>${unitSym}${eq.toFixed(2)}</b>\n` +
                `🛡️ Setting Risiko: <b>${userRisk}%</b> (Ganti: <code>/setrisk</code>)\n` +
                `💡 Pip Value: <b>${isNano ? '1¢ ($0.01)' : isCent ? '10¢ ($0.10)' : '$10.00'} / 1.00 Lot</b>\n\n`;

      if (customPips && customPips > 0) {
        const userLot = userRiskNominal / (customPips * pipMultiplier);
        const risk1Lot = (eq * 0.01) / (customPips * pipMultiplier);
        const risk2Lot = (eq * 0.02) / (customPips * pipMultiplier);

        msg += `🎯 <b>Stop Loss: ${customPips} Pips</b>\n` +
               `⭐ <b>Rekomendasi Anda (${userRisk}% = ${unitSym}${userRiskNominal.toFixed(2)}):</b> ➡️ <b>${userLot.toFixed(2)} Lot</b>\n\n` +
               `<i>Perbandingan toleransi risiko lain:</i>\n` +
               `• Risk 1.0% (${unitSym}${(eq * 0.01).toFixed(2)}) ➡️ <b>${risk1Lot.toFixed(2)} Lot</b>\n` +
               `• Risk 2.0% (${unitSym}${(eq * 0.02).toFixed(2)}) ➡️ <b>${risk2Lot.toFixed(2)} Lot</b>\n\n` +
               `<i>Formula: Lot = Nominal Risk / (SL Pips × ${pipMultiplier})</i>\n` +
               `<i>(0.04 Lot × 100 Pips = ${isNano ? '4¢' : isCent ? '40¢' : '$40'})</i>`;
      } else {
        msg += `🛡️ <b>Rekomendasi Lot (Setting Risiko ${userRisk}% = ${unitSym}${userRiskNominal.toFixed(2)}):</b>\n` +
               `• SL 15 pips ➡️ <b>${(userRiskNominal / (15 * pipMultiplier)).toFixed(2)} Lot</b>\n` +
               `• SL 20 pips ➡️ <b>${(userRiskNominal / (20 * pipMultiplier)).toFixed(2)} Lot</b>\n` +
               `• SL 25 pips ➡️ <b>${(userRiskNominal / (25 * pipMultiplier)).toFixed(2)} Lot</b>\n` +
               `• SL 30 pips ➡️ <b>${(userRiskNominal / (30 * pipMultiplier)).toFixed(2)} Lot</b>\n` +
               `• SL 40 pips ➡️ <b>${(userRiskNominal / (40 * pipMultiplier)).toFixed(2)} Lot</b>\n` +
               `• SL 50 pips ➡️ <b>${(userRiskNominal / (50 * pipMultiplier)).toFixed(2)} Lot</b>\n\n` +
               `<i>💡 Ketik <code>/lot [pips]</code> untuk menghitung SL spesifik (cth: <code>/lot 25</code>).\n` +
               `Ketik <code>/setrisk [persen]</code> untuk mengatur persentase risiko.\n` +
               `Ketik <code>/setaccount [nano/cent/standard]</code> untuk ganti tipe akun.</i>`;
      }

      const buttons = [
        [
          { text: isNano ? '✅ Nano (1¢)' : 'Ganti ke Nano (1¢)', callback_data: 'cmd_set_account_nano' },
          { text: isCent ? '✅ Cent (10¢)' : 'Ganti ke Cent (10¢)', callback_data: 'cmd_set_account_cent' },
          { text: (!isNano && !isCent) ? '✅ Standard ($10)' : 'Ganti Standard ($10)', callback_data: 'cmd_set_account_standard' }
        ],
        [
          { text: '🛡️ Atur Risiko (/setrisk)', callback_data: 'cmd_setrisk' },
          { text: '📱 Menu Utama', callback_data: 'cmd_menu' }
        ]
      ];

      await sendOrEdit(ctx, msg, false, buttons);
    } catch (e) {
      console.error(e);
      await ctx.reply('Terjadi kesalahan kalkulator lot.');
    }
  };
  bot.command('lot', handleLotCalc);
  bot.action('cmd_lot', handleLotCalc);

  // COMMAND: /setaccount - Configure account type (Standard, Cent, Nano)
  const handleSetAccount = async (ctx: any, targetType?: string) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) {
        return ctx.reply('⚠️ Akun belum terhubung. Gunakan <code>/link [username]</code> terlebih dahulu.', { parse_mode: 'HTML' });
      }

      let chosen = targetType;
      if (!chosen) {
        const text = (ctx.message?.text || '').trim().toLowerCase();
        const parts = text.split(/\s+/);
        if (parts.length > 1) {
          const arg = parts[1];
          if (arg.includes('nano')) chosen = 'NANO';
          else if (arg.includes('cent') || arg.includes('usc')) chosen = 'USC';
          else if (arg.includes('usd') || arg.includes('standard')) chosen = 'USD';
        }
      }

      if (chosen && ['NANO', 'USC', 'USD'].includes(chosen)) {
        await ensureTables();
        await db.execute({
          sql: "UPDATE users SET currency = ? WHERE id = ?",
          args: [chosen, user.id]
        });
        user.currency = chosen;

        const isNano = chosen === 'NANO';
        const isCent = chosen === 'USC';
        const label = isNano 
          ? 'Nano (1 pip = 1¢ | 0.04 lot 100 pips = 4¢)' 
          : isCent 
          ? 'Cent (1 pip = 10¢ | 0.04 lot 100 pips = 40¢)' 
          : 'Standard (1 pip = $10 | 0.04 lot 100 pips = $40)';

        const successMsg =
          `🏷️ <b>TIPE AKUN BERHASIL DIPERBARUI!</b>\n` +
          `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
          `👤 Akun: <b>${user.username}</b>\n` +
          `⚡ Tipe Baru: <b>${label}</b>\n\n` +
          `💡 <i>Kini kalkulasi lot <code>/lot</code> dan penghitungan pips trade otomatis menggunakan multiplier akun ${chosen}!</i>`;

        const btns = [
          [{ text: '🧮 Hitung Lot Sekarang', callback_data: 'cmd_lot' }],
          [{ text: '📱 Buka Menu Utama', callback_data: 'cmd_menu' }]
        ];
        return sendOrEdit(ctx, successMsg, false, btns);
      }

      // Show interactive selection
      const current = user.currency || 'USD';
      const currentLabel = current === 'NANO' ? 'Nano (1¢/lot)' : current === 'USC' ? 'Cent (10¢/lot)' : 'Standard ($10/lot)';
      const msg =
        `🏷️ <b>PILIH TIPE AKUN TRADING</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `👤 Akun: <b>${user.username}</b>\n` +
        `Status Saat Ini: <b>${currentLabel}</b>\n\n` +
        `Pilih tipe akun Anda di bawah ini agar rumus lot & pips akurat:\n` +
        `• <b>Standard (USD):</b> 1 lot = $10/pip | 0.04 lot 100 pips = $40.00\n` +
        `• <b>Cent (USC):</b> 1 lot = 10¢/pip | 0.04 lot 100 pips = 40¢\n` +
        `• <b>Nano:</b> 1 lot = 1¢/pip | 0.04 lot 100 pips = 4¢\n\n` +
        `<i>Atau ketik <code>/setaccount nano</code>, <code>/setaccount cent</code>, atau <code>/setaccount standard</code></i>`;

      const btns = [
        [
          { text: current === 'NANO' ? '✅ Nano (1¢)' : 'Nano (1¢)', callback_data: 'cmd_set_account_nano' },
          { text: current === 'USC' ? '✅ Cent (10¢)' : 'Cent (10¢)', callback_data: 'cmd_set_account_cent' },
          { text: (current !== 'NANO' && current !== 'USC') ? '✅ Standard ($10)' : 'Standard ($10)', callback_data: 'cmd_set_account_standard' }
        ],
        [{ text: '📱 Kembali ke Menu', callback_data: 'cmd_menu' }]
      ];
      return sendOrEdit(ctx, msg, false, btns);
    } catch (e) {
      console.error(e);
      await ctx.reply('Terjadi kesalahan saat mengatur tipe akun.');
    }
  };

  bot.command('setaccount', (ctx: any) => handleSetAccount(ctx));
  bot.command('accounttype', (ctx: any) => handleSetAccount(ctx));
  bot.action('cmd_setaccount', (ctx: any) => handleSetAccount(ctx));
  bot.action('cmd_set_account_nano', (ctx: any) => handleSetAccount(ctx, 'NANO'));
  bot.action('cmd_set_account_cent', (ctx: any) => handleSetAccount(ctx, 'USC'));
  bot.action('cmd_set_account_standard', (ctx: any) => handleSetAccount(ctx, 'USD'));

  // COMMAND: /setrisk - Configure risk percentage per trade
  const handleSetRisk = async (ctx: any, customValue?: number) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) {
        return ctx.reply('⚠️ Akun belum terhubung. Gunakan <code>/link [username]</code> terlebih dahulu.', { parse_mode: 'HTML' });
      }

      let targetRisk = customValue;
      if (targetRisk === undefined) {
        const text = (ctx.message?.text || '').trim();
        const parts = text.split(/\s+/);
        if (parts.length > 1) {
          const parsed = parseFloat(parts[1].replace('%', ''));
          if (!isNaN(parsed) && parsed > 0 && parsed <= 50) {
            targetRisk = parsed;
          }
        }
      }

      if (targetRisk !== undefined && !isNaN(targetRisk) && targetRisk > 0 && targetRisk <= 50) {
        await ensureTables();
        await db.execute({
          sql: "UPDATE users SET default_risk = ? WHERE id = ?",
          args: [targetRisk, user.id]
        });
        user.default_risk = targetRisk;

        const equityData = await getUserEquityData(user.id, user);
        const eq = equityData.currentEquity;
        const nominalRisk = (eq * targetRisk) / 100;

        const successMsg =
          `🛡️ <b>TOLERANSI RISIKO DIPERBARUI!</b>\n` +
          `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
          `👤 Akun: <b>${user.username}</b>\n` +
          `⚡ Risiko Baru: <b>${targetRisk}% per trade</b>\n` +
          `💰 Nominal Risiko (Equity $${eq.toFixed(2)}): <b>$${nominalRisk.toFixed(2)}</b>\n\n` +
          `💡 <i>Kini setiap kalkulasi <code>/lot</code> dan rekomendasi posisi otomatis menggunakan acuan <b>${targetRisk}%</b> modal Anda.</i>`;

        const customButtons = [
          [{ text: '🧮 Hitung Lot Sekarang', callback_data: 'cmd_lot' }],
          [{ text: '📱 Buka Menu Utama', callback_data: 'cmd_menu' }]
        ];
        return sendOrEdit(ctx, successMsg, false, customButtons);
      }

      // Show current risk setting and interactive buttons
      const currentRisk = (user.default_risk !== undefined && user.default_risk !== null && !isNaN(Number(user.default_risk)))
        ? Number(user.default_risk)
        : 2.5;

      const equityData = await getUserEquityData(user.id, user);
      const eq = equityData.currentEquity;
      const nominalCurrent = (eq * currentRisk) / 100;

      const msg =
        `🛡️ <b>PENGATURAN TOLERANSI RISIKO (/setrisk)</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `👤 Akun: <b>${user.username}</b>\n` +
        `🎯 Toleransi Saat Ini: <b>${currentRisk}% per trade</b>\n` +
        `💵 Maksimal Loss per Trade: <b>$${nominalCurrent.toFixed(2)}</b> (Equity: $${eq.toFixed(2)})\n\n` +
        `Pilih persentase risiko cepat di bawah, atau ketik langsung:\n` +
        `<code>/setrisk [persen]</code> (contoh: <code>/setrisk 1.5</code>)`;

      const customButtons = [
        [
          { text: '🛡️ 0.5% (Sangat Aman)', callback_data: 'setrisk_0.5' },
          { text: '🛡️ 1.0% (Konservatif)', callback_data: 'setrisk_1.0' }
        ],
        [
          { text: '🛡️ 1.5% (Disiplin)', callback_data: 'setrisk_1.5' },
          { text: '🛡️ 2.0% (Standar Forex)', callback_data: 'setrisk_2.0' }
        ],
        [
          { text: '🛡️ 2.5% (Agresif Terukur)', callback_data: 'setrisk_2.5' },
          { text: '🛡️ 3.0% (Maksimal)', callback_data: 'setrisk_3.0' }
        ]
      ];

      await sendOrEdit(ctx, msg, true, customButtons);
    } catch (e) {
      console.error('handleSetRisk error:', e);
      await ctx.reply('Terjadi kesalahan saat mengatur toleransi risiko.');
    }
  };

  bot.command('setrisk', (ctx) => handleSetRisk(ctx));
  bot.action('cmd_setrisk_menu', (ctx) => handleSetRisk(ctx));
  bot.action(/^setrisk_(\d+(?:\.\d+)?)$/, async (ctx) => {
    const val = parseFloat(ctx.match[1]);
    await handleSetRisk(ctx, val);
  });

  // COMMAND: /news - Kalender Ekonomi USD High Impact & Keyword Utama (Grouped per Jam Rilis WIB)
  const handleNews = async (ctx: any, filterMode: 'xauusd' | 'passed' | 'upcoming' | 'high' = 'xauusd', forceRefresh = false) => {
    try {
      const text = (ctx.message?.text || '').trim();
      const parts = text.split(/\s+/);
      let mode = filterMode;
      if (parts.length > 1) {
        const arg = parts[1].toLowerCase();
        if (arg === 'passed' || arg === 'lewat' || arg === 'selesai' || arg === 'history') mode = 'passed';
        else if (arg === 'upcoming' || arg === 'nanti' || arg === 'akandatang') mode = 'upcoming';
        else if (arg === 'high') mode = 'high';
        else if (arg === 'xau' || arg === 'gold' || arg === 'xauusd') mode = 'xauusd';
      }

      const allXauEvents = await getXauusdEconomicNews(forceRefresh);
      if (!allXauEvents || allXauEvents.length === 0) {
        const fallbackMsg =
          `📰 <b>KALENDER NEWS USD / XAUUSD</b>\n` +
          `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
          `⚠️ <i>Data kalender eksternal sedang diperbarui.</i>\n\n` +
          `<i>Event dipantau: USD High Impact &amp; NFP, Unemployment, Average Hourly Earnings, CPI, PPI, Core PCE, ISM, Jobless Claims, Retail Sales, JOLTS, FOMC.</i>`;
        return sendOrEdit(ctx, fallbackMsg, true);
      }

      let filtered = allXauEvents;
      if (mode === 'passed') {
        filtered = allXauEvents.filter(ev => ev.is_passed);
      } else if (mode === 'upcoming') {
        filtered = allXauEvents.filter(ev => !ev.is_passed);
      } else if (mode === 'high') {
        filtered = allXauEvents.filter(ev => String(ev.impact).toLowerCase() === 'high');
      } else {
        const passedRecent = allXauEvents.filter(ev => ev.is_passed).slice(-4);
        const upcomingNear = allXauEvents.filter(ev => !ev.is_passed).slice(0, 8);
        filtered = [...passedRecent, ...upcomingNear];
      }

      const batches = groupNewsByReleaseTime(filtered).slice(0, 6);
      const modeTitle = mode === 'passed'
        ? '√ SUDAH RILIS'
        : mode === 'upcoming'
        ? '⏳ AKAN DATANG'
        : mode === 'high'
        ? '🔴 USD HIGH IMPACT'
        : '🥇 USD MACRO & HIGH IMPACT';

      let msg = `📰 <b>KALENDER NEWS USD (XAUUSD)</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `🎯 <b>Filter:</b> ${modeTitle}\n` +
                `⏰ <b>Waktu:</b> WIB (Jakarta UTC+7)\n\n`;

      batches.forEach((batch) => {
        const hasAnyActual = batch.events.some(ev => String(ev.actual || '').trim() !== '');
        const isPassed = batch.events.every(ev => ev.is_passed);
        const batchBadge = isPassed ? '✅' : '⏳';

        msg += `${batchBadge} 📅 <b>${escapeHtml(batch.date_wib)} - ${escapeHtml(batch.time_wib)}</b>\n`;
        batch.events.forEach((item, idx) => {
          const numBadge = NUMBER_BADGES[idx] || `${idx + 1}.`;
          const evalRes = evaluateNewsEventImpact(item.title, item.actual, item.forecast);
          const emoji = evalRes.status_emoji ? ` ${evalRes.status_emoji}` : '';
          const subParts: string[] = [];
          if (item.forecast) subParts.push(`Forecast: ${escapeHtml(item.forecast)}`);
          if (item.previous) subParts.push(`Prev: ${escapeHtml(item.previous)}`);
          const subStr = subParts.length > 0 ? ` (${subParts.join(' | ')})` : '';

          msg += `${numBadge} <b>${escapeHtml(item.title)}</b>\n`;
          if (item.actual) {
            msg += `   Actual: <b>${escapeHtml(item.actual)}</b>${emoji}${subStr}\n`;
          } else if (subStr) {
            msg += `   <i>${subParts.join(' | ')}</i>\n`;
          }
        });

        if (hasAnyActual) {
          msg += `📊 <b>Kesimpulan:</b> ${escapeHtml(batch.summary.conclusionText)}\n`;
        }
        msg += `\n`;
      });

      const customButtons = [
        [
          { text: '🥇 XAUUSD Terkini', callback_data: 'news_xauusd' },
          { text: '🔴 High Impact Saja', callback_data: 'news_high' }
        ],
        [
          { text: '√ Sudah Rilis', callback_data: 'news_passed' },
          { text: '⏳ Akan Datang', callback_data: 'news_upcoming' }
        ],
        [
          { text: '🔄 Refresh News', callback_data: 'news_refresh' }
        ]
      ];

      await sendOrEdit(ctx, msg, true, customButtons);
    } catch (err: any) {
      console.error('handleNews error:', err);
      await ctx.reply('Terjadi kesalahan memuat berita ekonomi.');
    }
  };

  bot.command('news', (ctx) => handleNews(ctx, 'xauusd'));
  bot.action('cmd_news', (ctx) => handleNews(ctx, 'xauusd'));
  bot.action('news_xauusd', (ctx) => handleNews(ctx, 'xauusd'));
  bot.action('news_passed', (ctx) => handleNews(ctx, 'passed'));
  bot.action('news_upcoming', (ctx) => handleNews(ctx, 'upcoming'));
  bot.action('news_high', (ctx) => handleNews(ctx, 'high'));
  bot.action('news_today', (ctx) => handleNews(ctx, 'xauusd'));
  bot.action('news_usd', (ctx) => handleNews(ctx, 'xauusd'));
  bot.action('news_all', (ctx) => handleNews(ctx, 'xauusd'));
  bot.action('news_refresh', async (ctx) => {
    await handleNews(ctx, 'xauusd', true);
  });

  // COMMAND: /deposit & /wd
  bot.command(['deposit', 'topup'], async (ctx) => {
    try {
      const parts = ctx.message.text.trim().split(/\s+/);
      if (parts.length < 2) {
        return ctx.reply('❌ Format salah.\nGunakan: <code>/deposit [jumlah]</code>\nContoh: <code>/deposit 500</code>', { parse_mode: 'HTML' });
      }

      const amount = parseFloat(parts[1].replace(/,/g, ''));
      if (isNaN(amount) || amount <= 0) {
        return ctx.reply('❌ Jumlah nominal harus lebih dari 0.');
      }

      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);

      await db.execute({
        sql: "INSERT INTO transactions (user_id, type, amount) VALUES (?, 'deposit', ?)",
        args: [user.id, amount]
      });

      const s = await getUserEquityData(user.id, user);

      const msg = `📥 <b>[DEPOSIT BERHASIL DICATAT]</b>\n` +
                  `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                  `💵 Jumlah: <b>+$${amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b>\n` +
                  `👤 Akun: <code>${user.username}</code>\n` +
                  `⚡ Equity Baru: <b>$${s.currentEquity.toFixed(2)}</b>\n` +
                  `✅ Data otomatis tersinkron ke dashboard web.`;

      await ctx.reply(msg, { parse_mode: 'HTML' });
    } catch (e) {
      console.error(e);
      await ctx.reply('❌ Gagal memproses deposit.');
    }
  });

  bot.command(['wd', 'withdraw'], async (ctx) => {
    try {
      const parts = ctx.message.text.trim().split(/\s+/);
      if (parts.length < 2) {
        return ctx.reply('❌ Format salah.\nGunakan: <code>/wd [jumlah]</code>\nContoh: <code>/wd 200</code>', { parse_mode: 'HTML' });
      }

      const amount = parseFloat(parts[1].replace(/,/g, ''));
      if (isNaN(amount) || amount <= 0) {
        return ctx.reply('❌ Jumlah nominal harus lebih dari 0.');
      }

      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);

      await db.execute({
        sql: "INSERT INTO transactions (user_id, type, amount) VALUES (?, 'withdrawal', ?)",
        args: [user.id, amount]
      });

      const s = await getUserEquityData(user.id, user);

      const msg = `📤 <b>[PENARIKAN (WD) BERHASIL DICATAT]</b>\n` +
                  `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                  `💸 Jumlah: <b>-$${amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</b>\n` +
                  `👤 Akun: <code>${user.username}</code>\n` +
                  `⚡ Sisa Equity: <b>$${s.currentEquity.toFixed(2)}</b>\n` +
                  `✅ Data otomatis tersinkron ke dashboard web.`;

      await ctx.reply(msg, { parse_mode: 'HTML' });
    } catch (e) {
      console.error(e);
      await ctx.reply('❌ Gagal memproses penarikan saldo.');
    }
  });

  // COMMAND: /setmodal (also supports /setbalance, /setsaldo)
  const handleSetModal = async (ctx: any, presetAmount?: number) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);

      let amount = presetAmount;
      if (amount === undefined) {
        const text = (ctx.message?.text || '').trim();
        const parts = text.split(/\s+/);
        if (parts.length > 1) {
          const parsed = parseFloat(parts[1].replace(/,/g, ''));
          if (!isNaN(parsed) && parsed > 0) {
            amount = parsed;
          }
        }
      }

      const isCent = user.currency === 'USC' || user.currency === 'NANO';
      const sym = isCent ? '¢' : (user.currency === 'IDR' ? 'Rp ' : '$');

      if (amount !== undefined && !isNaN(amount) && amount > 0) {
        if (user.prop_firm_enabled) {
          await db.execute({
            sql: "UPDATE users SET prop_firm_balance = ? WHERE id = ?",
            args: [amount, user.id]
          });
          user.prop_firm_balance = amount;
        } else {
          await db.execute({
            sql: "UPDATE users SET initial_balance = ? WHERE id = ?",
            args: [amount, user.id]
          });
          user.initial_balance = amount;
        }

        const s = await getUserEquityData(user.id, user);

        const msg = `🎯 <b>[MODAL AWAL BERHASIL DIPERBARUI]</b>\n` +
                    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                    `👤 Akun: <code>${user.username}</code>\n` +
                    `💰 Modal Baru: <b>${sym}${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b>\n` +
                    `⚡ Current Equity: <b>${sym}${s.currentEquity.toFixed(2)}</b>\n\n` +
                    `💡 <i>Kini kalkulasi drawdown, performa akun, dan kalkulator <code>/lot</code> menggunakan modal awal ini.</i>`;

        const btns = [
          [{ text: '💰 Cek Saldo & Equity', callback_data: 'cmd_saldo' }],
          [{ text: '🧮 Hitung Lot (/lot)', callback_data: 'cmd_lot' }],
          [{ text: '📱 Menu Utama', callback_data: 'cmd_menu' }]
        ];
        return sendOrEdit(ctx, msg, false, btns);
      }

      // If no valid amount provided, show current initial balance and quick preset buttons
      const currentInitial = user.prop_firm_enabled 
        ? (user.prop_firm_balance || 1000) 
        : (user.initial_balance || 10000);
      const s = await getUserEquityData(user.id, user);

      const msg = `💰 <b>ATUR MODAL AWAL AKUN (/setmodal)</b>\n` +
                  `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                  `👤 Akun: <code>${user.username}</code>\n` +
                  `💵 Modal Awal Saat Ini: <b>${sym}${Number(currentInitial).toLocaleString('en-US', { minimumFractionDigits: 2 })}</b>\n` +
                  `⚡ Current Equity: <b>${sym}${s.currentEquity.toFixed(2)}</b>\n\n` +
                  `Pilih nominal modal awal cepat di bawah atau ketik:\n` +
                  `<code>/setmodal [jumlah]</code>\n\n` +
                  `<i>Contoh:</i>\n` +
                  `• <code>/setmodal 10000</code>\n` +
                  `• <code>/setmodal 5000</code>\n` +
                  `• <code>/setmodal 100</code>`;

      const presets = isCent
        ? [1000, 5000, 10000, 50000, 100000, 500000]
        : [500, 1000, 5000, 10000, 25000, 50000, 100000, 200000];

      const presetRows: any[] = [];
      let currentRow: any[] = [];
      presets.forEach((val) => {
        const label = `${sym}${val >= 1000 ? `${val / 1000}k` : val}`;
        currentRow.push(Markup.button.callback(label, `cmd_setmodal_${val}`));
        if (currentRow.length === 3) {
          presetRows.push(currentRow);
          currentRow = [];
        }
      });
      if (currentRow.length > 0) presetRows.push(currentRow);

      presetRows.push([Markup.button.callback('📱 Kembali ke Menu', 'cmd_menu')]);

      return sendOrEdit(ctx, msg, false, presetRows);
    } catch (e) {
      console.error(e);
      await ctx.reply('❌ Gagal mengubah modal awal.');
    }
  };

  bot.command(['setmodal', 'setbalance', 'setsaldo'], (ctx: any) => handleSetModal(ctx));
  bot.action('cmd_setmodal', (ctx: any) => handleSetModal(ctx));
  bot.action(/^cmd_setmodal_(\d+)$/, (ctx: any) => {
    const val = parseFloat(ctx.match[1]);
    return handleSetModal(ctx, val);
  });

  // COMMAND: /undo - Delete last trade
  const handleUndo = async (ctx: any) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);

      const lastTradeRes = await db.execute({
        sql: "SELECT id, pair, direction, realized_pl, result FROM trades WHERE user_id = ? ORDER BY id DESC LIMIT 1",
        args: [user.id]
      });

      if (lastTradeRes.rows.length === 0) {
        return ctx.reply('❌ Belum ada trade yang dapat dihapus.');
      }

      const trade = lastTradeRes.rows[0] as any;
      await db.execute({
        sql: "DELETE FROM trades WHERE id = ?",
        args: [trade.id]
      });

      const s = await getUserEquityData(user.id, user);

      const msg = `↩️ <b>TRADE TERAKHIR BERHASIL DIHAPUS</b>\n` +
                  `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                  `ID: #${trade.id} | Pair: ${trade.pair} (${trade.direction})\n` +
                  `P/L Dibatalkan: $${trade.realized_pl}\n` +
                  `⚡ Equity Dipulihkan: <b>$${s.currentEquity.toFixed(2)}</b>`;

      await sendOrEdit(ctx, msg, true);
    } catch (e) {
      console.error(e);
      await ctx.reply('❌ Gagal menghapus trade.');
    }
  };
  bot.command('undo', handleUndo);
  bot.action('cmd_undo', handleUndo);

  // COMMAND: /reset - Reset all account data (trades, depo/wd, quests)
  const handleResetPrompt = async (ctx: any) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);

      const text = (ctx.message?.text || '').trim();
      const isForce = text.includes('confirm') || text.includes('force') || text.includes('ya');

      if (isForce) {
        return handleResetExecute(ctx, user);
      }

      const tradeCountRes = await db.execute({
        sql: "SELECT COUNT(*) as cnt FROM trades WHERE user_id = ?",
        args: [user.id]
      });
      const tradeCount = Number((tradeCountRes.rows[0] as any)?.cnt || 0);

      const txCountRes = await db.execute({
        sql: "SELECT COUNT(*) as cnt FROM transactions WHERE user_id = ?",
        args: [user.id]
      });
      const txCount = Number((txCountRes.rows[0] as any)?.cnt || 0);

      const isCent = user.currency === 'USC' || user.currency === 'NANO';
      const sym = isCent ? '¢' : (user.currency === 'IDR' ? 'Rp ' : '$');
      const initial = user.prop_firm_enabled ? (user.prop_firm_balance || 1000) : (user.initial_balance || 10000);

      const msg = `⚠️ <b>KONFIRMASI RESET TOTAL DATA AKUN</b>\n` +
                  `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                  `👤 Akun: <code>${user.username}</code> (${user.currency || 'USD'})\n` +
                  `💰 Modal Awal: <b>${sym}${initial.toLocaleString()}</b>\n\n` +
                  `Tindakan ini akan <b>MENGHAPUS SEMUA DATA PERMANEN</b>:\n` +
                  `• 📝 <b>${tradeCount}</b> Catatan Jurnal Trade\n` +
                  `• 💳 <b>${txCount}</b> Riwayat Deposit & Penarikan Saldo\n` +
                  `• 🎮 Seluruh Progres Quest & Karakter\n` +
                  `• 🔄 Mengembalikan Saldo/Equity ke modal awal bersih\n\n` +
                  `<i>⚠️ PERINGATAN: Tindakan ini TIDAK DAPAT DIBATALKAN!</i>\n` +
                  `Apakah Anda yakin ingin mengosongkan seluruh data akun ini?`;

      const btns = [
        [{ text: '⚠️ YA, RESET SEMUA DATA SEKARANG', callback_data: `confirm_reset_${user.id}` }],
        [{ text: '❌ BATALKAN', callback_data: 'cancel_reset' }],
        [{ text: '📱 Kembali ke Menu Utama', callback_data: 'cmd_menu' }]
      ];

      return sendOrEdit(ctx, msg, false, btns);
    } catch (e) {
      console.error(e);
      await ctx.reply('❌ Gagal memeriksa data akun untuk reset.');
    }
  };

  const handleResetExecute = async (ctx: any, targetUser?: any) => {
    try {
      if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
      const telegramId = ctx.from?.id?.toString();

      let user: any = null;
      if (ctx.match && ctx.match[1]) {
        const uid = parseInt(ctx.match[1], 10);
        if (!isNaN(uid)) {
          const uRes = await db.execute({ sql: "SELECT * FROM users WHERE id = ?", args: [uid] });
          if (uRes.rows.length > 0) user = uRes.rows[0];
        }
      }

      if (!user) {
        user = (targetUser && typeof targetUser === 'object' && targetUser.id) 
          ? targetUser 
          : await getActiveUser(telegramId, ctx.from?.username);
      }

      if (!user) return sendUnlinkedPrompt(ctx);

      const actualUserId = Number(user.id);

      // Delete trades, transactions, quests, characters for this user
      await db.execute({ sql: "DELETE FROM trades WHERE user_id = ?", args: [actualUserId] }).catch(() => {});
      await db.execute({ sql: "DELETE FROM transactions WHERE user_id = ?", args: [actualUserId] }).catch(() => {});
      await db.execute({ sql: "DELETE FROM user_quests WHERE user_id = ?", args: [actualUserId] }).catch(() => {});
      await db.execute({ sql: "DELETE FROM user_characters WHERE user_id = ?", args: [actualUserId] }).catch(() => {});

      if (telegramId) {
        journalSessions.delete(telegramId);
        pendingPhotos.delete(telegramId);
        recentBulkBatches.delete(telegramId);
      }

      const isCent = user.currency === 'USC' || user.currency === 'NANO';
      const sym = isCent ? '¢' : (user.currency === 'IDR' ? 'Rp ' : '$');
      const initial = user.prop_firm_enabled ? (user.prop_firm_balance || 1000) : (user.initial_balance || 10000);

      const msg = `✅ <b>DATA AKUN BERHASIL DI-RESET TOTAL!</b>\n` +
                  `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                  `👤 Akun: <code>${user.username}</code>\n` +
                  `• Riwayat Jurnal Trade: <b>0 (Kosong/Bersih)</b>\n` +
                  `• Riwayat Deposit/WD: <b>0 (Kosong/Bersih)</b>\n` +
                  `• Saldo/Equity: <b>${sym}${initial.toLocaleString()}</b> (Kembali ke Modal Awal)\n\n` +
                  `Akun Anda kini siap digunakan untuk mencatat perjalanan trading baru dari lembaran bersih! ✨\n\n` +
                  `💡 <i>Tips: Jika ingin mengatur modal awal baru, ketik:</i>\n` +
                  `<code>/setmodal 10000</code>`;

      const btns = [
        [{ text: '🌐 Buka Web Dashboard', url: 'https://jalu-trading-jurnal.vercel.app/' }],
        [{ text: '📝 Mulai Catat Jurnal (/jurnal)', callback_data: 'cmd_start_journal' }],
        [{ text: '💰 Cek Saldo (/saldo)', callback_data: 'cmd_saldo' }],
        [{ text: '📱 Menu Utama', callback_data: 'cmd_menu' }]
      ];

      return sendOrEdit(ctx, msg, false, btns);
    } catch (e) {
      console.error("handleResetExecute error:", e);
      await ctx.reply('❌ Gagal mereset data akun.');
    }
  };

  bot.command(['reset', 'resetdata', 'cleardata'], handleResetPrompt);
  bot.action('cmd_reset', handleResetPrompt);
  bot.action(/^confirm_reset_(\d+)$/, (ctx) => handleResetExecute(ctx));
  bot.action('cancel_reset', async (ctx: any) => {
    await ctx.answerCbQuery('Reset dibatalkan').catch(() => {});
    const msg = `❌ <b>RESET DATA DIBATALKAN</b>\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━\nSeluruh data trade, saldo, dan riwayat akun Anda tetap aman tersimpan.`;
    const btns = [[{ text: '📱 Menu Utama', callback_data: 'cmd_menu' }]];
    return sendOrEdit(ctx, msg, false, btns);
  });

  // COMMAND: /accounts & /switch
  const handleAccounts = async (ctx: any) => {
    try {
      const telegramId = ctx.from?.id?.toString();
      if (!telegramId) return;

      const activeUser = await getActiveUser(telegramId, ctx.from?.username);

      const accountsRes = await db.execute({
        sql: `SELECT users.id, users.username, users.current_mode, users.initial_balance, users.prop_firm_enabled, users.prop_firm_balance 
              FROM telegram_accounts 
              JOIN users ON telegram_accounts.user_id = users.id 
              WHERE telegram_accounts.telegram_id = ?`,
        args: [telegramId]
      });

      let accounts = accountsRes.rows;
      if (accounts.length === 0 && activeUser) {
        accounts = [activeUser];
      }

      if (accounts.length === 0) {
        return sendUnlinkedPrompt(ctx);
      }

      let msg = `👥 <b>DAFTAR AKUN TRADING TERHUBUNG</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;

      const switchButtons: any[] = [];

      for (let i = 0; i < accounts.length; i++) {
        const acc = accounts[i] as any;
        const isActive = activeUser && activeUser.id === acc.id;
        const s = await getUserEquityData(acc.id, acc);
        const marker = isActive ? '🟢 [AKTIF]' : '⚪';

        msg += `${i + 1}. ${marker} <b>${acc.username}</b>\n` +
               `   • Mode: <code>${acc.current_mode || 'backtest'}</code> | Equity: <b>$${s.currentEquity.toFixed(2)}</b>\n` +
               `   • Net P/L: <b>$${s.totalPL >= 0 ? '+' : ''}${s.totalPL.toFixed(2)}</b> | Total: ${s.tradesCount} trades\n\n`;

        if (!isActive) {
          switchButtons.push([Markup.button.callback(`🔄 Ganti ke ${acc.username}`, `switch_to_${acc.id}`)]);
        }
      }

      msg += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
             `🔄 Untuk berganti akun aktif: ketik <code>/switch [username]</code> atau klik tombol di bawah.`;

      await sendOrEdit(ctx, msg, true, switchButtons);
    } catch (e) {
      console.error(e);
      await ctx.reply('❌ Gagal memuat daftar akun.');
    }
  };
  bot.command('accounts', handleAccounts);
  bot.action('cmd_accounts', handleAccounts);

  // Switch button callback
  bot.action(/switch_to_(\d+)/, async (ctx) => {
    try {
      const targetUserId = parseInt(ctx.match[1], 10);
      const telegramId = ctx.from?.id?.toString();
      if (!telegramId) return;

      const userRes = await db.execute({
        sql: "SELECT * FROM users WHERE id = ?",
        args: [targetUserId]
      });

      if (userRes.rows.length === 0) return ctx.reply('Akun tidak ditemukan.');

      const targetUser = userRes.rows[0] as any;

      await db.execute({
        sql: "INSERT OR REPLACE INTO telegram_sessions (telegram_id, active_user_id) VALUES (?, ?)",
        args: [telegramId, targetUserId]
      });

      const s = await getUserEquityData(targetUserId, targetUser);

      const msg = `🔄 <b>AKUN AKTIF BERHASIL DIGANTI</b>\n` +
                  `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                  `🟢 <b>Akun Aktif Sekarang:</b> <code>${targetUser.username}</code>\n` +
                  `🏷️ <b>Mode:</b> ${targetUser.current_mode || 'backtest'}\n` +
                  `💰 <b>Equity:</b> $${s.currentEquity.toFixed(2)}\n\n` +
                  `Semua pencatatan trade sekarang akan otomatis masuk ke akun ini!`;

      await ctx.editMessageText(msg, {
        parse_mode: 'HTML',
        reply_markup: {
          inline_keyboard: [
            [{ text: '📝 Jurnal Trade Baru', callback_data: 'cmd_start_journal' }],
            [{ text: '🔙 Menu Utama', callback_data: 'cmd_menu' }]
          ]
        }
      });
    } catch (e) {
      console.error(e);
      await ctx.reply('Gagal mengganti akun.');
    }
  });

  // Command: /switch <username>
  bot.command('switch', async (ctx) => {
    try {
      const parts = ctx.message.text.trim().split(/\s+/);
      if (parts.length < 2) {
        return ctx.reply('Gunakan: <code>/switch [username]</code>\nContoh: <code>/switch jalu</code>', { parse_mode: 'HTML' });
      }

      const targetUsername = parts[1];
      const telegramId = ctx.from?.id?.toString();
      if (!telegramId) return;

      const userRes = await db.execute({
        sql: "SELECT * FROM users WHERE LOWER(TRIM(username)) = LOWER(?)",
        args: [targetUsername]
      });

      if (userRes.rows.length === 0) {
        return ctx.reply(`❌ Akun <code>${targetUsername}</code> tidak ditemukan.`, { parse_mode: 'HTML' });
      }

      const targetUser = userRes.rows[0] as any;

      await db.execute({
        sql: "INSERT OR REPLACE INTO telegram_sessions (telegram_id, active_user_id) VALUES (?, ?)",
        args: [telegramId, targetUser.id]
      });
      await db.execute({
        sql: "INSERT OR IGNORE INTO telegram_accounts (telegram_id, user_id) VALUES (?, ?)",
        args: [telegramId, targetUser.id]
      });

      const s = await getUserEquityData(targetUser.id, targetUser);

      const msg = `🔄 <b>AKUN AKTIF BERHASIL DIGANTI</b>\n` +
                  `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                  `🟢 <b>Akun:</b> <code>${targetUser.username}</code>\n` +
                  `💰 <b>Equity:</b> $${s.currentEquity.toFixed(2)}`;

      await ctx.reply(msg, { parse_mode: 'HTML' });
    } catch (e) {
      console.error(e);
      await ctx.reply('❌ Gagal berganti akun.');
    }
  });

  // COMMAND: /link & /login
  bot.command('link', async (ctx) => {
    try {
      const parts = ctx.message.text.trim().split(/\s+/);
      const identifier = parts[1];
      if (!identifier) {
        return ctx.reply('Gunakan: <code>/link [username]</code> (Contoh: <code>/link jalu</code>)', { parse_mode: 'HTML' });
      }

      const res = await db.execute({
        sql: "SELECT * FROM users WHERE LOWER(TRIM(username)) = LOWER(?)",
        args: [identifier]
      });

      if (res.rows.length === 0) {
        return ctx.reply(`❌ Username <code>${escapeHtml(identifier)}</code> tidak ditemukan di database.`, { parse_mode: 'HTML' });
      }

      const user = res.rows[0] as any;
      const telId = ctx.from?.id?.toString();
      if (!telId) return;

      await ensureTables();
      await db.execute({
        sql: "UPDATE users SET telegram_id = ? WHERE id = ?",
        args: [telId, user.id]
      });
      await db.execute({
        sql: "INSERT OR REPLACE INTO telegram_sessions (telegram_id, active_user_id) VALUES (?, ?)",
        args: [telId, user.id]
      });
      await db.execute({
        sql: "INSERT OR IGNORE INTO telegram_accounts (telegram_id, user_id) VALUES (?, ?)",
        args: [telId, user.id]
      });

      await ctx.reply(
        `✅ <b>AKUN BERHASIL DITAUTKAN!</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
        `Telegram Anda sekarang terhubung ke akun <b>${user.username}</b>.\n` +
        `Ketik /jurnal atau /quick untuk mulai mencatat trade!`,
        { parse_mode: 'HTML' }
      );
    } catch (e) {
      console.error(e);
      await ctx.reply('Gagal menautkan akun.');
    }
  });

  bot.command('login', async (ctx) => {
    try {
      const text = (ctx.message?.text || '').trim();
      const parts = text.split(/\s+/);
      if (parts.length < 3) {
        return ctx.reply('Gunakan: <code>/login [username] [password]</code>', { parse_mode: 'HTML' });
      }

      const rawUser = parts[1].trim();
      const rawPassword = parts.slice(2).join(' ').trim();
      const telegramId = ctx.from?.id?.toString();
      if (!telegramId) return;

      const userRes = await db.execute({
        sql: "SELECT * FROM users WHERE LOWER(TRIM(username)) = LOWER(?)",
        args: [rawUser]
      });

      if (userRes.rows.length === 0) {
        return ctx.reply(`❌ Akun <code>${escapeHtml(rawUser)}</code> tidak ditemukan.`, { parse_mode: 'HTML' });
      }

      const user = userRes.rows[0] as any;
      let isValid = false;
      try {
        if (user.password) {
          isValid = bcrypt.compareSync(rawPassword, user.password as string);
        }
      } catch (e) {}

      if (!isValid) {
        return ctx.reply('❌ Password salah! Silakan coba lagi.');
      }

      await ensureTables();
      await db.execute({
        sql: "UPDATE users SET telegram_id = ? WHERE id = ?",
        args: [telegramId, user.id]
      });
      await db.execute({
        sql: "INSERT OR REPLACE INTO telegram_sessions (telegram_id, active_user_id) VALUES (?, ?)",
        args: [telegramId, user.id]
      });
      await db.execute({
        sql: "INSERT OR IGNORE INTO telegram_accounts (telegram_id, user_id) VALUES (?, ?)",
        args: [telegramId, user.id]
      });

      await ctx.reply(`✅ <b>LOGIN BERHASIL!</b>\nSelamat datang, <b>${user.username}</b>.`, { parse_mode: 'HTML' });
    } catch (e) {
      console.error(e);
      await ctx.reply('Gagal memproses login.');
    }
  });

  // WEB DASHBOARD COMMAND (/web, /dashboard, /linkweb, /app)
  const handleWebLink = async (ctx: any) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const msg =
      `🌐 <b>JURNALKU WEB DASHBOARD</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
      `Akses seluruh fitur jurnal trading profesional Anda langsung melalui web browser:\n\n` +
      `🔗 <b>URL Dashboard:</b>\n` +
      `<a href="https://jalu-trading-jurnal.vercel.app/">https://jalu-trading-jurnal.vercel.app/</a>\n\n` +
      `✨ <b>Fitur Lengkap di Web:</b>\n` +
      `• 📊 Quick Trade Lot Calculator (Standard, Cent, Neon)\n` +
      `• 📜 Trade History Terperinci dengan Filter Sesi Pasar\n` +
      `• 🖼️ Gallery Candlestick Before & After Grid (3-Col)\n` +
      `• 🧮 Lot Auto-Calculator & 10-Day MM Compounding\n` +
      `• 📰 Kalender Berita Ekonomi Tier-1 XAUUSD (Live Timer)\n` +
      `• 📈 Weekly Review & Matriks Konsistensi 30 Hari\n\n` +
      `<i>Seluruh data transaksi tersinkronisasi instan & realtime antara Bot Telegram & Web!</i>`;

    const webKeyboard = [
      [Markup.button.url('🚀 Buka Web Dashboard Sekarang', 'https://jalu-trading-jurnal.vercel.app/')],
      [Markup.button.callback('📱 Kembali ke Menu', 'cmd_menu')]
    ];
    await sendOrEdit(ctx, msg, false, webKeyboard);
  };
  bot.command(['web', 'dashboard', 'linkweb', 'app'], handleWebLink);
  bot.action('cmd_web', handleWebLink);

  // CONTROL PANEL MENU (/menu)
  const renderMenu = async (ctx: any) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const telegramId = ctx.from?.id?.toString();
    const user = await getActiveUser(telegramId, ctx.from?.username);

    let msg = `📱 <b>CONTROL PANEL JURNALKU</b>\n` +
              `🌐 <b>Web:</b> <a href="https://jalu-trading-jurnal.vercel.app/">jalu-trading-jurnal.vercel.app</a>\n` +
              `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;

    if (user) {
      const s = await getUserEquityData(user.id, user);
      const isNano = user.currency === 'NANO';
      const isCent = user.currency === 'USC' || isNano;
      const typeLabel = isNano ? 'Nano (1¢/lot)' : isCent ? 'Cent (10¢/lot)' : 'Standard ($10/lot)';
      const unitSym = isCent ? '¢' : (user.currency === 'IDR' ? 'Rp ' : '$');
      const tolerance = Number(user.be_tolerance) || 1.0;
      const targetGoal = user.target_balance ? Number(user.target_balance) : (s.initialBal > 0 ? Math.round(s.initialBal * 1.2) : 10800);
      const goalPct = targetGoal > 0 ? Math.min(100, Math.max(0, (s.currentEquity / targetGoal) * 100)) : 0;
      const pBar = renderProgressBar(goalPct, 8);

      msg += `👤 Akun: <code>${user.username}</code> | Mode: <code>${user.current_mode || 'live'}</code>\n` +
             `🏷️ Tipe: <b>${typeLabel}</b> | Tol. BE: <b>±${unitSym}${tolerance.toFixed(2)}</b>\n` +
             `💰 Equity: <b>${unitSym}${s.currentEquity.toFixed(2)}</b> | WR: <b>${s.winRate}%</b>\n` +
             `🎯 Goal: <b>${pBar} ${goalPct.toFixed(1)}%</b> (${unitSym}${s.currentEquity.toFixed(0)} / ${unitSym}${targetGoal.toFixed(0)})\n\n`;
    } else {
      msg += `⚠️ Akun belum terhubung. Ketik <code>/link username</code> atau <code>/login user pass</code>.\n\n`;
    }

    msg += `<i>💡 Support <b>Before-After TradingView/Traders Casa</b> &amp; <b>Smart BE (WIN, BE+, BE, BE-, LOSS)</b>.</i>\n` +
           `Pilih menu di bawah:`;

    const keyboard = Markup.inlineKeyboard([
      [Markup.button.callback('📝 Jurnal Baru', 'cmd_start_journal'), Markup.button.callback('⚡ Tutup Trade', 'cmd_closed')],
      [Markup.button.callback('🚀 Bulk Before-After', 'cmd_bulk_prompt'), Markup.button.callback('⏳ Trade Running', 'cmd_running')],
      [Markup.button.callback('📑 Rekap Smart BE', 'cmd_rekap'), Markup.button.callback('📊 Analytics & DD', 'cmd_analytic')],
      [Markup.button.callback('🪙 XAUUSD Hub', 'cmd_gold'), Markup.button.callback('📰 News Forex', 'cmd_news')],
      [Markup.button.callback('💰 Saldo & Modal', 'cmd_saldo'), Markup.button.callback('🧮 Kalkulator Lot', 'cmd_lot')],
      [Markup.button.callback('⚖️ Kelola BE', 'cmd_be'), Markup.button.callback('🛡️ Risiko & Target', 'cmd_setrisk_menu')],
      [Markup.button.callback('🏷️ Tipe Akun', 'cmd_setaccount'), Markup.button.callback('👥 Kelola Akun', 'cmd_accounts')],
      [Markup.button.url('🌐 Buka Web JURNALKU', 'https://jalu-trading-jurnal.vercel.app/'), Markup.button.callback('💡 Panduan (/help)', 'cmd_help')]
    ]);

    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: 'HTML', ...keyboard }).catch((err: any) => {
        if (!err?.message?.includes('not modified')) {
          return ctx.reply(msg, { parse_mode: 'HTML', ...keyboard });
        }
      });
    } else {
      await ctx.reply(msg, { parse_mode: 'HTML', ...keyboard });
    }
  };
  bot.command('menu', renderMenu);
  bot.action('cmd_menu', renderMenu);
  bot.action('cmd_running', handleRunningTrades);

  // HELP COMMAND (/help, /bantuan)
  const handleHelp = async (ctx: any) => {
    const helpMsg =
      `📖 <b>PANDUAN LENGKAP BOT JURNALKU</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n` +
      `🚀 <b>1. PENCATATAN TRADE & GALERI BEFORE-AFTER</b>\n` +
      `• <code>/jurnal</code> — Wizard interaktif 8 langkah (Entry, SL/TP, Jam WIB, Alasan Entry, Status Running/Closed, &amp; Chart Before-After)\n` +
      `• <code>/bulk</code> — Input banyak trade sekaligus dalam 1 pesan.\n` +
      `  <b>Format 9 Kolom (<code>|</code>):</b>\n` +
      `  <code>PAIR | TYPE | LOT | PNL | STATUS | REASON | TV_BEFORE | TV_AFTER | TIMESTAMP</code>\n` +
      `  <i>Contoh (bisa langsung paste tanpa /bulk):</i>\n` +
      `  <code>XAUUSD | SELL | 0.27 | +24.30 | WIN | PC M5 + SND retest | https://www.tradingview.com/x/xxxx/ | https://www.tradingview.com/x/yyyy/ | 2026-11-25 21:30</code>\n` +
      `  <i>Kolom ke-9 opsional: <code>YYYY-MM-DD HH:mm</code> atau <code>HH:mm</code> (WIB)</i>\n` +
      `• <code>/quick</code>, <code>/buy</code>, <code>/sell</code> — Catat 1 baris cepat (support 5 outcome, alasan &amp; 2 link chart Before-After):\n` +
      `  ├ <code>/sell XAUUSD 0.83 +60</code> (Otomatis <b>WIN</b>)\n` +
      `  ├ <code>/sell XAUUSD 0.83 +5 BE+</code> (<b>BE+</b> profit tipis)\n` +
      `  ├ <code>/sell XAUUSD 0.83 0 BE</code> (<b>BE</b> impas)\n` +
      `  ├ <code>/sell XAUUSD 0.83 -5 BE-</code> (<b>BE-</b> loss tipis)\n` +
      `  ├ <code>/sell XAUUSD 0.83 -30</code> (Otomatis <b>LOSS</b>)\n` +
      `  └ <code>/buy XAUUSD 0.20 +95 WIN Sweep M5 https://www.tradingview.com/x/aaa/ https://www.tradingview.com/x/bbb/</code>\n` +
      `• <code>/closed</code> — Tutup trade running (wizard 1/1 atau cepat: <code>/closed +120</code>, <code>/closed +5 BE+ https://...</code>)\n` +
      `• <code>/running</code> — Daftar posisi masih terbuka / pending\n` +
      `• <code>/undo</code> — Hapus trade terakhir jika salah input\n\n` +
      `⚖️ <b>2. REKAP SMART BE & ANALYTICS</b>\n` +
      `• <code>/rekap</code> — Ringkasan harian lengkap 5 kategori (WIN, BE+, BE, BE-, LOSS) &amp; Strict Win Rate\n` +
      `• <code>/be</code> — Cek toleransi Break Even &amp; tutup posisi running\n` +
      `• <code>/analytic</code> — Ringkasan performa Harian vs Weekly (tersinkron ke Web)\n` +
      `• <code>/today</code> &amp; <code>/weekly</code> — Rekap hari ini / 7 hari terakhir + progress target\n` +
      `• <code>/dd</code> &amp; <code>/setdd [%]</code> — Cek &amp; atur batas Drawdown\n` +
      `• <code>/saldo</code> &amp; <code>/setgoal [jumlah]</code> — Cek equity &amp; atur target akun\n\n` +
      `🪙 <b>3. XAUUSD HUB, KALKULATOR &amp; BERITA</b>\n` +
      `• <code>/gold</code> — Kalkulasi nilai pip XAUUSD, sesi market WIB &amp; shortcut cepat\n` +
      `• <code>/lot [pips]</code> — Hitung lot otomatis sesuai % risiko\n` +
      `• <code>/setrisk [%]</code> — Atur risiko per trade\n` +
      `• <code>/setaccount [nano/cent/standard]</code> — Ganti tipe akun\n` +
      `• <code>/news</code> — Kalender berita ekonomi Forex &amp; XAUUSD\n\n` +
      `💵 <b>4. MODAL, AKUN &amp; WEB</b>\n` +
      `• <code>/setmodal [jumlah]</code>, <code>/deposit [jumlah]</code>, <code>/wd [jumlah]</code>\n` +
      `• <code>/menu</code>, <code>/web</code>, <code>/accounts</code>, <code>/switch [user]</code>, <code>/link [user]</code>, <code>/login [user] [pass]</code>, <code>/reset</code>\n\n` +
      `📸 <b>5. SCREENSHOT &amp; LINK CHART</b>\n` +
      `• Kirim foto + caption: <code>XAUUSD BUY 0.10 +150 WIN Setup Retest</code>\n` +
      `• Link <b>TradingView (/x/...)</b> maupun <b>Traders Casa</b> otomatis tersimpan &amp; tampil di <b>Modal Galeri Before-After Web</b>!`;

    await sendOrEdit(ctx, helpMsg, true);
  };
  bot.command(['help', 'bantuan'], handleHelp);
  bot.action('cmd_help', handleHelp);

  // Helper to parse CSV securely
  const parseCSVLine = (line: string) => {
    const arr = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        arr.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    arr.push(current.trim());
    return arr.map(str => str.replace(/^"|"$/g, '').trim());
  };

  // SMART TEXT & FALLBACK HANDLER
  bot.on(message('text'), async (ctx) => {
    try {
      const text = (ctx.message.text || '').trim();
      const telegramId = ctx.from?.id?.toString();

      // 1. Check if user is in interactive journal session
      if (telegramId && journalSessions.has(telegramId)) {
        const session = journalSessions.get(telegramId)!;

        // Custom Lot typed in chat
        if (session.step === 'lot') {
          const lot = parseFloat(text);
          if (isNaN(lot) || lot <= 0) {
            return ctx.reply('Ketik angka lot yang valid (cth: <code>0.05</code>):', { parse_mode: 'HTML' });
          }
          session.lot = lot;
          session.step = 'entry';
          session.timestamp = Date.now();

          const skipKeyboard = [
            [Markup.button.callback('⏩ Lewati Entry Price', 'js_skip_entry')],
            [Markup.button.callback('❌ Batalkan', 'cmd_cancel_journal')]
          ];
          return ctx.reply(
            `Lot: <b>${lot}</b>\nKetik harga <b>Entry</b> Anda di chat (cth: <code>2650.50</code>) atau klik Lewati:`,
            { parse_mode: 'HTML', reply_markup: { inline_keyboard: skipKeyboard } }
          );
        }

        // Custom Entry typed in chat
        if (session.step === 'entry') {
          if (text !== '-') {
            const entryVal = parseFloat(text);
            if (!isNaN(entryVal)) session.entry = entryVal;
          }
          return promptSlStep(ctx, session);
        }

        // Custom Stop Loss (SL) typed in chat
        if (session.step === 'sl') {
          if (text !== '-') {
            const slVal = parseFloat(text);
            if (!isNaN(slVal)) session.sl = slVal;
          }
          return promptTpStep(ctx, session);
        }

        // Custom Take Profit (TP) typed in chat
        if (session.step === 'tp') {
          if (text !== '-') {
            const tpVal = parseFloat(text);
            if (!isNaN(tpVal)) session.tp = tpVal;
          }
          return promptOpenTimeStep(ctx, session);
        }

        // Custom Jam Buka (Open Time) typed in chat (e.g. 09:15)
        if (session.step === 'open_time') {
          const sess = getWibTimeAndSession(text);
          session.trade_time = sess.timeStr;
          session.session = sess.sessionName;
          return promptOpenNotesStep(ctx, session);
        }

        // Custom Alasan Entry typed in chat
        if (session.step === 'notes') {
          session.notes = text;
          return promptPositionStatusStep(ctx, session);
        }

        // Chart before link typed when saving running trade
        if (session.step === 'image_before_running') {
          if (text.startsWith('http://') || text.startsWith('https://') || text.includes('tradingview.com') || text.includes('traderscasa.com')) {
            const rawUrl = text.startsWith('http') ? text.trim() : `https://${text.trim()}`;
            session.tv_before = rawUrl;
            session.image_before = normalizeTradingViewUrl(rawUrl);
          }
          return saveRunningTrade(ctx, telegramId, session);
        }

        // Custom PnL typed in chat (when already closed)
        if (session.step === 'pnl') {
          let pnlVal = parseFloat(text.replace('$', '').replace('¢', '').trim());
          if (isNaN(pnlVal)) {
            return ctx.reply('Ketik nominal P/L angka yang valid (cth: <code>150</code> atau <code>-45</code>):', { parse_mode: 'HTML' });
          }
          if (session.result === 'LOSS' && pnlVal > 0) pnlVal = -pnlVal;
          if (session.result === 'WIN' && pnlVal < 0) pnlVal = Math.abs(pnlVal);
          if (session.result === 'BE+' && pnlVal < 0) pnlVal = Math.abs(pnlVal);
          if (session.result === 'BE-' && pnlVal > 0) pnlVal = -pnlVal;

          session.pnl = pnlVal;
          return promptCloseTimeStep(ctx, session);
        }

        // Custom Jam Tutup (Close Time) typed in chat (e.g. 17:30)
        if (session.step === 'close_time') {
          const sess = getWibTimeAndSession(text);
          session.close_time = sess.timeStr;
          return promptCloseNotesStep(ctx, session);
        }

        // Custom Alasan Close typed in chat
        if (session.step === 'close_notes') {
          session.close_notes = text;
          return promptBeforeImageStep(ctx, session);
        }

        // Custom Chart Before link or skip typed in chat
        if (session.step === 'image_before') {
          if (text.startsWith('http://') || text.startsWith('https://') || text.includes('tradingview.com') || text.includes('traderscasa.com')) {
            const rawUrl = text.startsWith('http') ? text.trim() : `https://${text.trim()}`;
            session.tv_before = rawUrl;
            session.image_before = normalizeTradingViewUrl(rawUrl);
          }
          return promptAfterImageStep(ctx, session);
        }

        // Custom Chart After link or skip typed in chat
        if (session.step === 'image_after') {
          if (text.startsWith('http://') || text.startsWith('https://') || text.includes('tradingview.com') || text.includes('traderscasa.com')) {
            const rawUrl = text.startsWith('http') ? text.trim() : `https://${text.trim()}`;
            session.tv_after = rawUrl;
            session.image_after = normalizeTradingViewUrl(rawUrl);
          }
          return completeInteractiveJournal(ctx, telegramId, session);
        }
      }

      // 1b. Check if user is in interactive trade close session (/closed)
      if (telegramId && closeSessions.has(telegramId)) {
        const cs = closeSessions.get(telegramId)!;

        // Custom P/L typed in chat
        if (cs.step === 'pnl') {
          let pnlVal = parseFloat(text.replace('$', '').replace('¢', '').replace('+', '').trim());
          if (isNaN(pnlVal)) {
            return ctx.reply('Ketik nominal P/L angka yang valid (cth: <code>125</code> atau <code>-45</code>):', { parse_mode: 'HTML' });
          }
          if (cs.result === 'LOSS' && pnlVal > 0) pnlVal = -pnlVal;
          if (cs.result === 'WIN' && pnlVal < 0) pnlVal = Math.abs(pnlVal);
          if (cs.result === 'BE+' && pnlVal < 0) pnlVal = Math.abs(pnlVal);
          if (cs.result === 'BE-' && pnlVal > 0) pnlVal = -pnlVal;
          if (cs.result === 'BE') pnlVal = 0;

          cs.pnl = pnlVal;
          return promptCloseTimeForClose(ctx, cs);
        }

        // Custom Jam Tutup (Close Time) typed in chat (e.g. 17:30)
        if (cs.step === 'close_time') {
          const sess = getWibTimeAndSession(text);
          cs.close_time = sess.timeStr;
          return promptCloseNotesForClose(ctx, cs);
        }

        // Custom Alasan Close typed in chat
        if (cs.step === 'close_notes') {
          cs.close_notes = text;
          return promptCloseAfterImage(ctx, cs);
        }

        // Custom Chart After link or notes typed in chat
        if (cs.step === 'image_after') {
          if (text.startsWith('http://') || text.startsWith('https://') || text.includes('tradingview.com') || text.includes('traderscasa.com')) {
            const rawUrl = text.startsWith('http') ? text.trim() : `https://${text.trim()}`;
            cs.tv_after = rawUrl;
            cs.image_after = normalizeTradingViewUrl(rawUrl);
          } else {
            if (!cs.close_notes) cs.close_notes = text;
          }
          const user = await getActiveUser(telegramId, ctx.from?.username);
          const tradeRes = await db.execute({ sql: "SELECT * FROM trades WHERE id = ?", args: [cs.tradeId] });
          const originalTrade = tradeRes.rows[0] || cs;
          return executeTradeClose(ctx, user, originalTrade, cs.result || 'WIN', cs.pnl || 0, cs.image_after, cs.close_notes, cs.close_time, cs.tv_after);
        }
      }

      if (text.startsWith('/')) {
        // Unknown command entered
        return ctx.reply(
          `⚠️ Perintah tidak dikenali.\nKetik <code>/menu</code> untuk membuka Control Panel atau <code>/help</code> untuk panduan lengkap.`,
          { parse_mode: 'HTML' }
        );
      }

      // 2. Check if Multi-line Bulk Trade OR Pipe-Delimited Trade pasted directly
      if (text.includes('\n')) {
        const splitLines = text.split('\n').map(l => l.trim()).filter(Boolean);
        if (splitLines.length > 1) {
          const validTradesCount = splitLines.filter(l => parseBulkTradeLine(l) !== null).length;
          if (validTradesCount >= 2) {
            ctx.message.text = `/bulk\n${text}`;
            return handleBulkTrades(ctx);
          }
        }
      } else if (text.includes('|') && parseBulkTradeLine(text) !== null) {
        ctx.message.text = `/bulk\n${text}`;
        return handleBulkTrades(ctx);
      }

      // 3. Check if CSV Trade Format (11+ columns)
      if (text.includes(',')) {
        const parts = parseCSVLine(text);
        if (parts.length >= 11 && ['BUY', 'SELL'].includes(parts[3]?.toUpperCase())) {
          const user = await getActiveUser(telegramId, ctx.from?.username);
          if (!user) return sendUnlinkedPrompt(ctx);

          const [dateStr, timeStr, pair, type, setup, entry, sl, tp, lot, status, pnl, emosi, ...notesArr] = parts;
          const notes = notesArr.join(', ');
          const actualUserId = user.id;
          const mode = user.current_mode || 'live';
          const realizedPl = parseFloat(pnl) || 0;
          const entryPrice = parseFloat(entry) || 0;
          const slPrice = parseFloat(sl) || 0;
          const tpPrice = parseFloat(tp) || 0;
          const lotSize = parseFloat(lot) || 0.01;
          const isWin = status.toUpperCase() === 'WIN';

          let created_at = new Date().toISOString();
          try {
            const parsedDate = new Date(`${dateStr} ${timeStr}`);
            if (!isNaN(parsedDate.getTime())) created_at = parsedDate.toISOString();
          } catch(e) {}

          await db.execute({
            sql: `INSERT INTO trades (
              user_id, pair, direction, setup_name, entry_price, sl, tp, 
              account_balance, position_size, result, realized_pl, 
              anxiety_level, notes, run_mode, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [
              actualUserId, pair.toUpperCase(), type.toUpperCase(), setup, entryPrice, slPrice, tpPrice,
              0, lotSize, status.toUpperCase(), realizedPl,
              2, notes, mode, created_at
            ]
          });

          const s = await getUserEquityData(actualUserId, user);
          const pipsGained = calculatePips(pair, entryPrice, tpPrice, realizedPl, lotSize, isWin, user?.currency === 'NANO');
          const sign = realizedPl >= 0 ? '+' : '';

          let msg = `📊 <b>[TRADE CSV RECORDED]</b>\n` +
                    `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                    `👤 Akun: <code>${user.username}</code> (${mode})\n` +
                    `📈 Pair: ${pair.toUpperCase()} (${type.toUpperCase()})\n` +
                    `💵 P/L: <b>${sign}$${realizedPl.toFixed(2)}</b> (${status.toUpperCase()})\n` +
                    `📏 Pips: <b>${pipsGained} Pips</b>\n` +
                    `⚡ Equity Baru: <b>$${s.currentEquity.toFixed(2)}</b>`;

          return ctx.reply(msg, { parse_mode: 'HTML' });
        }
      }

      // 4. Natural Single Trade Detection (e.g. "BUY XAUUSD 0.1 +120" or "SELL XAUUSD 0.83 +5 BE+")
      const upper = text.toUpperCase();
      if ((upper.startsWith('BUY ') || upper.startsWith('SELL ')) && (upper.includes('+') || upper.includes('-') || upper.includes('WIN') || upper.includes('LOSS') || /\bBE[+-]?\b/.test(upper) || upper.includes('RUNNING'))) {
        ctx.message.text = `/quick ${text}`;
        return handleQuickTrade(ctx);
      }

      // 4. Polite Fallback / Helper guide for any normal text message
      const user = await getActiveUser(telegramId, ctx.from?.username);
      let replyMsg = `👋 Halo ${escapeHtml(ctx.from?.first_name || 'Trader')}!\n\n` +
                     `Ada yang bisa dibantu?\n` +
                     `• Untuk mencatat trade: ketik <code>/jurnal</code> atau <code>/quick</code>\n` +
                     `• Untuk mengecek saldo: ketik <code>/saldo</code>\n` +
                     `• Untuk Control Panel utama: ketik <code>/menu</code>`;

      const helperKeyboard = [
        [Markup.button.callback('📝 Jurnal Trade Cepat', 'cmd_start_journal'), Markup.button.callback('💰 Cek Saldo', 'cmd_saldo')],
        [Markup.button.callback('📱 Buka Control Panel', 'cmd_menu')]
      ];

      await ctx.reply(replyMsg, {
        parse_mode: 'HTML',
        reply_markup: { inline_keyboard: helperKeyboard }
      });
    } catch (e) {
      console.error("Text message handling error:", e);
      await ctx.reply('⚠️ Terjadi kendala saat memproses pesan.');
    }
  });

  // PHOTO MESSAGE HANDLER (Screenshot + Caption / Interactive Wizard)
  bot.on(message('photo'), async (ctx) => {
    try {
      const caption = (ctx.message as any).caption;
      const telegramId = ctx.from?.id?.toString();
      const user = await getActiveUser(telegramId, ctx.from?.username);
      if (!user) return sendUnlinkedPrompt(ctx);

      const actualUserId = user.id;
      const mode = user.current_mode || 'backtest';

      const fileId = ctx.message.photo[ctx.message.photo.length - 1].file_id;
      const fileLink = await ctx.telegram.getFileLink(fileId);
      const base64Img = await getTelegramImageBase64(fileLink.href);

      // Check if user is in interactive journal session waiting for photo
      if (telegramId && journalSessions.has(telegramId)) {
        const session = journalSessions.get(telegramId)!;
        if (session.step === 'image_before_running') {
          session.image_before = base64Img;
          await saveRunningTrade(ctx, telegramId, session);
          return;
        }
        if (session.step === 'image_before') {
          session.image_before = base64Img;
          await promptAfterImageStep(ctx, session);
          return;
        }
        if (session.step === 'image_after') {
          session.image_after = base64Img;
          await completeInteractiveJournal(ctx, telegramId, session);
          return;
        }
      }

      // Check if user is in interactive trade close session (/closed)
      if (telegramId && closeSessions.has(telegramId)) {
        const cs = closeSessions.get(telegramId)!;
        if (cs.step === 'image_after') {
          cs.image_after = base64Img;
          const tradeRes = await db.execute({ sql: "SELECT * FROM trades WHERE id = ?", args: [cs.tradeId] });
          const originalTrade = tradeRes.rows[0] || cs;
          await executeTradeClose(ctx, user, originalTrade, cs.result || 'WIN', cs.pnl || 0, cs.image_after, cs.close_notes, cs.close_time);
          return;
        }
      }

      if (!caption) {
        pendingPhotos.set(telegramId, { image: base64Img, timestamp: Date.now() });

        const photoMsg = `📸 <b>FOTO SCREENSHOT DITERIMA!</b>\n` +
                         `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                         `👤 Akun: <code>${user.username}</code>\n\n` +
                         `Pilih cara mencatat trade untuk screenshot ini:\n\n` +
                         `1. <b>Jurnal Interaktif:</b> Klik tombol di bawah untuk mengisi pair, lot, P/L langkah demi langkah (gambar otomatis terpasang).\n\n` +
                         `2. <b>Shortcut Caption:</b> Kirim ulang foto dengan caption 1 baris, contoh:\n` +
                         `   • <code>XAUUSD BUY 0.10 +150 WIN Setup Retest</code>\n` +
                         `   • <code>/buy XAUUSD 0.05 +80</code>`;

        const photoKeyboard = [
          [Markup.button.callback('📝 Catat Jurnal dengan Foto Ini', 'cmd_journal_with_saved_photo')],
          [Markup.button.callback('❌ Abaikan Foto', 'cmd_cancel_saved_photo')]
        ];

        return ctx.reply(photoMsg, {
          parse_mode: 'HTML',
          reply_markup: { inline_keyboard: photoKeyboard }
        });
      }

      // Process photo with caption (supports /quick, /buy, /sell, plain text, or CSV)
      let cleanCaption = caption.trim();
      let forcedDir: 'BUY' | 'SELL' | undefined = undefined;
      if (cleanCaption.toLowerCase().startsWith('/buy')) forcedDir = 'BUY';
      if (cleanCaption.toLowerCase().startsWith('/sell')) forcedDir = 'SELL';
      if (cleanCaption.startsWith('/')) {
        cleanCaption = cleanCaption.replace(/^\/[a-zA-Z0-9_]+\s*/, '');
      }

      const tradeData = parseTradeData(cleanCaption);
      let pair = tradeData?.pair || 'XAUUSD';
      let direction: 'BUY' | 'SELL' = forcedDir || (tradeData?.direction?.toUpperCase() === 'SELL' ? 'SELL' : 'BUY');
      let lot = tradeData?.size || 0.01;
      let entry = tradeData?.entry || 0;
      let sl = tradeData?.sl || 0;
      let tp = tradeData?.tp || 0;
      let result = tradeData?.result || 'WIN';
      let explicitResult = Boolean(tradeData?.result);
      let pnl = tradeData?.pl || 0;
      let notes = tradeData?.notes || 'Screenshot Journal';

      if (!tradeData) {
        const tokens = cleanCaption.split(/\s+/);
        const notesArr: string[] = [];
        for (let i = 0; i < tokens.length; i++) {
          const t = tokens[i].toUpperCase();
          if (t === 'BUY' || t === 'LONG') { direction = 'BUY'; continue; }
          if (t === 'SELL' || t === 'SHORT') { direction = 'SELL'; continue; }
          if (t === 'WIN' || t === 'PROFIT') { result = 'WIN'; explicitResult = true; continue; }
          if (t === 'LOSS' || t === 'RUGI' || t === 'MC') { result = 'LOSS'; explicitResult = true; continue; }
          if (t === 'BE+' || t === 'BEPLUS' || t === 'BE_PLUS' || t === '+BE') { result = 'BE+'; explicitResult = true; continue; }
          if (t === 'BE-' || t === 'BEMINUS' || t === 'BE_MINUS' || t === '-BE') { result = 'BE-'; explicitResult = true; continue; }
          if (t === 'BE' || t === 'BREAKEVEN' || t === 'IMPAS') { result = 'BE'; explicitResult = true; continue; }
          if (t === 'RUNNING' || t === 'OPEN' || t === 'PENDING') { result = 'Pending'; pnl = 0; explicitResult = true; continue; }
          if (tokens[i].toLowerCase().startsWith('sl=')) { sl = parseFloat(tokens[i].slice(3)) || 0; continue; }
          if (tokens[i].toLowerCase().startsWith('tp=')) { tp = parseFloat(tokens[i].slice(3)) || 0; continue; }
          if (tokens[i].toLowerCase().startsWith('entry=')) { entry = parseFloat(tokens[i].slice(6)) || 0; continue; }
          if (/^[+-]\d+(\.\d+)?$/.test(tokens[i])) {
            pnl = parseFloat(tokens[i]);
            continue;
          }
          if (/^[A-Z]{6}$/.test(t) || t === 'GOLD' || t === 'BTC' || t === 'ETH' || t === 'US30' || t === 'NAS100') {
            pair = t === 'GOLD' ? 'XAUUSD' : (t === 'BTC' ? 'BTCUSD' : t);
            continue;
          }
          const num = parseFloat(tokens[i]);
          if (!isNaN(num)) {
            if (num > 0 && num <= 100 && tokens[i].includes('.') && lot === 0.01) {
              lot = num;
              continue;
            }
            if (entry === 0 && num > 100) {
              entry = num;
              continue;
            }
            if (pnl === 0) {
              pnl = num;
              continue;
            }
          }
          notesArr.push(tokens[i]);
        }
        if (notesArr.length > 0) notes = notesArr.join(' ');
      }

      const tolerance = Number(user?.be_tolerance) || 1.0;
      if (!explicitResult) {
        if (result !== 'Pending') {
          if (pnl >= tolerance) result = 'WIN';
          else if (pnl > 0.0001 && pnl < tolerance) result = 'BE+';
          else if (Math.abs(pnl) <= 0.0001) result = 'BE';
          else if (pnl < -0.0001 && pnl >= -tolerance) result = 'BE-';
          else result = 'LOSS';
        }
      } else {
        if (result === 'WIN' && pnl < 0) pnl = Math.abs(pnl);
        if (result === 'LOSS' && pnl > 0) pnl = -pnl;
        if (result === 'BE+' && pnl < 0) pnl = Math.abs(pnl);
        if (result === 'BE-' && pnl > 0) pnl = -pnl;
      }

      const upperRes = result.toUpperCase();
      const isWinOrBePlus = upperRes === 'WIN' || upperRes === 'BE+';
      const isNano = user?.currency === 'NANO';
      const isCent = user?.currency === 'USC' || isNano;
      const sym = isCent ? '¢' : (user?.currency === 'IDR' ? 'Rp ' : '$');
      const pips = (upperRes === 'BE' && pnl === 0) || upperRes === 'Pending'
        ? 0
        : calculatePips(pair, entry, tp, pnl, lot, isWinOrBePlus, isNano);

      const sess = getWibTimeAndSession();
      const cleanReason = notes !== 'Screenshot Journal' && notes !== 'Telegram Photo Log' ? notes : null;

      const ins = await db.execute({
        sql: `INSERT INTO trades (
          user_id, pair, direction, setup_name, entry_price, sl, tp, 
          account_balance, position_size, result, realized_pl, pips,
          image, image_url, image_before, has_image, anxiety_level, notes, reason, run_mode,
          session, trade_time, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 2, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
        args: [
          actualUserId, pair, direction, notes, entry, sl, tp,
          0, lot, result, pnl, pips,
          base64Img, base64Img, base64Img, notes, cleanReason, mode,
          sess.sessionName, sess.timeStr
        ]
      });

      const tradeId = ins.lastInsertRowid;
      const s = await getUserEquityData(actualUserId, user);
      const signPL = pnl >= 0 ? '+' : '';
      const signPips = pips >= 0 ? '+' : '';

      const msg = `📸 <b>[TRADE & SCREENSHOT TERSIMPAN]</b>\n` +
                  `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                  `🆔 <b>ID:</b> #${tradeId} | 👤 <b>Akun:</b> <code>${user.username}</code> (${mode})\n` +
                  `📈 <b>Pair:</b> <b>${pair}</b> (${direction === 'BUY' ? '🟢 BUY' : '🔴 SELL'})\n` +
                  `📦 <b>Lot:</b> ${lot}\n` +
                  (entry > 0 ? `🎯 <b>Entry:</b> ${entry}\n` : '') +
                  (sl > 0 ? `🛑 <b>SL:</b> ${sl} | 🎯 <b>TP:</b> ${tp}\n` : '') +
                  `🕒 <b>Waktu:</b> <b>${sess.timeStr} WIB</b> (${sess.sessionDisplay})\n` +
                  `🏆 <b>Status:</b> <b>${result}</b>\n` +
                  `💵 <b>Realized P/L:</b> <b>${signPL}${sym}${pnl.toFixed(2)}</b>\n` +
                  `📏 <b>Pips:</b> <b>${signPips}${pips} Pips</b>\n` +
                  `📝 <b>Alasan Entry:</b> <i>${escapeHtml(notes)}</i>\n` +
                  `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                  `⚡ <b>Equity Terkini:</b> <b>${sym}${s.currentEquity.toFixed(2)}</b>\n` +
                  `✅ <b>Screenshot:</b> Terlampir &amp; tersinkronisasi ke Web JURNALKU!`;

      const doneKeyboard = [
        [Markup.button.callback('📝 Jurnal Lagi', 'cmd_start_journal'), Markup.button.callback('📑 Rekap Smart BE', 'cmd_rekap')],
        [Markup.button.callback('↩️ Hapus Trade Ini', 'cmd_undo'), Markup.button.callback('📱 Menu Utama', 'cmd_menu')]
      ];

      await ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: doneKeyboard } });
    } catch (e) {
      console.error("Photo journal error:", e);
      await ctx.reply('❌ Terjadi kesalahan saat memproses foto.');
    }
  });

  bot.action('cmd_journal_with_saved_photo', async (ctx) => {
    if (ctx.callbackQuery) ctx.answerCbQuery().catch(() => {});
    const telegramId = ctx.from?.id?.toString();
    const user = await getActiveUser(telegramId, ctx.from?.username);
    if (!user) return sendUnlinkedPrompt(ctx);

    const saved = pendingPhotos.get(telegramId);
    pendingPhotos.delete(telegramId);

    journalSessions.set(telegramId, {
      pair: 'XAUUSD',
      setup: 'Setup Pribadi',
      step: 'direction',
      image_before: saved?.image,
      timestamp: Date.now()
    });

    const msg = `📝 <b>JURNAL TRADE XAUUSD (Langkah 1/8 - Arah Posisi)</b>\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `👤 Akun: <code>${user.username}</code>\n` +
                `📈 Pair: <b>XAUUSD (Gold)</b> <i>(Otomatis)</i>\n` +
                `🎯 Setup: <b>Setup Pribadi</b> <i>(Otomatis)</i>\n` +
                `📸 <i>Screenshot Chart BEFORE berhasil dipasang!</i>\n\n` +
                `Pilih arah posisi trade Anda:`;

    const dirKeyboard = [
      [Markup.button.callback('🟢 BUY (Long)', 'jd_BUY'), Markup.button.callback('🔴 SELL (Short)', 'jd_SELL')],
      [Markup.button.callback('❌ Batalkan Jurnal', 'cmd_cancel_journal')]
    ];

    if (ctx.callbackQuery) {
      await ctx.editMessageText(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: dirKeyboard } })
        .catch(() => ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: dirKeyboard } }));
    } else {
      await ctx.reply(msg, { parse_mode: 'HTML', reply_markup: { inline_keyboard: dirKeyboard } });
    }
  });

  bot.action('cmd_cancel_saved_photo', async (ctx) => {
    const telegramId = ctx.from?.id?.toString();
    if (telegramId) pendingPhotos.delete(telegramId);
    await ctx.editMessageText('❌ Foto diabaikan.', {
      reply_markup: { inline_keyboard: [[Markup.button.callback('📱 Buka Menu', 'cmd_menu')]] }
    }).catch(() => ctx.reply('Foto diabaikan.'));
  });

  return bot;
}
