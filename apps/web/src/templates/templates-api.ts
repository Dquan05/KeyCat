import { apiRequest } from '../auth/auth-api';

export type TemplateType = 'TEXT' | 'GAME_CONTENT';
export type TemplateStatus =
  | 'DRAFT_PRIVATE'
  | 'PENDING_REVIEW'
  | 'REJECTED'
  | 'APPROVED_PUBLISHED'
  | 'HIDDEN';
export type TemplateContent =
  { text: string } | { text: string; mode: 'TIME' | 'WORDS'; preset: number };
export type TemplateSummary = {
  id: string;
  title: string;
  type: TemplateType;
  status: TemplateStatus;
  targetId: string;
  draftContentVersionId: string;
  pendingContentVersionId: string | null;
  publishedContentVersionId?: string | null;
};
export type TemplateDetail = TemplateSummary & {
  content: TemplateContent;
  reviewReason?: string | null;
  personalBest?: {
    effectiveWpm: number | null;
    firstTryAccuracy: number | null;
  } | null;
};

const pathFor = (id: string) => `/templates/${encodeURIComponent(id)}`;
export const listTemplates = (query: URLSearchParams) =>
  apiRequest<{ items: TemplateSummary[] }>(`/templates?${query}`);
export const getTemplate = async (id: string) =>
  (await apiRequest<TemplateDetail>(pathFor(id))).data;
export const createTemplate = async (
  title: string,
  type: TemplateType,
  content: TemplateContent,
) =>
  (
    await apiRequest<TemplateDetail>('/templates', {
      method: 'POST',
      body: { title, type, content },
    })
  ).data;
export const updateTemplate = async (
  item: TemplateDetail,
  title: string,
  content: TemplateContent,
) =>
  (
    await apiRequest<TemplateDetail>(pathFor(item.id), {
      method: 'PATCH',
      body: { title, content, expectedVersionId: item.draftContentVersionId },
    })
  ).data;
export const cloneTemplate = async (id: string) =>
  (
    await apiRequest<TemplateDetail>(`${pathFor(id)}/clone`, {
      method: 'POST',
      body: {},
    })
  ).data;
export const submitTemplate = async (item: TemplateDetail) =>
  (
    await apiRequest<TemplateSummary>(`${pathFor(item.id)}/submit-review`, {
      method: 'POST',
      body: { contentVersionId: item.draftContentVersionId },
    })
  ).data;
