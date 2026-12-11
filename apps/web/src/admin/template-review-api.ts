import { apiRequest } from '../auth/auth-api';

export type ReviewStatus = 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
export type ReviewSummary = {
  id: string;
  templateId: string;
  contentVersionId: string;
  publishedContentVersionId: string | null;
  title: string;
  author: string;
  type: 'TEXT' | 'GAME_CONTENT';
  status: ReviewStatus;
  versionNo: number;
};
export type ReviewDetail = ReviewSummary & {
  reason: string | null;
  content: {
    text: string;
    config: { mode?: 'TIME' | 'WORDS'; preset?: number };
  };
  sourceName: string | null;
  sourceUrl: string | null;
  license: string | null;
  attribution: string | null;
};

const templatePath = (id: string) =>
  `/admin/templates/${encodeURIComponent(id)}`;
export function listReviews(status: ReviewStatus, cursor: string) {
  const query = new URLSearchParams({ status });
  if (cursor) query.set('cursor', cursor);
  return apiRequest<{ items: ReviewSummary[] }>(
    `/admin/templates/review-queue?${query}`,
  );
}
export const getReview = async (review: ReviewSummary) =>
  (
    await apiRequest<ReviewDetail>(
      `${templatePath(review.templateId)}/reviews/${encodeURIComponent(review.id)}`,
    )
  ).data;
export const decideReview = (
  review: ReviewDetail,
  decision: 'APPROVE' | 'REJECT',
  reason: string,
) =>
  apiRequest(`${templatePath(review.templateId)}/decision`, {
    method: 'POST',
    body: {
      reviewId: review.id,
      contentVersionId: review.contentVersionId,
      expectedStatus: 'PENDING_REVIEW',
      decision,
      ...(reason ? { reason } : {}),
    },
  });
export const hideTemplate = (review: ReviewDetail, reason: string) =>
  apiRequest(`${templatePath(review.templateId)}/hide`, {
    method: 'POST',
    body: { expectedContentVersionId: review.contentVersionId, reason },
  });
