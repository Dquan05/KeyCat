import { useState } from 'react';
import {
  TbFish,
  TbFlame,
  TbGauge,
  TbGripHorizontal,
  TbPhoto,
  TbStopwatch,
  TbTarget,
} from 'react-icons/tb';
import { useT } from '../Locale';
import { TappoAvatar } from '../cat-house/TappoAvatar';
import type { ShopCategory } from '../cat-house/shop-context';
import { AdminStatusBadge } from './admin-ui';

type TappoPreviewState = 'idle' | 'left' | 'right' | 'excited' | 'error';

export type ShopItemPreviewDraft = {
  key: string;
  category: ShopCategory;
  name: string;
  description: string;
  price: number;
  sortOrder: number;
  active: boolean;
  config: Record<string, string>;
};

function escapeCssUrl(url: string): string {
  return url.replace(/"/g, '\\"');
}

function resolveCatPreset(raw?: string): 'mochi' | 'tabby' | 'tuxedo' {
  if (raw === 'tabby' || raw === 'tuxedo') return raw;
  return 'mochi';
}

function MiniPawSvg({ mirrored = false }: { mirrored?: boolean }) {
  return (
    <svg viewBox="0 0 100 155" fill="none" className="kc-preview-paw-svg">
      <path
        d="M22 152 C20 118, 19 84, 22 58 C23 34, 31 19, 40 18 C44 12, 56 12, 60 18 C69 19, 77 34, 78 58 C81 84, 80 118, 78 152 Z"
        fill="var(--cat-fur)"
        stroke="var(--cat-stroke)"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      <path
        d="M23 56 C24 34, 32 19, 40 18 C44 12, 56 12, 60 18 C68 19, 76 34, 77 56 C65 62, 35 62, 23 56 Z"
        fill="var(--cat-sock)"
        opacity="0.92"
      />
      <path
        d={
          mirrored
            ? 'M77 90 C67 86, 59 86, 53 90 M78 106 C66 102, 57 102, 49 106'
            : 'M23 90 C33 86, 41 86, 47 90 M22 106 C34 102, 43 102, 51 106'
        }
        stroke="var(--cat-stripe)"
        strokeWidth="4.5"
        strokeLinecap="round"
        opacity="0.82"
      />
      <rect
        x="20"
        y="132"
        width="60"
        height="10"
        rx="5"
        fill="var(--cat-cuff)"
        opacity="0.88"
      />
      <ellipse cx="30" cy="38" rx="4.4" ry="5.4" fill="var(--cat-pad)" opacity="0.88" />
      <ellipse cx="43" cy="30" rx="4.6" ry="5.8" fill="var(--cat-pad)" opacity="0.88" />
      <ellipse cx="57" cy="30" rx="4.6" ry="5.8" fill="var(--cat-pad)" opacity="0.88" />
      <ellipse cx="70" cy="38" rx="4.4" ry="5.4" fill="var(--cat-pad)" opacity="0.88" />
      <path
        d="M36 54 C36 45, 64 45, 64 54 C66 62, 57 67, 50 64 C43 67, 34 62, 36 54 Z"
        fill="var(--cat-pad)"
        opacity="0.9"
      />
    </svg>
  );
}

function MiniTappoSvg({ state }: { state: TappoPreviewState }) {
  const mood =
    state === 'excited' ? 'excited' : state === 'error' ? 'error' : 'normal';
  const leftDown = state === 'left';
  const rightDown = state === 'right';

  return (
    <svg viewBox="0 0 170 118" fill="none" className="kc-preview-tappo-svg">
      <g>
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
        <ellipse cx="56" cy="61" rx="5" ry="2.8" fill="var(--cat-pad)" opacity="0.65" />
        <ellipse cx="108" cy="61" rx="5" ry="2.8" fill="var(--cat-pad)" opacity="0.65" />

        {mood === 'normal' && (
          <g>
            <circle cx="66" cy="54" r="3.6" fill="#252E3F" />
            <circle cx="67.2" cy="52.6" r="1.2" fill="#FFFFFF" />
            <circle cx="98" cy="54" r="3.6" fill="#252E3F" />
            <circle cx="99.2" cy="52.6" r="1.2" fill="#FFFFFF" />
            <path
              d="M77 61 Q82 65 87 61"
              stroke="#D97335"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </g>
        )}
        {mood === 'excited' && (
          <g>
            <path
              d="M61 54 Q66 47 71 54"
              stroke="#252E3F"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <path
              d="M93 54 Q98 47 103 54"
              stroke="#252E3F"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <path d="M76 60 Q82 68 88 60 Z" fill="#D97335" />
            <circle cx="40" cy="24" r="2.6" fill="#F59E0B" />
            <circle cx="126" cy="22" r="2.8" fill="#F59C5E" />
          </g>
        )}
        {mood === 'error' && (
          <g>
            <path
              d="M62 50 L70 58 M70 50 L62 58 M94 50 L102 58 M102 50 L94 58"
              stroke="#DC2626"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <circle cx="82" cy="63" r="3.2" fill="#DC2626" />
          </g>
        )}

        {/* Left & Right Paws */}
        <ellipse
          cx="54"
          cy={leftDown ? 94 : 83}
          rx="12"
          ry="9"
          fill="var(--cat-sock)"
          stroke="var(--cat-stroke)"
          strokeWidth="2.1"
        />
        <ellipse
          cx="110"
          cy={rightDown ? 94 : 83}
          rx="12"
          ry="9"
          fill="var(--cat-sock)"
          stroke="var(--cat-stroke)"
          strokeWidth="2.1"
        />
      </g>
    </svg>
  );
}

const MINI_KBD_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';'],
  ['Z', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.', '/'],
];

