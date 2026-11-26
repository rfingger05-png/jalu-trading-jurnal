import { format } from 'date-fns';

export function formatCurrency(val: number | null | undefined, currency: string = 'USD'): string {
  if (val == null || !isFinite(val)) return '-';
  const absVal = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  
  let symbol = '$';
  if (currency === 'IDR') symbol = 'Rp ';
  if (currency === 'EUR') symbol = '€';
  if (currency === 'GBP') symbol = '£';
  if (currency === 'USC' || currency === 'Cent' || currency === 'NANO') symbol = '¢';
  if (currency === 'JPY') symbol = '¥';
  
  if (currency === 'IDR') {
    return `${sign}${symbol}${absVal.toLocaleString('id-ID')}`;
  }
  
  return `${sign}${symbol}${absVal.toFixed(2)}`;
}

export const resizeImage = (file: File): Promise<string> => {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target?.result as string;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 1200;
        const MAX_HEIGHT = 1200;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width *= MAX_HEIGHT / height;
            height = MAX_HEIGHT;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.7)); // compress to 70% jpeg
      };
    };
  });
};


export const formatImageUrl = (url?: string | null): string => {
  if (!url) return '';
  const trimmed = url.trim();

  // TradingView snapshot link (/x/...)
  if (trimmed.includes('tradingview.com/x/')) {
    const id = trimmed.split('/x/')[1]?.split(/[/?#]/)[0]?.replace(/[^a-zA-Z0-9]/g, '');
    if (id) {
      const firstChar = id.charAt(0).toLowerCase();
      return `https://s3.tradingview.com/snapshots/${firstChar}/${id}.png`;
    }
  }

  // Traders Casa snapshot or chart link
  if (trimmed.includes('traderscasa.com')) {
    if (trimmed.includes('/x/')) {
      const id = trimmed.split('/x/')[1]?.split(/[/?#]/)[0]?.replace(/[^a-zA-Z0-9]/g, '');
      if (id) {
        const firstChar = id.charAt(0).toLowerCase();
        return `https://s3.tradingview.com/snapshots/${firstChar}/${id}.png`;
      }
    }
    return trimmed;
  }

  return trimmed;
};

export const isSafeExternalUrl = (url?: string | null): boolean => {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

export const getExternalChartUrl = (url?: string | null): string | null => {
  if (!url) return null;
  const trimmed = url.trim();
  if (!isSafeExternalUrl(trimmed)) return null;
  return trimmed;
};

export const getChartSource = (url?: string | null): { name: string; type: 'traderscasa' | 'tradingview' | 'image' | 'link' | 'none' } => {
  if (!url) return { name: '', type: 'none' };
  if (url.includes('traderscasa.com')) return { name: 'Traders Casa', type: 'traderscasa' };
  if (url.includes('tradingview.com')) return { name: 'TradingView', type: 'tradingview' };
  if (url.startsWith('data:image/')) return { name: 'Upload File', type: 'image' };
  if (url.startsWith('http://') || url.startsWith('https://')) return { name: 'Link Chart', type: 'link' };
  return { name: 'Chart', type: 'none' };
};

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem('journal_token');
  } catch (e) {
    return null;
  }
}

export function setAuthToken(token: string | null) {
  try {
    if (token) {
      localStorage.setItem('journal_token', token);
    } else {
      localStorage.removeItem('journal_token');
    }
  } catch (e) {}
}

export async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const token = getAuthToken();
  const headers = new Headers(options.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  return fetch(url, {
    ...options,
    headers,
    credentials: 'include'
  });
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function isWallClockIsoWithoutTz(val: any): boolean {
  if (typeof val !== 'string') return false;
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(val.trim());
}

export function safeParseDate(val: any): Date {
  if (!val) return new Date();
  if (val instanceof Date) return isNaN(val.getTime()) ? new Date() : val;
  const str = String(val).trim();

  // SQLite CURRENT_TIMESTAMP format ("YYYY-MM-DD HH:MM:SS" without timezone) is always UTC
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(str)) {
    const utcDate = new Date(str.replace(' ', 'T') + 'Z');
    if (!isNaN(utcDate.getTime())) return utcDate;
  }

  // Dot-separated SQLite-like format ("YYYY.MM.DD HH:MM:SS")
  if (/^\d{4}\.\d{2}\.\d{2} \d{2}:\d{2}(:\d{2})?$/.test(str)) {
    const utcDate = new Date(str.replace(/\./g, '-').replace(' ', 'T') + 'Z');
    if (!isNaN(utcDate.getTime())) return utcDate;
  }

  let d = new Date(str);
  if (!isNaN(d.getTime())) return d;

  const iso = str.replace(/\./g, '-').replace(' ', 'T');
  d = new Date(iso);
  if (!isNaN(d.getTime())) return d;

  d = new Date(iso + 'Z');
  if (!isNaN(d.getTime())) return d;

  return new Date();
}

export function safeFormatDate(val: any, formatPattern: string, fallback: string = '-'): string {
  try {
    const d = safeParseDate(val);
    if (isNaN(d.getTime())) return fallback;
    return format(d, formatPattern);
  } catch {
    return fallback;
  }
}

export function getWibParts(val: any): {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number;
  minute: number;
  weekdayIdx: number;
} {
  if (isWallClockIsoWithoutTz(val)) {
    const clean = String(val).trim();
    const [datePart, timePart = '00:00'] = clean.split('T');
    const [y, m, d] = datePart.split('-').map(Number);
    const [hh, mm] = timePart.split(':').map(Number);
    const localProbe = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
    return {
      year: y || 2000,
      month: m || 1,
      day: d || 1,
      hour: Number.isFinite(hh) ? hh : 0,
      minute: Number.isFinite(mm) ? mm : 0,
      weekdayIdx: localProbe.getUTCDay()
    };
  }

  const parsed = safeParseDate(val);
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hourCycle: 'h23'
    });
    const parts = fmt.formatToParts(parsed);
    const map: Record<string, string> = {};
    for (const p of parts) {
      map[p.type] = p.value;
    }
    const weekdayMap: Record<string, number> = {
      Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6
    };
    return {
      year: parseInt(map.year || String(parsed.getFullYear()), 10),
      month: parseInt(map.month || String(parsed.getMonth() + 1), 10),
      day: parseInt(map.day || String(parsed.getDate()), 10),
      hour: parseInt(map.hour || String(parsed.getHours()), 10) % 24,
      minute: parseInt(map.minute || String(parsed.getMinutes()), 10),
      weekdayIdx: weekdayMap[map.weekday || ''] ?? parsed.getDay()
    };
  } catch {
    return {
      year: parsed.getFullYear(),
      month: parsed.getMonth() + 1,
      day: parsed.getDate(),
      hour: parsed.getHours(),
      minute: parsed.getMinutes(),
      weekdayIdx: parsed.getDay()
    };
  }
}

