import { apiRequest } from '../auth/auth-api';

export type ExploreItem = {
  id: string;
  title: string;
  type: 'TEXT' | 'GAME_CONTENT';
  author: string;
  started: number;
  completed: number;
};
export type ExploreDetail = ExploreItem & {
  targetId?: string;
  contentVersionId?: string;
  content?: {
    text: string;
    config: { mode?: 'TIME' | 'WORDS'; preset?: number };
  };
  sourceName: string | null;
  license: string | null;
  attribution: string | null;
};

export const listExplore = (query: URLSearchParams) =>
  apiRequest<{ items: ExploreItem[] }>(`/explore/templates?${query}`);
export const getExplore = async (id: string) =>
  (
    await apiRequest<ExploreDetail>(
      `/explore/templates/${encodeURIComponent(id)}`,
    )
  ).data;
export const reportTemplate = (
  item: ExploreDetail,
  reasonCode: string,
  description: string,
) =>
  apiRequest(`/templates/${encodeURIComponent(item.id)}/report`, {
    method: 'POST',
    body: {
      reasonCode,
      ...(description.trim() ? { description } : {}),
      expectedContentVersionId: item.contentVersionId,
    },
  });