function ThemeTypingScreenPreview({ cfg }: { cfg: Record<string, string> }) {
  const t = useT();
  const isDark = cfg.mode === 'dark';
  const bg = cfg.background || (isDark ? '#0b1220' : '#f8fafc');
  const surface = cfg.surface || (isDark ? '#172638' : '#ffffff');
  const surfaceMuted = cfg.surfaceMuted || (isDark ? '#1e3148' : '#f1f5f9');
  const text = cfg.text || (isDark ? '#e2e8f0' : '#334155');
  const accent = cfg.accent || (isDark ? '#3b82f6' : '#2563eb');
  const accentWarm = cfg.accentWarm || '#dc6b51';
  const bgImage = (cfg.backgroundImageUrl || '').trim();

  const scrim = isDark
    ? 'linear-gradient(180deg, rgba(7,12,24,0.62), rgba(7,12,24,0.72))'
    : 'linear-gradient(180deg, rgba(248,250,252,0.58), rgba(248,250,252,0.72))';

  return (
    <div
      className="kc-preview-screen kc-preview-screen--theme"
      style={{
        backgroundColor: bg,
        backgroundImage: bgImage
          ? `${scrim}, url("${escapeCssUrl(bgImage)}")`
          : undefined,
        backgroundSize: bgImage ? 'cover' : undefined,
        backgroundPosition: bgImage ? 'center' : undefined,
        color: text,
      }}
    >
      {/* Mini Topbar */}
      <div
        className="kc-preview-topbar"
        style={{
          background: bgImage
            ? isDark
              ? 'rgba(15,23,42,0.72)'
              : 'rgba(255,255,255,0.76)'
            : surface,
          borderColor: surfaceMuted,
        }}
      >
        <div className="kc-preview-topbar__brand">
          <span
            className="kc-preview-brand-dot"
            style={{ background: accentWarm }}
          />
          <span>KeyCat · Practice</span>
        </div>
        <div className="kc-preview-topbar__pills">
          <span
            className="kc-preview-chip"
            style={{ background: surfaceMuted, color: text }}
          >
            {isDark ? 'Dark' : 'Light'}
          </span>
          <span
            className="kc-preview-chip"
            style={{
              background: bgImage ? accent : surfaceMuted,
              color: bgImage ? '#ffffff' : text,
            }}
          >
            <TbPhoto size={11} aria-hidden="true" />
            <span>
              {bgImage
                ? t('adminShopPreviewWithBg')
                : t('adminShopPreviewNoBg')}
            </span>
          </span>
        </div>
      </div>

      {/* Practice Layout: Left Metrics Rail + Center Typing Stage */}
      <div className="kc-preview-practice-body">
        <div className="kc-preview-metrics">
          {[
            { icon: TbGauge, label: 'WPM', val: '68', highlight: false },
            { icon: TbTarget, label: 'ACC', val: '98%', highlight: false },
            { icon: TbStopwatch, label: 'TIME', val: '24s', highlight: false },
            { icon: TbFlame, label: 'COMBO', val: '14', highlight: true },
          ].map(({ icon: Icon, label, val, highlight }) => (
            <div
              key={label}
              className="kc-preview-metric-tile"
              style={{
                background: surface,
                borderColor: highlight ? accentWarm : surfaceMuted,
              }}
            >
              <span className="kc-preview-metric-label">
                <Icon
                  size={10}
                  style={{ color: highlight ? accentWarm : accent }}
                />
                {label}
              </span>
              <strong
                className="font-mono-typing"
                style={{ color: highlight ? accentWarm : text }}
              >
                {val}
              </strong>
            </div>
          ))}
        </div>

        <div className="kc-preview-center-col">
          {/* Dock & Progress */}
          <div
            className="kc-preview-dock"
            style={{ background: surface, borderColor: surfaceMuted }}
          >
            <div
              className="kc-preview-progress-track"
              style={{ background: surfaceMuted }}
            >
              <div
                className="kc-preview-progress-fill"
                style={{ width: '62%', background: accent }}
              />
            </div>
            <div className="kc-preview-dock-dots">
              <span style={{ background: accent }} />
              <span style={{ background: surfaceMuted }} />
              <span style={{ background: accentWarm }} />
            </div>
          </div>

          {/* Typing Box */}
          <div
            className="kc-preview-typing-box font-mono-typing"
            style={{
              background: surface,
              borderColor: accent,
              color: text,
            }}
          >
            <span style={{ opacity: 0.92 }}>The quick brown </span>
            <span
              style={{
                color: accentWarm,
                background: `${accentWarm}26`,
                borderRadius: '3px',
                padding: '0 2px',
              }}
            >
              f
            </span>
            <span
              className="kc-preview-cursor-char"
              style={{
                borderBottomColor: accent,
                background: `${accent}29`,
                color: text,
              }}
            >
              o
            </span>
            <span style={{ opacity: 0.48 }}>x jumps over the lazy cat</span>
          </div>

          {/* Mini 3D Keyboard */}
          <div
            className="kc-preview-kbd"
            style={{ background: surfaceMuted, borderColor: surface }}
          >
            {MINI_KBD_ROWS.map((row, rowIdx) => (
              <div key={rowIdx} className="kc-preview-kbd-row">
                {row.map((key) => {
                  const isTarget = key === 'O';
                  const isWarm = key === 'F' || key === 'J';
                  return (
                    <span
                      key={key}
                      className="kc-preview-key font-mono-typing"
                      style={{
                        background: isTarget ? accent : surface,
                        color: isTarget ? '#ffffff' : text,
                        borderColor: isWarm ? accentWarm : 'transparent',
                      }}
                    >
                      {key}
                    </span>
                  );
                })}
              </div>
            ))}
            <div className="kc-preview-kbd-row">
              <span
                className="kc-preview-key kc-preview-key--space"
                style={{ background: surface, color: text }}
              >
                space
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function TappoPracticeScreenPreview({ cfg }: { cfg: Record<string, string> }) {
  const t = useT();
  const [state, setState] = useState<TappoPreviewState>('idle');
  const preset = resolveCatPreset(cfg.preset);

  const spriteByState: Record<TappoPreviewState, string> = {
    idle: cfg.idleUrl || '',
    left: cfg.leftTapUrl || cfg.idleUrl || '',
    right: cfg.rightTapUrl || cfg.idleUrl || '',
    excited: cfg.excitedUrl || cfg.idleUrl || '',
    error: cfg.errorUrl || cfg.idleUrl || '',
  };

  const speechByState: Record<TappoPreviewState, string> = {
    idle: 'KeyCat!',
    left: 'Tap!',
    right: 'Clack!',
    excited: 'Combo x15!',
    error: 'Oops!',
  };

  const activeSprite = spriteByState[state];

  return (
    <div className="kc-preview-tappo-wrap">
      <div className="kc-preview-screen kc-preview-screen--tappo">
        {/* Subtle Typing Screen Context Backdrop */}
        <div className="kc-preview-backdrop-typing">
          <div className="kc-preview-backdrop-line font-mono-typing">
            <span>fast typing with </span>
            <strong>Tappo</strong>
            <span> ...</span>
          </div>
          <div className="kc-preview-backdrop-kbd">
            {MINI_KBD_ROWS.slice(0, 2).map((row, idx) => (
              <div key={idx} className="kc-preview-kbd-row">
                {row.map((k) => (
                  <span key={k} className="kc-preview-key kc-preview-key--dim">
                    {k}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>

        {/* Draggable Tappo Companion Overlay */}
        <div
          className="kc-preview-tappo-companion"
          data-cat={preset}
          data-pose={state === 'left' || state === 'right' ? state : undefined}
        >
          <span className="kc-preview-tappo-speech">{speechByState[state]}</span>
          <span className="kc-preview-tappo-grip" aria-hidden="true">
            <TbGripHorizontal size={12} />
          </span>
          {activeSprite ? (
            <img
              src={activeSprite}
              alt=""
              className="kc-preview-tappo-img"
              draggable={false}
            />
          ) : (
            <MiniTappoSvg state={state} />
          )}
        </div>
      </div>

      {/* State Switcher Pills */}
      <div
        className="kc-preview-state-pills"
        role="tablist"
        aria-label={t('shopCategoryTappo')}
      >
        {(
          [
            ['idle', 'adminShopStateIdle'],
            ['left', 'adminShopStateLeft'],
            ['right', 'adminShopStateRight'],
            ['excited', 'adminShopStateExcited'],
            ['error', 'adminShopStateError'],
          ] as const
        ).map(([key, labelKey]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={state === key}
            className={`kc-preview-state-pill${state === key ? ' is-active' : ''}`}
            onClick={() => setState(key)}
          >
            {t(labelKey)}
          </button>
        ))}
      </div>
    </div>
  );
}

function PawsKeyboardScreenPreview({ cfg }: { cfg: Record<string, string> }) {
  const preset = resolveCatPreset(cfg.preset);
  const leftUrl = (cfg.leftPawUrl || '').trim();
  const rightUrl = (cfg.rightPawUrl || '').trim();

  return (
    <div
      className="kc-preview-screen kc-preview-screen--paws"
      data-cat={preset}
    >
      <div className="kc-preview-paws-kbd">
        {MINI_KBD_ROWS.map((row, idx) => (
          <div key={idx} className="kc-preview-kbd-row">
            {row.map((key) => {
              const isTarget = key === 'K';
              const isHome = key === 'F' || key === 'J';
              return (
                <span
                  key={key}
                  className={`kc-preview-key font-mono-typing${
                    isTarget ? ' is-target' : ''
                  }${isHome ? ' is-home' : ''}`}
                >
                  {key}
                </span>
              );
            })}
          </div>
        ))}
        <div className="kc-preview-kbd-row">
          <span className="kc-preview-key kc-preview-key--space">space</span>
        </div>

        {/* Left & Right Cat Paws Overlay */}
        <div className="kc-preview-paws-overlay" aria-hidden="true">
          <div className="kc-preview-paw kc-preview-paw--left">
            {leftUrl ? (
              <img src={leftUrl} alt="" className="kc-preview-paw-img" />
            ) : (
              <MiniPawSvg />
            )}
          </div>
          <div className="kc-preview-paw kc-preview-paw--right">
            {rightUrl ? (
              <img src={rightUrl} alt="" className="kc-preview-paw-img" />
            ) : (
              <MiniPawSvg mirrored />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function AvatarScreensPreview({
  draft,
}: {
  draft: ShopItemPreviewDraft;
}) {
  const t = useT();
  const imageUrl = (draft.config.imageUrl || '').trim();

  return (
    <div className="kc-preview-screen kc-preview-screen--avatar">
      {/* Context 1: Workspace Topbar Account Pill */}
      <div className="kc-preview-avatar-topbar">
        <div className="kc-preview-topbar__brand">
          <span className="kc-preview-brand-dot" />
          <span>KeyCat</span>
        </div>
        <div className="kc-preview-account-pill">
          <span className="kc-preview-account-avatar">
            <img
              src={imageUrl || '/brand/mascot.webp'}
              alt=""
              onError={(e) => {
                e.currentTarget.src = '/brand/mascot.webp';
              }}
            />
          </span>
          <span className="kc-preview-account-name">keycat_pro</span>
        </div>
      </div>

      {/* Context 2: Profile / Cat House Spotlight */}
      <div className="kc-preview-avatar-profile">
        <div className="kc-preview-avatar-frame">
          <TappoAvatar avatarUrl={imageUrl} />
        </div>
        <div className="kc-preview-avatar-info">
          <strong>{draft.name || t('adminShopDisplayName')}</strong>
          <span className="kc-admin-list-sub font-mono-typing">@keycat_pro</span>
          <p className="kc-admin-list-sub" style={{ margin: '0.25rem 0 0' }}>
            {draft.description || t('adminShopShortDesc')}
          </p>
        </div>
      </div>
    </div>
  );
}

export function ShopItemScreenPreview({
  draft,
  categoryLabel,
}: {
  draft: ShopItemPreviewDraft;
  categoryLabel: string;
}) {
  const t = useT();

  const screenTitleKey =
    draft.category === 'THEME'
      ? 'adminShopPreviewTypingScreen'
      : draft.category === 'TAPPO'
        ? 'adminShopPreviewTappoScreen'
        : draft.category === 'PAWS'
          ? 'adminShopPreviewPawsScreen'
          : 'adminShopPreviewAvatarScreen';

  return (
    <aside className="kc-shop-live-preview">
      <div className="kc-shop-live-preview__header">
        <span className="kc-shop-live-preview__tag">{t(screenTitleKey)}</span>
        <AdminStatusBadge status={draft.active ? 'ON' : 'OFF'} />
      </div>

      <div className="kc-shop-live-preview__stage">
        {draft.category === 'THEME' && (
          <ThemeTypingScreenPreview cfg={draft.config} />
        )}
        {draft.category === 'TAPPO' && (
          <TappoPracticeScreenPreview cfg={draft.config} />
        )}
        {draft.category === 'PAWS' && (
          <PawsKeyboardScreenPreview cfg={draft.config} />
        )}
        {draft.category === 'AVATAR' && <AvatarScreensPreview draft={draft} />}
      </div>

      {/* Compact Item Summary Bar */}
      <div className="kc-shop-live-preview__meta">
        <div className="kc-shop-live-preview__meta-main">
          <span className="kc-admin-id-pill">{categoryLabel}</span>
          <strong>{draft.name || t('adminShopDisplayName')}</strong>
          <span className="kc-admin-list-sub font-mono-typing">
            {draft.key || 'item-key'}
          </span>
        </div>
        <div className="kc-shop-live-preview__meta-right">
          <strong className="kc-shop-live-preview__price">
            <TbFish size={15} aria-hidden="true" />
            {draft.price} {t('fish')}
          </strong>
          <span className="kc-admin-list-sub font-mono-typing">
            #{draft.sortOrder}
          </span>
        </div>
      </div>
    </aside>
  );
}
