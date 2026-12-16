import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

const path = '/admin/duel-banks';
const banks = [
  { language: 'vi', difficulty: 'easy', entries: ['mèo'], revision: 2 },
  {
    language: 'vi',
    difficulty: 'medium',
    entries: ['Mèo nằm bên cửa sổ nhìn mưa rơi.'],
    revision: 1,
  },
  { language: 'vi', difficulty: 'hard', entries: ['mèo_01'], revision: 1 },
  { language: 'en', difficulty: 'easy', entries: ['cat'], revision: 1 },
  {
    language: 'en',
    difficulty: 'medium',
    entries: ['The cat sits by the open window.'],
    revision: 1,
  },
  { language: 'en', difficulty: 'hard', entries: ['cat_01'], revision: 1 },
];

async function mockBanks(page: Page, theme: 'light' | 'dark' = 'light') {
  const requests = {
    publish: [] as unknown[],
    previews: [] as unknown[],
    imports: [] as unknown[],
  };
  let current = banks;
  await page.route('**/api/v1/**', (route) => {
    const request = route.request();
    const endpoint = new URL(request.url()).pathname.replace('/api/v1', '');
    const respond = (data: unknown) => route.fulfill({ json: { data } });
    if (endpoint === '/auth/refresh') {
      return respond({
        accessToken: 'access',
        user: {
          id: 'admin-1',
          email: 'admin@example.test',
          username: 'admin',
          role: 'ADMIN',
          status: 'ACTIVE',
          emailVerified: true,
        },
      });
    }
    if (endpoint === '/me/settings') {
      return respond({ uiLanguage: 'vi', theme });
    }
    if (endpoint === path) {
      if (request.method() === 'PATCH') {
        const draft = request.postDataJSON() as (typeof banks)[number];
        requests.publish.push(draft);
        current = [
          { ...draft, revision: draft.revision + 1 },
          ...banks.slice(1),
        ];
      }
      return respond({ banks: current });
    }
    if (endpoint === `${path}/preview`) {
      const payload = request.postDataJSON();
      requests.previews.push(payload);
      const { banks: incoming } = payload;
      return respond({
        banks: [
          {
            language: 'vi',
            difficulty: 'easy',
            added: Number(incoming[0].entries.includes('trăng')),
            duplicates: 1,
          },
        ],
      });
    }
    if (endpoint === `${path}/import`) {
      requests.imports.push(request.postDataJSON());
      current = [
        { ...banks[0], entries: ['mèo', 'trăng'], revision: 3 },
        ...banks.slice(1),
      ];
      return respond({ banks: current });
    }
    return respond({});
  });
  return requests;
}

test('opens with six banks and publishes edits from the dedicated editor', async ({
  page,
}) => {
  const requests = await mockBanks(page);
  await page.goto(path);
  const list = page.getByRole('table', { name: 'Bộ đề Tiếng Việt' });
  const englishList = page.getByRole('table', { name: 'Bộ đề English' });
  const englishGroup = page.getByRole('button', { name: 'English (3)' });
  const editor = page.getByLabel('Nội dung bộ đề');
  const hardBank = list.getByRole('button', {
    name: 'Chỉnh sửa: Tiếng Việt · Khó',
  });
  const easyBank = list.getByRole('button', {
    name: 'Chỉnh sửa: Tiếng Việt · Dễ',
  });
  const publish = page.getByRole('button', { name: 'Xuất bản bộ đề' });
  await expect(list.getByRole('row')).toHaveCount(4);
  await expect(easyBank).toHaveText('Chỉnh sửa →');
  const difficultyColumn = await list
    .getByRole('columnheader', { name: 'Độ khó' })
    .boundingBox();
  const actionsColumn = await list
    .getByRole('columnheader', { name: 'Thao tác' })
    .boundingBox();
  expect(actionsColumn!.width).toBeGreaterThan(difficultyColumn!.width);
  await expect(englishList.getByRole('row')).toHaveCount(4);
  await englishGroup.click();
  await expect(englishGroup).toHaveAttribute('aria-expanded', 'false');
  await expect(englishList).toHaveCount(0);
  await englishGroup.click();
  await expect(englishList.getByRole('row')).toHaveCount(4);
  await expect(editor).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Xuất tất cả' })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole('button', { name: 'Nhập JSON', exact: true }),
  ).toHaveCount(0);
  const exported = page.waitForEvent('download');
  await list.getByRole('button', { name: 'Xuất bộ Tiếng Việt · Dễ' }).click();
  const downloaded = await exported;
  expect(downloaded.suggestedFilename()).toBe('keycat-vi-easy.json');
  expect(JSON.parse(await readFile(await downloaded.path(), 'utf8'))).toEqual({
    banks: [{ language: 'vi', difficulty: 'easy', entries: ['mèo'] }],
  });
  const hardRow = list.getByRole('row').filter({
    has: page.getByRole('button', { name: 'Chỉnh sửa: Tiếng Việt · Khó' }),
  });
  const initialBackground = await hardRow.evaluate(
    (row) => getComputedStyle(row).backgroundColor,
  );
  await hardRow.hover();
  await expect
    .poll(() =>
      hardRow.evaluate((row) => getComputedStyle(row).backgroundColor),
    )
    .not.toBe(initialBackground);
  await hardRow.getByText('mèo_01', { exact: true }).click();
  const drawer = page.getByRole('dialog', { name: 'Tiếng Việt · Khó' });
  await expect(drawer).toBeVisible();
  await expect(drawer).toHaveCSS('animation-name', 'kcAdminDrawerSlide');
  const availableWidth = await drawer
    .locator('.kc-admin-drawer-body')
    .evaluate((body) => {
      const { paddingLeft, paddingRight } = getComputedStyle(body);
      return (
        body.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)
      );
    });
  const editorWidth = await drawer
    .locator('form')
    .evaluate((form) => form.getBoundingClientRect().width);
  expect(editorWidth).toBeCloseTo(availableWidth, 0);
  await expect(
    drawer
      .locator('.kc-admin-drawer-footer')
      .getByRole('button', { name: 'Xuất bản bộ đề' }),
  ).toBeVisible();
  await expect(
    page.locator('table[aria-label="Bộ đề Tiếng Việt"]'),
  ).toBeVisible();
  await expect(editor).toHaveValue('mèo_01');
  await expect(
    page.getByText('Một chuỗi tối đa 28 ký tự', { exact: false }),
  ).toBeVisible();
  await editor.fill('mèo_02');
  await page.keyboard.press('Escape');
  await expect(drawer).toBeVisible();
  await expect(editor).toHaveValue('mèo_02');
  await drawer.getByRole('button', { name: 'Bỏ thay đổi' }).click();
  await expect(drawer).toHaveCount(0);
  await expect(hardBank).toBeFocused();
  await easyBank.click();
  await expect(editor).toHaveValue('mèo');
  await editor.fill('   ');
  await expect(publish).toBeDisabled();
  await editor.fill('mèo\n\n trăng ');
  await publish.click();
  await expect(page.getByText('Đã xuất bản bộ đề.')).toBeVisible();
  expect(requests.publish).toEqual([
    {
      language: 'vi',
      difficulty: 'easy',
      entries: ['mèo', 'trăng'],
      revision: 2,
    },
  ]);
  await expect(list.getByText('2 từ', { exact: true })).toBeVisible();
  await expect(easyBank).toBeFocused();
  await easyBank.click();
  await expect(editor).toHaveValue('mèo\ntrăng');
});

