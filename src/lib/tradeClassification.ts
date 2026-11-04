import { Trade } from '../types';

export type ClassifiedOutcome = 'WIN' | 'BE+' | 'BE' | 'BE-' | 'LOSS' | 'PENDING';

export interface TradeClassification {
  outcome: ClassifiedOutcome;
  netPL: number;
  grossPL: number;
  commission: number;
  swap: number;
  fee: number;
  tolerance: number;
  label: string;
}

/**
 * Decimal-safe rounding to 2 decimal places to prevent floating-point anomalies
 */
export function roundCurrency(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

/**
 * Centralized Break Even Classification Engine (Smart BE System)
 *
 * Rules:
 * - Net Realized P/L = Gross P/L + Swap - Commission - Fee
 * - WIN: Net profit >= tolerance (melebihi atau sama dengan batas toleransi BE, cth: +$15.00, +$1.00)
 * - BE+: Net profit positif dalam rentang toleransi (0 < Net < tolerance, cth: +$0.50)
 * - BE: Net P/L mendekati nol (|Net| <= 0.0001, cth: $0.00)
 * - BE-: Net P/L negatif dalam rentang toleransi (-tolerance <= Net < 0, cth: -$0.50, -$1.00)
 * - LOSS: Net loss melebihi batas toleransi (Net < -tolerance, cth: -$15.00)
 */
export function classifyTradeOutcome(
  trade: {
    result?: string | null;
    realized_pl?: number | null;
    commission?: number | null;
    swap?: number | null;
    fee?: number | null;
  },
  tolerance: number = 1.0
): TradeClassification {
  // If trade is explicitly marked as Pending
  const rawResult = (trade.result || '').trim().toLowerCase();
  if (rawResult === 'pending') {
    return {
      outcome: 'PENDING',
      netPL: 0,
      grossPL: 0,
      commission: 0,
      swap: 0,
      fee: 0,
      tolerance,
      label: 'PENDING'
    };
  }

  const grossPL = trade.realized_pl !== null && trade.realized_pl !== undefined ? Number(trade.realized_pl) : 0;
  const commission = trade.commission !== null && trade.commission !== undefined ? Math.abs(Number(trade.commission)) : 0;
  const swap = trade.swap !== null && trade.swap !== undefined ? Number(trade.swap) : 0;
  const fee = trade.fee !== null && trade.fee !== undefined ? Math.abs(Number(trade.fee)) : 0;

  // Net realized P/L after broker costs
  const netPL = roundCurrency(grossPL + swap - commission - fee);
  const tol = typeof tolerance === 'number' && tolerance > 0 ? tolerance : 1.0;

  // Strict boundary checks matching spec table:
  // Tolerance = 1.0:
  // netPL = 15.00  -> WIN
  // netPL = 1.00   -> WIN
  // netPL = 0.50   -> BE+
  // netPL = 0.00   -> BE
  // netPL = -0.50  -> BE-
  // netPL = -1.00  -> BE-
  // netPL = -15.00 -> LOSS

  let outcome: ClassifiedOutcome = 'BE';
  let label = 'BE';

  // Explicit result check first if manually logged by trader
  const upperResult = (trade.result || '').trim().toUpperCase();
  if (upperResult === 'BE+' || upperResult === 'BEPLUS' || upperResult === 'BE_PLUS') {
    outcome = 'BE+';
    label = 'BE+';
  } else if (upperResult === 'BE-' || upperResult === 'BEMINUS' || upperResult === 'BE_MINUS') {
    outcome = 'BE-';
    label = 'BE-';
  } else if (upperResult === 'BE' && Math.abs(netPL) <= tol * 2) {
    outcome = 'BE';
    label = 'BE';
  } else if (netPL >= tol) {
    outcome = 'WIN';
    label = 'WIN';
  } else if (netPL > 0.0001 && netPL < tol) {
    outcome = 'BE+';
    label = 'BE+';
  } else if (Math.abs(netPL) <= 0.0001) {
    outcome = 'BE';
    label = 'BE';
  } else if (netPL < -0.0001 && netPL >= -tol) {
    outcome = 'BE-';
    label = 'BE-';
  } else {
    outcome = 'LOSS';
    label = 'LOSS';
  }

  return {
    outcome,
    netPL,
    grossPL,
    commission,
    swap,
    fee,
    tolerance: tol,
    label
  };
}

export interface OutcomeSummary {
  wins: number;
  losses: number;
  bePlus: number;
  be: number;
  beMinus: number;
  pending: number;
  totalClosed: number;
  totalTrades: number;
  total: number;
  decisiveCount: number;
  winRate: number; // Formula: WIN / (WIN + LOSS) * 100%
  netRealizedPL: number;
  grossProfit: number;
  grossLoss: number;
  profitFactor: number;
  totalPips: number;
}

/**
 * Summarize trades using the centralized smart BE classification
 * Note: BE+, BE, and BE- DO NOT enter the win rate denominator.
 */
export function summarizeOutcomes(trades: Trade[], tolerance: number = 1.0): OutcomeSummary {
  let wins = 0;
  let losses = 0;
  let bePlus = 0;
  let be = 0;
  let beMinus = 0;
  let pending = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let netRealizedPL = 0;
  let totalPips = 0;

  trades.forEach(t => {
    const classification = classifyTradeOutcome(t, tolerance);
    const { outcome, netPL } = classification;

    if (outcome === 'PENDING') {
      pending++;
      return;
    }

    netRealizedPL += netPL;
    totalPips += (Number(t.pips) || 0);

    if (netPL > 0) {
      grossProfit += netPL;
    } else if (netPL < 0) {
      grossLoss += Math.abs(netPL);
    }

    switch (outcome) {
      case 'WIN':
        wins++;
        break;
      case 'LOSS':
        losses++;
        break;
      case 'BE+':
        bePlus++;
        break;
      case 'BE':
        be++;
        break;
      case 'BE-':
        beMinus++;
        break;
    }
  });

  netRealizedPL = roundCurrency(netRealizedPL);
  grossProfit = roundCurrency(grossProfit);
  grossLoss = roundCurrency(grossLoss);

  // Formula as mandated: Win Rate = WIN / (WIN + LOSS) * 100%
  const decisiveTrades = wins + losses;
  const winRate = decisiveTrades > 0 ? Number(((wins / decisiveTrades) * 100).toFixed(1)) : 0;
  const totalClosed = wins + losses + bePlus + be + beMinus;
  const profitFactor = grossLoss > 0 
    ? Number((grossProfit / grossLoss).toFixed(2)) 
    : grossProfit > 0 ? 99.9 : 0;

  return {
    wins,
    losses,
    bePlus,
    be,
    beMinus,
    pending,
    totalClosed,
    totalTrades: totalClosed + pending,
    total: totalClosed + pending,
    decisiveCount: decisiveTrades,
    winRate,
    netRealizedPL,
    grossProfit,
    grossLoss,
    profitFactor,
    totalPips: Math.round(totalPips)
  };
}

/**
 * Outcome badge style tokens with unified Dark and Light mode support
 */
export function getOutcomeBadgeClasses(outcome: ClassifiedOutcome): {
  badge: string;
  dot: string;
  text: string;
} {
  switch (outcome) {
    case 'WIN':
      return {
        badge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-[#0F291E] dark:text-[#22C55E] dark:border-[#22C55E]/40',
        dot: 'bg-emerald-500',
        text: 'text-emerald-600 dark:text-[#22C55E]'
      };
    case 'BE+':
      return {
        badge: 'bg-emerald-50/70 text-emerald-800 border-emerald-300 dark:bg-[#0F2417] dark:text-[#4ADE80] dark:border-[#4ADE80]/40',
        dot: 'bg-emerald-400',
        text: 'text-emerald-700 dark:text-[#4ADE80]'
      };
    case 'BE':
      return {
        badge: 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-[#1A1A1A] dark:text-[#A3A3A3] dark:border-[#333333]',
        dot: 'bg-slate-400',
        text: 'text-slate-600 dark:text-[#A3A3A3]'
      };
    case 'BE-':
      return {
        badge: 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-[#2A1D0D] dark:text-[#FB923C] dark:border-[#FB923C]/40',
        dot: 'bg-amber-500',
        text: 'text-amber-700 dark:text-[#FB923C]'
      };
    case 'LOSS':
      return {
        badge: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-[#251010] dark:text-[#FF3333] dark:border-[#FF3333]/40',
        dot: 'bg-rose-500',
        text: 'text-rose-600 dark:text-[#FF3333]'
      };
    case 'PENDING':
    default:
      return {
        badge: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-[#101A26] dark:text-sky-400 dark:border-sky-500/30',
        dot: 'bg-sky-500',
        text: 'text-sky-600 dark:text-sky-400'
      };
  }
}
