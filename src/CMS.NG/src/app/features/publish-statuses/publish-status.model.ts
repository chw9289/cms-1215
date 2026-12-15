/** 發布狀態 — response model (GET). */
export interface PublishStatus {
  /** tinyint, not IDENTITY — user-supplied on create, immutable afterwards. */
  pkid: number;
  description: string;
  isDraft: boolean;
  isPublished: boolean;
  isDiscontinued: boolean;
}

/** 發布狀態 — write DTO (POST / PUT). */
export interface PublishStatusRequest {
  pkid: number;
  description: string;
  isDraft: boolean;
  isPublished: boolean;
  isDiscontinued: boolean;
}

/** 發布狀態 — search DTO (POST /query). Bool filters are tri-state: null = no filter. */
export interface PublishStatusQuery {
  keyword?: string | null;
  isDraft?: boolean | null;
  isPublished?: boolean | null;
  isDiscontinued?: boolean | null;
}

/** pkid column is tinyint. */
export const PKID_MIN = 0;
export const PKID_MAX = 255;
