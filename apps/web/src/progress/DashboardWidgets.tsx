import { useEffect, useRef, useState } from 'react';
import { TbBolt, TbFlame, TbRotateClockwise } from 'react-icons/tb';
import { useT } from '../Locale';
import { playMechanicalSound } from '../lib/key-sound';
import { Card } from '../components/ui/Card';

const HEATMAP_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ';'],
  ['Shift', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.'],
];

export function WeakKeyHeatmap({
  weakKeys,
  formatNumber,
}: {
  weakKeys: { key: string; mistakeRate: number }[];
  formatNumber: (value: number) => string;
}) {
  const t = useT();
  const [hovered, setHovered] = useState<{
    key: string;
    mistakeRate: number;
  } | null>(null);

  const map = new Map<string, number>();
  weakKeys.forEach(({ key, mistakeRate }) => {
    const normalized =
      key === ' ' ? 'SPACE' : key === '\t' ? 'TAB' : key.toUpperCase();
    map.set(normalized, Math.max(map.get(normalized) ?? 0, mistakeRate));
  });

  const extraKeys = weakKeys.filter(({ key }) => {
    const upper = key.toUpperCase();
    return !HEATMAP_ROWS.some((row) => row.includes(upper));
  });

  return (
    <Card as="section" className="kc-panel dashboard-weak-keys">
      <div className="kc-panel__head">
        <div>
          <h2>{t('dashboardHeatmapTitle')}</h2>
          <p className="kc-panel__sub">{t('dashboardHeatmapSub')}</p>
        </div>
        <div className="kc-heatmap-badge font-mono-typing">
          {hovered ? (
            <>
              <span>{hovered.key}</span>
              <strong>{formatNumber(hovered.mistakeRate)}%</strong>
            </>
          ) : (
            <span>{t('dashboardHeatmapHover')}</span>
          )}
        </div>
      </div>

      <div className="kc-heatmap-tray">
        <div className="kc-heatmap-board" role="group" aria-label={t('dashboardWeakKeys')}>
          {HEATMAP_ROWS.map((row, rowIdx) => (
            <div className="kc-heatmap-row" key={rowIdx}>
              {row.map((keyLabel) => {
                const rate = map.get(keyLabel.toUpperCase()) ?? 0;
                const level =
                  rate >= 15 ? 'hot' : rate >= 5 ? 'warm' : 'ok';
                return (
                  <button
                    key={keyLabel}
                    type="button"
                    className={`kc-mech-key kc-mech-key--${level}${
                      keyLabel === 'Shift' ? ' kc-mech-key--wide' : ''
                    }`}
                    onMouseEnter={() =>
                      setHovered({ key: keyLabel, mistakeRate: rate })
                    }
                    onFocus={() =>
                      setHovered({ key: keyLabel, mistakeRate: rate })
                    }
                    onClick={() => {
                      playMechanicalSound('thock', false);
                      setHovered({ key: keyLabel, mistakeRate: rate });
                    }}
                  >
                    {keyLabel}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {weakKeys.length === 0 ? (
        <p className="kc-heatmap-note">{t('dashboardHeatmapEmpty')}</p>
      ) : (
        <ul className="kc-weak-pills">
          {(extraKeys.length > 0 ? weakKeys : weakKeys.slice(0, 8)).map(
            ({ key, mistakeRate }) => (
              <li key={key}>
                <kbd>{key === ' ' ? 'Space' : key === '\t' ? 'Tab' : key}</kbd>
                <span className="font-mono-typing">
                  {formatNumber(mistakeRate)}%
                </span>
              </li>
            ),
          )}
        </ul>
      )}
    </Card>
  );
}

type WarmupMode = 'vi' | 'en' | 'code';

const WARMUP_SAMPLES: Record<WarmupMode, string> = {
  vi: 'Mèo Mochi ngồi gõ phím thật đều tay mỗi tối cùng KeyCat.',
  en: 'KeyCat helps your ten fingers glide smoothly across the mechanical keys.',
  code: 'const cat = { name: "Mochi", wpm: 68, combo: true };',
};

export function QuickWarmupCard() {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<WarmupMode>('vi');
  const [typed, setTyped] = useState('');
  const [timeLeft, setTimeLeft] = useState(30);
  const [startTime, setStartTime] = useState<number | null>(null);
  const [combo, setCombo] = useState(0);
  const [shaking, setShaking] = useState(false);
  const [paw, setPaw] = useState<'idle' | 'left' | 'right'>('idle');
  const [caret, setCaret] = useState({ left: 14, top: 14 });
  const pawToggle = useRef(false);

  const sample = WARMUP_SAMPLES[mode];

  useEffect(() => {
    if (!startTime || timeLeft <= 0) return;
    const timer = window.setInterval(() => {
      setTimeLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [startTime, timeLeft]);

  useEffect(() => {
    const container = textRef.current;
    if (!container) return;
    const targetSpan = container.querySelector<HTMLElement>(
      `[data-widx="${Math.min(typed.length, sample.length - 1)}"]`,
    );
    if (targetSpan) {
      const left =
        typed.length >= sample.length
          ? targetSpan.offsetLeft + targetSpan.offsetWidth
          : targetSpan.offsetLeft;
      setCaret({ left: left + 14, top: targetSpan.offsetTop + 14 });
    }
  }, [typed, sample]);

  function reset(nextMode: WarmupMode = mode) {
    setMode(nextMode);
    setTyped('');
    setStartTime(null);
    setTimeLeft(30);
    setCombo(0);
    setShaking(false);
  }

  function handleInput(nextValue: string) {
    if (timeLeft <= 0) return;
    const sliced = nextValue.slice(0, sample.length);
    if (!startTime && sliced.length > 0) setStartTime(Date.now());

    const added = sliced.length > typed.length;
    const lastIdx = sliced.length - 1;
    const isErr = added && lastIdx >= 0 && sliced[lastIdx] !== sample[lastIdx];

    if (added) {
      playMechanicalSound('thock', isErr);
      pawToggle.current = !pawToggle.current;
      setPaw(pawToggle.current ? 'left' : 'right');
      window.setTimeout(() => setPaw('idle'), 95);

      if (isErr) {
        setCombo(0);
        setShaking(true);
        window.setTimeout(() => setShaking(false), 180);
      } else {
        setCombo((c) => c + 1);
      }
    }

    setTyped(sliced);
  }

  const matched = Array.from(typed).filter(
    (ch, idx) => sample[idx] === ch,
  ).length;
  const elapsedMin =
    startTime && typed.length > 0
      ? Math.max((Date.now() - startTime) / 60000, 0.02)
      : null;
  const wpm = elapsedMin ? Math.round(matched / 5 / elapsedMin) : 0;
  const progress = Math.min(100, Math.round((typed.length / sample.length) * 100));

  return (
    <Card as="section" className="kc-panel kc-warmup">
      <div className="kc-warmup__head">
        <div>
          <h2>
            <TbBolt size={18} aria-hidden="true" />
            {t('dashboardWarmupTitle')}
          </h2>
          <p className="kc-panel__sub">{t('dashboardWarmupSub')}</p>
        </div>
        <div className="kc-warmup__metrics font-mono-typing">
          {combo >= 5 && (
            <span className="kc-warmup__combo">
              <TbFlame size={13} aria-hidden="true" />
              {combo}x
            </span>
          )}
          <span className="kc-warmup__wpm">{wpm} WPM</span>
          <span className="kc-warmup__time">{timeLeft}s</span>
        </div>
      </div>

      <div className="kc-warmup__langs">
        {(
          [
            ['vi', t('landingDemoModeVi')],
            ['en', t('landingDemoModeEn')],
            ['code', t('landingDemoModeCode')],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={mode === key ? 'is-active' : ''}
            onClick={() => reset(key)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="kc-warmup__cat" aria-hidden="true">
        <svg width="132" height="66" viewBox="0 0 144 72" fill="none">
          <path
            d="M14 63 L130 63"
            stroke="#64748B"
            strokeWidth="3"
            strokeLinecap="round"
            strokeOpacity="0.35"
          />
          <path
            d="M48 27 L44 9 L60 19 Z"
            fill="#F8FAFC"
            stroke="#0F2742"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M96 27 L100 9 L84 19 Z"
            fill="#F8FAFC"
            stroke="#0F2742"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M44 62 C44 29, 54 17, 72 17 C90 17, 100 29, 100 62 Z"
            fill="#FFFFFF"
            stroke="#0F2742"
            strokeWidth="2"
          />
          <circle cx="62" cy="36" r="2.3" fill="#0F2742" />
          <circle cx="82" cy="36" r="2.3" fill="#0F2742" />
          <ellipse cx="55" cy="40" rx="3.5" ry="1.8" fill="#DC6B51" fillOpacity="0.45" />
          <ellipse cx="89" cy="40" rx="3.5" ry="1.8" fill="#DC6B51" fillOpacity="0.45" />
          <path
            d="M68 40 Q72 44 76 40"
            stroke="#0F2742"
            strokeWidth="1.8"
            strokeLinecap="round"
            fill="none"
          />
          <g className={`kc-bongo-paw${paw === 'left' ? ' is-down' : ''}`}>
            <ellipse cx="46" cy="51" rx="9" ry="7" fill="#FFFFFF" stroke="#0F2742" strokeWidth="2" />
            <circle cx="46" cy="52" r="2.2" fill="#FCA5A5" />
          </g>
          <g className={`kc-bongo-paw${paw === 'right' ? ' is-down' : ''}`}>
            <ellipse cx="98" cy="51" rx="9" ry="7" fill="#FFFFFF" stroke="#0F2742" strokeWidth="2" />
            <circle cx="98" cy="52" r="2.2" fill="#FCA5A5" />
          </g>
        </svg>
      </div>

      <div
        className={`kc-warmup__box${shaking ? ' is-shaking' : ''}`}
        onClick={() => inputRef.current?.focus()}
      >
        <div
          className="kc-warmup__caret"
          style={{ left: caret.left, top: caret.top }}
          aria-hidden="true"
        />
        <div ref={textRef} className="kc-warmup__text font-mono-typing">
          {Array.from(sample, (ch, idx) => (
            <span
              key={idx}
              data-widx={idx}
              className={
                idx < typed.length
                  ? typed[idx] === ch
                    ? 'is-ok'
                    : 'is-err'
                  : 'is-rest'
              }
            >
              {ch}
            </span>
          ))}
        </div>
        <input
          ref={inputRef}
          type="text"
          value={typed}
          onChange={(event) => handleInput(event.currentTarget.value)}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-label={t('dashboardWarmupTitle')}
          className="kc-warmup__input"
        />
        <div className="kc-warmup__bar" aria-hidden="true">
          <div style={{ width: `${progress}%` }} />
        </div>
      </div>

      <div className="kc-warmup__foot">
        <button type="button" onClick={() => reset(mode)}>
          <TbRotateClockwise size={14} aria-hidden="true" />
          <span>{t('landingDemoReset')}</span>
        </button>
      </div>
    </Card>
  );
}
