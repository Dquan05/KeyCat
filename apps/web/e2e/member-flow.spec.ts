import { test, expect, type Page } from '@playwright/test';

const user = {
  id: 'user-1',
  email: 'member@example.test',
  username: 'member',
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
const targetId = '11111111-1111-4111-8111-111111111111';
const lessonId = '22222222-2222-4222-8222-222222222222';
let attemptNo = 0;
async function mockApi(
  page: Page,
  {
    empty = false,
    failStats = false,
    dropFinish = false,
    intro = false,
    text = 'as',
    withHistory = false,
    withCatHouse = false,
    onFinish,
    onStart,
  }: {
    empty?: boolean;
    failStats?: boolean;
    dropFinish?: boolean;
    intro?: boolean;
    text?: string;
    withHistory?: boolean;
    withCatHouse?: boolean;
    onFinish?: (body: string | null, key: string | undefined) => void;
    onStart?: (body: { targetId: string; requestedMode: string }) => void;
  } = {},
) {
  let completed = false;
  const started = new Map<string, { targetId: string; mode: string }>();
  let finishCalls = 0;
  let signedOut = false;
  const currentSettings = { ...settings };
  let currentUser = { ...user, avatarUrl: '' };
  let balance = 30;
  let cloudOwned = false;
  const house = () => ({
    balance,
    avatarUrl: currentUser.avatarUrl,
    avatars: [
      { key: 'default', url: '', price: 0, owned: true },
      {
        key: 'cloud',
        url: '/brand/tappo-cloud.webp',
        price: 30,
        owned: cloudOwned,
      },
      { key: 'star', url: '/brand/tappo-star.webp', price: 60, owned: false },
    ],
  });
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/v1', '');
    const method = route.request().method();
    const respond = (data: unknown, status = 200, meta: object = {}) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify({ data, meta: { requestId: 'test', ...meta } }),
      });
    if (path === '/auth/refresh')
      return signedOut
        ? respond(null, 401)
        : respond({ accessToken: 'access', user: currentUser });
    if (path === '/auth/logout') {
      signedOut = true;
      return respond({ loggedOut: true });
    }
    if (path === '/me/settings' && method === 'GET')
      return respond(currentSettings);
    if (path === '/me/settings' && method === 'PATCH')
      return respond(
        Object.assign(currentSettings, route.request().postDataJSON()),
      );
    if (path === '/me' && method === 'PATCH') {
      currentUser = { ...currentUser, ...route.request().postDataJSON() };
      return respond(currentUser);
    }
    if (path === '/me') return respond(currentUser);
    if (withCatHouse && path === '/me/cat-house') return respond(house());
    if (
      withCatHouse &&
      path === '/me/cat-house/avatars/cloud/redeem' &&
      method === 'POST'
    ) {
      if (!cloudOwned) {
        balance -= 30;
        cloudOwned = true;
      }
      return respond(house());
    }
    if (path === '/me/stats') {
      if (failStats) return route.abort('failed');
      return respond({
        empty,
        attemptsCompleted: empty ? 0 : 1,
        lessonsPracticed: empty ? 0 : 1,
        lessonsPassed: empty ? 0 : 1,
        totalActiveMs: empty ? 0 : 3000,
        averageWpm: empty ? null : 30,
        averageFirstTryAccuracy: empty ? null : 100,
        chart: empty
          ? []
          : [
              {
                day: '2026-11-17',
                averageWpm: 30,
                averageFirstTryAccuracy: 100,
                attempts: 1,
              },
            ],
        weakKeys: [],
      });
    }
    if (path === '/me/history')
      return respond(
        {
          items:
            withHistory && url.searchParams.get('status') !== 'ABANDONED'
              ? [
                  {
                    attemptId: 'completed-lesson',
                    title: 'Home row practice',
                    status: 'COMPLETED',
                    mode: 'LESSON',
                    createdAt: '2026-11-17T08:00:00Z',
                    result: { effectiveWpm: 30, firstTryAccuracy: 100 },
                  },
                ]
              : [],
        },
        200,
        { nextCursor: null },
      );
    if (path === '/lessons')
      return respond({
        items: [
          {
            id: lessonId,
            title: 'Home keys',
            lessonType: 'KEY_DRILL',
            courseOrdinal: 1,
            goalWpm: 20,
            minAccuracy: 90,
            practiceTargetId: targetId,
            best: null,
          },
        ],
      });
    if (path === `/lessons/${lessonId}`)
      return respond({
        id: lessonId,
        title: 'Home keys',
        lessonType: 'KEY_DRILL',
        courseOrdinal: 1,
        goalWpm: 20,
        minAccuracy: 90,
        practiceTargetId: targetId,
        available: true,
        best: null,
      });
    if (path === '/speed-test/configs')
      return respond({
        items: [
          {
            id: 'time',
            practiceTargetId: targetId,
            mode: 'TIME',
            timeLimitSec: 60,
            wordTarget: null,
            punctuationEnabled: false,
            numbersEnabled: false,
          },
          {
            id: 'words',
            practiceTargetId: targetId,
            mode: 'WORDS',
            timeLimitSec: null,
            wordTarget: 25,
            punctuationEnabled: false,
            numbersEnabled: false,
          },
          {
            id: 'punctuation',
            practiceTargetId: '33333333-3333-4333-8333-333333333333',
            mode: 'TIME',
            timeLimitSec: 60,
            wordTarget: null,
            punctuationEnabled: true,
            numbersEnabled: false,
          },
        ],
      });
    if (path === '/practice/attempts' && method === 'POST') {
      const body = route.request().postDataJSON();
      onStart?.(body);
      attemptNo++;
      const attemptId = `attempt-${attemptNo}`;
      const config = { targetId: body.targetId, mode: body.requestedMode };
      started.set(attemptId, config);
      return respond(
        {
          attemptId,
          ...config,
          status: 'READY',
          content: {
            kind: intro ? 'INTRO' : 'TEXT',
            text: intro
              ? 'Use your home row keys.'
              : body.requestedMode === 'SPEED_TIME'
                ? 'a'.repeat(100)
                : text,
          },
          configSnapshot: {
            keyboardLayout: 'US_QWERTY',
            preset: body.requestedMode === 'SPEED_TIME' ? 60 : 25,
          },
          expiresAt: new Date(Date.now() + 1800000).toISOString(),
        },
        201,
      );
    }
    if (path.match(/^\/practice\/attempts\/[^/]+\/abandon$/))
      return respond({
        attemptId: path.split('/')[3],
        status: 'ABANDONED',
        result: null,
      });
    if (path.match(/^\/practice\/attempts\/[^/]+\/finish$/)) {
      finishCalls++;
      onFinish?.(
        route.request().postData(),
        route.request().headers()['idempotency-key'],
      );
      completed = true;
      if (dropFinish && finishCalls === 1) return route.abort('failed');
      return respond({
        attemptId: path.split('/')[3],
        status: 'COMPLETED',
        result: {
          verified: true,
          eligibleForRanking: !intro,
          effectiveWpm: intro ? null : 30,
          firstTryAccuracy: intro ? null : 100,
          score: intro ? 0 : 100,
          stars: intro ? 1 : 5,
          passed: true,
          durationMs: 3000,
        },
      });
    }
    if (path.match(/^\/practice\/attempts\/[^/]+$/))
      return respond({
        attemptId: path.split('/')[3],
        targetId,
        mode: 'LESSON',
        ...started.get(path.split('/')[3]),
        status: completed ? 'COMPLETED' : 'READY',
        result: completed
          ? {
              verified: true,
              eligibleForRanking: true,
              effectiveWpm: 30,
              firstTryAccuracy: 100,
              score: 100,
              stars: 5,
              passed: true,
              durationMs: 3000,
              ...(withCatHouse
                ? { scoredCorrectCount: 2, fishEarned: 10 }
                : {}),
            }
          : null,
        expiresAt: new Date(Date.now() + 1800000).toISOString(),
      });
    return respond(null, 404);
  });
  return {
    recoverStats: () => {
      failStats = false;
    },
  };
}

