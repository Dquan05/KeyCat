import { createElement } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';

export type Session = { role: 'MEMBER' | 'ADMIN' };

function AdminLoginRedirect() {
  const { pathname, search, hash } = useLocation();
  return createElement(Navigate, {
    to: '/admin/login',
    replace: true,
    state: { adminReturn: pathname + search + hash },
  });
}

export function RequireSession({
  session,
  requireAdmin = false,
}: {
  session: Session | null;
  requireAdmin?: boolean;
}) {
  if (!session)
    return requireAdmin
      ? createElement(AdminLoginRedirect)
      : createElement(Navigate, { to: '/login', replace: true });
  if (requireAdmin && session.role !== 'ADMIN')
    return createElement(
      'p',
      { role: 'alert' },
      'Bạn không có quyền truy cập.',
    );
  return createElement(Outlet);
}