test('only previews and imports JSON for the chosen bank on mobile in dark mode', async ({
  page,
}) => {
  const requests = await mockBanks(page, 'dark');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(path);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const open = page.getByRole('button', {
    name: 'Nhập JSON cho bộ Tiếng Việt · Dễ',
  });
  const mobileRow = page.getByRole('row').filter({ has: open });
  await expect(mobileRow).toBeVisible();
  const fits = await mobileRow
    .getByRole('cell')
    .last()
    .evaluate((cell) => cell.scrollWidth <= cell.clientWidth);
  expect(fits).toBe(true);
  const dialog = page.getByRole('dialog', {
    name: 'Nhập JSON · Tiếng Việt · Dễ',
  });
  const file = dialog.getByLabel('Tệp JSON để nhập');
  const confirm = dialog.getByRole('button', {
    name: 'Nhập và xuất bản 1 mục mới',
  });
  const chooseFile = (contents: string) =>
    file.setInputFiles({
      name: 'duel-banks.json',
      mimeType: 'application/json',
      buffer: Buffer.from(contents),
    });
  const payload = (entries: string[]) => ({
    banks: [{ language: 'vi', difficulty: 'easy', entries }],
  });

  await expect(dialog).toHaveCount(0);
  await open.click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveCSS('animation-name', 'kcAdminModalPop');
  await chooseFile('invalid JSON');
  await expect(dialog.getByRole('alert')).toHaveText(
    'Tệp không chứa JSON hợp lệ.',
  );
  const otherBank = { language: 'en', difficulty: 'easy', entries: ['cat'] };
  await chooseFile(JSON.stringify({ banks: [otherBank] }));
  await expect(dialog.getByRole('alert')).toHaveText(
    'Tệp JSON không khớp với bộ đề Tiếng Việt · Dễ.',
  );
  await chooseFile(
    JSON.stringify({ banks: [...payload(['mèo']).banks, otherBank] }),
  );
  await expect(dialog.getByRole('alert')).toContainText(
    'Tệp JSON phải chứa đúng một bộ đề.',
  );
  expect(requests.previews).toHaveLength(0);
  await chooseFile(JSON.stringify(payload(['mèo'])));
  await expect(page.getByText('Tệp không có mục mới để nhập.')).toBeVisible();
  await expect(
    dialog.getByRole('button', { name: 'Xác nhận nhập' }),
  ).toBeDisabled();
  const incoming = payload(['mèo', 'trăng']);
  await chooseFile(JSON.stringify(incoming));
  const preview = dialog.getByRole('table', {
    name: 'Xem trước · duel-banks.json',
  });
  await expect(preview).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open.click();
  await expect(dialog).toHaveCSS('animation-name', 'none');
  await expect(preview).toHaveCount(0);
  await chooseFile(JSON.stringify(incoming));
  await expect(preview).toBeVisible();
  expect(requests.imports).toHaveLength(0);
  await confirm.click();
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByText('Đã nhập và xuất bản các mục mới cho bộ Tiếng Việt · Dễ.'),
  ).toBeVisible();
  expect(requests.imports).toEqual([incoming]);
  await expect(
    page
      .getByRole('table', { name: 'Bộ đề Tiếng Việt' })
      .getByText('2 từ', { exact: true }),
  ).toBeVisible();
});
