import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const origin = 'http://127.0.0.1:4193';
const mail = 'http://127.0.0.1:8125';
const practiceArea = (page: Page) =>
  page.getByRole('textbox', { name: 'Vùng luyện gõ' });

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function startTyping(page: Page, button: string) {
  const started = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/v1/practice/attempts' &&
      response.request().method() === 'POST' &&
      response.status() === 201,
  );
  await page.getByRole('button', { name: button, exact: true }).click();
  const { data } = await (await started).json();
  await expect(practiceArea(page)).toBeVisible();
  return data.content.text as string;
}

async function finishTyping(page: Page, text: string) {
  await practiceArea(page).focus();
  await page.keyboard.type(text, { delay: 12 });
}

test('Guest, Member and Admin complete the local QA-03 journey', async ({
  page,
  browser,
  request,
}) => {
  const adminPassword = process.env.KEYCAT_QA_ADMIN_PASSWORD;
  if (!adminPassword)
    throw new Error('Set a password for the isolated QA administrator');
  test.setTimeout(90_000);
  const marker = randomUUID().slice(0, 10);
  const memberEmail = `qa-${marker}@example.test`;
  const username = `qa_${marker}`;
  const password = randomUUID();
  const title = `QA template ${marker}`;
  const guest = await browser.newPage({ baseURL: origin });
  const admin = await browser.newPage({ baseURL: origin });
  try {
    await guest.goto('/lessons');
    await expect(guest).toHaveURL(/\/login$/);
    await guest.goto('/leaderboards');
    await guest
      .getByRole('combobox', { name: 'Bảng', exact: true })
      .selectOption('GAMES_TOTAL');
    await expect(guest.getByRole('status')).toContainText('sẽ sớm ra mắt');

    await page.goto('/register');
    await page.locator('#register-email').fill(memberEmail);
    await page.locator('#register-username').fill(username);
    await page.locator('#register-password').fill(password);
    await page.locator('form button[type=submit]').click();
    await expect(page.getByRole('status')).toContainText(
      'Tài khoản đã được tạo',
    );

    let messageId: string | undefined;
    await expect
      .poll(async () => {
        const response = await request.get(`${mail}/api/v1/messages`);
        if (!response.ok()) return false;
        const { messages } = await response.json();
        messageId = messages.find(
          (message: { ID: string; To: { Address: string }[] }) =>
            message.To.some(({ Address }) => Address === memberEmail),
        )?.ID;
        return !!messageId;
      })
      .toBe(true);
    const message = await (
      await request.get(`${mail}/api/v1/message/${messageId}`)
    ).json();
    const verification = new URL(message.Text.match(/http[^\s]+/)?.[0] ?? '');
    expect(verification.origin).toBe(origin);
    expect(verification.pathname).toBe('/verify-email');
    await page.goto(verification.toString());
    await expect(page.getByRole('status')).toContainText('Email đã xác minh');
    await login(page, memberEmail, password);
    await expect(
      page.getByText('Bạn chưa có kết quả luyện tập chính thức.'),
    ).toBeVisible();
    await page.goto('/admin');
    await expect(page.getByRole('alert')).toContainText('không có quyền');

    await page.goto('/lessons');
    await page.getByRole('link', { name: 'Xem bài học' }).last().click();
    const lessonText = await startTyping(page, 'Bắt đầu luyện');
    const area = practiceArea(page);
    await area.focus();
    await page.keyboard.press('Escape');
    await expect(area).not.toBeFocused();
    await area.focus();
    await page.keyboard.press('Tab');
    await expect(area).not.toBeFocused();
    await finishTyping(page, lessonText);
    await expect(page).toHaveURL(/\/results\//);
    await expect(page.getByText('Đã xác minh', { exact: true })).toBeVisible();

    await page.goto('/speed-test');
    await page.getByLabel('Theo số từ').check();
    await finishTyping(page, await startTyping(page, 'Bắt đầu Speed Test'));
    await expect(page).toHaveURL(/\/results\//);
    await expect(page.getByText('Đã xác minh', { exact: true })).toBeVisible();

    await page.goto('/typing-assessment');
    await finishTyping(page, await startTyping(page, 'Bắt đầu bài test'));
    await expect(
      page.getByRole('heading', { name: 'Kết quả gần nhất và tốt nhất' }),
    ).toBeVisible();
    if (process.env.ASSESSMENT_AI_MODE === 'mock') {
      await page.getByRole('button', { name: 'Phân tích kết quả' }).click();
      await expect(page.getByText(/^Bài gần nhất đạt /)).toBeVisible();
      await expect(
        page.getByRole('heading', { name: 'Bài luyện đề xuất' }),
      ).toBeVisible();
    }
    await guest.goto('/typing-assessment');
    await expect(guest).toHaveURL(/\/login$/);

    await page.goto('/templates/new');
    await page.getByLabel('Tên mẫu').fill(title);
    await page
      .getByRole('textbox', { name: 'Nội dung luyện gõ' })
      .fill('one two three four five');
    await page.getByRole('button', { name: 'Lưu mẫu' }).click();
    await expect(page).toHaveURL(/\/templates\/[a-f0-9-]+$/);
    await page.getByRole('button', { name: 'Gửi duyệt', exact: true }).click();
    await page.getByRole('button', { name: 'Xác nhận gửi duyệt' }).click();
    await expect(
      page.getByText('Đã gửi phiên bản để xét duyệt.'),
    ).toBeVisible();
    await guest.goto('/explore');
    await expect(guest.getByRole('link', { name: title })).toHaveCount(0);

    await login(admin, 'qa-admin@example.test', adminPassword);
    await admin.goto('/admin/template-reviews');
    await admin.getByRole('button', { name: title }).click();
    await admin.getByRole('button', { name: 'Phê duyệt', exact: true }).click();
    await expect(admin.getByText('Đã duyệt phiên bản.')).toBeVisible();
    await guest.goto('/explore');
    await guest.getByRole('link', { name: title }).click();
    await expect(guest.getByText('one two three four five')).toHaveCount(0);
    await expect(
      guest.getByRole('button', { name: 'Bắt đầu luyện' }),
    ).toHaveCount(0);

    await page.reload();
    const templateRequest = page.locator('.hide-request-panel');
    await templateRequest
      .getByRole('textbox', { name: 'Lý do' })
      .fill('Hide the published QA sample');
    await templateRequest.getByRole('button', { name: 'Gửi yêu cầu' }).click();
    await expect(templateRequest.getByRole('status')).toContainText(
      'Đang chờ quản trị duyệt',
    );
    await guest.reload();
    await expect(guest.getByRole('heading', { name: title })).toBeVisible();

    await admin.goto('/admin/hide-requests');
    await admin.getByRole('button', { name: new RegExp(title) }).click();
    await admin
      .getByRole('textbox', { name: 'Lý do quyết định' })
      .fill('The owner requested removal');
    await admin.getByRole('button', { name: 'Phê duyệt' }).click();
    await expect(admin.getByText('Đã lưu thành công.')).toBeVisible();
    await guest.goto('/explore');
    await expect(guest.getByRole('link', { name: title })).toHaveCount(0);

    await page.goto('/profile');
    await page.getByRole('radio', { name: 'Mèo ngắm trăng' }).check();
    await page.getByRole('button', { name: 'Lưu hồ sơ' }).click();
    await expect(page.getByText('Đã lưu hồ sơ.')).toBeVisible();
    const accountRequest = page.locator('.hide-request-panel');
    await accountRequest
      .getByRole('textbox', { name: 'Lý do' })
      .fill('Remove my QA account');
    await accountRequest.getByRole('button', { name: 'Gửi yêu cầu' }).click();
    await expect(accountRequest.getByRole('status')).toContainText(
      'Đang chờ quản trị duyệt',
    );
    await admin.reload();
    await admin.getByRole('button', { name: new RegExp(username) }).click();
    await admin
      .getByRole('textbox', { name: 'Lý do quyết định' })
      .fill('Verified account ownership');
    await admin.getByRole('button', { name: 'Phê duyệt' }).click();
    await expect(admin.getByText('Đã lưu thành công.')).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(/\/login$/);

    await admin.goto('/admin/users');
    await admin
      .getByRole('button', { name: new RegExp(`${username}.*DELETED`) })
      .click();
    await admin.getByText('Kết quả và nhật ký tài khoản ẩn').click();
    await expect(admin.getByText(/LESSON .* WPM/)).toBeVisible();
    await admin
      .getByRole('textbox', { name: 'Lý do', exact: true })
      .fill('Member requested restoration');
    await admin.getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(
      admin.getByRole('button', { name: new RegExp(`${username}.*ACTIVE`) }),
    ).toBeVisible();
    await login(page, memberEmail, password);
    await page.goto('/profile');
    await expect(
      page.getByRole('radio', { name: 'Mèo ngắm trăng' }),
    ).toBeChecked();
    await guest.reload();
    await expect(guest.getByRole('link', { name: title })).toHaveCount(0);
    if (process.env.ADMIN_AI_MODE === 'mock') {
      await admin.goto('/admin/assessment-ai');
      await admin.locator('select[name=fixture]').selectOption('timeout');
      await admin.getByRole('button', { name: 'Chạy thử' }).click();
      await expect(admin.getByText(/gợi ý dự phòng từ kết quả/)).toBeVisible();
      await expect(admin.getByText('admin · MOCK_TIMEOUT')).toBeVisible();
    }
  } finally {
    await guest.close();
    await admin.close();
  }
});
