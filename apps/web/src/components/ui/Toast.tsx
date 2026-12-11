import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { LocaleContext } from '../../Locale';

export type ToastType =
  | 'add'
  | 'edit'
  | 'delete'
  | 'login'
  | 'logout'
  | 'success'
  | 'error'
  | 'warning'
  | 'info';

export type ShowToastOptions = {
  type?: ToastType;
  title?: string;
  desc?: string;
  duration?: number;
  onUndo?: () => void;
};

type ToastItem = {
  id: number;
  type: ToastType;
  title: string;
  desc: string;
  duration: number;
  onUndo?: () => void;
  leaving?: boolean;
  collapsing?: boolean;
};

type ToastApi = {
  show: (options: ShowToastOptions) => void;
  notify: (
    message: string,
    options?: { tone?: ToastType; title?: string; durationMs?: number },
  ) => void;
  add: (title: string, desc?: string) => void;
  edit: (title: string, desc?: string) => void;
  remove: (title: string, desc?: string, onUndo?: () => void) => void;
  login: (title: string, desc?: string) => void;
  logout: (title: string, desc?: string) => void;
  success: (desc: string, title?: string) => void;
  error: (desc: string, title?: string) => void;
  warning: (desc: string, title?: string) => void;
  info: (desc: string, title?: string) => void;
  dismiss: (id: number) => void;
};

const ToastContext = createContext<ToastApi | null>(null);

const DEFAULT_TITLES: Record<ToastType, [string, string]> = {
  add: ['Đã thêm mới', 'Created'],
  edit: ['Đã lưu chỉnh sửa', 'Updated'],
  delete: ['Đã xóa', 'Deleted'],
  login: ['Chào mừng trở lại!', 'Welcome back!'],
  logout: ['Đã đăng xuất', 'Signed out'],
  success: ['Đã lưu thành công', 'Saved successfully'],
  error: ['Không thể thực hiện', 'Action failed'],
  warning: ['Lưu ý hệ thống', 'Warning'],
  info: ['Thông báo KeyCat', 'KeyCat Notice'],
};

const SHORTCUTS: Record<ToastType, string> = {
  add: '+',
  success: '✓',
  edit: 'E',
  info: 'i',
  delete: 'Del',
  error: '!',
  warning: '!',
  login: '↵',
  logout: 'Esc',
};

function ToastSvgIcon({ type }: { type: ToastType }) {
  if (type === 'add' || type === 'success') {
    return (
      <svg
        width="17"
        height="17"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {type === 'add' ? (
          <>
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </>
        ) : (
          <polyline points="20 6 9 17 4 12" />
        )}
      </svg>
    );
  }
  if (type === 'edit' || type === 'info') {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 20h9" />
        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
      </svg>
    );
  }
  if (type === 'delete' || type === 'error' || type === 'warning') {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {type === 'delete' ? (
          <>
            <polyline points="3 6 5 6 21 6" />
            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
            <path d="M10 11v6M14 11v6" />
          </>
        ) : (
          <>
            <circle cx="12" cy="12" r="9" />
            <line x1="12" y1="8" x2="12" y2="12.5" />
            <circle cx="12" cy="16" r="0.6" fill="currentColor" />
          </>
        )}
      </svg>
    );
  }
  if (type === 'logout') {
    return (
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M6.5 12.2C7.3 13.5 9.2 13.5 10 12.2" />
        <path d="M14 12.2C14.8 13.5 16.7 13.5 17.5 12.2" />
        <path d="M17.5 6.2H20.3L17.5 9H20.3" strokeWidth="1.5" />
      </svg>
    );
  }
  // login (happy minimalist cat face)
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6.5 11.2L8.5 9.2L10.5 11.2" />
      <path d="M13.5 11.2L15.5 9.2L17.5 11.2" />
      <path d="M9.6 15C10.3 16 11.4 15.8 12 14.7C12.6 15.8 13.7 16 14.4 15" />
    </svg>
  );
}

