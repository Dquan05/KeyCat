import { expect, test, type Page } from '@playwright/test';

async function mockAccount(page: Page, role: 'MEMBER' | 'ADMIN') {
  await page.route('**/api/v1/auth/refresh', (route) =>
    route.fulfill({
      json: {
        data: {
          accessToken: 'session',
          user: {
            id: 'me',
            email: 'cat@example.test',
            username: 'cat',
            role,
            status: 'ACTIVE',
            emailVerified: true,
          },
        },
      },
    }),
  );
  await page.route('**/api/v1/me/settings', (route) =>
    route.fulfill({ json: { data: { uiLanguage: 'vi', theme: 'light' } } }),
  );
}

test('member opens shop and duels from the sidebar, redeems a reward and opens top-up', async ({
  page,
}) => {
  await mockAccount(page, 'MEMBER');
  let balance = 10;
  let sandboxPaid = false;
  const actions: unknown[] = [];
  await page.route('**/api/v1/me/cat-house', (route) =>
    route.fulfill({
      json: {
        data: {
          balance,
          onlineStreak: 4,
          totalScore: 123,
          avatarUrl: '',
          avatars: [
            {
              key: 'qa-avatar',
              name: 'Avatar QA',
              url: '/brand/logo-tron.png',
              price: 200,
              owned: false,
            },
          ],
        },
      },
    }),
  );
  await page.route('**/api/v1/me/cat-house/reward-codes/redeem', (route) => {
    const body = route.request().postDataJSON();
    actions.push(body);
    if (body.code !== 'GIFT-20')
      return route.fulfill({
        status: 404,
        json: { error: { code: 'REWARD_CODE_INVALID' } },
      });
    balance += 20;
    return route.fulfill({ json: { data: { fish: 20, balance } } });
  });
  await page.route('**/api/v1/duels', (route) =>
    route.fulfill({
      json: { data: { userId: 'me', serverNow: Date.now(), match: null } },
    }),
  );
  await page.route('**/api/v1/duels/updates', (route) =>
    route.fulfill({ status: 503, json: {} }),
  );
  await page.route('**/api/v1/payments/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/sandbox-complete')) {
      if (!sandboxPaid) balance += 100;
      sandboxPaid = true;
      return route.fulfill({ json: { data: { accepted: true }, meta: {} } });
    }
    const data = path.endsWith('/packages')
      ? {
          items: [
            {
              key: 'fish',
              title: 'Gói Cơ Bản',
              amount: 20_000,
              fish: 100,
              proDays: 0,
            },
          ],
          provider: 'sandbox',
        }
      : path.endsWith('/ledger')
        ? {
            items: sandboxPaid
              ? [
                  {
                    id: 'entry',
                    referenceId: 'order',
                    entryType: 'PAYMENT_TOPUP',
                    delta: 100,
                    createdAt: '2026-12-16T10:00:00Z',
                  },
                ]
              : [],
            balance,
          }
        : {
            items: [
              {
                id: 'order',
                status: sandboxPaid ? 'PAID' : 'PENDING',
                fish: 100,
                amount: 20_000,
                provider: 'sandbox',
                checkoutUrl: '/cat-house/payments?sandbox=order',
                createdAt: '2026-12-16T10:00:00Z',
              },
            ],
          };
    return route.fulfill({ json: { data, meta: {} } });
  });

  await page.goto('/duels');
  const sidebar = page.locator('.workspace-sidebar');
  await expect(sidebar.getByText('Cộng đồng')).toBeVisible();
  await expect(sidebar.getByRole('link', { name: 'Đấu gõ' })).toBeVisible();
  await expect(sidebar.getByRole('link', { name: 'Cửa hàng' })).toHaveAttribute(
    'href',
    '/cat-house',
  );
  await expect(page.getByLabel('Chuỗi ngày online: 4 ngày')).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Điểm tích lũy: 123' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Nhập mã phòng' }).click();
  await expect(page.getByLabel('Mã phòng')).toBeVisible();
  await page.goto('/duels?invite=AB12CD34EF');
  await expect(page.getByLabel('Mã phòng')).toHaveValue('AB12CD34EF');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.account-trigger').click();
  await expect(
    page.getByRole('link', { name: 'Đổi mật khẩu' }),
  ).toHaveAttribute('href', '/settings/password');
  await page.getByRole('button', { name: 'Nhập mã thưởng' }).click();
  const modal = page.getByRole('dialog', { name: 'Nhập mã thưởng' });
  await modal.getByLabel('Mã thưởng').fill('wrong-code');
  await modal.getByRole('button', { name: 'Xác nhận đổi mã' }).click();
  await expect(modal.getByRole('alert')).toHaveText('Mã thưởng không hợp lệ.');
  await modal.getByLabel('Mã thưởng').fill('gift-20');
  await modal.getByRole('button', { name: 'Xác nhận đổi mã' }).click();
  await expect(modal.getByRole('status')).toHaveText(
    'Đã cộng vào ví · +20 Xu Cá',
  );
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
  await expect(page.getByLabel('Xu Cá: 30')).toBeVisible();
  await page.getByRole('link', { name: 'Nạp Xu Cá' }).click();
  const pending = page.getByRole('region', { name: 'Đơn đang chờ thanh toán' });
  await expect(pending).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Chọn gói nạp' }),
  ).toBeVisible();
  await expect(page.getByText('100 Xu Cá', { exact: true })).toBeVisible();
  await pending.getByRole('button', { name: 'Mô phỏng thanh toán' }).click();
  await expect(pending).toHaveCount(0);
  await expect(
    page.getByText('Đã thanh toán · +100 Xu Cá', { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('Xu Cá: 130')).toBeVisible();
  await page.getByRole('link', { name: 'Cửa hàng' }).click();
  await expect(page.getByText('Còn thiếu 70 Xu Cá')).toBeVisible();
  expect(actions).toEqual([{ code: 'WRONG-CODE' }, { code: 'GIFT-20' }]);
});

