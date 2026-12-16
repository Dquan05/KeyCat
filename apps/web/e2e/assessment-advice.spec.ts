import { expect, test } from '@playwright/test';

test('assessment advice is opt-in and a network retry keeps the same request key', async ({
  page,
}) => {
  const keys: (string | undefined)[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    const respond = (data: unknown) =>
      route.fulfill({ json: { data, meta: {} } });
    if (path === '/auth/refresh')
      return respond({
        accessToken: 'access',
        user: {
          id: 'member',
          role: 'MEMBER',
          status: 'ACTIVE',
          emailVerified: true,
          username: 'member',
        },
      });
    if (path === '/me/settings')
      return respond({
        uiLanguage: 'en',
        theme: 'light',
        typingFont: 'monospace',
        fontSize: 24,
      });
    if (path === '/typing-assessment')
      return respond({
        targetId: 'target',
        testVersionId: 'version',
        scoringVersion: 'assessment-v1',
        analysisAvailable: true,
        best: null,
        latest: {
          completedAt: '2026-12-10T10:00:00Z',
          effectiveWpm: 25,
          firstTryAccuracy: 92,
          durationMs: 1000,
          correctCharacters: 10,
          keyErrors: [],
        },
      });
    if (path === '/typing-assessment/analysis') {
      keys.push(route.request().headers()['idempotency-key']);
      expect(route.request().postDataJSON()).toEqual({ locale: 'en' });
      if (keys.length === 1) return route.abort('failed');
      return respond({
        mode: 'mock',
        fallback: false,
        analysis: {
          summary: 'Practise slowly at 25 WPM.',
          observations: [],
          drills: [
            {
              title: 'Home keys',
              minutes: 5,
              lessonRef: 'lesson:home-row-1',
              sourceRefs: ['guide:home-v1'],
            },
          ],
          limitations: [],
        },
        sources: [
          {
            ref: 'guide:home-v1',
            title: 'home row',
            excerpt: 'Return to the home position.',
          },
        ],
        lesson: {
          id: 'lesson-id',
          ref: 'lesson:home-row-1',
          title: 'Home Row 1',
        },
      });
    }
    return respond({});
  });
  await page.goto('/typing-assessment');
  const analyze = page.getByRole('button', { name: 'Analyse result' });
  await expect(analyze).toBeVisible();
  expect(keys).toHaveLength(0);
  await analyze.click();
  await expect(page.getByRole('alert')).toContainText('Connection lost');
  await analyze.click();
  await expect(page.getByText('Practise slowly at 25 WPM.')).toBeVisible();
  expect(keys).toHaveLength(2);
  expect(keys[0]).toMatch(/^[\da-f-]{36}$/i);
  expect(keys[1]).toBe(keys[0]);
  await expect(
    page.getByRole('link', { name: 'Practise weak keys · Home Row 1' }),
  ).toHaveAttribute('href', '/lessons/lesson-id');
});
