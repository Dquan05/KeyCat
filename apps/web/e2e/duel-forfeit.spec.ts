import { expect, test } from '@playwright/test';
import type { DuelMatch } from '../src/duels/duels-api';

test('confirming a quick race forfeit shows both ranks and the Elo loss', async ({
  page,
}) => {
  const now = Date.now();
  const match: DuelMatch = {
    id: 'quick-race',
    roomCode: null,
    hostId: null,
    capacity: 2,
    roundCount: 3,
    durationSeconds: 60,
    scoringVersion: 2,
    phase: 'PLAYING',
    round: null,
    players: [
      { userId: 'self', name: 'Mèo', ready: true },
      { userId: 'opponent', name: 'Mít', ready: true },
    ],
    race: {
      language: 'vi',
      startsAt: now - 5_000,
      endsAt: now + 960_000,
      stage: {
        number: 1,
        text: 'abc',
        difficulty: 'easy',
        startedAt: now - 5_000,
      },
      players: ['self', 'opponent'].map((userId) => ({
        userId,
        completedStages: 0,
        finishMs: null,
        rank: null,
        forfeited: false,
      })),
    },
    totals: [],
    rounds: [],
    winnerIds: [],
    rewards: null,
  };
  const actions: unknown[] = [];
  await page.route('**/api/v1/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const respond = (data: unknown) => route.fulfill({ json: { data } });
    switch (path) {
      case '/api/v1/auth/refresh':
        return respond({
          accessToken: 'session',
          user: {
            id: 'self',
            email: 'cat@example.test',
            username: 'cat',
            role: 'MEMBER',
            status: 'ACTIVE',
            emailVerified: true,
          },
        });
      case '/api/v1/me/settings':
        return respond({ uiLanguage: 'vi', theme: 'light' });
      case '/api/v1/duels/actions':
        actions.push(request.postDataJSON());
        match.phase = 'FINISHED';
        match.race!.endsAt = Date.now();
        match.race!.stage = null;
        match.race!.players[0].rank = 2;
        match.race!.players[0].forfeited = true;
        match.race!.players[1].rank = 1;
        match.winnerIds = ['opponent'];
        match.rewards = {
          dailyFish: 0,
          rating: 988,
          ratingDelta: -12,
          ratingSettled: true,
        };
        return respond({ userId: 'self', serverNow: Date.now(), match });
      case '/api/v1/duels':
      case '/api/v1/duels/quick-race':
        return respond({ userId: 'self', serverNow: Date.now(), match });
      default:
        return route.fulfill({ status: 404, json: {} });
    }
  });

  await page.goto('/duels?match=quick-race');
  await page.setViewportSize({ width: 390, height: 844 });
  const typing = page.getByRole('textbox', { name: 'Vùng gõ thi đấu' });
  await typing.pressSequentially('a');
  await expect(
    page.getByRole('progressbar', { name: 'Tiến độ của bạn' }),
  ).toHaveAttribute('value', '1');
  await expect(
    page.getByRole('heading', { name: 'Tiến độ trực tiếp' }),
  ).toBeVisible();
  const leave = page.getByRole('button', { name: 'Thoát trận' });
  page.once('dialog', (dialog) => dialog.dismiss());
  await leave.click();
  await expect(leave).toBeVisible();
  expect(actions).toEqual([]);

  page.once('dialog', (dialog) => dialog.accept());
  await leave.click();
  await expect(page.getByRole('heading', { name: 'Kết quả' })).toBeVisible();
  await expect(page.getByText('Thắng trận · Mít')).toBeVisible();
  await expect(page.getByText('Đã bỏ cuộc · #2')).toBeVisible();
  await expect(page.getByText('#1 Mít')).toBeVisible();
  await expect(page.getByText('-12 Elo · 988')).toBeVisible();
  await expect(typing).toHaveCount(0);
  await expect(leave).toHaveCount(0);
  expect(actions).toEqual([{ action: 'leave', matchId: 'quick-race' }]);
});
