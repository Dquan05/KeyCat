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

function MemberLoginRedirect() {
  const { pathname, search } = useLocation();
  const invite =
    pathname === '/duels' ? new URLSearchParams(search).get('invite') : null;
  return createElement(Navigate, {
    to: '/login',
    replace: true,
    state:
      invite && /^[a-f0-9]{10}$/i.test(invite)
        ? { duelInvite: invite }
        : undefined,
  });
}

export function RequireSession({
  session,
  requireAdmin = false,
  preserveDuelInvite = false,
}: {
  session: Session | null;
  requireAdmin?: boolean;
  preserveDuelInvite?: boolean;
}) {
  if (!session) {
    if (requireAdmin) return createElement(AdminLoginRedirect);
    if (preserveDuelInvite) return createElement(MemberLoginRedirect);
    return createElement(Navigate, { to: '/login', replace: true });
  }
  if (requireAdmin && session.role !== 'ADMIN')
    return createElement(
      'p',
      { role: 'alert' },
      'Bạn không có quyền truy cập.',
    );
  return createElement(Outlet);
}
