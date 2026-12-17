/** One of the signed-in user's API keys, as listed (never the key itself). Times are UTC without a zone. */
export interface ApiKey {
  pkid: number;
  name: string;
  keyPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

/** The create response: the only time the full key is returned. */
export interface ApiKeyCreated extends ApiKey {
  key: string;
}
