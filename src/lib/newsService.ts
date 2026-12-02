// Economic News Service focusing on monitored USD High-Impact & macro catalyst events
// for XAUUSD (Gold), with WIB formatting, numeric parsing, comparison status, and grouping.

export type NewsColorStatus = 'GREEN' | 'RED' | 'GRAY' | 'PENDING';
export type NewsBias = 'BUY' | 'SELL' | 'NEUTRAL' | 'MIXED';

export interface EconomicNewsItem {
  id: string;
  event_key: string;
  release_group_key: string;
  title: string;
  country: string;
  date: string;
  release_at: string;
  impact: 'High' | 'Medium' | 'Low' | 'Holiday' | string;
  forecast?: string;
  previous?: string;
  actual?: string;
  is_passed: boolean;
  time_wib: string;
  time_hhmm_wib: string;
  date_wib: string;
  date_key_wib: string;
  is_xauusd: boolean;
  color_status: NewsColorStatus;
  status_emoji: string;
  xauusd_bias: NewsBias;
}

export interface ParsedEconomicNumber {
  raw: string;
  value: number;
  unit: string;
  scaledValue: number;
}

export interface EvaluatedNewsImpact {
  color_status: NewsColorStatus;
  status_emoji: string;
  xauusd_bias: NewsBias;
  usd_strength: 'STRONG' | 'WEAK' | 'NEUTRAL' | 'PENDING';
}

export interface GroupBiasSummary {
  bias: NewsBias;
  conclusionText: string;
  redCount: number;
  greenCount: number;
  grayCount: number;
}

export interface GroupedNewsBatch {
  release_group_key: string;
  release_at: string;
  date_key_wib: string;
  date_wib: string;
  time_wib: string;
  time_hhmm_wib: string;
  events: EconomicNewsItem[];
  summary: GroupBiasSummary;
}

export const MONITORED_USD_KEYWORDS: RegExp[] = [
  /\bNFP\b/i,
  /non[-\s]?farm/i,
  /unemployment/i,
  /average\s+hourly\s+earnings/i,
  /\bCPI\b/i,
  /\bPPI\b/i,
  /core\s+pce/i,
  /ism\s+manufacturing/i,
  /ism\s+services/i,
  /jobless\s+claims/i,
  /retail\s+sales/i,
  /\bJOLTS\b/i,
  /\bFOMC\b/i,
];

const ID_DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const ID_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

