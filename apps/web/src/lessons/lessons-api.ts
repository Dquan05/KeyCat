import { apiRequest } from '../auth/auth-api';

export type Course = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  locale: string;
};

export type Section = {
  id: string;
  courseId: string;
  title: string;
  orderIndex: number;
};

export type Lesson = {
  id: string;
  courseId?: string;
  sectionId?: string;
  title: string;
  lessonType: string;
  courseOrdinal: number;
  goalWpm: number | null;
  minAccuracy: number | null;
  practiceTargetId: string | null;
  available?: boolean;
  best: { stars: number; effectiveWpm: number | null; score?: number } | null;
};

export function getCourses() {
  return apiRequest<{ items: Course[] }>('/courses?limit=50');
}

export function getCourseSections(courseId: string) {
  return apiRequest<{ items: Section[] }>(
    `/courses/${encodeURIComponent(courseId)}/sections?limit=100`,
  );
}

export function getLessons({
  cursor,
  lessonType,
  courseId,
  term,
}: {
  cursor?: string;
  lessonType?: string;
  courseId?: string;
  term?: string;
} = {}) {
  const query = new URLSearchParams({ limit: '50' });
  if (cursor) query.set('cursor', cursor);
  if (lessonType) query.set('lessonType', lessonType);
  if (courseId) query.set('courseId', courseId);
  if (term) query.set('query', term);
  return apiRequest<{ items: Lesson[] }>('/lessons?' + query);
}
