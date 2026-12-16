import { sampleCourse } from '../course.testing';
import { INLINE_FIELDS, fromDraft, toDraft, toRequest, validateDraft } from './course-inline-edit';

describe('course-inline-edit', () => {
  const row = sampleCourse(); // scheduleOn 2026-01-01, scheduleOff 2036-01-01

  it('excludes the read-only 主代碼 / 原廠 / 課程群組 columns', () => {
    for (const field of ['pkid', 'partnerPkid', 'courseGroupPkid']) {
      expect(Object.keys(INLINE_FIELDS)).not.toContain(field);
    }
  });

  it('toDraft turns ISO date strings into local Dates and passes other values through', () => {
    const d = toDraft('scheduleOn', row) as Date;
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 0, 1]);
    expect(toDraft('title', row)).toBe('Azure 雲端基礎');
    expect(toDraft('canRepeat', row)).toBeTrue();
  });

  describe('validateDraft', () => {
    it('text: required (whitespace counts as empty) and max length', () => {
      expect(validateDraft('title', '  ', row)).toContain('必填');
      expect(validateDraft('title', null, row)).toContain('必填');
      expect(validateDraft('courseId', 'x'.repeat(51), row)).toContain('最多 50');
      expect(validateDraft('courseId', 'x'.repeat(50), row)).toBeNull();
    });

    it('numbers: required, finite, non-negative, within range and precision', () => {
      for (const field of ['hour', 'listPrice', 'learningCredit'] as const) {
        expect(validateDraft(field, null, row)).withContext(field).toContain('必填');
        expect(validateDraft(field, NaN, row)).withContext(field).toContain('有效數字');
        expect(validateDraft(field, -0.1, row)).withContext(field).toContain('不可為負數');
        expect(validateDraft(field, 0, row)).withContext(field).toBeNull();
      }
      expect(validateDraft('hour', 32768, row)).toContain('不可大於');
      expect(validateDraft('listPrice', 1.5, row)).toContain('整數');
      expect(validateDraft('learningCredit', 1.25, row)).toContain('1 位小數');
      expect(validateDraft('learningCredit', 1.2, row)).toBeNull();
      expect(validateDraft('displayOrder', -5, row)).toBeNull();
      expect(validateDraft('displayOrder', 1.5, row)).toContain('整數');
    });

    it('dates: required, valid, and 上架日期 ≤ 下架日期', () => {
      expect(validateDraft('scheduleOn', null, row)).toContain('必填');
      expect(validateDraft('scheduleOn', new Date('x'), row)).toContain('有效日期');
      expect(validateDraft('scheduleOn', new Date(2036, 0, 2), row)).toBe('上架日期不可晚於下架日期');
      expect(validateDraft('scheduleOn', new Date(2036, 0, 1), row)).toBeNull();
      expect(validateDraft('scheduleOff', new Date(2025, 11, 31), row)).toBe('下架日期不可早於上架日期');
      expect(validateDraft('scheduleOff', new Date(2026, 0, 1), row)).toBeNull();
    });

    it('select is required; checkbox is always valid', () => {
      expect(validateDraft('publishStatusPkid', null, row)).toContain('必填');
      expect(validateDraft('publishStatusPkid', 1, row)).toBeNull();
      expect(validateDraft('canRepeat', false, row)).toBeNull();
    });
  });

  it('fromDraft trims text, converts numbers and dates', () => {
    expect(fromDraft('title', '  a  ')).toBe('a');
    expect(fromDraft('hour', '7' as unknown as number)).toBe(7);
    expect(fromDraft('scheduleOff', new Date(2027, 11, 9))).toBe('2027-12-09');
    expect(fromDraft('canRepeat', false)).toBeFalse();
  });

  it('toRequest drops the JOINed nav objects', () => {
    const request = toRequest(row) as unknown as Record<string, unknown>;
    expect('partner' in request).toBeFalse();
    expect('courseGroup' in request).toBeFalse();
    expect('publishStatus' in request).toBeFalse();
    expect(request['material']).toBe('原廠教材');
  });
});
