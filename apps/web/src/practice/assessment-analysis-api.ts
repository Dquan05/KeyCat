import { apiRequest } from '../auth/auth-api';
import type { Language } from '../Locale';

export type Advice = {
  mode: 'mock' | 'gemini';
  fallback: boolean;
  analysis: {
    summary: string;
    observations: { kind: string; text: string }[];
    drills: {
      title: string;
      minutes: number;
      lessonRef: string | null;
      sourceRefs: string[];
    }[];
    limitations: string[];
  };
  lesson: { id: string; ref: string; title: string } | null;
  sources: { ref: string; title: string; excerpt: string }[];
};

export type AnalysisOperations = {
  member: { enabled: boolean; used: number; account: number; project: number };
  admin: { enabled: boolean; used: number; project: number };
  traces: {
    id: string;
    requestId: string;
    channel: 'member' | 'admin';
    mode: string;
    model: string;
    promptVersion: string;
    sourceRefs: string[];
    durationMs: number;
    status: string;
    createdAt: string;
  }[];
};

export const getAdvice = (locale: Language, idempotencyKey: string) =>
  apiRequest<Advice>('/typing-assessment/analysis', {
    method: 'POST',
    body: { locale },
    idempotencyKey,
  });

export const getAnalysisOperations = () =>
  apiRequest<AnalysisOperations>('/admin/assessment-ai');

export const runAnalysisFixture = (
  locale: Language,
  fixture: string,
  idempotencyKey: string,
) =>
  apiRequest<Advice>('/admin/assessment-ai/fixture', {
    method: 'POST',
    body: { locale, fixture },
    idempotencyKey,
  });