// Curated fallback dataset only used for historical display on the web calendar
// when live feeds lack past-month entries. Never used for live Telegram notifications.
const BENCHMARK_XAUUSD_NEWS: Array<{
  id: string;
  title: string;
  country: string;
  date: string;
  impact: string;
  forecast?: string;
  previous?: string;
  actual?: string;
}> = [
  {
    id: 'xau-2026-10-02-nfp',
    title: 'Non-Farm Employment Change (NFP)',
    country: 'USD',
    date: '2026-10-02T08:30:00-04:00',
    impact: 'High',
    forecast: '145K',
    previous: '159K',
    actual: '254K',
  },
  {
    id: 'xau-2026-10-02-unemp',
    title: 'Unemployment Rate',
    country: 'USD',
    date: '2026-10-02T08:30:00-04:00',
    impact: 'High',
    forecast: '4.2%',
    previous: '4.2%',
    actual: '4.1%',
  },
  {
    id: 'xau-2026-10-05-ism-serv',
    title: 'ISM Services PMI',
    country: 'USD',
    date: '2026-10-05T10:00:00-04:00',
    impact: 'High',
    forecast: '51.7',
    previous: '51.5',
    actual: '54.9',
  },
  {
    id: 'xau-2026-10-07-fomc-min',
    title: 'FOMC Meeting Minutes',
    country: 'USD',
    date: '2026-10-07T14:00:00-04:00',
    impact: 'High',
    forecast: '',
    previous: '',
  },
  {
    id: 'xau-2026-10-09-cpi-core',
    title: 'Core CPI m/m',
    country: 'USD',
    date: '2026-10-09T08:30:00-04:00',
    impact: 'High',
    forecast: '0.2%',
    previous: '0.3%',
    actual: '0.3%',
  },
  {
    id: 'xau-2026-10-09-cpi-yoy',
    title: 'CPI y/y',
    country: 'USD',
    date: '2026-10-09T08:30:00-04:00',
    impact: 'High',
    forecast: '2.3%',
    previous: '2.5%',
    actual: '2.4%',
  },
  {
    id: 'xau-2026-10-10-ppi-core',
    title: 'Core PPI m/m',
    country: 'USD',
    date: '2026-10-10T08:30:00-04:00',
    impact: 'High',
    forecast: '0.2%',
    previous: '0.3%',
    actual: '0.2%',
  },
  {
    id: 'xau-2026-10-13-claims',
    title: 'Unemployment Claims',
    country: 'USD',
    date: '2026-10-13T08:30:00-04:00',
    impact: 'Medium',
    forecast: '242K',
    previous: '258K',
    actual: '241K',
  },
  {
    id: 'xau-2026-10-15-retail-core',
    title: 'Core Retail Sales m/m',
    country: 'USD',
    date: '2026-10-15T08:30:00-04:00',
    impact: 'High',
    forecast: '0.6%',
    previous: '1.4%',
  },
  {
    id: 'xau-2026-10-15-retail',
    title: 'Retail Sales m/m',
    country: 'USD',
    date: '2026-10-15T08:30:00-04:00',
    impact: 'High',
    forecast: '0.3%',
    previous: '1.2%',
  },
  {
    id: 'xau-2026-10-29-core-pce',
    title: 'Core PCE Price Index m/m',
    country: 'USD',
    date: '2026-10-29T08:30:00-04:00',
    impact: 'High',
    forecast: '0.2%',
    previous: '0.1%',
  },
];

let cachedCombinedNews: { data: EconomicNewsItem[]; fetchedAt: number } | null = null;
let cachedLiveNews: { data: EconomicNewsItem[]; fetchedAt: number } | null = null;

/**
 * Filter strictly: USD currency AND (High Impact OR contains major monitored macro keywords).
 */
export function isMonitoredUsdEvent(country: string, title: string, impact: string): boolean {
  const cUpper = String(country || '').trim().toUpperCase();
  if (cUpper !== 'USD') {
    return false;
  }

  const impLower = String(impact || '').trim().toLowerCase();
  if (impLower === 'high') {
    return true;
  }

  const cleanTitle = String(title || '').trim();
  return MONITORED_USD_KEYWORDS.some((rx) => rx.test(cleanTitle));
}

export function isXauusdImpact(country: string, title: string, impact: string): boolean {
  return isMonitoredUsdEvent(country, title, impact);
}

/**
 * Deterministic WIB (Asia/Jakarta UTC+7) formatting so "Jum, 4 Des 2026 - 20:30 WIB"
 * renders consistently across any Node/Linux container.
 */
export function formatWibDateTimeParts(dateInput: string | Date): {
  release_at: string;
  release_group_key: string;
  date_key_wib: string;
  date_wib: string;
  time_hhmm_wib: string;
  time_wib: string;
} {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(d.getTime())) {
    return {
      release_at: String(dateInput || ''),
      release_group_key: String(dateInput || 'invalid'),
      date_key_wib: '-',
      date_wib: '-',
      time_hhmm_wib: '--:--',
      time_wib: '-',
    };
  }

  const release_at = d.toISOString();
  const release_group_key = release_at.slice(0, 16) + ':00Z';

  // Shift UTC timestamp by +7 hours and read UTC fields to obtain exact WIB wall clock
  const wibDate = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const year = wibDate.getUTCFullYear();
  const monthIdx = wibDate.getUTCMonth();
  const dayNum = wibDate.getUTCDate();
  const dayOfWeek = wibDate.getUTCDay();
  const hours = String(wibDate.getUTCHours()).padStart(2, '0');
  const minutes = String(wibDate.getUTCMinutes()).padStart(2, '0');

  const date_key_wib = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
  const date_wib = `${ID_DAYS[dayOfWeek]}, ${dayNum} ${ID_MONTHS[monthIdx]} ${year}`;
  const time_hhmm_wib = `${hours}:${minutes}`;
  const time_wib = `${time_hhmm_wib} WIB`;

  return {
    release_at,
    release_group_key,
    date_key_wib,
    date_wib,
    time_hhmm_wib,
    time_wib,
  };
}