export function getWibDateKey(val: any): string {
  const p = getWibParts(val);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function formatWibDate(val: any, style: 'short' | 'compact' | 'full' = 'short'): string {
  const p = getWibParts(val);
  const dd = String(p.day).padStart(2, '0');
  if (style === 'compact') {
    return `${dd} ${MONTHS_SHORT[p.month - 1] || 'Jan'}`;
  }
  if (style === 'full') {
    return `${WEEKDAYS_LONG[p.weekdayIdx] || ''}, ${dd} ${MONTHS_LONG[p.month - 1] || 'January'} ${p.year}`;
  }
  return `${dd} ${MONTHS_SHORT[p.month - 1] || 'Jan'} ${p.year}`;
}

export function formatWibTime(val: any, explicitTime?: string | null): string {
  if (explicitTime) {
    const m = String(explicitTime).trim().match(/^(\d{1,2}):(\d{2})/);
    if (m) {
      const h = parseInt(m[1], 10);
      const min = parseInt(m[2], 10);
      if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
        return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
      }
    }
  }
  const p = getWibParts(val);
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

export function formatTradeDateTimeWib(
  tradeOrDate: { created_at?: any; trade_time?: string | null } | any,
  explicitTime?: string | null
): string {
  const createdVal =
    tradeOrDate && typeof tradeOrDate === 'object' && !(tradeOrDate instanceof Date) && 'created_at' in tradeOrDate
      ? tradeOrDate.created_at
      : tradeOrDate;
  const timeVal =
    explicitTime ??
    (tradeOrDate && typeof tradeOrDate === 'object' && !(tradeOrDate instanceof Date) ? tradeOrDate.trade_time : undefined);

  return `${formatWibDate(createdVal, 'short')} • ${formatWibTime(createdVal, timeVal)} WIB`;
}

export type TradingSessionInfo = {
  name: 'Asian' | 'London' | 'Overlap' | 'New York';
  displayName: string;
  icon: string;
  timeRange: string;
  color: string;
};

export function detectTradingSession(timeOrDate?: string | Date): TradingSessionInfo {
  let hour = new Date().getHours();
  if (timeOrDate) {
    if (typeof timeOrDate === 'string' && timeOrDate.includes(':')) {
      const parts = timeOrDate.split(':');
      const h = parseInt(parts[0], 10);
      if (!isNaN(h)) hour = h;
    } else {
      const d = safeParseDate(timeOrDate);
      hour = d.getHours();
    }
  }

  // Indonesian / standard market session hours (WIB, UTC+7)
  // Asian (Tokyo/Sydney): 06:00 - 14:00 WIB
  // London (European): 14:00 - 19:00 WIB
  // Overlap London - New York (Peak Volatility for XAUUSD): 19:00 - 23:00 WIB
  // New York (US): 23:00 - 06:00 WIB
  if (hour >= 6 && hour < 14) {
    return {
      name: 'Asian',
      displayName: 'Sesi Asia (Tokyo/Sydney)',
      icon: '🌏',
      timeRange: '06:00 - 14:00 WIB',
      color: 'text-amber-500 bg-amber-500/10 border-amber-500/20'
    };
  } else if (hour >= 14 && hour < 19) {
    return {
      name: 'London',
      displayName: 'Sesi London (Eropa)',
      icon: '🏛️',
      timeRange: '14:00 - 19:00 WIB',
      color: 'text-sky-500 bg-sky-500/10 border-sky-500/20'
    };
  } else if (hour >= 19 && hour < 23) {
    return {
      name: 'Overlap',
      displayName: 'Overlap London-NY (High Volatility)',
      icon: '⚡',
      timeRange: '19:00 - 23:00 WIB',
      color: 'text-purple-500 bg-purple-500/10 border-purple-500/20'
    };
  } else {
    return {
      name: 'New York',
      displayName: 'Sesi New York (US)',
      icon: '🗽',
      timeRange: '23:00 - 06:00 WIB',
      color: 'text-emerald-500 bg-emerald-500/10 border-emerald-500/20'
    };
  }
}


