import { expect, test } from '@playwright/test';

test('guest browses metadata, member reports and starts the approved version', async ({
  page,
}) => {
  const item = {
    id: 'sample',
    title: 'Mẫu từ vựng đã duyệt',
    author: 'member',
    type: 'TEXT',
    started: 3,
    completed: 2,
  };
  const text = 'published words stay in order';
  const expectedVersion = 'published-version';
  const requests: string[] = [];
  const account = {
    id: 'member-1',
    email: 'member@example.test',
    username: 'reader',
    role: 'MEMBER',
    status: 'ACTIVE',
    emailVerified: true,
  };
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const respond = (data: unknown, status = 200) =>
      route.fulfill({
        status,
        json: { data, meta: { requestId: 'test', nextCursor: null } },
      });
    if (url.pathname === '/api/v1/auth/refresh') return respond(null, 401);
    if (url.pathname === '/api/v1/auth/login')
      return respond({ accessToken: 'access', user: account });
    if (url.pathname === '/api/v1/me/settings')
      return respond({
        uiLanguage: 'vi',
        theme: 'light',
        typingFont: 'monospace',
        fontSize: 24,
      });
    if (url.pathname === '/api/v1/explore/templates') {
      if (url.searchParams.has('query'))
        requests.push(url.searchParams.get('query')!);
      return respond({ items: [item] });
    }
    if (url.pathname === '/api/v1/explore/templates/sample') {
      return respond({
        ...item,
        ...(route.request().headers().authorization
          ? {
              targetId: 'target',
              contentVersionId: expectedVersion,
              content: { text, config: {} },
            }
          : {}),
      });
    }
    if (url.pathname === '/api/v1/templates/sample/report') {
      expect(route.request().postDataJSON()).toEqual({
        reasonCode: 'COPYRIGHT',
        expectedContentVersionId: expectedVersion,
      });
      return respond({ reportId: 'report-1', status: 'OPEN' }, 201);
    }
    const attempt = {
      attemptId: 'attempt',
      targetId: 'target',
      mode: 'TEMPLATE_TEXT',
      status: 'READY',
      expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
      content: { kind: 'TEXT', text },
      configSnapshot: { keyboardLayout: 'US_QWERTY' },
    };
    if (url.pathname === '/api/v1/practice/attempts') {
      expect(route.request().postDataJSON()).toMatchObject({
        requestedMode: 'TEMPLATE_TEXT',
        publicContentVersionId: expectedVersion,
      });
      return respond(attempt, 201);
    }
    if (url.pathname === '/api/v1/practice/attempts/attempt')
      return respond(attempt);
    return respond(null, 404);
  });

  await page.goto('/explore');
  await page.getByLabel('Tên mẫu hoặc tác giả').fill('từ vựng');
  await page.getByRole('button', { name: 'Tìm kiếm' }).click();
  await page.getByRole('link', { name: item.title }).click();
  expect(requests).toContain('từ vựng');
  await expect(page.getByRole('heading', { name: item.title })).toBeVisible();
  await expect(page.getByText(text)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Bắt đầu luyện' })).toHaveCount(
    0,
  );
  await page.getByRole('main').getByRole('link', { name: 'Đăng nhập' }).click();
  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill('session password');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).toHaveURL(/\/explore\/sample$/);
  await expect(page.getByText(text)).toBeVisible();
  await page.getByRole('button', { name: 'Báo cáo mẫu' }).click();
  await page.getByLabel('Lý do báo cáo').selectOption('COPYRIGHT');
  await page.getByRole('button', { name: 'Gửi báo cáo' }).click();
  await expect(page.getByText('Đã gửi báo cáo.')).toBeVisible();
  await page.getByRole('button', { name: 'Bắt đầu luyện' }).click();
  await expect(
    page.getByRole('textbox', { name: 'Vùng luyện gõ' }),
  ).toBeVisible();
});

test('admin reads the reported version and marks the report reviewed', async ({
  page,
}) => {
  let open = true;
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const respond = (data: unknown) =>
      route.fulfill({
        json: { data, meta: { requestId: 'test', nextCursor: null } },
      });
    if (url.pathname === '/api/v1/auth/refresh')
      return respond({
        accessToken: 'access',
        user: {
          id: 'admin',
          role: 'ADMIN',
          status: 'ACTIVE',
          emailVerified: true,
        },
      });
    if (url.pathname === '/api/v1/me/settings')
      return respond({ uiLanguage: 'vi', theme: 'light' });
    if (url.pathname === '/api/v1/admin/courses') return respond({ items: [] });
    if (url.pathname === '/api/v1/admin/templates/reports')
      return respond({
        items: open
          ? [
              {
                id: 'report-1',
                reasonCode: 'COPYRIGHT',
                status: 'OPEN',
                contentVersion: {
                  versionNo: 1,
                  contentText: 'Reported immutable content',
                },
                reporter: { username: 'member' },
                createdAt: '2026-12-08T00:00:00.000Z',
              },
            ]
          : [],
      });
    if (url.pathname === '/api/v1/admin/templates/reports/report-1') {
      expect(route.request().postDataJSON()).toEqual({
        status: 'REVIEWED',
        notes: 'Đã xem bản gốc',
      });
      open = false;
      return respond({ id: 'report-1', status: 'REVIEWED' });
    }
    return respond(null);
  });
  await page.goto('/admin');
  await page
    .getByRole('main')
    .getByRole('link', { name: 'Báo cáo mẫu' })
    .click();
  await page.getByRole('button', { name: /COPYRIGHT/ }).click();
  await expect(page.getByText('Reported immutable content')).toBeVisible();
  await page.getByLabel('Ghi chú').fill('Đã xem bản gốc');
  await page.getByRole('button', { name: 'Cập nhật báo cáo' }).click();
  await expect(page.getByText('Đã lưu thành công.')).toBeVisible();
  await expect(page.getByText('Chưa có dữ liệu.')).toBeVisible();
});
