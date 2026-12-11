import { expect, test, type Page } from '@playwright/test';

const member = {
  id: 'member',
  username: 'reader',
  email: 'reader@example.test',
  role: 'MEMBER',
  status: 'ACTIVE',
  emailVerified: true,
};
const settings = {
  uiLanguage: 'vi',
  theme: 'light',
  typingFont: 'monospace',
  fontSize: 24,
  showKeyboard: true,
  showHands: true,
  soundEnabled: false,
};
const template = {
  id: 'template',
  title: 'Typing sample',
  type: 'TEXT',
  status: 'APPROVED_PUBLISHED',
  visibility: 'PUBLIC',
  draftContentVersionId: 'version',
  publishedContentVersionId: 'version',
  content: { text: 'Learn to type with both hands.' },
};
const pending = {
  id: 'request',
  kind: 'TEMPLATE_HIDE',
  status: 'PENDING',
  requesterId: member.id,
  contentVersionId: 'version',
  templateId: template.id,
  reason: 'Please take this sample down',
  decisionReason: null,
  requester: { username: member.username, status: 'ACTIVE' },
  contentVersion: { versionNo: 1 },
  template: {
    title: template.title,
    practiceTarget: { publishedTemplateVersionId: 'version' },
  },
};

async function mock(page: Page, admin: boolean) {
  let request: Record<string, unknown> | null = admin ? pending : null;
  let accountRequest: Record<string, unknown> | null = null;
  let status = 'DELETED';
  await page.route('**/api/v1/**', async (route) => {
    const { pathname, searchParams } = new URL(route.request().url());
    const path = pathname.slice('/api/v1'.length);
    const method = route.request().method();
    const respond = (data: unknown) =>
      route.fulfill({ json: { data, meta: {} } });
    if (path === '/auth/refresh')
      return respond({
        accessToken: 'access',
        user: admin ? { ...member, id: 'admin', role: 'ADMIN' } : member,
      });
    if (path === '/me/settings') return respond(settings);
    if (path === '/me') return respond(member);
    if (path === '/templates/template') return respond(template);
    if (path === '/templates/template/hide-request') {
      if (method === 'POST') {
        expect(route.request().postDataJSON()).toEqual({
          reason: pending.reason,
          contentVersionId: 'version',
        });
        request = pending;
      }
      return respond(request);
    }
    if (path === '/me/hide-requests/request/withdraw') {
      request = { ...pending, status: 'WITHDRAWN' };
      return respond(request);
    }
    if (path === '/me/hide-request') {
      if (method === 'POST') {
        expect(route.request().postDataJSON()).toEqual({
          reason: 'Remove my account',
        });
        accountRequest = {
          ...pending,
          id: 'account-request',
          kind: 'ACCOUNT_HIDE',
          templateId: null,
          contentVersionId: null,
        };
      }
      return respond(accountRequest);
    }
    if (path === '/admin/hide-requests') {
      return respond({
        items: request?.status === searchParams.get('status') ? [request] : [],
      });
    }
    if (path === '/admin/hide-requests/request') {
      expect(route.request().postDataJSON()).toEqual({
        decision: 'APPROVED',
        reason: 'Confirmed with owner',
      });
      request = {
        ...pending,
        status: 'APPROVED',
        decisionReason: 'Confirmed with owner',
      };
      return respond(request);
    }
    if (path === '/admin/users')
      return respond({ items: [{ ...member, status }] });
    if (path === '/admin/users/member/hidden-activity')
      return respond({
        items: [
          {
            id: 'attempt',
            mode: 'LESSON',
            result: { effectiveWpm: '31', firstTryAccuracy: '98', score: 90 },
          },
        ],
        assessment: null,
        audit: [
          {
            id: 'audit',
            action: 'USER_SOFT_DELETE',
            afterJson: { reason: 'Request approved' },
          },
        ],
      });
    if (path === '/admin/users/member/visibility') {
      expect(route.request().postDataJSON()).toEqual({
        action: 'RESTORE',
        reason: 'Restore requested',
      });
      status = 'ACTIVE';
      return respond({ status });
    }
    return respond({ items: [] });
  });
}

test('Member requests or withdraws publication hiding and can request account removal', async ({
  page,
}) => {
  await mock(page, false);
  await page.goto('/templates/template');
  const templatePanel = page.locator('section.hide-request-panel');
  await expect(templatePanel.getByRole('heading')).toHaveText(
    'Yêu cầu ẩn mẫu công khai',
  );
  await templatePanel
    .getByRole('textbox', { name: 'Lý do' })
    .fill(pending.reason);
  await templatePanel.getByRole('button', { name: 'Gửi yêu cầu' }).click();
  await expect(templatePanel.getByRole('status')).toContainText(
    'Đang chờ quản trị duyệt',
  );
  await templatePanel.getByRole('button', { name: 'Rút yêu cầu' }).click();
  await expect(templatePanel.getByRole('status')).toContainText(
    'Đã rút yêu cầu',
  );
  await page.goto('/profile');
  const accountPanel = page.locator('section.hide-request-panel');
  await expect(accountPanel.getByRole('heading')).toHaveText(
    'Yêu cầu gỡ tài khoản',
  );
  await accountPanel
    .getByRole('textbox', { name: 'Lý do' })
    .fill('Remove my account');
  await accountPanel.getByRole('button', { name: 'Gửi yêu cầu' }).click();
  await expect(accountPanel.getByRole('status')).toContainText(
    'Đang chờ quản trị duyệt',
  );
});

test('Admin approves a hide request, reviews hidden activity, and restores an account', async ({
  page,
}) => {
  await mock(page, true);
  await page.goto('/admin/hide-requests');
  await page.getByRole('button', { name: /Typing sample/ }).click();
  await page
    .getByRole('textbox', { name: 'Lý do quyết định' })
    .fill('Confirmed with owner');
  await page.getByRole('button', { name: 'Phê duyệt' }).click();
  await expect(page.getByText('Đã lưu thành công.')).toBeVisible();
  await page
    .locator('select')
    .filter({ has: page.locator('option[value=APPROVED]') })
    .selectOption('APPROVED');
  await page.getByRole('button', { name: /Typing sample/ }).click();
  await expect(page.getByText('Confirmed with owner')).toBeVisible();
  await page.getByRole('link', { name: 'Tài khoản', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/users$/);
  await page.getByRole('button', { name: /reader.*DELETED/ }).click();
  await page.getByText('Kết quả và nhật ký tài khoản ẩn').click();
  await expect(page.getByText(/31 WPM/)).toBeVisible();
  await page.getByRole('textbox', { name: 'Lý do' }).fill('Restore requested');
  await page.getByRole('button', { name: 'Xác nhận' }).click();
  await expect(
    page.getByRole('button', { name: /reader.*ACTIVE/ }),
  ).toBeVisible();
});
