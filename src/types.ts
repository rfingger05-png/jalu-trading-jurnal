export type TradeOutcome = 'Pending' | 'Win' | 'Loss' | 'Breakeven' | 'BE+' | 'BE' | 'BE-';

export type Trade = {
  id: number;
  user_id: number;
  pair: string;
  direction: 'Buy' | 'Sell';
  setup_name: string;
  entry_price: number;
  sl: number;
  tp: number;
  account_balance: number;
  risk_percentage: number;
  position_size: number;
  nominal_risk: number;
  notes: string;
  realized_pl: number | null;
  commission?: number | null;
  swap?: number | null;
  fee?: number | null;
  pips?: number | null;
  result: TradeOutcome;
  image: string | null;
  image_url?: string | null;
  image_before?: string | null;
  image_after?: string | null;
  reason?: string | null;
  tv_before?: string | null;
  tv_after?: string | null;
  has_image?: number | boolean;
  run_mode: 'backtest' | 'demo';
  session?: string | null;
  trade_time?: string | null;
  close_time?: string | null;
  created_at: string;
};

export type User = {
  id: number;
  username: string;
  role: 'admin' | 'user';
  current_mode: 'backtest' | 'demo';
  currency: 'USD' | 'USC' | 'NANO' | 'IDR';
  prop_firm_enabled?: boolean;
  prop_firm_balance?: number;
  initial_balance?: number | null;
  myfxbook_connected?: boolean;
  prop_firm_daily_dd?: number;
  prop_firm_max_dd?: number;
  weekly_dd?: number;
  analytics_timeframe?: 'daily' | 'weekly';
  prop_firm_target?: number;
  prop_firm_payout_total?: number;
  telegram_id?: string;
  telegram_tag?: string;
  default_risk?: number;
  target_balance?: number | null;
  api_key?: string | null;
  be_tolerance?: number | null;
  theme_preference?: 'dark' | 'light' | 'system' | null;
  created_at: string;
};

export type InviteCode = {
  code: string;
  is_used: boolean;
  used_by: string | null;
  created_at: string;
};

export type Transaction = {
  id: number;
  user_id: number;
  type: 'deposit' | 'withdrawal';
  amount: number;
  created_at: string;
};

// ==========================================
// BACKTEST JOURNAL INTERFACES
// ==========================================

export type HypotheticalOutcome = 
  | 'Hypothetical Win'
  | 'Hypothetical Loss'
  | 'Hypothetical BE'
  | 'Missed Opportunity'
  | 'Invalid Setup'
  | 'Not Evaluated';

export type SetupValidity = 'Valid' | 'Invalid' | 'Sub-optimal';

export type BacktestStage = 
  | 'Market Overview'
  | 'Key Level Identification'
  | 'Entry Setup'
  | 'Hypothetical Entry'
  | 'Price Movement After Setup'
  | 'Final Evaluation'
  | 'General Chart';

export interface BacktestAttachment {
  id?: number;
  session_id?: number;
  user_id?: number;
  image_data: string; // base64 or TradingView / Traders Casa snapshot url
  stage?: BacktestStage | string;
  description?: string;
  sort_order?: number;
  created_at?: string;
}

export interface BacktestSetup {
  id?: number;
  session_id?: number;
  user_id?: number;
  setup_title?: string;
  strategy?: string;
  setup_type?: string;
  direction: 'BUY' | 'SELL' | 'Buy' | 'Sell';
  entry_price?: number | null;
  sl_price?: number | null;
  tp_price?: number | null;
  stop_loss?: number | null;
  take_profit?: number | null;
  risk_reward?: number | null;
  risk_reward_ratio?: number | null;
  outcome?: HypotheticalOutcome | string;
  hypothetical_outcome?: HypotheticalOutcome;
  setup_validity?: SetupValidity;
  notes?: string;
  sort_order?: number;
  created_at?: string;
  updated_at?: string;
}

export interface BacktestSession {
  id: number;
  user_id: number;
  session_name: string;
  backtest_date: string;
  instrument: string;
  timeframe: string;
  trading_session: string;
  strategy: string;
  market_bias: 'Bullish' | 'Bearish' | 'Ranging' | string;
  setup_type?: string;
  market_context?: string;
  strategy_eval?: string;
  mistakes_notes?: string;
  notes?: string;
  created_at: string;
  updated_at: string;
  attachments?: BacktestAttachment[];
  setups?: BacktestSetup[];
  // Aggregate stats computed for list views
  total_setups?: number;
  win_count?: number;
  loss_count?: number;
  be_count?: number;
  missed_count?: number;
  invalid_count?: number;
  attachments_count?: number;
}

export interface BacktestStats {
  total_sessions: number;
  total_setups: number;
  hypo_wins: number;
  hypo_losses: number;
  hypo_bes: number;
  missed_opportunities: number;
  invalid_setups: number;
  not_evaluated: number;
  win_rate: number;
  avg_rr: number;
}

