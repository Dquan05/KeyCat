import { expect, test, type Page } from '@playwright/test';

const settings = {
  uiLanguage: 'vi',
  theme: 'light',
  typingFont: 'monospace',
  fontSize: 24,
  showKeyboard: true,
  showHands: true,
  soundEnabled: false,
};
const account = {
  id: 'admin-1',
  email: 'admin@example.test',
  username: 'admin',
  role: 'ADMIN',
  status: 'ACTIVE',
  emailVerified: true,
};

async function mockApi(
  page: Page,
  role: 'ADMIN' | 'MEMBER',
  failFirstCreate = false,
) {
  let courses: object[] = [];
  const currentSettings = { ...settings };
  await page.route('**/api/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const respond = (data: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify({ data, meta: { requestId: 'test' } }),
      });
    if (path === '/auth/refresh')
      return respond({ accessToken: 'access', user: { ...account, role } });
    if (path === '/me/settings') {
      if (route.request().method() === 'PATCH')
        Object.assign(currentSettings, route.request().postDataJSON());
      return respond(currentSettings);
    }
    if (path === '/admin/courses' && route.request().method() === 'GET')
      return respond({ items: courses });
    if (path === '/admin/courses' && route.request().method() === 'POST') {
      if (failFirstCreate) {
        failFirstCreate = false;
        return route.fulfill({
          status: 422,
          contentType: 'application/json',
          body: JSON.stringify({
            error: { code: 'VALIDATION_ERROR', message: 'Invalid course' },
          }),
        });
      }
      const body = route.request().postDataJSON() as Record<string, unknown>;
      const course = { ...body, id: 'course-1', status: 'DRAFT' };
      courses = [course];
      return respond(course, 201);
    }
    if (path === '/admin/assessment-ai') {
      return respond({
        member: { enabled: true, used: 0, account: 2, project: 20 },
        admin: { enabled: true, used: 0, project: 10 },
        traces: [],
      });
    }
    if (path.startsWith('/admin/')) return respond({ items: [] });
    return respond({});
  });
}

