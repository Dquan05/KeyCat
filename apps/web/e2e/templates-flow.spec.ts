import { expect, test } from '@playwright/test';
import type { TemplateDetail } from '../src/templates/templates-api';

test('member creates, corrects invalid content, edits and submits the saved version', async ({
  page,
}) => {
  let item: TemplateDetail | undefined;
  const submitted: unknown[] = [];
  let practiceFinished = false;
  const attempt = {
    attemptId: 'template-attempt',
    targetId: 'target-1',
    mode: 'TEMPLATE_TEXT',
    status: 'READY',
    content: { kind: 'TEXT', text: 'five four three two one' },
    configSnapshot: { keyboardLayout: 'US_QWERTY' },
    expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
  };
  const result = {
    verified: true,
    eligibleForRanking: false,
    effectiveWpm: 42,
    firstTryAccuracy: 100,
    score: null,
    stars: null,
    passed: null,
    durationMs: 3000,
  };
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    const respond = (data: unknown, status = 200) =>
      route.fulfill({
        status,
        json: { data, meta: { requestId: 'test', nextCursor: null } },
      });
    if (url.pathname === '/api/v1/auth/refresh')
      return respond({
        accessToken: 'access',
        user: {
          id: 'member',
          email: 'member@example.test',
          username: 'member',
          role: 'MEMBER',
          status: 'ACTIVE',
          emailVerified: true,
        },
      });
    if (url.pathname === '/api/v1/me/settings')
      return respond({
        uiLanguage: 'vi',
        theme: 'light',
        typingFont: 'monospace',
        fontSize: 24,
      });
    if (url.pathname === '/api/v1/templates' && method === 'GET')
      return respond({
        items:
          item &&
          (!url.searchParams.has('status') ||
            url.searchParams.get('status') === item.status)
            ? [item]
            : [],
      });
    if (url.pathname === '/api/v1/templates' && method === 'POST') {
      const body = route.request().postDataJSON();
      if (body.content.text.includes('<script>'))
        return route.fulfill({
          status: 422,
          json: { error: { code: 'VALIDATION_ERROR' } },
        });
      item = {
        ...body,
        id: 'template-1',
        status: 'DRAFT_PRIVATE',
        targetId: 'target-1',
        draftContentVersionId: 'v1',
        pendingContentVersionId: null,
      } as TemplateDetail;
      return respond(item, 201);
    }
    if (
      url.pathname === '/api/v1/templates/template-1' &&
      method === 'PATCH' &&
      item
    ) {
      const { expectedVersionId, title, content } = route
        .request()
        .postDataJSON();
      expect(expectedVersionId).toBe('v1');
      item = { ...item, title, content, draftContentVersionId: 'v2' };
      return respond(item);
    }
    if (url.pathname === '/api/v1/templates/template-1/submit-review' && item) {
      submitted.push(route.request().postDataJSON());
      item = {
        ...item,
        status: 'PENDING_REVIEW',
        pendingContentVersionId: 'v2',
      };
      return respond(item, 201);
    }
    if (url.pathname === '/api/v1/templates/template-1') return respond(item);
    if (url.pathname === '/api/v1/templates/template-1/clone' && item)
      return respond(
        {
          ...item,
          id: 'template-2',
          status: 'DRAFT_PRIVATE',
          draftContentVersionId: 'cloned-v1',
          pendingContentVersionId: null,
        },
        201,
      );
    if (url.pathname === '/api/v1/templates/template-2' && item)
      return respond({
        ...item,
        id: 'template-2',
        status: 'DRAFT_PRIVATE',
        draftContentVersionId: 'cloned-v1',
        pendingContentVersionId: null,
      });
    if (url.pathname === '/api/v1/practice/attempts' && method === 'POST') {
      expect(route.request().postDataJSON().requestedMode).toBe(
        'TEMPLATE_TEXT',
      );
      return respond(attempt, 201);
    }
    if (url.pathname === '/api/v1/practice/attempts/template-attempt/finish') {
      const proof = route.request().postDataJSON();
      expect(proof.eventLogVersion).toBe(3);
      expect(
        proof.events
          .map((entry: [string, number, string]) => entry[2])
          .join(''),
      ).toBe(attempt.content.text);
      practiceFinished = true;
      return respond({ ...attempt, status: 'COMPLETED', result });
    }
    if (url.pathname === '/api/v1/practice/attempts/template-attempt')
      return respond({
        ...attempt,
        status: practiceFinished ? 'COMPLETED' : 'READY',
        result: practiceFinished ? result : null,
      });
    return respond({}, 404);
  });

  await page.goto('/templates');
  await expect(page.getByText('Chưa có mẫu phù hợp.')).toBeVisible();
  await page.getByRole('link', { name: 'Tạo mẫu' }).click();
  await expect(page.getByLabel('Loại mẫu')).toHaveCount(0);
  await page.getByLabel('Tên mẫu').fill('Mẫu từ vựng');
  const content = page.getByRole('textbox', { name: 'Nội dung luyện gõ' });
  await content.fill('<script>invalid</script>');
  await page.getByRole('button', { name: 'Lưu mẫu' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Dữ liệu nhập không hợp lệ.',
  );
  await expect(content).toHaveValue('<script>invalid</script>');
  await content.fill('one two three four five');
  await page.getByRole('button', { name: 'Lưu mẫu' }).click();
  await expect(page).toHaveURL(/\/templates\/template-1$/);
  await expect(content).toHaveValue('one two three four five');
  await content.fill('five four three two one');
  const submit = page.getByRole('button', { name: 'Gửi duyệt', exact: true });
  await expect(submit).toBeDisabled();
  await page.getByRole('button', { name: 'Lưu mẫu' }).click();
  await expect(submit).toBeEnabled();
  await submit.click();
  expect(submitted).toEqual([]);
  await page.getByRole('button', { name: 'Xác nhận gửi duyệt' }).click();
  await expect(page.getByText('Đã gửi phiên bản để xét duyệt.')).toBeVisible();
  expect(submitted).toEqual([{ contentVersionId: 'v2' }]);
  await expect(submit).toBeDisabled();
  await page.goto('/templates');
  await expect(page.getByRole('link', { name: 'Mẫu từ vựng' })).toBeVisible();
  await page.getByLabel('Trạng thái').selectOption('REJECTED');
  await expect(page.getByText('Chưa có mẫu phù hợp.')).toBeVisible();
  await page.getByLabel('Trạng thái').selectOption('PENDING_REVIEW');
  await expect(
    page.locator('.template-list').getByText('Chờ duyệt', { exact: true }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Mẫu từ vựng' }).click();
  await page.getByRole('button', { name: 'Bắt đầu luyện' }).click();
  const typing = page.getByRole('textbox', { name: 'Vùng luyện gõ' });
  await expect(typing).toBeVisible();
  await typing.focus();
  await page.keyboard.type(attempt.content.text);
  await expect(page.getByText('WPM chính thức')).toBeVisible();
  expect(practiceFinished).toBe(true);
  await page.getByRole('link', { name: 'Mẫu của tôi' }).last().click();
  await page.getByRole('button', { name: 'Nhân bản' }).click();
  await expect(page).toHaveURL(/\/templates\/template-2$/);
  await expect(content).toHaveValue(attempt.content.text);
  await page.setViewportSize({ width: 390, height: 840 });
  await expect(
    page.getByRole('heading', { name: 'Chỉnh sửa mẫu' }),
  ).toBeVisible();
  const width = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    overflowing: [...document.querySelectorAll('header *, main *')]
      .filter(
        (element) =>
          element.getBoundingClientRect().right > window.innerWidth + 1,
      )
      .map((element) => element.tagName + '.' + element.className),
  }));
  expect(width.document, width.overflowing.join(', ')).toBe(width.viewport);
});
