import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { TbGripHorizontal } from 'react-icons/tb';
import { useT } from '../Locale';
import type { ShopItemDto } from '../cat-house/shop-context';
import type { CatBreed } from './PracticeKeyboard';

const POS_STORAGE_KEY = 'keycat-tappo-position';

type Position = { x: number; y: number };

function readInitialPos(): Position | null {
  try {
    const raw = localStorage.getItem(POS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Position>;
    if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
      return { x: parsed.x, y: parsed.y };
    }
  } catch {
    // Ignore storage errors.
  }
  return null;
}

function clampPos(pos: Position, width = 165, height = 140): Position {
  if (typeof window === 'undefined') return pos;
  const maxX = Math.max(8, window.innerWidth - width - 8);
  const maxY = Math.max(8, window.innerHeight - height - 8);
  return {
    x: Math.min(Math.max(8, pos.x), maxX),
    y: Math.min(Math.max(8, pos.y), maxY),
  };
}

export function DraggableTappo({
  tappoItem,
  fallbackBreed = 'mochi',
  pose,
  mood = 'normal',
  speech,
  correctCount,
}: {
  tappoItem?: ShopItemDto | null;
  fallbackBreed?: CatBreed;
  pose?: 'left' | 'right';
  mood?: 'normal' | 'excited' | 'error';
  speech?: string;
  correctCount: number;
}) {
  const t = useT();
  const [pos, setPos] = useState<Position | null>(readInitialPos);
  const [dragging, setDragging] = useState(false);
  const dragOffset = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const wrapRef = useRef<HTMLElement>(null);

  useEffect(() => {
    function onResize() {
      setPos((current) => (current ? clampPos(current) : null));
    }
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    if (!wrapRef.current) return;
    const rect = wrapRef.current.getBoundingClientRect();
    dragOffset.current = {
      dx: event.clientX - rect.left,
      dy: event.clientY - rect.top,
    };
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onPointerMove(event: PointerEvent<HTMLElement>) {
    if (!dragging) return;
    const next = clampPos({
      x: event.clientX - dragOffset.current.dx,
      y: event.clientY - dragOffset.current.dy,
    });
    setPos(next);
  }

  function onPointerUp(event: PointerEvent<HTMLElement>) {
    if (!dragging) return;
    setDragging(false);
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore if capture already released.
    }
    if (pos) {
      try {
        localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(pos));
      } catch {
        // Ignore storage errors.
      }
    }
  }

  const cfg = tappoItem?.config ?? {};
  const preset: CatBreed =
    cfg.preset === 'tabby' || cfg.preset === 'tuxedo' || cfg.preset === 'mochi'
      ? cfg.preset
      : fallbackBreed;

  // Custom cutout sprite URLs if configured by Admin
  const idleUrl = typeof cfg.idleUrl === 'string' ? cfg.idleUrl : '';
  const leftTapUrl = typeof cfg.leftTapUrl === 'string' ? cfg.leftTapUrl : '';
  const rightTapUrl = typeof cfg.rightTapUrl === 'string' ? cfg.rightTapUrl : '';
  const excitedUrl = typeof cfg.excitedUrl === 'string' ? cfg.excitedUrl : '';
  const errorUrl = typeof cfg.errorUrl === 'string' ? cfg.errorUrl : '';

  let customSprite = '';
  if (mood === 'error' && errorUrl) customSprite = errorUrl;
  else if (pose === 'left' && leftTapUrl) customSprite = leftTapUrl;
  else if (pose === 'right' && rightTapUrl) customSprite = rightTapUrl;
  else if (mood === 'excited' && excitedUrl) customSprite = excitedUrl;
  else if (idleUrl) customSprite = idleUrl;

  const style = pos
    ? { left: `${pos.x}px`, top: `${pos.y}px`, right: 'auto', bottom: 'auto' }
    : undefined;

  return (
    <aside
      ref={wrapRef}
      className={`kc-draggable-tappo${dragging ? ' is-dragging' : ''}`}
      data-cat={preset}
      data-pose={pose}
      data-mood={mood}
      style={style}
      aria-label={t('tappoCompanion')}
      title={t('practiceDragTappo')}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      {speech && (
        <span className="kc-tappo-speech" aria-live="polite">
          {speech}
        </span>
      )}

      <span className="kc-tappo-drag-hint" aria-hidden="true">
        <TbGripHorizontal size={14} />
      </span>

      {customSprite ? (
        <img
          src={customSprite}
          alt=""
          draggable={false}
          className={`kc-tappo-cutout-img${
            pose === 'left'
              ? ' is-left'
              : pose === 'right'
                ? ' is-right'
                : ''
          }`}
        />
      ) : (
        <svg
          className={`kc-bongo-cutout${
            pose === 'left' ? ' is-left-down' : ''
          }${pose === 'right' ? ' is-right-down' : ''}`}
          viewBox="0 0 170 118"
          fill="none"
          aria-hidden="true"
        >
          {/* Cat Body & Head (Transparent Cutout — No Card Background) */}
          <g className="kc-bongo-head">
            <path
              d="M40 90 C40 66, 52 54, 82 54 C112 54, 124 66, 124 90 Z"
              fill="var(--cat-fur)"
              stroke="var(--cat-stroke)"
              strokeWidth="2.2"
            />
            <path
              d="M46 42 L51 16 L67 30 H97 L113 16 L118 42 C124 50, 124 62, 118 70 C111 79, 98 83, 82 83 C66 83, 53 79, 46 70 C40 62, 40 50, 46 42 Z"
              fill="var(--cat-fur)"
              stroke="var(--cat-stroke)"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <path d="M51 36 L54 23 L63 31 Z" fill="var(--cat-pad)" />
            <path d="M113 36 L110 23 L101 31 Z" fill="var(--cat-pad)" />
            <path
              d="M76 31 L77 38 M82 30 L82 39 M88 31 L87 38"
              stroke="var(--cat-stripe)"
              strokeWidth="2.4"
              strokeLinecap="round"
              opacity="0.78"
            />
            <ellipse
              cx="56"
              cy="61"
              rx="5"
              ry="2.8"
              fill="var(--cat-pad)"
              opacity="0.65"
            />
            <ellipse
              cx="108"
              cy="61"
              rx="5"
              ry="2.8"
              fill="var(--cat-pad)"
              opacity="0.65"
            />

            {mood === 'normal' && (
              <g>
                <circle cx="66" cy="54" r="3.6" fill="#0F2742" />
                <circle cx="67.2" cy="52.6" r="1.2" fill="#FFFFFF" />
                <circle cx="98" cy="54" r="3.6" fill="#0F2742" />
                <circle cx="99.2" cy="52.6" r="1.2" fill="#FFFFFF" />
                <path
                  d="M77 61 Q82 65 87 61"
                  stroke="#DC6B51"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
              </g>
            )}

            {mood === 'excited' && (
              <g>
                <path
                  d="M61 54 Q66 47 71 54"
                  stroke="#0F2742"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
                <path
                  d="M93 54 Q98 47 103 54"
                  stroke="#0F2742"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
                <path d="M76 60 Q82 68 88 60 Z" fill="#DC6B51" />
                <circle cx="40" cy="24" r="2.4" fill="#F59E0B" />
                <circle cx="126" cy="22" r="2.6" fill="#3B82F6" />
              </g>
            )}

            {mood === 'error' && (
              <g>
                <circle
                  cx="66"
                  cy="54"
                  r="4.5"
                  fill="#FFFFFF"
                  stroke="#0F2742"
                  strokeWidth="2"
                />
                <circle cx="66" cy="54" r="1.6" fill="#0F2742" />
                <circle
                  cx="98"
                  cy="54"
                  r="4.5"
                  fill="#FFFFFF"
                  stroke="#0F2742"
                  strokeWidth="2"
                />
                <circle cx="98" cy="54" r="1.6" fill="#0F2742" />
                <circle cx="82" cy="63" r="2.8" fill="#DC6B51" />
                <path
                  d="M115 44 Q119 49 115 53 Q111 49 115 44 Z"
                  fill="#38BDF8"
                />
              </g>
            )}
          </g>

          {/* Mini Keyboard & Mouse Cutout */}
          <polygon
            points="22,86 106,80 112,102 18,108"
            fill="#1E293B"
            stroke="#475569"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path
            d="M28 91 L98 86 M27 96 L101 91 M26 101 L104 96"
            stroke="#94A3B8"
            strokeWidth="2.4"
            strokeDasharray="6 4"
            strokeLinecap="round"
          />
          <ellipse
            cx="136"
            cy="94"
            rx="14"
            ry="9"
            fill="#334155"
            stroke="#64748B"
            strokeWidth="1.4"
          />
          <rect x="134.5" y="88" width="3" height="4" rx="1.5" fill="#3B82F6" />

          {/* Left Paw */}
          <g className="kc-bongo-l-up">
            <ellipse
              cx="44"
              cy="70"
              rx="11"
              ry="9"
              transform="rotate(-18 44 70)"
              fill="var(--cat-sock)"
              stroke="var(--cat-stroke)"
              strokeWidth="2.2"
            />
            <circle cx="42" cy="68" r="2" fill="var(--cat-pad)" />
            <circle cx="47" cy="67" r="2" fill="var(--cat-pad)" />
          </g>
          <g className="kc-bongo-l-down">
            <ellipse
              cx="52"
              cy="91"
              rx="12"
              ry="8"
              transform="rotate(8 52 91)"
              fill="var(--cat-sock)"
              stroke="var(--cat-stroke)"
              strokeWidth="2.2"
            />
          </g>

          {/* Right Paw */}
          <g className="kc-bongo-r-up">
            <ellipse
              cx="122"
              cy="68"
              rx="11"
              ry="9"
              transform="rotate(18 122 68)"
              fill="var(--cat-sock)"
              stroke="var(--cat-stroke)"
              strokeWidth="2.2"
            />
            <circle cx="120" cy="66" r="2" fill="var(--cat-pad)" />
            <circle cx="125" cy="67" r="2" fill="var(--cat-pad)" />
          </g>
          <g className="kc-bongo-r-down">
            <ellipse
              cx="126"
              cy="91"
              rx="12"
              ry="8"
              transform="rotate(-8 126 91)"
              fill="var(--cat-sock)"
              stroke="var(--cat-stroke)"
              strokeWidth="2.2"
            />
          </g>

          {/* Tap Sparks */}
          <g className="kc-bongo-spark kc-bongo-spark-l">
            <path
              d="M38 86 L31 82 M42 82 L39 75 M62 84 L67 78"
              stroke="#3B82F6"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
          <g className="kc-bongo-spark kc-bongo-spark-r">
            <path
              d="M138 82 L145 77 M128 80 L130 73 M114 84 L110 78"
              stroke="#F97316"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
        </svg>
      )}

      <div className="kc-tappo-counter font-mono-typing">
        <strong>{correctCount}</strong>
        <span className="sr-only">{t('tappoCorrectPreview')}</span>
      </div>
    </aside>
  );
}
