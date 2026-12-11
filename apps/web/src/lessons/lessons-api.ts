import { apiRequest } from '../auth/auth-api';

export type Lesson = {
  id: string;
  title: string;
  lessonType: string;
  courseOrdinal: number;
  goalWpm: number | null;
  minAccuracy: number | null;
  practiceTargetId: string | null;
  available?: boolean;
  best: { stars: number; effectiveWpm: number | null; score?: number } | null;
};

export function getLessons({
  cursor,
  lessonType,
}: {
  cursor?: string;
  lessonType?: string;
} = {}) {
  const query = new URLSearchParams({ limit: '20' });
  if (cursor) query.set('cursor', cursor);
  if (lessonType) query.set('lessonType', lessonType);
  return apiRequest<{ items: Lesson[] }>('/lessons?' + query);
}