test('Lesson can start, type and show official result', async ({ page }) => {
  await mockApi(page);
  await page.goto('/lessons');
  await page.getByRole('link', { name: 'Xem bài học' }).click();
  await page.getByRole('button', { name: 'Bắt đầu luyện' }).click();
  const typing = page.getByRole('textbox', { name: 'Vùng luyện gõ' });
  await expect(typing).toBeVisible();
  await typing.focus();
  await page.keyboard.type('as');
  await expect(page.getByText('WPM chính thức')).toBeVisible();
  await expect(page.getByText('Đã xác minh')).toBeVisible();
});

test('Fish unlocks an avatar that persists and appears in practice and the official result', async ({
  page,
}) => {
  await mockApi(page, { withCatHouse: true });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/cat-house');
  const cloud = page
    .getByRole('article')
    .filter({ has: page.getByRole('heading', { name: 'Mèo Mây' }) });
  const star = page
    .getByRole('article')
    .filter({ has: page.getByRole('heading', { name: 'Mèo Sao' }) });
  await expect(star.getByRole('button', { name: 'Chưa đủ Cá' })).toBeDisabled();
  await cloud.getByRole('button', { name: 'Đổi Cá' }).click();
  await expect(page.locator('.cat-house__balance')).toContainText('0 Cá');
  await cloud.getByRole('button', { name: 'Trang bị' }).click();
  await expect(cloud).toHaveAttribute('data-equipped', 'true');
  await page.reload();
  await expect(cloud).toHaveAttribute('data-equipped', 'true');
  await expect(
    page.getByRole('button', { name: 'Menu tài khoản' }).locator('img'),
  ).toHaveAttribute('src', '/brand/tappo-cloud.webp');

  await page.goto(`/lessons/${lessonId}`);
  await page.getByRole('button', { name: 'Bắt đầu luyện' }).click();
  const companion = page.getByRole('complementary', { name: 'Mèo Tappo' });
  await expect(companion).toBeVisible();
  const toggle = page.getByRole('button', { name: 'Hiện mèo Tappo' });
  await toggle.click();
  await expect(companion).toHaveCount(0);
  await toggle.click();
  const typing = page.getByRole('textbox', { name: 'Vùng luyện gõ' });
  await typing.focus();
  await page.keyboard.press('a');
  await expect(companion.locator('strong')).toHaveText('1');
  await page.keyboard.press('s');
  const summary = page.locator('.tappo-result');
  await expect(summary.locator('img')).toHaveAttribute(
    'src',
    '/brand/tappo-cloud.webp',
  );
  await expect(
    summary.locator('dd').first().locator('span[aria-hidden="true"]'),
  ).toHaveText('2');
  await expect(summary.getByRole('link', { name: /\+10 Cá/ })).toHaveAttribute(
    'href',
    '/cat-house',
  );
  await page.setViewportSize({ width: 390, height: 840 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});

test('practice keyboard guides Shift, punctuation, Space and Tab without changing the result proof', async ({
  page,
}) => {
  let proof: { kind: string; char?: string }[] = [];
  await mockApi(page, {
    text: 'A! \ts',
    onFinish: (body) => {
      proof = JSON.parse(body ?? '{}').events;
    },
  });
  await page.goto(`/lessons/${lessonId}`);
  await page.getByRole('button', { name: 'Bắt đầu luyện' }).click();
  const typing = page.getByRole('textbox', { name: 'Vùng luyện gõ' });
  const keyboard = page.getByRole('region', { name: 'Gợi ý bàn phím' });
  const key = (code: string) => keyboard.locator(`[data-code="${code}"]`);
  const guide = keyboard.locator('.finger-guide');
  await expect(page.locator('[data-practicing="true"]')).toBeVisible();
  await expect(page.locator('.workspace-sidebar')).toHaveCount(0);
  await expect(keyboard.locator('.practice-keyboard__row')).toHaveCount(5);
  expect((await keyboard.boundingBox())?.width).toBeGreaterThan(700);
  await expect(key('KeyA')).toHaveAttribute('data-target', 'key');
  await expect(key('ShiftRight')).toHaveAttribute('data-target', 'shift');
  await expect(
    keyboard.getByText('ngón út phải (Shift) + ngón út trái'),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Hiện gợi ý ngón tay' }).click();
  await expect(guide).toHaveCount(0);
  await page.getByRole('button', { name: 'Hiện bàn phím' }).click();
  await expect(keyboard).toHaveCount(0);
  await page.getByRole('button', { name: 'Hiện bàn phím' }).click();
  await page.getByRole('button', { name: 'Hiện gợi ý ngón tay' }).click();
  await expect(guide).toBeVisible();

  await typing.focus();
  await typing.dispatchEvent('keydown', {
    key: 'CapsLock',
    code: 'CapsLock',
    modifierCapsLock: true,
  });
  await expect(key('CapsLock')).toHaveAttribute('data-caps', 'on');
  await expect(key('ShiftRight')).not.toHaveAttribute('data-target', 'shift');
  await page.keyboard.press('x');
  await expect(key('KeyX')).toHaveAttribute('data-feedback', 'wrong');
  await expect(typing.locator('.wrong-char')).toHaveText('A');
  await page.keyboard.press('Backspace');
  await expect(key('KeyA')).toHaveAttribute('data-target', 'key');

  await page.keyboard.press('Shift+KeyA');
  await expect(key('Digit1')).toHaveAttribute('data-target', 'key');
  await expect(key('ShiftRight')).toHaveAttribute('data-target', 'shift');
  await page.keyboard.press('Shift+Digit1');
  await expect(key('Space')).toHaveAttribute('data-target', 'key');
  await page.keyboard.press('Space');
  await expect(key('Tab')).toHaveAttribute('data-target', 'key');
  await page.keyboard.press('Tab');
  await expect(typing).toBeFocused();
  await expect(
    page.getByRole('progressbar', { name: 'Tiến độ nhập văn bản' }),
  ).toHaveAttribute('value', '4');

  await page.keyboard.press('Escape');
  await expect(typing).not.toBeFocused();
  await page.setViewportSize({ width: 390, height: 840 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await typing.focus();
  await page.keyboard.press('s');
  await expect(page.getByText('WPM chính thức')).toBeVisible();
  expect(proof.map((event) => event.char ?? event.kind)).toEqual([
    'x',
    'BACKSPACE',
    'A',
    '!',
    ' ',
    '\t',
    's',
  ]);
});

test('Expired, abandoned and signed-out attempts discard local typing proof', async ({
  page,
}) => {
  await mockApi(page);
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'keycat-attempt:expired',
      JSON.stringify({
        attempt: { expiresAt: '2000-01-01T00:00:00.000Z' },
        events: ['old'],
      }),
    );
    sessionStorage.setItem('unrelated', 'keep');
  });
  const startLesson = async () => {
    await page.getByRole('link', { name: 'Xem bài học' }).click();
    await page.getByRole('button', { name: 'Bắt đầu luyện' }).click();
    const area = page.getByRole('textbox', { name: 'Vùng luyện gõ' });
    await area.focus();
    await page.keyboard.press('a');
    const key = `keycat-attempt:${new URL(page.url()).pathname.split('/').at(-1)}`;
    const before = await page.evaluate(
      (key) => JSON.parse(sessionStorage.getItem(key)!),
      key,
    );
    expect(before.events).toHaveLength(1);
    return key;
  };
  await page.goto('/lessons');
  const abandonedKey = await startLesson();
  expect(
    await page.evaluate(() => sessionStorage.getItem('keycat-attempt:expired')),
  ).toBeNull();
  await page.getByRole('button', { name: 'Thoát phiên' }).click();
  await expect(page).toHaveURL(/\/lessons\//);
  const retired = await page.evaluate(
    (key) => JSON.parse(sessionStorage.getItem(key)!),
    abandonedKey,
  );
  expect(retired.events).toEqual([]);
  expect(retired.pending).toBeUndefined();

  await page
    .getByRole('link', { name: 'Bài học', exact: true })
    .first()
    .click();
  const activeKey = await startLesson();
  await page.getByRole('button', { name: 'Menu tài khoản' }).click();
  await page.getByRole('button', { name: 'Đăng xuất' }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(
    await page.evaluate((key) => sessionStorage.getItem(key), activeKey),
  ).toBeNull();
  expect(await page.evaluate(() => sessionStorage.getItem('unrelated'))).toBe(
    'keep',
  );
});

test('Dashboard empty and network retry state', async ({ page }) => {
  await mockApi(page, { empty: true });
  await page.goto('/dashboard');
  await expect(
    page.getByText('Bạn chưa có kết quả luyện tập chính thức.'),
  ).toBeVisible();
});

test('Dashboard shows a catalog suggestion, history rows and both daily metrics', async ({
  page,
}) => {
  await mockApi(page, { withHistory: true });
  await page.setViewportSize({ width: 390, height: 840 });
  await page.goto('/dashboard');
  await expect(
    page.getByRole('link', { name: 'Tiếp tục học' }),
  ).toHaveAttribute('href', '/lessons/' + lessonId);
  await expect(
    page.getByRole('link', { name: 'Home row practice' }),
  ).toHaveAttribute('href', '/results/completed-lesson');
  const chart = page.getByRole('region', { name: 'Tiến độ theo ngày' });
  await expect(
    chart.getByRole('list', { name: 'WPM trung bình' }),
  ).toContainText('30');
  await chart.getByRole('button', { name: 'Độ chính xác lần đầu' }).click();
  await expect(
    chart.getByRole('list', { name: 'Chính xác trung bình' }),
  ).toContainText('100%');
  const illustration = page.locator('.dashboard-hero img');
  await expect(illustration).toHaveAttribute('src', '/brand/sun-cat.webp');
  await page.getByRole('button', { name: 'Giao diện' }).click();
  await expect(illustration).toHaveAttribute('src', '/brand/moon-cat.webp');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );

  await page.getByRole('link', { name: 'Xem toàn bộ lịch sử' }).click();
  await expect(
    page.getByRole('link', { name: 'Home row practice' }),
  ).toBeVisible();
  const request = page.waitForRequest(
    (entry) => new URL(entry.url()).searchParams.get('status') === 'ABANDONED',
  );
  await page
    .getByRole('combobox', { name: 'Trạng thái' })
    .selectOption('ABANDONED');
  await request;
  await expect(
    page.getByRole('link', { name: 'Home row practice' }),
  ).toHaveCount(0);
});

test('Speed WORDS uses selected mode and reaches result', async ({ page }) => {
  await mockApi(page);
  await page.goto('/speed-test');
  await page.getByRole('button', { name: 'Theo số từ' }).click();
  await expect(page.getByRole('link', { name: 'Xem bảng xếp hạng Speed Test' })).toHaveAttribute('href', '/leaderboards?boardKey=SPEED_TEST&speedConfigId=words');
  await page.getByRole('button', { name: /^Bắt đầu ·/ }).click();
  const typing = page.getByRole('textbox', { name: 'Vùng luyện gõ' });
  await expect(page.getByText('Từ còn lại')).toBeVisible();
  await typing.focus();
  await page.keyboard.type('as');
  await expect(page.getByText('WPM chính thức')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Xem bảng xếp hạng Speed Test' })).toHaveAttribute('href', '/leaderboards?boardKey=SPEED_TEST&speedConfigId=words');
});

test('Dashboard offers retry after a network error', async ({ page }) => {
  const { recoverStats } = await mockApi(page, { failStats: true });
  await page.goto('/dashboard');
  const retry = page.getByRole('button', { name: 'Thử lại' });
  await expect(retry).toBeVisible();
  recoverStats();
  await retry.click();
  await expect(page.getByText('Phiên hoàn thành')).toBeVisible();
});

test('lost Finish response retries identical payload and key', async ({
  page,
}) => {
  const sent: { body: string | null; key: string | undefined }[] = [];
  await mockApi(page, {
    dropFinish: true,
    onFinish: (body, key) => sent.push({ body, key }),
  });
  await page.goto(`/lessons/${lessonId}`);
  await page.getByRole('button', { name: 'Bắt đầu luyện' }).click();
  const typing = page.getByRole('textbox', { name: 'Vùng luyện gõ' });
  await typing.focus();
  await page.keyboard.type('as');
  await page.getByRole('button', { name: 'Gửi lại kết quả' }).click();
  await expect(page.getByText('WPM chính thức')).toBeVisible();
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
});

test('Speed TIME ends at its preset', async ({ page }) => {
  await page.clock.install();
  await mockApi(page);
  await page.goto('/speed-test');
  await page.getByRole('button', { name: 'Bắt đầu · 60 giây' }).click();
  const typing = page.getByRole('textbox', { name: 'Vùng luyện gõ' });
  await typing.focus();
  await page.keyboard.type('a');
  await page.clock.fastForward(60_100);
  await expect(page.getByText('WPM chính thức')).toBeVisible();
});

test('appearance persists after reload without changing pinned practice text', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto(`/lessons/${lessonId}`);
  await page.getByRole('button', { name: 'Bắt đầu luyện' }).click();
  const typing = page.getByRole('textbox', { name: 'Vùng luyện gõ' });
  const text = await typing.innerText();
  await page.getByLabel('Ngôn ngữ giao diện').selectOption('en');
  await expect(
    page.getByRole('heading', { name: 'Type the text' }),
  ).toBeVisible();
  expect(
    await page.getByRole('textbox', { name: 'Typing area' }).innerText(),
  ).toBe(text);
  await page.reload();
  await expect(page.getByLabel('Interface language')).toHaveValue('en');
  expect(
    await page.getByRole('textbox', { name: 'Typing area' }).innerText(),
  ).toBe(text);
});

test('Speed flags select matching published configuration', async ({
  page,
}) => {
  const starts: { targetId: string; requestedMode: string }[] = [];
  await mockApi(page, { onStart: (body) => starts.push(body) });
  await page.goto('/speed-test');
  await page.getByRole('button', { name: 'Dấu câu' }).click();
  await page.getByRole('button', { name: /^Bắt đầu ·/ }).click();
  expect(starts[0]).toMatchObject({
    targetId: '33333333-3333-4333-8333-333333333333',
    requestedMode: 'SPEED_TIME',
  });
});

test('reloading an active Lesson keeps typed progress', async ({ page }) => {
  await mockApi(page);
  await page.goto(`/lessons/${lessonId}`);
  await page.getByRole('button', { name: 'Bắt đầu luyện' }).click();
  const typing = page.getByRole('textbox', { name: 'Vùng luyện gõ' });
  await typing.focus();
  await page.keyboard.type('a');
  await page.reload();
  const resumed = page.getByRole('textbox', { name: 'Vùng luyện gõ' });
  await expect(resumed.locator('.correct-char')).toHaveText('a');
  await resumed.focus();
  await page.keyboard.type('s');
  await expect(page.getByText('WPM chính thức')).toBeVisible();
});

test('INTRO Lesson completes with acknowledgment', async ({ page }) => {
  await mockApi(page, { intro: true });
  await page.goto(`/lessons/${lessonId}`);
  await page.getByRole('button', { name: 'Bắt đầu luyện' }).click();
  await page.getByRole('button', { name: 'Tôi đã đọc xong' }).click();
  await expect(page.getByText('WPM chính thức')).toBeVisible();
});

test('unsupported viewport explains why Start is unavailable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockApi(page);
  await page.goto(`/lessons/${lessonId}`);
  await expect(
    page.getByText('Cần máy tính có bàn phím vật lý để bắt đầu.'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Bắt đầu luyện' }),
  ).toBeDisabled();
});

test('switching UI language keeps unsent form values', async ({ page }) => {
  await mockApi(page);
  await page.goto('/register');
  await page.getByLabel('Email').fill('new@example.test');
  await page.getByLabel('Tên đăng nhập').fill('newmember');
  await page.getByLabel('Ngôn ngữ giao diện').selectOption('en');
  await expect(page.getByRole('heading', { name: 'Register' })).toBeVisible();
  await expect(page.getByLabel('Email')).toHaveValue('new@example.test');
  await expect(page.getByLabel('Username')).toHaveValue('newmember');
});

test('changing the header theme preserves and saves unsent typing preferences', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto('/profile');
  const fontSize = page.getByLabel('Cỡ chữ (16–36)');
  await fontSize.fill('31');
  const appearanceWrite = page.waitForRequest(
    (request) =>
      request.url().endsWith('/me/settings') && request.method() === 'PATCH',
  );
  await page.getByRole('button', { name: 'Giao diện' }).click();
  expect((await appearanceWrite).postDataJSON()).toEqual({ theme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(fontSize).toHaveValue('31');
  await expect(page.locator('#theme')).toHaveValue('dark');
  const fontWrite = page.waitForRequest(
    (request) =>
      request.url().endsWith('/me/settings') && request.method() === 'PATCH',
  );
  await page.getByRole('button', { name: 'Lưu cài đặt' }).click();
  expect((await fontWrite).postDataJSON()).toEqual({ fontSize: 31 });
  await expect(page.getByText('Đã lưu cài đặt.')).toBeVisible();
  await page.reload();
  await expect(fontSize).toHaveValue('31');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('member sidebar collapses and the avatar opens account actions', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto('/dashboard');
  const shell = page.locator('[data-shell="member"]');
  await expect(shell).toBeVisible();
  await expect(page.locator('footer')).toHaveCount(0);
  const toggle = page.getByRole('button', { name: 'Thu gọn thanh bên' });
  await toggle.click();
  await expect(shell).toHaveAttribute('data-collapsed', 'true');
  await expect(
    page.getByRole('link', { name: 'Bài học', exact: true }).first(),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Mở rộng thanh bên' }),
  ).toHaveAttribute('aria-expanded', 'false');
  const avatar = page.getByRole('button', { name: 'Menu tài khoản' });
  await avatar.focus();
  await page.keyboard.press('Enter');
  const account = page.getByRole('dialog');
  await expect(account.getByRole('link', { name: 'Hồ sơ' })).toBeVisible();
  await expect(
    account.getByRole('button', { name: 'Đăng xuất' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(avatar).toBeFocused();
  await avatar.click();
  await account.getByRole('link', { name: 'Cài đặt tài khoản' }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(
    page.getByRole('heading', { name: 'Cài đặt tài khoản' }),
  ).toBeVisible();
  await page.setViewportSize({ width: 390, height: 840 });
  await page.getByRole('button', { name: 'Khu vực luyện gõ' }).click();
  const sidebar = page.getByRole('dialog', { name: 'Khu vực luyện gõ' });
  await sidebar.getByRole('link', { name: 'Bài học', exact: true }).click();
  await expect(page).toHaveURL(/\/lessons$/);
  await expect(sidebar).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});
