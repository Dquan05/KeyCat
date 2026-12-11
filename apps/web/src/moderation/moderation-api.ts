import { apiRequest } from '../auth/auth-api';

export type HideRequestStatus =
  'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
export type HideRequest = {
  id: string;
  kind: 'ACCOUNT_HIDE' | 'TEMPLATE_HIDE';
  status: HideRequestStatus;
  requesterId: string;
  templateId: string | null;
  contentVersionId: string | null;
  reason: string;
  decisionReason: string | null;
  createdAt: string;
};

export type AdminHideRequest = HideRequest & {
  requester: { username: string; status: string };
  template: {
    title: string;
    practiceTarget: { publishedTemplateVersionId: string | null } | null;
  } | null;
  contentVersion: { versionNo: number } | null;
};

const requestPath = (templateId?: string) =>
  templateId
    ? `/templates/${encodeURIComponent(templateId)}/hide-request`
    : '/me/hide-request';

export const readHideRequest = (templateId?: string) =>
  apiRequest<HideRequest | null>(requestPath(templateId));

export const submitHideRequest = (
  reason: string,
  templateId?: string,
  contentVersionId?: string,
) =>
  apiRequest<HideRequest>(requestPath(templateId), {
    method: 'POST',
    body: { reason, ...(contentVersionId && { contentVersionId }) },
  });

export const withdrawHideRequest = (id: string) =>
  apiRequest<Pick<HideRequest, 'id' | 'status'>>(
    `/me/hide-requests/${encodeURIComponent(id)}/withdraw`,
    {
      method: 'PATCH',
    },
  );

export const listHideRequests = (
  status: HideRequestStatus,
  cursor?: string,
) => {
  const query = new URLSearchParams({ status });
  if (cursor) query.set('cursor', cursor);
  return apiRequest<{ items: AdminHideRequest[] }>(
    `/admin/hide-requests?${query}`,
  );
};

export const decideHideRequest = (
  id: string,
  decision: 'APPROVED' | 'REJECTED',
  reason: string,
) =>
  apiRequest<HideRequest>(`/admin/hide-requests/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { decision, reason },
  });

export type HiddenActivity = {
  items: {
    id: string;
    mode: string;
    endedAt: string | null;
    result: {
      effectiveWpm: string | null;
      firstTryAccuracy: string | null;
      score: number | null;
    } | null;
  }[];
  assessment: {
    latest: { effectiveWpm: number; firstTryAccuracy: number };
    best: { effectiveWpm: number; firstTryAccuracy: number } | null;
  } | null;
  audit: {
    id: string;
    action: string;
    createdAt: string;
    afterJson: { reason?: string } | null;
  }[];
};

export function readHiddenActivity(id: string, cursor?: string) {
  return apiRequest<HiddenActivity>(
    `/admin/users/${encodeURIComponent(id)}/hidden-activity${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
  );
}
