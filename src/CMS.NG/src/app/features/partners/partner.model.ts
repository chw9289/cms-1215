/** 合作廠商 — response model (GET). */
export interface Partner {
  /** smallint IDENTITY. */
  pkid: number;
  name: string;
  appKey: string;
  nameOnPartnerMenu: string;
  nameOnCourseDetailPage: string;
  displayOrder: number;
  imageFilename: string | null;
}

/** 合作廠商 — write DTO (POST / PUT). pkid is ignored on create. */
export interface PartnerRequest {
  pkid: number;
  name: string;
  appKey: string;
  nameOnPartnerMenu: string;
  nameOnCourseDetailPage: string;
  displayOrder: number;
  imageFilename: string | null;
}

/** 合作廠商 — search DTO (POST /query). */
export interface PartnerQuery {
  keyword?: string | null;
}

/** Column lengths from the schema (used for maxlength validators). */
export const PARTNER_MAX = {
  name: 50,
  appKey: 10,
  nameOnPartnerMenu: 200,
  nameOnCourseDetailPage: 50,
  imageFilename: 50,
} as const;
