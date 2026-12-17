import { parseIsoDate, toIsoDate } from '@core/utils/date.util';
import { COURSE_MAX, Course, CourseRequest } from '../course.model';

/**
 * In-place editing on the Course list. 主代碼 (pkid), 原廠 (partner) and 課程群組 (courseGroup)
 * are read-only there, so they are deliberately absent from this map.
 */
export type InlineField =
  | 'displayOrder' | 'courseId' | 'prodCourseId' | 'title' | 'publishStatusPkid'
  | 'scheduleOn' | 'scheduleOff' | 'hour' | 'listPrice' | 'learningCredit' | 'canRepeat';

export type InlineKind = 'text' | 'number' | 'date' | 'select' | 'checkbox';

interface FieldDef {
  label: string;
  kind: InlineKind;
  /** text: column length. number: upper bound. */
  max?: number;
  /** number: lower bound (undefined = no lower bound). */
  min?: number;
  /** number: allowed decimal places (0 = integer). */
  decimals?: number;
}

export const INLINE_FIELDS: Record<InlineField, FieldDef> = {
  displayOrder: { label: '顯示順序', kind: 'number', decimals: 0, min: -2_147_483_648, max: 2_147_483_647 },
  courseId: { label: '簡介代碼', kind: 'text', max: COURSE_MAX.courseId },
  prodCourseId: { label: '科目代碼', kind: 'text', max: COURSE_MAX.prodCourseId },
  title: { label: '課程名稱', kind: 'text', max: COURSE_MAX.title },
  publishStatusPkid: { label: '上架狀態', kind: 'select' },
  scheduleOn: { label: '上架日期', kind: 'date' },
  scheduleOff: { label: '下架日期', kind: 'date' },
  hour: { label: '時數', kind: 'number', min: 0, max: COURSE_MAX.hour, decimals: 0 },
  listPrice: { label: '定價', kind: 'number', min: 0, max: COURSE_MAX.listPrice, decimals: 0 },
  learningCredit: { label: '點數', kind: 'number', min: 0, max: COURSE_MAX.learningCredit, decimals: 1 },
  canRepeat: { label: '允許重聽', kind: 'checkbox' },
};

/** Editor value: string (text), number | null (number / select), Date | null (date), boolean (checkbox). */
export type Draft = string | number | boolean | Date | null;

/** Row value → editor value. */
export function toDraft(field: InlineField, row: Course): Draft {
  const value = row[field];
  return INLINE_FIELDS[field].kind === 'date' ? parseIsoDate(value as string) : value;
}

/** Returns an error message, or null when the draft may be saved. */
export function validateDraft(field: InlineField, draft: Draft, row: Course): string | null {
  const def = INLINE_FIELDS[field];
  switch (def.kind) {
    case 'text': {
      const text = typeof draft === 'string' ? draft.trim() : '';
      if (!text) return `${def.label}為必填`;
      if (text.length > def.max!) return `${def.label}最多 ${def.max} 個字`;
      return null;
    }
    case 'number': {
      if (draft === null || draft === '' || draft === undefined) return `${def.label}為必填`;
      const n = typeof draft === 'number' ? draft : Number(draft);
      if (!Number.isFinite(n)) return `${def.label}必須為有效數字`;
      if (def.min === 0 && n < 0) return `${def.label}不可為負數`;
      if (def.min !== undefined && n < def.min) return `${def.label}不可小於 ${def.min}`;
      if (def.max !== undefined && n > def.max) return `${def.label}不可大於 ${def.max}`;
      if (def.decimals === 0 && !Number.isInteger(n)) return `${def.label}必須為整數`;
      if (def.decimals && Math.round(n * 10 ** def.decimals) !== n * 10 ** def.decimals) {
        return `${def.label}最多 ${def.decimals} 位小數`;
      }
      return null;
    }
    case 'date': {
      if (draft === null || draft === undefined) return `${def.label}為必填`;
      if (!(draft instanceof Date) || isNaN(draft.getTime())) return `${def.label}必須為有效日期`;
      const iso = toIsoDate(draft);
      if (field === 'scheduleOn' && iso > row.scheduleOff) return '上架日期不可晚於下架日期';
      if (field === 'scheduleOff' && iso < row.scheduleOn) return '下架日期不可早於上架日期';
      return null;
    }
    case 'select':
      return draft === null || draft === undefined ? `${def.label}為必填` : null;
    case 'checkbox':
      return null;
  }
}

/** Valid editor value → the value stored on the row / sent to the API. */
export function fromDraft(field: InlineField, draft: Draft): Course[InlineField] {
  switch (INLINE_FIELDS[field].kind) {
    case 'text': return (draft as string).trim();
    case 'number': return Number(draft);
    case 'date': return toIsoDate(draft as Date);
    case 'checkbox': return draft === true;
    default: return draft as number;
  }
}

/** Full GET record → PUT body (drops the JOINed nav objects). */
export function toRequest(c: Course): CourseRequest {
  const { partner: _p, courseGroup: _g, publishStatus: _s, ...request } = c;
  return request;
}
