import { useEffect, useRef, useState, type MouseEvent } from 'react';
import {
  TbArrowRight,
  TbBook2,
  TbCat,
  TbCheck,
  TbClipboardCheck,
  TbCompass,
  TbKeyboard,
  TbMoon,
  TbRotateClockwise,
  TbSparkles,
  TbStopwatch,
  TbSun,
  TbTrophy,
  TbVolume,
  TbVolumeOff,
} from 'react-icons/tb';
import { Link } from 'react-router';
import { useT } from '../Locale';
import { playMechanicalSound } from '../lib/key-sound';
import { Button } from './ui/Button';
import { Card } from './ui/Card';
import { WalkingCatWidget } from './WalkingCatWidget';

type DemoMode = 'home' | 'vi' | 'en' | 'code';

const DEMO_PROMPTS: Record<DemoMode, string[]> = {
  home: ['asdf jkl asdf jkl', 'fjfj dkdk slsl a;a;'],
  vi: [
    'Mèo con ngồi bên cửa sổ ngắm trăng tròn và luyện gõ mười ngón mỗi tối.',
    'Luyện gõ đều đặn mỗi ngày giúp tăng tốc độ làm việc và giảm mỏi tay rõ rệt.',
  ],
  en: [
    'The clever cat types swiftly under the glowing moonlight without missing a key.',
    'Practice ten minutes every day to build muscle memory and boost typing speed.',
  ],
  code: [
    'const keyCat = { speed: 120, accuracy: 99.5, theme: "dark" };',
    'function calcWpm(chars, mins) { return Math.round(chars / 5 / mins); }',
  ],
};

const LANDING_STARS = Array.from({ length: 56 }, (_, idx) => ({
  id: idx,
  size: `${(idx % 3) * 0.75 + 1.1}px`,
  top: `${((idx * 29 + 7) % 90) + 2}%`,
  left: `${((idx * 47 + 11) % 96) + 2}%`,
  dur: `${2.6 + (idx % 5) * 0.65}s`,
  delay: `${(idx % 6) * 0.55}s`,
}));

