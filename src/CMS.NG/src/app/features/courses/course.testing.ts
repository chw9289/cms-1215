import { Course } from './course.model';

/** Test fixture: a fully populated course (spec helper only — not imported by app code). */
export function sampleCourse(overrides: Partial<Course> = {}): Course {
  return {
    pkid: 1,
    title: 'Azure 雲端基礎',
    officialTitle: 'Microsoft Azure Fundamentals',
    courseId: 'AZ-900',
    prodCourseId: 'MSAZ900',
    friendlyUrl: 'az-900',
    displayOrder: 10,
    partnerPkid: 1,
    courseGroupPkid: 5,
    publishStatusPkid: 2,
    scheduleOn: '2026-01-01',
    scheduleOff: '2036-01-01',
    hour: 7,
    listPrice: 9000,
    learningCredit: 1.5,
    canRepeat: true,
    material: '原廠教材',
    objective: '了解雲端概念',
    target: null,
    prerequisites: null,
    outline: '1. 雲端概念\n2. Azure 架構',
    towardCertOrExam: null,
    note: null,
    otherInfo: null,
    partner: { pkid: 1, name: 'Microsoft' },
    courseGroup: { pkid: 5, description: '雲端運算 Cloud' },
    publishStatus: { pkid: 2, description: '已發布' },
    certificationPkids: [1],
    jobCategoryPkids: [2, 1],
    ...overrides,
  };
}