test('curriculum keeps the course toolbar, chapter toggles and lesson editor working', async ({
  page,
}) => {
  await mockApi(page, 'ADMIN');
  const courseId = 'course-1';
  const sectionId = 'section-1';
  const items = {
    courses: [
      {
        id: courseId,
        slug: 'typing',
        title: 'Gõ cơ bản',
        locale: 'vi',
        status: 'PUBLISHED',
        description: null,
      },
    ],
    sections: [{ id: sectionId, courseId, title: 'Hàng cơ sở', orderIndex: 1 }],
    lessons: [
      {
        id: 'lesson-1',
        courseId,
        sectionId,
        title: 'Phím F và J',
        slug: 'f-j',
        courseOrdinal: 1,
        lessonType: 'KEY_DRILL',
        status: 'DRAFT',
      },
    ],
  };
  for (const [resource, rows] of Object.entries(items)) {
    await page.route(`**/api/v1/admin/${resource}`, (route) =>
      route.fulfill({ json: { data: { items: rows } } }),
    );
  }

  await page.goto('/admin/curriculum');
  await expect(
    page.getByRole('heading', { name: 'Giáo trình', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Tạo khóa học' }),
  ).toBeVisible();
  const chapter = page.getByRole('button', { name: /Hàng cơ sở/ });
  const lessons = page.getByRole('table', { name: 'Hàng cơ sở' });
  await expect(lessons).toBeVisible();
  await chapter.click();
  await expect(chapter).toHaveAttribute('aria-expanded', 'false');
  await expect(lessons).toHaveCount(0);
  await chapter.click();
  await lessons.getByRole('button', { name: 'Chỉnh sửa: Phím F và J' }).click();
  const editor = page.getByRole('dialog', { name: 'Phím F và J' });
  await expect(
    editor.getByRole('button', { name: 'Lưu & Xuất bản ngay' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  await expect(lessons).toBeVisible();
});

test('admin login rejects invalid credentials and returns to the requested admin page', async ({
  page,
}) => {
  await mockApi(page, 'ADMIN');
  await page.route('**/api/v1/auth/refresh', (route) =>
    route.fulfill({ status: 401, json: { error: { code: 'AUTH_INVALID' } } }),
  );
  await page.route('**/api/v1/auth/admin/login', (route) => {
    const { identifier } = route.request().postDataJSON();
    return identifier === account.username
      ? route.fulfill({ json: { data: { accessToken: 'access', user: account } } })
      : route.fulfill({ status: 401, json: { error: { code: 'AUTH_INVALID' } } });
  });
  await page.goto('/admin/courses?status=draft#list');
  await expect(page).toHaveURL(/\/admin\/login$/);
  await expect(
    page.getByRole('heading', { name: 'Đăng nhập quản trị' }),
  ).toBeVisible();
  await expect(page.locator('a[href="/register"]')).toHaveCount(0);
  await expect(page.locator('a[href="/api/v1/auth/google"]')).toHaveCount(0);
  const submit = page.getByRole('button', { name: 'Vào khu quản trị' });
  await page.locator('#login-email').fill('member');
  await page.locator('#login-password').fill('test-password');
  await submit.click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.locator('#login-email').fill(account.username);
  await submit.click();
  await expect(page).toHaveURL(/\/admin\/courses\?status=draft#list$/);
  await expect(page.locator('[data-shell="admin"]')).toBeVisible();
});

test('a signed-in admin opening the admin login goes to the console', async ({
  page,
}) => {
  await mockApi(page, 'ADMIN');
  await page.goto('/admin/login');
  await expect(page).toHaveURL(/\/admin$/);
});

test('admin can open console and create a course from API', async ({
  page,
}) => {
  await mockApi(page, 'ADMIN', true);
  await page.goto('/admin');
  await expect(page.locator('[data-shell="admin"]')).toBeVisible();
  await expect(page.locator('[data-shell="member"]')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Quản trị' })).toBeVisible();
  await page
    .getByRole('main')
    .getByRole('link', { name: 'Khóa học', exact: true })
    .click();
  await expect(page).toHaveURL(/\/admin\/courses$/);
  await expect(page.getByText('Chưa có dữ liệu.')).toBeVisible();
  await page.getByText('Tạo mới').click();
  await page.getByLabel('Slug').fill('sample-course');
  await page.getByLabel('Tên khóa học').fill('Sample course');
  await page.locator('form').getByLabel('Ngôn ngữ').selectOption('en');
  await page.getByRole('button', { name: 'Tạo', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByLabel('Slug')).toHaveValue('sample-course');
  await page.getByRole('button', { name: 'Tạo', exact: true }).click();
  await expect(page.getByText('Sample course')).toBeVisible();
  await expect(page.getByText('Đã lưu thành công.')).toBeVisible();
  await page.getByLabel('Ngôn ngữ giao diện').selectOption('en');
  await expect(page.getByRole('heading', { name: 'Courses' })).toBeVisible();
  await expect(page.getByLabel('Course title')).toBeVisible();
  await page.getByRole('link', { name: 'Template reviews' }).click();
  await expect(
    page.getByRole('heading', { name: 'Template reviews' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'AI analysis' }).click();
  await expect(page).toHaveURL(/\/admin\/assessment-ai$/);
  await expect(
    page.getByRole('heading', { name: 'AI analysis', exact: true }),
  ).toBeVisible();
});

test('member cannot open admin console or a direct resource URL', async ({
  page,
}) => {
  await mockApi(page, 'MEMBER');
  await page.goto('/admin');
  await expect(page.getByRole('alert')).toContainText('không có quyền');
  await expect(page.getByRole('heading', { name: 'Quản trị' })).toHaveCount(0);
  await page.goto('/admin/audit-logs');
  await expect(page.getByRole('alert')).toContainText('không có quyền');
  await expect(page.locator('[data-shell="admin"]')).toHaveCount(0);
});

test('admin picks lesson parents, submits a specific version, and opens audit on mobile', async ({
  page,
}) => {
  await mockApi(page, 'ADMIN');
  await page.setViewportSize({ width: 390, height: 844 });
  const lesson = {
    id: 'lesson-1',
    title: 'Typing drill',
    status: 'DRAFT',
    courseId: 'course-1',
    sectionId: 'section-1',
    practiceTarget: {
      contentVersions: [
        { id: 'version-2', versionNo: 2, publishedAt: null },
        { id: 'version-1', versionNo: 1, publishedAt: '2026-11-30T02:00:00Z' },
      ],
    },
  };
  const events: {
    id: string;
    action: string;
    actorId: string;
    targetType: string;
    targetId: string;
    createdAt: string;
  }[] = [];
  let created: Record<string, unknown> | undefined;
  let published: unknown;
  await page.route('**/api/v1/admin/**', (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.slice('/api/v1/admin/'.length);
    const reply = (data: unknown) =>
      route.fulfill({ json: { data, meta: { requestId: 'test' } } });
    if (path === 'courses')
      return reply({
        items: [
          { id: 'course-1', title: 'Beginner' },
          { id: 'course-2', title: 'Advanced' },
        ],
      });
    if (path === 'sections')
      return reply({
        items: [
          { id: 'section-1', title: 'Home row', courseId: 'course-1' },
          { id: 'section-2', title: 'Symbols', courseId: 'course-2' },
        ],
      });
    if (path === 'lessons' && route.request().method() === 'POST') {
      created = {
        ...route.request().postDataJSON(),
        id: 'lesson-2',
        status: 'DRAFT',
      };
      return reply(created);
    }
    if (path === 'lessons')
      return reply({ items: created ? [lesson, created] : [lesson] });
    if (path === 'lessons/lesson-1/publish') {
      published = route.request().postDataJSON();
      lesson.status = 'PUBLISHED';
      lesson.practiceTarget.contentVersions[0].publishedAt =
        '2026-12-01T09:00:00Z';
      events.push({
        id: 'audit-1',
        action: 'LESSON_PUBLISH',
        actorId: account.id,
        targetType: 'LESSON',
        targetId: lesson.id,
        createdAt: '2026-12-01T09:00:00Z',
      });
      return reply(lesson);
    }
    if (path === 'audit-logs') {
      const action = url.searchParams.get('action');
      return reply({
        items: events.filter((entry) => !action || entry.action === action),
      });
    }
    return route.fallback();
  });

  await page.goto('/admin/lessons');
  await expect(
    page.getByRole('heading', { name: 'Bài học', exact: true }),
  ).toBeVisible();
  await page.getByText('Tạo mới').click();
  const course = page.getByRole('combobox', { name: 'Khóa học', exact: true });
  const section = page.getByRole('combobox', { name: 'Chương', exact: true });
  await expect(section).toBeDisabled();
  await course.selectOption('course-2');
  await section.selectOption('section-2');
  await course.selectOption('course-1');
  await expect(section).toHaveValue('');
  await expect(section.getByRole('option', { name: 'Symbols' })).toHaveCount(0);
  await section.selectOption('section-1');
  await page.getByLabel('Thứ tự toàn khóa').fill('2');
  await page.getByLabel('Slug').fill('more-practice');
  await page.getByLabel('Tên bài').fill('More practice');
  await page.getByLabel('Loại bài').selectOption('KEY_DRILL');
  await page.getByRole('button', { name: 'Tạo', exact: true }).click();
  await expect(
    page.getByRole('button', { name: /More practice/ }),
  ).toBeVisible();
  expect(created).toMatchObject({
    courseId: 'course-1',
    sectionId: 'section-1',
  });

  await page.getByRole('button', { name: /Typing drill/ }).click();
  const publish = page.getByRole('form', { name: 'Xuất bản bản nháp' });
  await expect(publish.getByRole('option', { name: /version-1/ })).toHaveCount(
    0,
  );
  await publish.getByLabel('Phiên bản').selectOption('version-2');
  await publish.getByRole('button', { name: 'Xuất bản', exact: true }).click();
  await expect(
    page.getByRole('button', { name: /Typing drill.*PUBLISHED/ }),
  ).toBeVisible();
  expect(published).toEqual({ contentVersionId: 'version-2' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );

  await page.getByRole('button', { name: 'Quản trị', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('link', { name: 'Nhật ký kiểm toán' })
    .click();
  await expect(page).toHaveURL(/\/admin\/audit-logs$/);
  await page.getByLabel('Thao tác').fill('LESSON_PUBLISH');
  const filtered = page.waitForRequest(
    (request) =>
      new URL(request.url()).searchParams.get('action') === 'LESSON_PUBLISH',
  );
  await page.getByRole('button', { name: 'Tìm kiếm' }).click();
  await filtered;
  await page.getByRole('button', { name: /LESSON_PUBLISH/ }).click();
  await expect(page.getByText('LESSON · lesson-1')).toBeVisible();
});

test('account status requires a reason for both suspend and restore', async ({
  page,
}) => {
  await mockApi(page, 'ADMIN');
  const member = { id: 'member-1', username: 'reader', status: 'ACTIVE' };
  const changes: unknown[] = [];
  await page.route(
    /\/api\/v1\/admin\/users(?:\/[^/]+\/status)?(?:\?.*)?$/,
    (route) => {
      if (route.request().method() === 'PATCH') {
        const body = route.request().postDataJSON();
        changes.push(body);
        member.status = body.status;
      }
      return route.fulfill({
        json: { data: { items: [member] }, meta: { requestId: 'test' } },
      });
    },
  );
  await page.goto('/admin/users');
  await page.getByRole('button', { name: /reader.*ACTIVE/ }).click();
  const editor = page.getByRole('form', {
    name: 'Trạng thái tài khoản',
    exact: true,
  });
  await editor.getByLabel('Thao tác').selectOption('SUSPENDED');
  await editor.getByLabel('Lý do').fill('Policy violation');
  await editor.getByRole('button', { name: 'Xác nhận' }).click();
  await expect(
    page.getByRole('button', { name: /reader.*SUSPENDED/ }),
  ).toBeVisible();
  await expect(editor.getByLabel('Lý do')).toHaveValue('');
  await editor.getByLabel('Thao tác').selectOption('ACTIVE');
  await editor.getByLabel('Lý do').fill('Review completed');
  await editor.getByRole('button', { name: 'Xác nhận' }).click();
  await expect(
    page.getByRole('button', { name: /reader.*ACTIVE/ }),
  ).toBeVisible();
  expect(changes).toEqual([
    { status: 'SUSPENDED', reason: 'Policy violation' },
    { status: 'ACTIVE', reason: 'Review completed' },
  ]);
});