test('admin creates a reward code and filters top-up orders', async ({
  page,
}) => {
  await mockAccount(page, 'ADMIN');
  const reward = {
    id: 'reward-1',
    code: 'GIFT-20',
    fish: 20,
    maxUses: 5,
    usedCount: 0,
    expiresAt: '2099-01-01T10:00:00.000Z',
  };
  const created: unknown[] = [];
  await page.route('**/api/v1/admin/reward-codes', (route) => {
    if (route.request().method() === 'POST') {
      created.push(route.request().postDataJSON());
      return route.fulfill({ json: { data: reward } });
    }
    return route.fulfill({ json: { data: { items: [] }, meta: {} } });
  });
  await page.route('**/api/v1/admin/payment-orders*', (route) => {
    const query = new URL(route.request().url()).searchParams;
    const sandbox = {
      id: 'order-1',
      code: 101,
      amount: 20000,
      fish: 100,
      provider: 'sandbox',
      status: 'PAID',
      createdAt: '2026-12-16T10:00:00Z',
      paidAt: '2026-12-16T10:01:00Z',
      expiresAt: '2026-12-16T10:20:00Z',
      providerLink: 'sandbox-reference',
      account: { email: 'cat@example.test', username: 'cat' },
    };
    const live = {
      ...sandbox,
      id: 'order-2',
      code: 102,
      provider: 'payos',
      amount: 50000,
    };
    const items =
      query.get('status') === 'PAID' &&
      query.get('search') === 'cat@example.test'
        ? [sandbox]
        : [sandbox, live];
    return route.fulfill({ json: { data: { items }, meta: {} } });
  });

  await page.goto('/admin/reward-codes');
  await expect(
    page.getByRole('heading', { name: 'Danh sách mã thưởng' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Mã thưởng', exact: true }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Tạo mã thưởng' }).click();
  const create = page.getByRole('dialog', { name: 'Tạo mã thưởng' });
  await create.getByLabel('Mã thưởng', { exact: true }).fill('GIFT-20');
  await create.getByLabel('Số Xu Cá mỗi lượt').fill('20');
  await create.getByLabel('Giới hạn lượt đổi').fill('5');
  await create.getByLabel('Hạn dùng (giờ thiết bị)').fill('2099-01-01T10:00');
  await create.getByRole('button', { name: 'Tạo mã thưởng' }).click();
  await expect(create).toBeHidden();
  await expect(page.getByText('Đã tạo mã thưởng.')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Tạo mã thưởng' }),
  ).toBeFocused();
  await expect(page.getByRole('rowheader', { name: 'GIFT-20' })).toBeVisible();
  await expect(
    page.getByRole('progressbar', { name: 'Lượt đã đổi GIFT-20' }),
  ).toHaveAttribute('max', '5');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.getByRole('button', { name: 'Sao chép mã GIFT-20' }).click();
  await expect(page.getByText('Đã sao chép mã.')).toBeVisible();
  expect(created).toEqual([
    expect.objectContaining({ code: 'GIFT-20', fish: 20, maxUses: 5 }),
  ]);

  await page.getByRole('link', { name: 'Giao dịch nạp Xu Cá' }).click();
  await expect(
    page.getByRole('heading', { name: 'Danh sách giao dịch' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Giao dịch nạp Xu Cá', exact: true }),
  ).toHaveCount(0);
  const metrics = page.getByRole('region', { name: 'Tổng hợp các mục đã tải' });
  await expect(metrics.getByText(/50\.000\s*₫/)).toBeVisible();
  await page
    .getByLabel('Mã đơn, tên đăng nhập hoặc email')
    .fill('cat@example.test');
  await page.getByLabel('Trạng thái').selectOption('PAID');
  await page.getByRole('button', { name: 'Lọc giao dịch' }).click();
  await expect(page.getByRole('rowheader', { name: /#101/ })).toBeVisible();
  await expect(page.getByRole('cell', { name: /Đã thanh toán/ })).toBeVisible();
  await expect(metrics.getByText(/^0\s*₫$/)).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  const details = page.getByRole('button', { name: 'Chi tiết #101' });
  await details.click();
  const dialog = page.getByRole('dialog', { name: 'Mã đơn #101' });
  await expect(dialog.getByText('sandbox-reference')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(details).toBeFocused();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByRole('button', { name: 'Xóa bộ lọc' }).click();
  await expect(page.getByRole('rowheader', { name: /#102/ })).toBeVisible();
});
