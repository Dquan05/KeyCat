import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import test from 'node:test';
import { MemoryRouter } from 'react-router';
import { createServer } from 'vite';

test('public, member and admin routes render the intended shells', async () => {
  const vite = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
  });
  try {
    const { AppRoutes } = await vite.ssrLoadModule('/src/App.tsx');
    for (const [path, session, heading, shell] of [
      ['/', null, 'Gõ phím nhanh như', 'public'],
      ['/explore', null, 'Khám phá', 'public'],
      ['/explore', { role: 'MEMBER' }, 'Khám phá', 'member'],
      ['/login', null, 'Đăng nhập', 'public'],
      ['/dashboard', { role: 'MEMBER' }, 'Bảng điều khiển', 'member'],
      ['/lessons', { role: 'MEMBER' }, 'Bài học', 'member'],
      ['/settings', { role: 'MEMBER' }, 'Cài đặt tài khoản', 'member'],
      ['/admin', { role: 'ADMIN' }, 'Quản trị', 'admin'],
      ['/admin/courses', { role: 'ADMIN' }, 'Khóa học', 'admin'],
      ['/admin/audit-logs', { role: 'ADMIN' }, 'Nhật ký kiểm toán', 'admin'],
    ]) {
      const html = renderToString(
        createElement(
          MemoryRouter,
          { initialEntries: [path] },
          createElement(AppRoutes, { session }),
        ),
      );
      assert.match(html, new RegExp('data-shell="' + shell + '"'));
      if (path === '/') assert.match(html, /data-theme="dark"/);
      if (shell === 'admin') assert.doesNotMatch(html, /data-shell="member"/);
      assert.ok(html.includes(heading), `${path} did not render ${heading}`);
    }
  } finally {
    await vite.close();
  }
});
