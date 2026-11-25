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

export function safeParseDate(val: any): Date {
  if (!val) return new Date();
  if (val instanceof Date) return isNaN(val.getTime()) ? new Date() : val;
  const str = String(val).trim();
  let d = new Date(str);
  if (!isNaN(d.getTime())) return d;
  
  // Normalize "YYYY-MM-DD HH:mm:ss" or "YYYY.MM.DD HH:mm:ss"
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


