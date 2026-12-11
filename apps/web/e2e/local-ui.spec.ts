import { expect, test } from '@playwright/test';

test('landing stays dark across preference changes and has accessible mobile navigation', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 840 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/v1/auth/refresh', (route) =>
    route.fulfill({
      status: 401,
      json: { error: { code: 'AUTH_REQUIRED' } },
    }),
  );
  await page.goto('/');
  await expect(page).toHaveTitle('ketycat');
  await expect(
    page.getByRole('heading', {
      name: 'Gõ phím nhanh như mèo vồ, chính xác từng nhịp chạm.',
    }),
  ).toBeVisible();
  const heroArt = page.locator('.kc-hero-cat-svg');
  await expect(heroArt).toBeVisible();
  expect((await heroArt.boundingBox())?.width ?? 0).toBeGreaterThan(200);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  expect(
    await page
      .locator('.landing-hero__copy')
      .evaluate((node) => parseFloat(getComputedStyle(node).animationDuration)),
  ).toBeLessThan(0.01);

  await page.getByRole('link', { name: 'Thử gõ', exact: true }).first().click();
  await expect(page).toHaveURL(/#demo$/);
  const input = page.getByLabel('Nhập dòng mẫu');
  await input.fill('x');
  await expect(page.locator('#landing-sample .wrong-char')).toHaveText('a');
  await input.fill('asdf jkl asdf jkl');
  await expect(page.getByRole('status')).toHaveText('Bạn đã gõ đúng cả dòng.');
  await page.getByRole('button', { name: 'Gõ lại bài thử' }).click();
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  await expect(
    page.locator('.landing-theme[data-theme="light"]'),
  ).toBeVisible();
  await expect(page.locator('.landing-theme[data-theme="dark"]')).toBeVisible();

  const theme = page.getByRole('button', { name: 'Giao diện' });
  await expect(page.locator('[data-shell="public"]')).toHaveAttribute(
    'data-theme',
    'dark',
  );
  await expect(theme).toHaveCount(0);
  await page.goto('/login');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await theme.click();
  await page.reload();
  await expect(theme).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/');
  await expect(page.locator('[data-shell="public"]')).toHaveAttribute(
    'data-theme',
    'dark',
  );

  const menu = page.getByRole('button', { name: 'Điều hướng chính' });
  await menu.click();
  const drawer = page.getByRole('dialog', { name: 'Điều hướng chính' });
  await expect(
    drawer.getByRole('link', { name: 'Bảng xếp hạng' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveCount(0);
  await expect(menu).toBeFocused();
  await menu.click();
  await drawer.getByRole('link', { name: 'Đăng nhập' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(drawer).toHaveCount(0);
});