function ToastCard({
  item,
  onDismiss,
}: {
  item: ToastItem;
  onDismiss: (id: number) => void;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const remainingRef = useRef(item.duration);
  const startRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const closedRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const triggerDismiss = useCallback(() => {
    if (closedRef.current) return;
    closedRef.current = true;
    clearTimer();
    onDismiss(item.id);
  }, [clearTimer, item.id, onDismiss]);

  const startTimer = useCallback(() => {
    if (item.duration <= 0 || closedRef.current) return;
    startRef.current = performance.now();
    const bar = barRef.current;
    if (bar) {
      bar.style.transition = `transform ${remainingRef.current}ms linear`;
      requestAnimationFrame(() => {
        if (barRef.current) barRef.current.style.transform = 'scaleX(0)';
      });
    }
    clearTimer();
    timerRef.current = window.setTimeout(triggerDismiss, remainingRef.current);
  }, [clearTimer, item.duration, triggerDismiss]);

  const pauseTimer = useCallback(() => {
    if (item.duration <= 0 || closedRef.current) return;
    clearTimer();
    remainingRef.current = Math.max(
      0,
      remainingRef.current - (performance.now() - startRef.current),
    );
    const bar = barRef.current;
    if (bar) {
      bar.style.transition = 'none';
      bar.style.transform = `scaleX(${remainingRef.current / item.duration})`;
    }
  }, [clearTimer, item.duration]);

  useEffect(() => {
    if (item.duration > 0) {
      const raf = requestAnimationFrame(startTimer);
      return () => {
        cancelAnimationFrame(raf);
        clearTimer();
      };
    }
    return clearTimer;
  }, [item.duration, startTimer, clearTimer]);

  return (
    <div
      className={`kc-toast-slot${item.collapsing ? ' is-collapsing' : ''}`}
    >
      <div
        role={item.type === 'error' ? 'alert' : 'status'}
        className={`kc-toast type-${item.type} style-keycap${item.leaving ? ' is-leaving' : ''}`}
        onMouseEnter={pauseTimer}
        onMouseLeave={startTimer}
      >
        <div className="kc-key-wrap" aria-hidden="true">
          <svg className="kc-ears" viewBox="0 0 28 8" fill="none">
            <path className="kc-ear-l" d="M3 8L6 1.5L10.5 8H3Z" fill="currentColor" />
            <path className="kc-ear-r" d="M25 8L22 1.5L17.5 8H25Z" fill="currentColor" />
          </svg>
          <span className="kc-key-ripple" />
          <div className="kc-key-cap">
            <ToastSvgIcon type={item.type} />
          </div>
        </div>

        <div className="kc-body">
          <div className="kc-title">{item.title}</div>
          {item.desc && <div className="kc-desc">{item.desc}</div>}
        </div>

        <div className="kc-right">
          {item.onUndo && (
            <button
              type="button"
              className="kc-undo-btn"
              onClick={() => {
                item.onUndo?.();
                triggerDismiss();
              }}
            >
              Hoàn tác
            </button>
          )}
          <div className="kc-corner-act">
            <span className="kc-kbd">{SHORTCUTS[item.type] || 'K'}</span>
            <button
              type="button"
              className="kc-close"
              aria-label="Đóng"
              onClick={triggerDismiss}
            >
              ×
            </button>
          </div>
        </div>

        {item.duration > 0 && <div ref={barRef} className="kc-progress" />}
      </div>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const locale = useContext(LocaleContext);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const seq = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) =>
      prev.map((item) => (item.id === id ? { ...item, leaving: true } : item)),
    );
    window.setTimeout(() => {
      setToasts((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, collapsing: true } : item,
        ),
      );
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 280);
    }, 180);
  }, []);

  const show = useCallback(
    ({ type = 'info', title, desc = '', duration, onUndo }: ShowToastOptions) => {
      const langIdx = locale === 'en' ? 1 : 0;
      const resolvedTitle = title?.trim() || DEFAULT_TITLES[type][langIdx];
      const resolvedDesc = desc.trim();
      if (!resolvedTitle && !resolvedDesc) return;
      const id = seq.current++;
      const durationMs =
        duration !== undefined ? duration : type === 'error' ? 5000 : 3500;
      setToasts((prev) => [
        ...prev.slice(-3),
        {
          id,
          type,
          title: resolvedTitle,
          desc: resolvedDesc,
          duration: durationMs,
          onUndo,
        },
      ]);
    },
    [locale],
  );

  const api = useMemo<ToastApi>(
    () => ({
      show,
      notify: (message, options) =>
        show({
          type: options?.tone ?? 'info',
          title: options?.title,
          desc: message,
          duration: options?.durationMs,
        }),
      add: (title, desc) => show({ type: 'add', title, desc }),
      edit: (title, desc) => show({ type: 'edit', title, desc }),
      remove: (title, desc, onUndo) =>
        show({ type: 'delete', title, desc, onUndo }),
      login: (title, desc) => show({ type: 'login', title, desc }),
      logout: (title, desc) => show({ type: 'logout', title, desc }),
      success: (desc, title) => show({ type: 'success', title, desc }),
      error: (desc, title) => show({ type: 'error', title, desc }),
      warning: (desc, title) => show({ type: 'warning', title, desc }),
      info: (desc, title) => show({ type: 'info', title, desc }),
      dismiss,
    }),
    [show, dismiss],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        id="toastStack"
        className="kc-toast-stack pos-top-right"
        aria-live="polite"
        aria-atomic="false"
      >
        {toasts.map((item) => (
          <ToastCard key={item.id} item={item} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

const NOOP_TOAST: ToastApi = {
  show: () => undefined,
  notify: () => undefined,
  add: () => undefined,
  edit: () => undefined,
  remove: () => undefined,
  login: () => undefined,
  logout: () => undefined,
  success: () => undefined,
  error: () => undefined,
  warning: () => undefined,
  info: () => undefined,
  dismiss: () => undefined,
};

export function useToast(): ToastApi {
  return useContext(ToastContext) ?? NOOP_TOAST;
}
