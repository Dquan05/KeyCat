import { setTimeout as delay } from 'node:timers/promises';
import { expect, test } from '@playwright/test';

const origin = 'http://127.0.0.1:4193';
const phaseMs = 12_000;
const readers = [
  '/explore/templates?limit=20',
  '/leaderboards?boardKey=LESSONS_TOTAL&limit=20',
  '/leaderboards?boardKey=CONTRIBUTORS&limit=20',
  '/lessons?limit=20',
  '/me/stats',
];

function p95(samples: number[]) {
  const ordered = [...samples].sort((a, b) => a - b);
  return ordered.length
    ? Number(ordered[Math.ceil(ordered.length * 0.95) - 1].toFixed(1))
    : null;
}

type Frames = { timestamps: number[]; requestId: number };

test('D-09 measures Chrome typing FPS plus 50 and 90 simultaneous readers', async ({
  page,
  request,
  browser,
}) => {
  test.skip(
    process.env.KEYCAT_QA_BENCHMARK !== 'once',
    'The D-09 run requires explicit opt-in',
  );
  test.setTimeout(90_000);
  const password = process.env.KEYCAT_QA_ADMIN_PASSWORD;
  if (!password)
    throw new Error('The isolated QA Member needs a test password');
  const email = 'qa-perf-1@example.test';
  const auth = await request.post('/api/v1/auth/login', {
    data: { email, password },
  });
  expect(auth.status()).toBe(200);
  const {
    data: { accessToken },
  } = await auth.json();
  const headers = { authorization: `Bearer ${accessToken}` };
  const speed = await request.get('/api/v1/leaderboards/speed-configs');
  expect(speed.ok()).toBe(true);
  const {
    data: { items },
  } = await speed.json();
  const config = items.find(
    (item: {
      mode: string;
      timeLimitSec: number;
      punctuationEnabled: boolean;
      numbersEnabled: boolean;
    }) =>
      item.mode === 'TIME' &&
      item.timeLimitSec === 60 &&
      !item.punctuationEnabled &&
      !item.numbersEnabled,
  );
  expect(config?.id).toBeTruthy();
  const paths = [
    ...readers,
    `/leaderboards?boardKey=SPEED_TEST&speedConfigId=${config.id}&limit=20`,
  ];
  for (const path of paths) {
    const response = await request.get(`/api/v1${path}`, { headers });
    expect(response.ok(), path).toBe(true);
    const { data } = await response.json();
    if (path.includes('leaderboards?') || path.startsWith('/explore/'))
      expect(data.items.length, path).toBeGreaterThan(0);
    if (path === '/me/stats') expect(data.attemptsCompleted).toBeGreaterThan(0);
  }

  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/typing-assessment');
  const started = page.waitForResponse(
    (response) =>
      response.url().endsWith('/api/v1/practice/attempts') &&
      response.status() === 201,
  );
  await page.getByRole('button', { name: 'Bắt đầu bài test' }).click();
  const {
    data: { content },
  } = await (await started).json();
  const input = page.getByRole('textbox', { name: 'Vùng luyện gõ' });
  await input.focus();
  expect(content.text.length).toBeGreaterThan(100);

  console.log('D-09 measurement started (one run)');
  await page.evaluate(() => {
    const windowWithFrames = window as Window & { qaFrames?: Frames };
    const slot: Frames = { timestamps: [], requestId: 0 };
    windowWithFrames.qaFrames = slot;
    function frame(now: number) {
      slot.timestamps.push(now);
      slot.requestId = requestAnimationFrame(frame);
    }
    slot.requestId = requestAnimationFrame(frame);
  });
  await page.keyboard.type(content.text.slice(0, 100), { delay: 40 });
  const frames = await page.evaluate(() => {
    const slot = (window as Window & { qaFrames: Frames }).qaFrames;
    cancelAnimationFrame(slot.requestId);
    return slot.timestamps;
  });
  const elapsed = frames.at(-1)! - frames[0];
  const fps =
    frames.length > 1
      ? Number((((frames.length - 1) * 1000) / elapsed).toFixed(1))
      : null;
  console.log(
    'D-09 FPS',
    JSON.stringify({
      chrome: browser.version(),
      sampledMs: Math.round(elapsed),
      frames: frames.length,
      fps,
      frameP95Ms: p95(
        frames.slice(1).map((timestamp, index) => timestamp - frames[index]),
      ),
    }),
  );

  for (const users of [50, 90]) {
    const samples = paths.map(() => [] as number[]);
    const errors: Record<string, number> = {};
    const end = performance.now() + phaseMs;
    await Promise.all(
      Array.from({ length: users }, async (_, user) => {
        await delay((user * 1000) / users);
        let next = user;
        while (performance.now() < end) {
          const pathIndex = next++ % paths.length;
          const start = performance.now();
          try {
            const response = await fetch(
              `${origin}/api/v1${paths[pathIndex]}`,
              {
                headers,
                signal: AbortSignal.timeout(2500),
              },
            );
            await response.arrayBuffer();
            if (response.ok) samples[pathIndex].push(performance.now() - start);
            else errors[response.status] = (errors[response.status] ?? 0) + 1;
          } catch (cause) {
            const code = cause instanceof Error ? cause.name : 'Unknown';
            errors[code] = (errors[code] ?? 0) + 1;
          }
          await delay(Math.max(0, 1000 - (performance.now() - start)));
        }
      }),
    );
    const successful = samples.flat();
    console.log(
      'D-09 LOAD',
      JSON.stringify({
        users,
        phaseSeconds: phaseMs / 1000,
        successful: successful.length,
        errors,
        p95Ms: p95(successful),
        endpoints: paths.map((path, index) => ({
          path: path.split('&speedConfigId=')[0],
          reads: samples[index].length,
          p95Ms: p95(samples[index]),
        })),
      }),
    );
  }
});
