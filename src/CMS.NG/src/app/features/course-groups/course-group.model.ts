/** 課程群組 — response model (GET). */
export interface CourseGroup {
  /** smallint IDENTITY. */
  pkid: number;
  description: string;
}

/** 課程群組 — write DTO (POST / PUT). pkid is ignored on create. */
export interface CourseGroupRequest {
  pkid: number;
  description: string;
}

/** 課程群組 — search DTO (POST /query). */
export interface CourseGroupQuery {
  keyword?: string | null;
}

/** Column lengths from the schema (used for maxlength validators). */
export const COURSE_GROUP_MAX = {
  description: 100,
} as const;
