/** Slots per day and training center are numbered 1..MAX_SLOT. */
export const MAX_SLOT = 3;

/** 首頁上稿 — response model (GET). */
export interface FeaturedPromoItem {
  /** int IDENTITY. */
  pkid: number;
  /** `yyyy-MM-dd`. */
  scheduleOn: string;
  trainingCenterPkid: number;
  slot: number;
  promotionPkid: number;
  /** Promotion2.PromoCode, looked up from promotionPkid. */
  promoCode: string;
  topic: string;
  description: string;
}

/** 首頁上稿 — write DTO (POST / PUT). pkid is ignored on create. */
export interface FeaturedPromoItemRequest {
  pkid: number;
  scheduleOn: string;
  trainingCenterPkid: number;
  slot: number;
  promotionPkid: number;
  topic: string;
  description: string;
}

/** 首頁上稿 — search DTO (POST /query): one training center, the Monday–Sunday week containing `weekOf`. */
export interface FeaturedPromoItemQuery {
  trainingCenterPkid: number | null;
  /** Any day of the week, `yyyy-MM-dd`. */
  weekOf: string;
}

/** What Copy puts on the clipboard and Paste pre-fills into a new item. */
export interface FeaturedPromoContent {
  promotionPkid: number;
  promoCode: string;
  topic: string;
  description: string;
}

/** Column lengths from the schema (used for maxlength validators). */
export const FEATURED_PROMO_ITEM_MAX = {
  topic: 100,
  description: 300,
} as const;