function HeroInteractiveCat({
  soundEnabled,
}: {
  soundEnabled: boolean;
}) {
  const t = useT();
  const [leftActive, setLeftActive] = useState(false);
  const [rightActive, setRightActive] = useState(false);
  const [tilt, setTilt] = useState('');
  const leftTimer = useRef<number | null>(null);
  const rightTimer = useRef<number | null>(null);

  function triggerPaw(side: 'left' | 'right') {
    if (soundEnabled) playMechanicalSound('thock', false);
    if (side === 'left') {
      setLeftActive(true);
      if (leftTimer.current) window.clearTimeout(leftTimer.current);
      leftTimer.current = window.setTimeout(() => setLeftActive(false), 130);
    } else {
      setRightActive(true);
      if (rightTimer.current) window.clearTimeout(rightTimer.current);
      rightTimer.current = window.setTimeout(() => setRightActive(false), 130);
    }
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 'f') triggerPaw('left');
      else if (key === 'j') triggerPaw('right');
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (leftTimer.current) window.clearTimeout(leftTimer.current);
      if (rightTimer.current) window.clearTimeout(rightTimer.current);
    };
  }, [soundEnabled]);

  function onMouseMove(event: MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    setTilt(
      `perspective(900px) rotateY(${(x * 8).toFixed(2)}deg) rotateX(${(-y * 8).toFixed(2)}deg)`,
    );
  }

  return (
    <div className="kc-hero-visual">
      <div className="kc-hero-halo" aria-hidden="true" />
      <div className="kc-hero-float-badge kc-hero-float-badge--tl">
        <span className="kc-float-icon kc-float-icon--terra">
          <TbKeyboard size={18} aria-hidden="true" />
        </span>
        <div>
          <small>Layout</small>
          <strong>US QWERTY</strong>
        </div>
      </div>

      <div className="kc-hero-float-badge kc-hero-float-badge--br">
        <span className="kc-float-icon kc-float-icon--blue">
          <TbSparkles size={18} aria-hidden="true" />
        </span>
        <div>
          <small>KeyCat</small>
          <strong>10 Fingers</strong>
        </div>
      </div>

      <div
        className="kc-hero-cat-card"
        style={tilt ? { transform: tilt } : undefined}
        onMouseMove={onMouseMove}
        onMouseLeave={() => setTilt('')}
      >
        <svg
          viewBox="0 0 360 320"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="kc-hero-cat-svg"
          aria-hidden="true"
        >
          <ellipse cx="180" cy="248" rx="125" ry="26" fill="#2563EB" opacity="0.22" />
          <path
            className="kc-cat-tail"
            d="M242 200 C286 196, 304 156, 286 132 C275 117, 256 125, 260 139"
            stroke="#DC6B51"
            strokeWidth="14"
            strokeLinecap="round"
            fill="none"
          />
          <rect x="114" y="128" width="132" height="106" rx="52" fill="#F8FAFC" />
          <path
            d="M115 186 C115 162, 134 150, 180 150 C226 150, 245 162, 245 186 L245 224 C245 234, 236 240, 224 240 L136 240 C124 240, 115 234, 115 224 Z"
            fill="#1E3A5F"
          />
          <line x1="166" y1="158" x2="166" y2="186" stroke="#F8FAFC" strokeWidth="3" strokeLinecap="round" />
          <line x1="194" y1="158" x2="194" y2="186" stroke="#F8FAFC" strokeWidth="3" strokeLinecap="round" />
          <ellipse cx="180" cy="112" rx="64" ry="54" fill="#F8FAFC" />
          <path d="M126 88 C134 62, 162 56, 178 60 C172 78, 152 96, 126 88 Z" fill="#DC6B51" />
          <path d="M234 92 C226 68, 206 60, 194 62 C202 78, 214 92, 234 92 Z" fill="#334155" />
          <polygon points="124,84 118,40 154,64" fill="#DC6B51" stroke="#F8FAFC" strokeWidth="4" strokeLinejoin="round" />
          <polygon points="130,76 127,51 146,66" fill="#FDE2D8" />
          <polygon points="236,84 242,40 206,64" fill="#334155" stroke="#F8FAFC" strokeWidth="4" strokeLinejoin="round" />
          <polygon points="230,76 233,51 214,66" fill="#FDE2D8" />
          <path d="M116 112 C116 64, 244 64, 244 112" stroke="#2563EB" strokeWidth="6" strokeLinecap="round" fill="none" />
          <rect x="108" y="98" width="14" height="32" rx="7" fill="#2563EB" />
          <rect x="238" y="98" width="14" height="32" rx="7" fill="#2563EB" />
          <circle cx="156" cy="114" r="7" fill="#0F172A" />
          <circle cx="158.5" cy="111.5" r="2.3" fill="#FFFFFF" />
          <circle cx="204" cy="114" r="7" fill="#0F172A" />
          <circle cx="206.5" cy="111.5" r="2.3" fill="#FFFFFF" />
          <ellipse cx="141" cy="126" rx="8" ry="4.5" fill="#DC6B51" opacity="0.35" />
          <ellipse cx="219" cy="126" rx="8" ry="4.5" fill="#DC6B51" opacity="0.35" />
          <polygon points="176,122 184,122 180,127" fill="#DC6B51" />
          <path d="M172 130 Q176 135 180 129 Q184 135 188 130" stroke="#0F172A" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          <line x1="112" y1="118" x2="132" y2="120" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
          <line x1="114" y1="128" x2="132" y2="127" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
          <line x1="228" y1="120" x2="248" y2="118" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
          <line x1="228" y1="127" x2="246" y2="128" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
          <rect x="66" y="218" width="228" height="44" rx="12" fill="#0B1220" stroke="#2563EB" strokeWidth="2.5" />
          <rect className={`kc-hero-key${leftActive ? ' is-lit' : ''}`} x="80" y="227" width="18" height="10" rx="3" fill="#DC6B51" />
          <rect className="kc-hero-key" x="103" y="227" width="18" height="10" rx="3" fill="#334155" />
          <rect className={`kc-hero-key${leftActive ? ' is-lit' : ''}`} x="126" y="227" width="18" height="10" rx="3" fill="#334155" />
          <rect className="kc-hero-key" x="149" y="227" width="18" height="10" rx="3" fill="#2563EB" />
          <rect className="kc-hero-key" x="172" y="227" width="18" height="10" rx="3" fill="#334155" />
          <rect className="kc-hero-key" x="195" y="227" width="18" height="10" rx="3" fill="#334155" />
          <rect className={`kc-hero-key${rightActive ? ' is-lit' : ''}`} x="218" y="227" width="18" height="10" rx="3" fill="#334155" />
          <rect className={`kc-hero-key${rightActive ? ' is-lit' : ''}`} x="241" y="227" width="38" height="10" rx="3" fill="#DC6B51" />
          <rect x="80" y="242" width="30" height="10" rx="3" fill="#334155" />
          <rect x="116" y="242" width="128" height="10" rx="3" fill="#2563EB" opacity="0.85" />
          <rect x="250" y="242" width="29" height="10" rx="3" fill="#334155" />
          <g className={`kc-hero-paw${leftActive ? ' is-left-down' : ''}`}>
            <ellipse cx="136" cy="214" rx="16" ry="12" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="2" />
            <circle cx="136" cy="216" r="4" fill="#DC6B51" opacity="0.7" />
          </g>
          <g className={`kc-hero-paw${rightActive ? ' is-right-down' : ''}`}>
            <ellipse cx="224" cy="214" rx="16" ry="12" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="2" />
            <circle cx="224" cy="216" r="4" fill="#DC6B51" opacity="0.7" />
          </g>
          <g className={`kc-hero-badge${leftActive ? ' is-pop' : ''}`}>
            <rect x="50" y="150" width="28" height="28" rx="7" fill="#172638" stroke="#3B82F6" strokeWidth="1.5" />
            <text x="64" y="169" textAnchor="middle" fill="#F8FAFC" fontFamily="JetBrains Mono Variable, JetBrains Mono, monospace" fontSize="13" fontWeight="700">F</text>
          </g>
          <g className={`kc-hero-badge${rightActive ? ' is-pop' : ''}`}>
            <rect x="288" y="88" width="28" height="28" rx="7" fill="#172638" stroke="#DC6B51" strokeWidth="1.5" />
            <text x="302" y="107" textAnchor="middle" fill="#DC6B51" fontFamily="JetBrains Mono Variable, JetBrains Mono, monospace" fontSize="13" fontWeight="700">J</text>
          </g>
        </svg>

        <div className="kc-hero-cat-footer">
          <span className="kc-hero-cat-meta">
            <span className="kc-dot-blue" />
            {t('landingHeroCatTag')}
          </span>
          <div className="kc-hero-cat-keys">
            <span>{t('landingHeroHintKeys')}</span>
            <button
              type="button"
              onClick={() => triggerPaw('left')}
              className="kc-key-pill"
            >
              F
            </button>
            <button
              type="button"
              onClick={() => triggerPaw('right')}
              className="kc-key-pill kc-key-pill--terra"
            >
              J
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function TypingDemo({
  soundEnabled,
  onToggleSound,
}: {
  soundEnabled: boolean;
  onToggleSound: () => void;
}) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const displayRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<DemoMode>('home');
  const [promptIdx, setPromptIdx] = useState(0);
  const [typed, setTyped] = useState('');
  const [focused, setFocused] = useState(false);
  const [startTime, setStartTime] = useState<number | null>(null);
  const [shaking, setShaking] = useState(false);
  const [pawState, setPawState] = useState<'idle' | 'left' | 'right'>('idle');
  const [caretPos, setCaretPos] = useState({ left: 0, top: 4, visible: false });
  const pawTurnRef = useRef(false);
  const pawTimer = useRef<number | null>(null);

  const sample = DEMO_PROMPTS[mode][promptIdx % DEMO_PROMPTS[mode].length];
  const matched = Array.from(typed).filter(
    (char, index) => sample[index] === char,
  ).length;
  const complete = typed === sample;
  const accuracy =
    typed.length > 0 ? Math.round((matched / typed.length) * 100) : 100;
  const elapsedMin =
    startTime && typed.length > 0
      ? Math.max((Date.now() - startTime) / 60000, 0.01)
      : null;
  const wpm = elapsedMin ? Math.round(matched / 5 / elapsedMin) : 0;
  const progressPct = Math.min(
    100,
    Math.round((typed.length / sample.length) * 100),
  );

  useEffect(() => {
    const container = displayRef.current;
    if (!container) return;
    const activeChar = container.querySelector<HTMLElement>(
      '[data-caret-target="true"]',
    );
    if (activeChar) {
      setCaretPos({
        left: activeChar.offsetLeft - 1,
        top: activeChar.offsetTop + 3,
        visible: focused,
      });
    } else if (container.lastElementChild instanceof HTMLElement) {
      const last = container.lastElementChild;
      setCaretPos({
        left: last.offsetLeft + last.offsetWidth + 1,
        top: last.offsetTop + 3,
        visible: focused,
      });
    }
  }, [typed, sample, focused]);

  useEffect(() => {
    return () => {
      if (pawTimer.current) window.clearTimeout(pawTimer.current);
    };
  }, []);

  function switchMode(nextMode: DemoMode) {
    setMode(nextMode);
    setPromptIdx(0);
    setTyped('');
    setStartTime(null);
    setShaking(false);
  }

  function resetDemo(cyclePrompt = false) {
    if (cyclePrompt) {
      setPromptIdx((idx) => (idx + 1) % DEMO_PROMPTS[mode].length);
    }
    setTyped('');
    setStartTime(null);
    setShaking(false);
    inputRef.current?.focus();
  }

  function handleChange(nextValue: string) {
    const sliced = nextValue.slice(0, sample.length);
    if (!startTime && sliced.length > 0) setStartTime(Date.now());
    const added = sliced.length > typed.length;
    const lastIdx = sliced.length - 1;
    const isErr = added && lastIdx >= 0 && sliced[lastIdx] !== sample[lastIdx];

    if (added) {
      playMechanicalSound(soundEnabled ? 'thock' : 'off', isErr);
      pawTurnRef.current = !pawTurnRef.current;
      setPawState(pawTurnRef.current ? 'left' : 'right');
      if (pawTimer.current) window.clearTimeout(pawTimer.current);
      pawTimer.current = window.setTimeout(() => setPawState('idle'), 95);
    }

    if (isErr) {
      setShaking(false);
      requestAnimationFrame(() => setShaking(true));
      window.setTimeout(() => setShaking(false), 200);
    }

    setTyped(sliced);
  }

  const modeEntries: [DemoMode, string][] = [
    ['home', t('landingDemoModeHome')],
    ['vi', t('landingDemoModeVi')],
    ['en', t('landingDemoModeEn')],
    ['code', t('landingDemoModeCode')],
  ];

  return (
    <Card className="kc-demo-card">
      <div className="kc-demo-topbar">
        <div className="kc-demo-modes" role="tablist" aria-label={t('landingDemoLabel')}>
          {modeEntries.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={mode === key}
              className={`kc-mode-tab${mode === key ? ' is-active' : ''}`}
              onClick={() => switchMode(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="kc-demo-stats">
          <div className="kc-demo-stat">
            <strong>{wpm}</strong>
            <span>WPM</span>
          </div>
          <span className="kc-demo-divider" aria-hidden="true" />
          <div className="kc-demo-stat kc-demo-stat--terra">
            <strong>{accuracy}%</strong>
            <span>{t('accuracy')}</span>
          </div>
          <span className="kc-demo-divider" aria-hidden="true" />
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="kc-demo-icon-btn"
            aria-label={t(
              soundEnabled ? 'landingDemoSoundOff' : 'landingDemoSoundOn',
            )}
            title={t(
              soundEnabled ? 'landingDemoSoundOn' : 'landingDemoSoundOff',
            )}
            onClick={onToggleSound}
          >
            {soundEnabled ? (
              <TbVolume size={19} aria-hidden="true" />
            ) : (
              <TbVolumeOff size={19} aria-hidden="true" />
            )}
          </Button>
        </div>
      </div>

      <div
        className={`kc-demo-stage${focused ? ' is-focused' : ''}${shaking ? ' is-shaking' : ''}`}
        onClick={() => inputRef.current?.focus()}
      >
        <label htmlFor="landing-demo-input" className="sr-only">
          {t('landingDemoInput')}
        </label>
        <input
          id="landing-demo-input"
          ref={inputRef}
          type="text"
          value={typed}
          onChange={(event) => handleChange(event.currentTarget.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          maxLength={sample.length}
          aria-describedby="landing-sample"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          className="kc-demo-hidden-input"
        />

        <div className="kc-demo-text-wrap">
          <div
            className={`kc-smooth-caret${caretPos.visible ? ' is-visible' : ''}`}
            style={{ left: caretPos.left, top: caretPos.top }}
            aria-hidden="true"
          />
          <div
            id="landing-sample"
            ref={displayRef}
            className="kc-demo-prompt font-mono-typing"
          >
            {Array.from(sample, (char, index) => {
              const isTyped = index < typed.length;
              const isCurrent = index === typed.length;
              const charClass = isTyped
                ? typed[index] === char
                  ? 'correct-char'
                  : 'wrong-char'
                : isCurrent
                  ? 'cursor-char'
                  : 'pending-char';
              return (
                <span
                  key={index}
                  data-caret-target={isCurrent ? 'true' : undefined}
                  className={charClass}
                >
                  {char}
                </span>
              );
            })}
          </div>
        </div>

        {!focused && typed.length === 0 && (
          <div className="kc-demo-hint" aria-hidden="true">
            <span className="kc-demo-hint-pill">
              <span className="kc-ping-dot" />
              {t('landingDemoClickHint')}
            </span>
          </div>
        )}

        <div className="kc-demo-bar-track" aria-hidden="true">
          <div
            className="kc-demo-bar-fill"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      <div className="kc-demo-footer">
        <div className="kc-bongo-row">
          <svg
            viewBox="0 0 110 72"
            className="kc-bongo-svg"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
          >
            <path d="M18 58 C22 22, 88 22, 92 58 Z" fill="#F8FAFC" />
            <polygon points="28,32 24,14 42,24" fill="#DC6B51" />
            <polygon points="82,32 86,14 68,24" fill="#DC6B51" />
            <circle cx="43" cy="39" r="3.2" fill="#0F172A" />
            <circle cx="67" cy="39" r="3.2" fill="#0F172A" />
            <path
              d="M50 44 Q55 48 60 44"
              stroke="#0F172A"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <rect
              x="8"
              y="56"
              width="94"
              height="10"
              rx="5"
              fill="#0B1220"
              stroke="#2563EB"
              strokeWidth="1.5"
            />
            <ellipse
              className={`kc-bongo-paw${pawState === 'left' ? ' is-down' : ''}`}
              cx="34"
              cy="54"
              rx="9"
              ry="6"
              fill="#F8FAFC"
              stroke="#CBD5E1"
              strokeWidth="1.5"
            />
            <ellipse
              className={`kc-bongo-paw${pawState === 'right' ? ' is-down' : ''}`}
              cx="76"
              cy="54"
              rx="9"
              ry="6"
              fill="#F8FAFC"
              stroke="#CBD5E1"
              strokeWidth="1.5"
            />
          </svg>
          <div>
            <strong className="kc-bongo-title">{t('landingDemoBongoTitle')}</strong>
            <p className="kc-bongo-sub">{t('landingDemoBongoSub')}</p>
          </div>
        </div>

        <div className="kc-demo-actions">
          <progress
            className="sr-only"
            value={matched}
            max={sample.length}
            aria-label={t('landingDemoProgress')}
          />
          <span className="kc-demo-counter font-mono-typing" aria-hidden="true">
            {matched}/{sample.length}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={t('landingDemoReset')}
            onClick={() => resetDemo(false)}
          >
            <TbRotateClockwise size={16} aria-hidden="true" />
            <span>{t('landingDemoReset')}</span>
          </Button>
        </div>
      </div>

      {complete && (
        <div className="kc-demo-complete" role="status">
          <TbCheck size={18} aria-hidden="true" />
          <span>{t('landingDemoComplete')}</span>
        </div>
      )}
    </Card>
  );
}

export function LandingPage({ signedIn }: { signedIn: boolean }) {
  const t = useT();
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [previewTheme, setPreviewTheme] = useState<'light' | 'dark'>('light');
  const [mousePos, setMousePos] = useState({ x: 0, y: 0, active: false });

  const startPath = signedIn ? '/lessons' : '/register';
  const startLabel = t(signedIn ? 'start' : 'createAccount');
  const entry = (path: string) => (signedIn ? path : '/login');

  const paths = [
    {
      name: t('lessons'),
      description: t('landingLessons'),
      to: '/lessons',
      icon: TbBook2,
      accent: 'blue',
    },
    {
      name: t('speedTest'),
      description: t('landingSpeed'),
      to: '/speed-test',
      icon: TbStopwatch,
      accent: 'terra',
    },
    {
      name: t('assessmentTitle'),
      description: t('landingAssessment'),
      to: '/typing-assessment',
      icon: TbClipboardCheck,
      accent: 'indigo',
    },
    {
      name: t('catHouse'),
      description: t('landingCatHouseCard'),
      to: '/cat-house',
      icon: TbCat,
      accent: 'emerald',
    },
  ] as const;

  const companionShowcase = [
    {
      key: 'default',
      name: t('avatarMascot'),
      tag: t('avatarOwned'),
      src: '/brand/mascot.webp',
    },
    {
      key: 'moon',
      name: t('avatarMoon'),
      tag: t('themeBlackCat'),
      src: '/brand/moon-cat.webp',
    },
    {
      key: 'cloud',
      name: t('avatarCloud'),
      tag: `30 ${t('fish')}`,
      src: '/brand/tappo-cloud.webp',
    },
    {
      key: 'star',
      name: t('avatarStar'),
      tag: `60 ${t('fish')}`,
      src: '/brand/tappo-star.webp',
    },
  ];

  function handleMouseMove(event: MouseEvent<HTMLDivElement>) {
    setMousePos({ x: event.clientX, y: event.clientY, active: true });
  }

  return (
    <div className="kc-landing-root" onMouseMove={handleMouseMove}>
      {/* Fixed Night Sky Backdrop */}
      <div className="kc-night-sky" aria-hidden="true">
        <div className="kc-sky-glow kc-sky-glow--blue" />
        <div className="kc-sky-glow kc-sky-glow--terra" />
        {mousePos.active && (
          <div
            className="kc-mouse-glow"
            style={{ left: mousePos.x, top: mousePos.y }}
          />
        )}
        <div className="kc-starfield">
          {LANDING_STARS.map((star) => (
            <span
              key={star.id}
              className="kc-star"
              style={{
                width: star.size,
                height: star.size,
                top: star.top,
                left: star.left,
                animationDuration: star.dur,
                animationDelay: star.delay,
              }}
            />
          ))}
        </div>

        {/* Glowing Moon with Sitting Cat Silhouette */}
        <div className="kc-moon-wrap">
          <svg
            viewBox="0 0 180 180"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="kc-moon-svg"
          >
            <defs>
              <radialGradient id="kcMoonGrad" cx="35%" cy="35%" r="70%">
                <stop offset="0%" stopColor="#FFFFFF" />
                <stop offset="65%" stopColor="#E2E8F0" />
                <stop offset="100%" stopColor="#94A3B8" />
              </radialGradient>
            </defs>
            <circle cx="90" cy="90" r="64" fill="url(#kcMoonGrad)" />
            <circle cx="64" cy="68" r="10" fill="#CBD5E1" opacity="0.5" />
            <circle cx="116" cy="58" r="7" fill="#CBD5E1" opacity="0.4" />
            <circle cx="112" cy="112" r="13" fill="#CBD5E1" opacity="0.45" />
            <g transform="translate(65, 21)">
              <ellipse cx="22" cy="18" rx="9" ry="7" fill="#0B1220" />
              <circle cx="22" cy="8" r="6" fill="#0B1220" />
              <polygon points="17,5 16,-1 21,3" fill="#0B1220" />
              <polygon points="27,5 28,-1 23,3" fill="#0B1220" />
              <path
                d="M14 20 C6 20, 5 11, 10 9"
                stroke="#0B1220"
                strokeWidth="2.5"
                strokeLinecap="round"
                fill="none"
              />
            </g>
          </svg>
        </div>

        <svg
          className="kc-cloud kc-cloud--1"
          viewBox="0 0 400 120"
          fill="currentColor"
        >
          <path d="M40 95H350C372 95 388 80 388 60C388 42 374 28 355 26C348 10 330 0 310 0C290 0 273 10 264 25C255 18 242 14 228 14C202 14 180 31 174 54C166 48 156 44 144 44C124 44 107 57 101 74C95 70 87 68 78 68C57 68 40 80 40 95Z" />
        </svg>
        <svg
          className="kc-cloud kc-cloud--2"
          viewBox="0 0 400 120"
          fill="currentColor"
        >
          <path d="M30 98H360C380 98 395 83 395 65C395 48 382 35 365 33C357 15 338 4 316 4C294 4 275 16 266 34C255 26 241 22 226 22C200 22 178 39 172 62C163 55 152 51 139 51C118 51 100 64 94 82C86 78 77 75 67 75C46 75 30 85 30 98Z" />
        </svg>
      </div>

      <div className="landing kc-landing-content">
        {/* HERO SECTION */}
        <section className="kc-hero">
          <div className="landing-hero__copy kc-hero-copy">
            <div className="kc-pill-badge">
              <span className="kc-pill-dot" />
              <span>{t('heroTag')}</span>
            </div>
            <h1>
              {t('heroTitleLead')}{' '}
              <em className="kc-gradient-text">{t('heroTitleAccent')}</em>
              {t('heroTitleEnd')}
            </h1>
            <p className="lede">{t('heroDescription')}</p>
            <div className="actions">
              <Button variant="accent" size="lg" asChild>
                <a href="#demo">
                  {t('landingTry')}
                  <TbArrowRight size={19} aria-hidden="true" />
                </a>
              </Button>
              <Button variant="outline" size="lg" asChild>
                <Link to={startPath}>{startLabel}</Link>
              </Button>
            </div>
          </div>

          <HeroInteractiveCat soundEnabled={soundEnabled} />
        </section>

        {/* INTERACTIVE TYPING DEMO */}
        <section
          className="kc-section"
          id="demo"
          aria-labelledby="demo-title"
        >
          <div className="kc-section-header">
            <span className="kc-kicker kc-kicker--terra">
              {t('landingDemoLabel')}
            </span>
            <h2 id="demo-title">{t('landingDemoTitle')}</h2>
            <p>{t('landingDemoDescription')}</p>
          </div>
          <TypingDemo
            soundEnabled={soundEnabled}
            onToggleSound={() => setSoundEnabled((current) => !current)}
          />
        </section>

        {/* BENTO FEATURES GRID */}
        <section
          className="kc-section"
          id="features"
          aria-labelledby="practice-paths-title"
        >
          <div className="kc-section-header">
            <span className="kc-kicker kc-kicker--blue">
              {t('landingFeaturesTag')}
            </span>
            <h2 id="practice-paths-title">{t('landingPaths')}</h2>
            <p>{t('landingFeaturesDesc')}</p>
          </div>

          <div className="kc-bento-grid">
            {paths.map(({ name, description, to, icon: Icon, accent }) => (
              <Link to={entry(to)} key={to} className="kc-bento-link">
                <Card spotlight className="kc-bento-card">
                  <span className={`kc-bento-icon kc-bento-icon--${accent}`}>
                    <Icon size={24} aria-hidden="true" />
                  </span>
                  <h3>{name}</h3>
                  <p>{description}</p>
                  <span className="kc-bento-arrow" aria-hidden="true">
                    <TbArrowRight size={18} />
                  </span>
                </Card>
              </Link>
            ))}
          </div>
        </section>

        {/* APP THEME PREVIEW (LIGHT / DARK) */}
        <section
          className="kc-section"
          id="app-themes"
          aria-labelledby="theme-preview-title"
        >
          <div className="kc-theme-showcase-head">
            <div>
              <span className="kc-kicker kc-kicker--terra">
                {t('landingThemeTag')}
              </span>
              <h2 id="theme-preview-title">{t('landingThemes')}</h2>
              <p>{t('landingThemeDescription')}</p>
            </div>
            <div className="kc-theme-switcher" role="group" aria-label={t('theme')}>
              <button
                type="button"
                className={previewTheme === 'light' ? 'is-active-light' : ''}
                aria-pressed={previewTheme === 'light'}
                onClick={() => setPreviewTheme('light')}
              >
                <TbSun size={16} aria-hidden="true" />
                <span>{t('landingThemeLightBtn')}</span>
              </button>
              <button
                type="button"
                className={previewTheme === 'dark' ? 'is-active-dark' : ''}
                aria-pressed={previewTheme === 'dark'}
                onClick={() => setPreviewTheme('dark')}
              >
                <TbMoon size={16} aria-hidden="true" />
                <span>{t('landingThemeDarkBtn')}</span>
              </button>
            </div>
          </div>

          <div
            className="kc-app-preview"
            data-preview-theme={previewTheme}
          >
            <div className="kc-app-preview__bar">
              <div className="kc-window-dots" aria-hidden="true">
                <span />
                <span />
                <span />
                <code>keycat / dashboard</code>
              </div>
              <span className="kc-app-preview__badge">
                {previewTheme === 'light'
                  ? 'Light · #F8FAFC'
                  : 'Dark · #0B1220'}
              </span>
            </div>
            <div className="kc-app-preview__body">
              <aside className="kc-app-preview__sidebar" aria-hidden="true">
                <div className="kc-app-preview__brand">KeyCat</div>
                <div className="kc-app-preview__nav is-active">
                  {t('lessons')}
                </div>
                <div className="kc-app-preview__nav">{t('speedTest')}</div>
                <div className="kc-app-preview__nav">{t('catHouse')}</div>
                <div className="kc-app-preview__nav">{t('history')}</div>
              </aside>
              <div className="kc-app-preview__main">
                <div className="kc-app-preview__lesson">
                  <span className="kc-kicker kc-kicker--terra">
                    {t('landingThemeMockLesson')}
                  </span>
                  <p className="font-mono-typing">{t('landingThemeMockText')}</p>
                  <div className="kc-app-preview__keys" aria-hidden="true">
                    {['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'].map(
                      (key) => (
                        <kbd
                          key={key}
                          className={key === 'F' || key === 'J' ? 'is-lit' : ''}
                        >
                          {key}
                        </kbd>
                      ),
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="landing-themes kc-theme-cards">
            {(
              [
                ['light', 'themeWhiteCat', TbSun],
                ['dark', 'themeBlackCat', TbMoon],
              ] as const
            ).map(([theme, label, Icon]) => (
              <Card
                as="article"
                key={theme}
                data-theme={theme}
                className="landing-theme"
                onClick={() => setPreviewTheme(theme)}
              >
                <Icon size={21} aria-hidden="true" />
                <h3>{t(label)}</h3>
                <div className="landing-theme__keys" aria-hidden="true">
                  <kbd>F</kbd>
                  <kbd>J</kbd>
                  <kbd>Space</kbd>
                </div>
              </Card>
            ))}
          </div>
        </section>

        {/* CAT COMPANIONS SHOWCASE */}
        <section className="kc-section" id="cats" aria-labelledby="cats-title">
          <div className="kc-section-header">
            <span className="kc-kicker kc-kicker--terra">
              {t('landingCatsTag')}
            </span>
            <h2 id="cats-title">{t('landingCatsTitle')}</h2>
            <p>{t('landingCatsDesc')}</p>
          </div>
          <div className="kc-cats-grid">
            {companionShowcase.map((cat) => (
              <Card spotlight key={cat.key} className="kc-cat-card">
                <div className="kc-cat-card__art">
                  <img src={cat.src} width="96" height="96" alt="" />
                </div>
                <span className="kc-cat-card__tag">{cat.tag}</span>
                <h3>{cat.name}</h3>
              </Card>
            ))}
          </div>
        </section>

        {/* COMMUNITY + FINAL CTA */}
        <section
          className="kc-section kc-community-cta"
          aria-labelledby="community-title"
        >
          <Card spotlight className="kc-community-card">
            <span className="kc-kicker kc-kicker--blue">
              {t('landingCommunityTag')}
            </span>
            <h2 id="community-title">{t('navCommunity')}</h2>
            <p>{t('landingCommunityDescription')}</p>
            <div className="landing-community">
              <Button variant="outline" asChild>
                <Link to="/explore">
                  <TbCompass size={18} aria-hidden="true" />
                  {t('explore')}
                </Link>
              </Button>
              <Button variant="outline" asChild>
                <Link to="/leaderboards">
                  <TbTrophy size={18} aria-hidden="true" />
                  {t('leaderboards')}
                </Link>
              </Button>
            </div>
          </Card>

          <Card className="kc-final-cta">
            <h2>{t('landingNextStep')}</h2>
            <p>{t('landingCtaSub')}</p>
            <div className="actions">
              <Button variant="terra" size="lg" asChild>
                <Link to={startPath}>
                  {startLabel}
                  <TbArrowRight size={18} aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </Card>
        </section>
      </div>

      <WalkingCatWidget soundMode={soundEnabled ? 'thock' : 'off'} />
    </div>
  );
}
