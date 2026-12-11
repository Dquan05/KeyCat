import { expect, test } from '@playwright/test';

test('Guest can switch boards, select a Speed configuration and read Games status on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url());
    const response = (data: unknown, status = 200) =>
      route.fulfill({ status, json: { data, meta: { requestId: 'test' } } });
    if (url.pathname.endsWith('/auth/refresh')) return response(null, 401);
    if (url.pathname.endsWith('/leaderboards/speed-configs')) {
      return response({
        items: [
          {
            id: 'time-60',
            mode: 'TIME',
            timeLimitSec: 60,
            wordPoolVersion: 'pool-1',
          },
          {
            id: 'time-120',
            mode: 'TIME',
            timeLimitSec: 120,
            wordPoolVersion: 'pool-1',
          },
        ],
      });
    }
    switch (url.searchParams.get('boardKey')) {
      case 'LESSONS_TOTAL':
        return response({
          status: 'AVAILABLE',
          items: [
            {
              rank: 1,
              metric: 100,
              user: { id: 'a', username: 'lesson-player' },
            },
          ],
        });
      case 'SPEED_TEST':
        return response({
          status: 'AVAILABLE',
          items: [
            {
              rank: 1,
              metric: 75,
              user: {
                id: 'b',
                username: url.searchParams.get('speedConfigId'),
              },
            },
          ],
        });
      case 'GAMES_TOTAL':
        return response({ status: 'COMING_SOON', items: [] });
      default:
        return response(null, 404);
    }
  });
  await page.goto('/leaderboards');
  await expect(page.getByRole('table')).toContainText('lesson-player');
  const board = page.getByRole('combobox', { name: 'Bảng', exact: true });
  await board.selectOption('SPEED_TEST');
  await expect(page.getByRole('table')).toContainText('time-60');
  await page
    .getByRole('combobox', { name: 'Chế độ', exact: true })
    .selectOption('time-120');
  await expect(page.getByRole('table')).toContainText('time-120');
  await board.selectOption('GAMES_TOTAL');
  await expect(page.getByRole('status')).toContainText('sẽ sớm ra mắt');
});