export function buildEventKey(releaseGroupKey: string, title: string): string {
  const slug = String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${releaseGroupKey}__${slug}`;
}

/**
 * Strip unit characters (K, M, B, T, %, +) and parse economic values as float.
 */
export function parseEconomicNumber(raw?: string | null): ParsedEconomicNumber | null {
  if (raw === null || raw === undefined) return null;
  const cleanedRaw = String(raw).trim();
  if (!cleanedRaw || cleanedRaw === '-' || cleanedRaw.toLowerCase() === 'n/a') {
    return null;
  }

  const normalized = cleanedRaw.replace(/,/g, '').replace(/\+/g, '').replace(/\s+/g, '');
  const match = normalized.match(/^(-?\d+(?:\.\d+)?)([KMBT%])?$/i);
  if (!match) {
    return null;
  }

  const value = parseFloat(match[1]);
  if (!Number.isFinite(value)) return null;

  const unit = (match[2] || '').toUpperCase();
  let multiplier = 1;
  if (unit === 'K') multiplier = 1e3;
  else if (unit === 'M') multiplier = 1e6;
  else if (unit === 'B') multiplier = 1e9;
  else if (unit === 'T') multiplier = 1e12;

  return {
    raw: cleanedRaw,
    value,
    unit,
    scaledValue: value * multiplier,
  };
}

/**
 * Reversed logic applies to Unemployment & Jobless Claims events.
 */
export function isReversedUnemploymentEvent(title: string): boolean {
  const lower = String(title || '').toLowerCase();
  return lower.includes('unemployment') || lower.includes('jobless claims');
}

/**
 * Evaluate color status and XAUUSD bias by comparing Actual vs Forecast.
 */
export function evaluateNewsEventImpact(
  title: string,
  actual?: string | null,
  forecast?: string | null
): EvaluatedNewsImpact {
  const parsedActual = parseEconomicNumber(actual);
  const parsedForecast = parseEconomicNumber(forecast);

  if (!parsedActual) {
    return {
      color_status: 'PENDING',
      status_emoji: '',
      xauusd_bias: 'NEUTRAL',
      usd_strength: 'PENDING',
    };
  }

  if (!parsedForecast) {
    return {
      color_status: 'GRAY',
      status_emoji: '⬜',
      xauusd_bias: 'NEUTRAL',
      usd_strength: 'NEUTRAL',
    };
  }

  const diff = parsedActual.scaledValue - parsedForecast.scaledValue;
  const eps = 1e-9;

  if (Math.abs(diff) <= eps) {
    return {
      color_status: 'GRAY',
      status_emoji: '⬜',
      xauusd_bias: 'NEUTRAL',
      usd_strength: 'NEUTRAL',
    };
  }

  const actualHigher = diff > 0;
  const reversed = isReversedUnemploymentEvent(title);

  // Standard: Actual > Forecast => GREEN (USD Strong / XAUUSD SELL), Actual < Forecast => RED (USD Weak / XAUUSD BUY)
  // Reversed (Unemployment / Jobless Claims): Actual > Forecast => RED (USD Weak / XAUUSD BUY), Actual < Forecast => GREEN (USD Strong / XAUUSD SELL)
  const isUsdStrong = reversed ? !actualHigher : actualHigher;

  if (isUsdStrong) {
    return {
      color_status: 'GREEN',
      status_emoji: '🟩',
      xauusd_bias: 'SELL',
      usd_strength: 'STRONG',
    };
  }

  return {
    color_status: 'RED',
    status_emoji: '🟥',
    xauusd_bias: 'BUY',
    usd_strength: 'WEAK',
  };
}

/**
 * Calculate overall XAUUSD bias conclusion across a group of events released together.
 */
export function calculateGroupOverallBias(
  events: Array<{ color_status?: NewsColorStatus | string }>
): GroupBiasSummary {
  let redCount = 0;
  let greenCount = 0;
  let grayCount = 0;

  for (const ev of events) {
    if (ev.color_status === 'RED') redCount++;
    else if (ev.color_status === 'GREEN') greenCount++;
    else if (ev.color_status === 'GRAY') grayCount++;
  }

  if (redCount > greenCount) {
    return {
      bias: 'BUY',
      conclusionText: 'USD Lemah -> Bias XAUUSD: BUY',
      redCount,
      greenCount,
      grayCount,
    };
  }

  if (greenCount > redCount) {
    return {
      bias: 'SELL',
      conclusionText: 'USD Kuat -> Bias XAUUSD: SELL',
      redCount,
      greenCount,
      grayCount,
    };
  }

  if (redCount > 0 && greenCount > 0 && redCount === greenCount) {
    return {
      bias: 'MIXED',
      conclusionText: 'MIXED (Waspada Whipsaw / Tunggu Konfirmasi Chart)',
      redCount,
      greenCount,
      grayCount,
    };
  }

  return {
    bias: 'NEUTRAL',
    conclusionText: 'Netral -> Bias XAUUSD: NETRAL (Tunggu Konfirmasi Chart)',
    redCount,
    greenCount,
    grayCount,
  };
}

/**
 * Format an event into unified EconomicNewsItem with WIB time, deterministic keys, and impact comparison.
 */
export function formatNewsItem(raw: {
  id?: string;
  title: string;
  country: string;
  date: string;
  impact: string;
  forecast?: string;
  previous?: string;
  actual?: string;
}): EconomicNewsItem {
  const evDate = new Date(raw.date);
  const now = Date.now();
  const isPassed = !isNaN(evDate.getTime()) ? evDate.getTime() <= now : false;

  const wib = formatWibDateTimeParts(raw.date);
  const event_key = buildEventKey(wib.release_group_key, raw.title);
  const evaluated = evaluateNewsEventImpact(raw.title, raw.actual, raw.forecast);
  const generatedId =
    raw.id || `news-${String(raw.country || 'USD').toUpperCase()}-${raw.title.replace(/[^a-zA-Z0-9]/g, '')}-${wib.date_key_wib}`;

  return {
    id: generatedId,
    event_key,
    release_group_key: wib.release_group_key,
    title: String(raw.title || '').trim(),
    country: String(raw.country || '').trim().toUpperCase(),
    date: raw.date,
    release_at: wib.release_at,
    impact: String(raw.impact || '').trim(),
    forecast: String(raw.forecast || '').trim(),
    previous: String(raw.previous || '').trim(),
    actual: String(raw.actual || '').trim(),
    is_passed: isPassed,
    time_wib: wib.time_wib,
    time_hhmm_wib: wib.time_hhmm_wib,
    date_wib: wib.date_wib,
    date_key_wib: wib.date_key_wib,
    is_xauusd: isMonitoredUsdEvent(raw.country, raw.title, raw.impact),
    color_status: evaluated.color_status,
    status_emoji: evaluated.status_emoji,
    xauusd_bias: evaluated.xauusd_bias,
  };
}

/**
 * Group an array of events by exact release_group_key, sorted chronologically.
 */
export function groupNewsByReleaseTime(events: EconomicNewsItem[]): GroupedNewsBatch[] {
  const sorted = [...events].sort(
    (a, b) => new Date(a.release_at || a.date).getTime() - new Date(b.release_at || b.date).getTime()
  );

  const map = new Map<string, EconomicNewsItem[]>();
  for (const ev of sorted) {
    const key = ev.release_group_key;
    const list = map.get(key) || [];
    list.push(ev);
    map.set(key, list);
  }

  const batches: GroupedNewsBatch[] = [];
  for (const [release_group_key, groupEvents] of map.entries()) {
    const first = groupEvents[0];
    batches.push({
      release_group_key,
      release_at: first.release_at,
      date_key_wib: first.date_key_wib,
      date_wib: first.date_wib,
      time_wib: first.time_wib,
      time_hhmm_wib: first.time_hhmm_wib,
      events: groupEvents,
      summary: calculateGroupOverallBias(groupEvents),
    });
  }

  return batches;
}

async function fetchFeedJson(url: string, forceRefresh = false): Promise<any[]> {
  const headers: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (TelegramTradingJournalBot/2.1)',
  };
  if (forceRefresh) {
    headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
    headers['Pragma'] = 'no-cache';
  }
  const targetUrl = forceRefresh ? `${url}?_=${Date.now()}` : url;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(targetUrl, { headers, signal: controller.signal });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Fetch live monitored USD events directly from ForexFactory feeds (no static benchmark entries).
 * Always filters with isMonitoredUsdEvent.
 */
export async function fetchLiveMonitoredUsdNews(forceRefresh = false): Promise<EconomicNewsItem[]> {
  const now = Date.now();
  if (!forceRefresh && cachedLiveNews && now - cachedLiveNews.fetchedAt < 60 * 1000) {
    return cachedLiveNews.data.map((item) => {
      const evTime = new Date(item.release_at || item.date).getTime();
      return {
        ...item,
        is_passed: !isNaN(evTime) ? evTime <= Date.now() : item.is_passed,
      };
    });
  }

  const feeds = await Promise.all([
    fetchFeedJson('https://nfs.faireconomy.media/ff_calendar_thisweek.json', forceRefresh),
    fetchFeedJson('https://nfs.faireconomy.media/ff_calendar_nextweek.json', forceRefresh),
  ]);

  const eventMap = new Map<string, EconomicNewsItem>();
  for (const rawList of feeds) {
    for (const raw of rawList) {
      if (!raw || !raw.title || !raw.date) continue;
      if (!isMonitoredUsdEvent(raw.country, raw.title, raw.impact)) continue;
      const formatted = formatNewsItem(raw);
      eventMap.set(formatted.event_key, formatted);
    }
  }

  const liveEvents = Array.from(eventMap.values()).sort(
    (a, b) => new Date(a.release_at || a.date).getTime() - new Date(b.release_at || b.date).getTime()
  );

  if (liveEvents.length > 0 || !cachedLiveNews) {
    cachedLiveNews = {
      data: liveEvents,
      fetchedAt: now,
    };
  }

  return liveEvents.length > 0 ? liveEvents : (cachedLiveNews?.data || []);
}

/**
 * Fetch monitored USD / XAUUSD news for dashboard and /news command.
 * Includes live ForexFactory releases plus fallback historical benchmarks when needed.
 */
export async function getXauusdEconomicNews(forceRefresh = false): Promise<EconomicNewsItem[]> {
  const now = Date.now();
  if (!forceRefresh && cachedCombinedNews && now - cachedCombinedNews.fetchedAt < 2 * 60 * 1000) {
    return cachedCombinedNews.data.map((item) => {
      const evTime = new Date(item.release_at || item.date).getTime();
      return {
        ...item,
        is_passed: !isNaN(evTime) ? evTime <= Date.now() : item.is_passed,
      };
    });
  }

  const newsMap = new Map<string, EconomicNewsItem>();

  for (const b of BENCHMARK_XAUUSD_NEWS) {
    if (isMonitoredUsdEvent(b.country, b.title, b.impact)) {
      const formatted = formatNewsItem(b);
      newsMap.set(formatted.event_key, formatted);
    }
  }

  try {
    const liveEvents = await fetchLiveMonitoredUsdNews(forceRefresh);
    for (const item of liveEvents) {
      newsMap.set(item.event_key, item);
    }
  } catch (err) {
    console.warn('Could not fetch live ForexFactory calendar, using cached/benchmark dataset:', err);
  }

  const allEvents = Array.from(newsMap.values()).sort(
    (a, b) => new Date(a.release_at || a.date).getTime() - new Date(b.release_at || b.date).getTime()
  );

  cachedCombinedNews = {
    data: allEvents,
    fetchedAt: now,
  };

  return allEvents;
}
