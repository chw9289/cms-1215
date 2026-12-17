/** One row of vTokenUsageDaily: a user's usage of one model in one project on one Taipei date. */
export interface TokenUsageDaily {
  userId: string;
  /** 'yyyy-MM-dd' (Taipei date). */
  usageDate: string;
  project: string;
  model: string;
  inputTokens: number;
  cacheWrite5mTokens: number;
  cacheWrite1hTokens: number;
  cacheReadTokens: number;
  /** Input + both cache writes + cache read. */
  tokensIn: number;
  outputTokens: number;
  /** List-price estimate, USD. */
  costUsd: number;
}

export interface TokenUsageTotals {
  inputTokens: number;
  cacheWrite5mTokens: number;
  cacheWrite1hTokens: number;
  cacheReadTokens: number;
  tokensIn: number;
  outputTokens: number;
  costUsd: number;
}

export interface TokenUsageResult {
  rows: TokenUsageDaily[];
  totals: TokenUsageTotals;
}

/** GET /api/token-usages query. from / to are inclusive 'yyyy-MM-dd'; userId is honoured for Admins only. */
export interface TokenUsageQuery {
  from: string;
  to: string;
  userId: string | null;
  project: string | null;
  model: string | null;
}
