import { CourseGroupLookup, PartnerLookup, PublishStatusLookup } from '@core/services/lookup.service';

/** 課程 — response model (GET). Dates are `'yyyy-MM-dd'` strings (C# DateOnly). */
export interface Course {
  /** int IDENTITY. */
  pkid: number;
  title: string;
  officialTitle: string | null;
  /** 簡介代碼. */
  courseId: string;
  /** 科目代碼. */
  prodCourseId: string;
  friendlyUrl: string;
  displayOrder: number;
  partnerPkid: number;
  courseGroupPkid: number | null;
  publishStatusPkid: number;
  scheduleOn: string;
  scheduleOff: string;
  hour: number;
  listPrice: number;
  learningCredit: number;
  canRepeat: boolean;
  /** Long text — null in list results, populated by getById. */
  material: string | null;
  objective: string | null;
  target: string | null;
  prerequisites: string | null;
  outline: string | null;
  towardCertOrExam: string | null;
  note: string | null;
  otherInfo: string | null;
  /** FK nav objects (JOINed labels). */
  partner: PartnerLookup | null;
  courseGroup: CourseGroupLookup | null;
  publishStatus: PublishStatusLookup | null;
  /** N-N — populated by getById only. */
  certificationPkids: number[];
  jobCategoryPkids: number[];
}

/** 課程 — write DTO (POST / PUT). pkid is ignored on create. */
export type CourseRequest = Omit<Course, 'partner' | 'courseGroup' | 'publishStatus'>;

/** 課程 — search DTO (POST /query). Date bounds are inclusive `'yyyy-MM-dd'` strings. */
export interface CourseQuery {
  keyword?: string | null;
  partnerPkid?: number | null;
  courseGroupPkid?: number | null;
  publishStatusPkid?: number | null;
  canRepeat?: boolean | null;
  scheduleOnFrom?: string | null;
  scheduleOnTo?: string | null;
  scheduleOffFrom?: string | null;
  scheduleOffTo?: string | null;
}

/** Column lengths / numeric ranges from the schema (used for validators). */
export const COURSE_MAX = {
  title: 200,
  officialTitle: 300,
  courseId: 50,
  prodCourseId: 50,
  friendlyUrl: 100,
  material: 500,
  objective: 4000,
  target: 500,
  prerequisites: 4000,
  note: 4000,
  otherInfo: 4000,
  hour: 32767,
  listPrice: 999_999_999,
  learningCredit: 99_999_999.9,
} as const;
