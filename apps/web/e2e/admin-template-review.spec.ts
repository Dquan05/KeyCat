import { expect, test } from '@playwright/test';
import type { ReviewDetail } from '../src/admin/template-review-api';

test('admin inspects, approves and hides the exact reviewed version', async ({
  page,
}) => {
  const review: ReviewDetail = {
    id: 'review-1',
    templateId: 'template-1',
    contentVersionId: 'version-1',
    publishedContentVersionId: null,
    title: 'Tên mẫu khi gửi duyệt',
    author: 'member',
    type: 'TEXT',
    status: 'PENDING_REVIEW',
    versionNo: 1,
    reason: null,
    content: { text: 'The ordered template content', config: {} },
    sourceName: null,
    sourceUrl: null,
    license: null,
    attribution: null,
  };
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const respond = (data: unknown, status = 200) =>
      route.fulfill({
        status,
        json: { data, meta: { requestId: 'test', nextCursor: null } },
      });
    if (url.pathname === '/api/v1/auth/refresh')
      return respond({
        accessToken: 'access',
        user: {
          id: 'admin',
          email: 'admin@example.test',
          username: 'admin',
          role: 'ADMIN',
          status: 'ACTIVE',
          emailVerified: true,
        },
      });
    if (url.pathname === '/api/v1/me/settings')
      return respond({ uiLanguage: 'vi', theme: 'light' });
    if (url.pathname === '/api/v1/admin/courses') return respond({ items: [] });
    if (url.pathname === '/api/v1/admin/templates/review-queue')
      return respond({
        items: url.searchParams.get('status') === review.status ? [review] : [],
      });
    if (url.pathname === '/api/v1/admin/templates/template-1/reviews/review-1')
      return respond(review);
    if (url.pathname === '/api/v1/admin/templates/template-1/decision') {
      expect(route.request().postDataJSON()).toEqual({
        reviewId: review.id,
        contentVersionId: review.contentVersionId,
        expectedStatus: 'PENDING_REVIEW',
        decision: 'APPROVE',
      });
      review.status = 'APPROVED';
      review.publishedContentVersionId = review.contentVersionId;
      return respond(review, 201);
    }
    if (url.pathname === '/api/v1/admin/templates/template-1/hide') {
      expect(route.request().postDataJSON()).toEqual({
        expectedContentVersionId: review.contentVersionId,
        reason: 'Đang xác minh báo cáo',
      });
      review.publishedContentVersionId = null;
      return respond(review, 201);
    }
    return respond({}, 404);
  });

  await page.goto('/admin');
  await page.getByRole('main').getByRole('link', { name: 'Duyệt mẫu' }).click();
  const row = page.getByRole('button', { name: /Tên mẫu khi gửi duyệt/ });
  await row.click();
  await expect(page.getByText(review.content.text)).toBeVisible();
  await page.getByRole('button', { name: 'Từ chối', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Hãy nhập lý do.');
  await page.getByRole('button', { name: 'Phê duyệt' }).click();
  await expect(page.getByText('Đã duyệt phiên bản.')).toBeVisible();
  await expect(page.getByText('Chưa có mẫu ở trạng thái này.')).toBeVisible();
  await page.getByLabel('Trạng thái').selectOption('APPROVED');
  await row.click();
  await page.getByLabel('Lý do').fill('Đang xác minh báo cáo');
  await page.getByRole('button', { name: 'Ẩn bản công khai' }).click();
  await expect(page.getByText('Đã ẩn phiên bản công khai.')).toBeVisible();
  await row.click();
  await expect(page.getByText(review.content.text)).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Ẩn bản công khai' }),
  ).toHaveCount(0);
});
