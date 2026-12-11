import { useEffect, useLayoutEffect, useRef, useState } from 'react';

type NumberedProps = {
  mode?: 'numbered';
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  disabled?: boolean;
  prevLabel?: string;
  nextLabel?: string;
};

type CursorProps = {
  mode: 'cursor';
  page: number;
  hasPrev: boolean;
  hasNext: boolean;
  onFirst: () => void;
  onNext: () => void;
  disabled?: boolean;
  prevLabel?: string;
  nextLabel?: string;
};

export type KeyCatPaginationProps = NumberedProps | CursorProps;

function getPaginationRange(
  current: number,
  total: number,
): (number | 'left-dots' | 'right-dots')[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  if (current <= 4) {
    return [1, 2, 3, 4, 5, 'right-dots', total];
  }
  if (current >= total - 3) {
    return [1, 'left-dots', total - 4, total - 3, total - 2, total - 1, total];
  }
  return [1, 'left-dots', current - 1, current, current + 1, 'right-dots', total];
}

function ArrowLeftSvg() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <line x1="19" y1="12" x2="5" y2="12" />
      <polyline points="12 19 5 12 12 5" />
    </svg>
  );
}

function ArrowRightSvg() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <line x1="5" y1="12" x2="19" y2="12" />
      <polyline points="12 5 19 12 12 19" />
    </svg>
  );
}

function PawDotsSvg() {
  return (
    <svg
      width="22"
      height="16"
      viewBox="0 0 26 16"
      fill="currentColor"
      aria-hidden="true"
    >
      <circle cx="5" cy="9" r="2.2" />
      <circle cx="13" cy="6.5" r="2.5" />
      <circle cx="21" cy="9" r="2.2" />
    </svg>
  );
}

function ArtisanCatMascotSvg() {
  return (
    <svg viewBox="0 0 44 36" width="44" height="36" fill="none">
      <g className="kc-cat-ear-l">
        <path
          d="M10 15L8 4.5L17.5 10.5Z"
          fill="var(--kc-pg-cat-body)"
          stroke="var(--kc-pg-cat-stroke)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M10.8 12.6L9.8 7.5L14.5 10.6Z"
          fill="var(--kc-pg-cat-ear-inner)"
        />
      </g>
      <g className="kc-cat-ear-r">
        <path
          d="M34 15L36 4.5L26.5 10.5Z"
          fill="var(--kc-pg-cat-body)"
          stroke="var(--kc-pg-cat-stroke)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M33.2 12.6L34.2 7.5L29.5 10.6Z"
          fill="var(--kc-pg-cat-ear-inner)"
        />
      </g>
      <path
        d="M9 21.5C9 14 14.5 9.5 22 9.5C29.5 9.5 35 14 35 21.5C35 27.5 30 30.5 22 30.5C14 30.5 9 27.5 9 21.5Z"
        fill="var(--kc-pg-cat-body)"
        stroke="var(--kc-pg-cat-stroke)"
        strokeWidth="2"
      />
      <ellipse cx="13.5" cy="23.5" rx="2.4" ry="1.3" fill="var(--kc-pg-cat-blush)" />
      <ellipse cx="30.5" cy="23.5" rx="2.4" ry="1.3" fill="var(--kc-pg-cat-blush)" />
      <g className="kc-cat-eyes">
        <circle cx="17" cy="20.5" r="1.8" fill="var(--kc-pg-cat-stroke)" />
        <circle cx="27" cy="20.5" r="1.8" fill="var(--kc-pg-cat-stroke)" />
        <circle cx="17.6" cy="19.9" r="0.6" fill="#FFFFFF" />
        <circle cx="27.6" cy="19.9" r="0.6" fill="#FFFFFF" />
      </g>
      <path d="M20.5 22.5H23.5L22 24Z" fill="#f18f4c" />
      <path
        d="M19.5 25C20.3 25.9 21.4 25.8 22 24.8C22.6 25.8 23.7 25.9 24.5 25"
        stroke="var(--kc-pg-cat-stroke)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <ellipse
        cx="14"
        cy="30.8"
        rx="3.4"
        ry="2.5"
        fill="var(--kc-pg-cat-body)"
        stroke="var(--kc-pg-cat-stroke)"
        strokeWidth="1.8"
      />
      <ellipse
        cx="30"
        cy="30.8"
        rx="3.4"
        ry="2.5"
        fill="var(--kc-pg-cat-body)"
        stroke="var(--kc-pg-cat-stroke)"
        strokeWidth="1.8"
      />
    </svg>
  );
}

