import { expect, test } from '@playwright/test';

for (const expired of [false, true]) {
  test(
    expired
      ? 'An expired assessment clears the proof and allows a new attempt'
      : 'Member can start the fixed assessment and return to a private summary',
    async ({ page }) => {
      const attempt = {
        attemptId: 'assessment-attempt',
        targetId: 'assessment-target',
        mode: 'ASSESSMENT',
        status: 'READY',
        content: { kind: 'ASSESSMENT', text: 'abc' },
        configSnapshot: { keyboardLayout: 'US_QWERTY' },
        expiresAt: new Date(Date.now() + 60000).toISOString(),
      };
      let finished = false;
      await page.route('**/api/v1/**', async (route) => {
        const path = new URL(route.request().url()).pathname.slice(
          '/api/v1'.length,
        );
        const respond = (data: unknown, status = 200) =>
          route.fulfill({
            status,
            json: { data, meta: { requestId: 'test' } },
          });
        if (path === '/auth/refresh')
          return respond({
            accessToken: 'access',
            user: {
              id: 'member',
              username: 'member',
              role: 'MEMBER',
              status: 'ACTIVE',
              emailVerified: true,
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
            targetId: attempt.targetId,
            best: null,
            latest: finished
              ? {
                  completedAt: '2026-12-10T12:00:00Z',
                  effectiveWpm: 38,
                  firstTryAccuracy: 100,
                  durationMs: 1500,
                  correctCharacters: 3,
                  keyErrors: [],
                }
              : null,
          });
        if (path === '/practice/attempts') {
          expect(route.request().postDataJSON()).toMatchObject({
            requestedMode: 'ASSESSMENT',
            targetId: attempt.targetId,
          });
          return respond(attempt, 201);
        }
        if (path === `/practice/attempts/${attempt.attemptId}`)
          return respond({ ...attempt, result: null });
        if (path === `/practice/attempts/${attempt.attemptId}/finish`) {
          expect(
            route
              .request()
              .postDataJSON()
              .events.map(({ char }: { char: string }) => char)
              .join(''),
          ).toBe('abc');
          if (expired)
            return route.fulfill({
              status: 410,
              json: { error: { code: 'ATTEMPT_EXPIRED' } },
            });
          finished = true;
          return respond({
            attemptId: attempt.attemptId,
            status: 'COMPLETED',
            result: null,
            recorded: true,
          });
        }
        return respond(null, 404);
      });
      await page.goto('/typing-assessment');
      const modes = page.getByRole('navigation', { name: 'Typing tests' });
      await expect(
        modes.getByRole('link', { name: 'Assessment' }),
      ).toHaveAttribute('aria-current', 'page');
      await modes.getByRole('link', { name: 'Speed' }).click();
      await expect(page).toHaveURL(/\/speed-test$/);
      await expect(modes.getByRole('link', { name: 'Speed' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await modes.getByRole('link', { name: 'Assessment' }).click();
      await expect(page).toHaveURL(/\/typing-assessment$/);
      await page.getByRole('button', { name: 'Start assessment' }).click();
      const typing = page.getByRole('textbox', { name: 'Typing area' });
      await page.locator('.kc-typing-area').click();
      await expect(typing).toBeFocused();
      await page.keyboard.type('abc', { delay: 40 });
      await expect(page).toHaveURL(/\/typing-assessment$/);
      if (expired) {
        await expect(page.getByRole('status').filter({ hasText: /attempt expired/i })).toBeVisible();
        await expect(
          page.getByRole('button', { name: 'Start assessment' }),
        ).toBeEnabled();
      } else {
        await expect(
          page.getByRole('heading', { name: 'Latest and best result' }),
        ).toBeVisible();
        await expect(page.getByText('38', { exact: true })).toBeVisible();
      }
      expect(
        await page.evaluate(() =>
          sessionStorage.getItem('keycat-attempt:assessment-attempt'),
        ),
      ).toBeNull();
    },
  );
}
