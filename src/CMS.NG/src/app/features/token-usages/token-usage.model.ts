/** The main conversation's agent type; every other value is a subagent's type. */
export const MAIN_AGENT = 'main';

/** 代理類型 for display: main → 主對話, unknown → 未知, anything else as stored. */
export function agentTypeLabel(agentType: string | null | undefined): string {
  if (agentType === MAIN_AGENT) return '主對話';
  if (agentType === 'unknown') return '未知';
  return agentType ?? '';
}

/**
 * A user's usage of one model in one project on one Taipei date (vTokenUsageDaily), summed over agent types,
 * or for one agent type when the query split by agent.
 */
export interface TokenUsageDaily {
  userId: string;
  /** 'yyyy-MM-dd' (Taipei date). */
  usageDate: string;
  project: string;
  model: string;
  /** Null unless the query had groupByAgent. */
  agentType: string | null;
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
  /** Exact match. */
  agentType: string | null;
  /** One row per agent type as well. */
  groupByAgent: boolean;
}
