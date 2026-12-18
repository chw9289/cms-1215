/** Series key that sums every key outside the top 5. */
export const OTHER_KEY = '__other';

/** GET /api/token-usages/dashboard query. from / to are inclusive 'yyyy-MM-dd'; userId is honoured for Admins only. */
export interface TokenDashboardQuery {
  from: string;
  to: string;
  userId: string | null;
  /** Contains. */
  project: string | null;
  /** Exact match. */
  model: string | null;
}

/**
 * Token 使用量總覽. Every amount is a List-price estimate in USD; a rate, share or ratio whose denominator is 0
 * is null. Dates are 'yyyy-MM-dd' (Taipei).
 */
export interface TokenDashboardResult {
  from: string;
  to: string;
  /** min(to, today), never before from: the period's figures stop here. */
  effectiveTo: string;
  prevFrom: string;
  prevTo: string;
  kpis: TokenDashboardKpis;
  series: TokenDashboardSeries;
  /** One per day of from..effectiveTo. */
  dailyAvg7: TokenDailyCost[];
  breakdowns: TokenDashboardBreakdowns;
  /** Always 365 days, ending today. */
  heatmap: TokenDailyCost[];
  insights: TokenInsight[];
  /** Models without a price: their cache net saving counts as 0. */
  missingPriceModels: string[];
}

export interface TokenDashboardKpis {
  costUsd: number;
  prevCostUsd: number;
  costChangeRatio: number | null;
  tokensIn: number;
  outputTokens: number;
  cacheHitRate: number | null;
  prevCacheHitRate: number | null;
  cacheHitRateDelta: number | null;
  /** Cache net savings; negative when cache writes cost more than reads saved. */
  cacheSavingsUsd: number;
  noCacheCostUsd: number;
  /** Null unless from ≤ today ≤ to. */
  forecast: TokenForecast | null;
}

export interface TokenForecast {
  monthEndCostUsd: number;
  lastMonthCostUsd: number;
  changeRatio: number | null;
}

/** Daily cost per key: the top 5 keys and OTHER_KEY. Sparse: a key has no point on a day without usage. */
export interface TokenDashboardSeries {
  byModel: TokenSeriesPoint[];
  byProject: TokenSeriesPoint[];
  byAgentType: TokenSeriesPoint[];
  /** Null for non-admins. */
  byUser: TokenSeriesPoint[] | null;
}

export interface TokenSeriesPoint {
  date: string;
  key: string;
  costUsd: number;
}

export interface TokenDailyCost {
  date: string;
  costUsd: number;
}

/** Every key of the period, by cost (highest first), then key. */
export interface TokenDashboardBreakdowns {
  byModel: TokenBreakdownItem[];
  byProject: TokenBreakdownItem[];
  byAgentType: TokenAgentBreakdownItem[];
  /** Null for non-admins. */
  byUser: TokenUserBreakdownItem[] | null;
}

export interface TokenBreakdownItem {
  key: string;
  costUsd: number;
  /** Tokens in + output. */
  tokens: number;
  /** Share of the period's cost. */
  share: number | null;
}

export interface TokenAgentBreakdownItem extends TokenBreakdownItem {
  tokenShare: number | null;
  costShare: number | null;
}

export interface TokenUserBreakdownItem extends TokenBreakdownItem {
  cacheHitRate: number | null;
}

export type TokenInsightSeverity = 'warning' | 'info' | 'positive';

export interface TokenInsight {
  kind: 'spike' | 'forecast' | 'agentSkew' | 'cacheTrend' | 'modelConcentration';
  severity: TokenInsightSeverity;
  message: string;
  /** Filters for the Token usage page; null when the insight has none. */
  link: TokenInsightLink | null;
}

export interface TokenInsightLink {
  from: string;
  to: string;
  userId: string | null;
  project: string | null;
  model: string | null;
}