export function KeyCatPagination(props: KeyCatPaginationProps) {
  const plateRef = useRef<HTMLDivElement>(null);
  const rowsRef = useRef<HTMLDivElement>(null);
  const mascotRef = useRef<HTMLDivElement>(null);
  const prevPageRef = useRef(props.page);
  const [catPos, setCatPos] = useState<{ left: number; top: number } | null>(
    null,
  );

  const hidden =
    props.mode === 'cursor'
      ? !props.hasPrev && !props.hasNext
      : props.totalPages <= 1;

  const updateCatPosition = (animateHop: boolean) => {
    const plate = plateRef.current;
    const row = rowsRef.current;
    const mascot = mascotRef.current;
    if (!plate || !row) return;
    const activeKey = row.querySelector<HTMLElement>('.kc-keycap.is-active');
    if (!activeKey) return;
    const plateRect = plate.getBoundingClientRect();
    const keyRect = activeKey.getBoundingClientRect();
    const left = keyRect.left - plateRect.left + keyRect.width / 2 - 22;
    const top = keyRect.top - plateRect.top - 31;
    setCatPos({ left, top });

    if (animateHop && mascot) {
      mascot.classList.remove('is-hopping');
      void mascot.offsetWidth;
      mascot.classList.add('is-hopping');
    }
  };

  useLayoutEffect(() => {
    if (hidden) return;
    const changed = prevPageRef.current !== props.page;
    prevPageRef.current = props.page;
    const raf = requestAnimationFrame(() => updateCatPosition(changed));
    return () => cancelAnimationFrame(raf);
  }, [props.page, props.mode, hidden]);

  useEffect(() => {
    if (hidden || !plateRef.current) return;
    const observer = new ResizeObserver(() => updateCatPosition(false));
    observer.observe(plateRef.current);
    return () => observer.disconnect();
  }, [hidden]);

  if (hidden) return null;

  const isCursor = props.mode === 'cursor';
  const prevText = props.prevLabel?.replace(/^←\s*/, '') || 'Prev';
  const nextText = props.nextLabel?.replace(/\s*→$/, '') || 'Next';

  return (
    <div className="kc-pagination-wrap">
      <div
        ref={plateRef}
        className="kc-kbd-plate"
        role="navigation"
        aria-label="Pagination"
      >
        <span className="kc-screw tl" aria-hidden="true" />
        <span className="kc-screw tr" aria-hidden="true" />
        <span className="kc-screw bl" aria-hidden="true" />
        <span className="kc-screw br" aria-hidden="true" />
        <span className="kc-plate-led" aria-hidden="true" />

        <div
          ref={mascotRef}
          className="kc-cat-mascot"
          aria-hidden="true"
          style={
            catPos
              ? { left: `${catPos.left}px`, top: `${catPos.top}px`, opacity: 1 }
              : { opacity: 0 }
          }
        >
          <div className="kc-cat-mascot-inner">
            <ArtisanCatMascotSvg />
          </div>
        </div>

        <div ref={rowsRef} className="kc-keys-row">
          {isCursor ? (
            <>
              <button
                type="button"
                className="kc-keycap kc-keycap-mod"
                disabled={props.disabled || !props.hasPrev}
                onClick={props.onFirst}
              >
                <ArrowLeftSvg />
                <span className="kc-mod-label">{prevText}</span>
              </button>

              <span className="kc-keycap is-active" aria-current="page">
                {props.page}
              </span>

              {props.hasNext && (
                <span className="kc-paw-ellipsis" aria-hidden="true">
                  <PawDotsSvg />
                </span>
              )}

              <button
                type="button"
                className="kc-keycap kc-keycap-mod"
                disabled={props.disabled || !props.hasNext}
                onClick={props.onNext}
              >
                <span className="kc-mod-label">{nextText}</span>
                <ArrowRightSvg />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="kc-keycap kc-keycap-mod"
                disabled={props.disabled || props.page <= 1}
                onClick={() => props.onPageChange(Math.max(1, props.page - 1))}
              >
                <ArrowLeftSvg />
                <span className="kc-mod-label">{prevText}</span>
              </button>

              {getPaginationRange(props.page, props.totalPages).map(
                (item, index) => {
                  if (item === 'left-dots' || item === 'right-dots') {
                    const delta = item === 'left-dots' ? -3 : 3;
                    const tooltip =
                      delta < 0 ? 'Lùi 3 trang' : 'Tiến 3 trang';
                    return (
                      <button
                        key={`${item}-${index}`}
                        type="button"
                        className="kc-paw-ellipsis"
                        data-tooltip={tooltip}
                        aria-label={tooltip}
                        disabled={props.disabled}
                        onClick={() =>
                          props.onPageChange(
                            Math.max(
                              1,
                              Math.min(props.totalPages, props.page + delta),
                            ),
                          )
                        }
                      >
                        <PawDotsSvg />
                      </button>
                    );
                  }
                  const active = item === props.page;
                  return (
                    <button
                      key={item}
                      type="button"
                      className={`kc-keycap${active ? ' is-active' : ''}`}
                      aria-current={active ? 'page' : undefined}
                      disabled={props.disabled}
                      onClick={() => props.onPageChange(item)}
                    >
                      {item}
                    </button>
                  );
                },
              )}

              <button
                type="button"
                className="kc-keycap kc-keycap-mod"
                disabled={props.disabled || props.page >= props.totalPages}
                onClick={() =>
                  props.onPageChange(
                    Math.min(props.totalPages, props.page + 1),
                  )
                }
              >
                <span className="kc-mod-label">{nextText}</span>
                <ArrowRightSvg />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
