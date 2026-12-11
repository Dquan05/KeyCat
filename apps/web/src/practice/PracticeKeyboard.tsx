import { useEffect, useRef, useState } from 'react';
import { TbHandStop } from 'react-icons/tb';
import { useT, type CopyKey } from '../Locale';
import { PracticeHands } from './PracticeHands';

export type HandGuideMode = 'paws' | 'wireframe' | 'none';
export type CatBreed = 'mochi' | 'tabby' | 'tuxedo';

type Finger =
  | 'LP'
  | 'LR'
  | 'LM'
  | 'LI'
  | 'LT'
  | 'RT'
  | 'RI'
  | 'RM'
  | 'RR'
  | 'RP';

type Keycap = {
  code: string;
  label: string;
  finger?: Finger;
  hand?: 'L' | 'R';
  value?: string;
  shifted?: string;
  width?: number;
  fn?: boolean;
};

const FINGER_LABELS: Record<Finger, CopyKey> = {
  LP: 'leftPinky',
  LR: 'leftRing',
  LM: 'leftMiddle',
  LI: 'leftIndex',
  LT: 'leftThumb',
  RT: 'rightThumb',
  RI: 'rightIndex',
  RM: 'rightMiddle',
  RR: 'rightRing',
  RP: 'rightPinky',
};

function characters(values: string, positions: Finger[]): Keycap[] {
  return Array.from(values, (value, index) => ({
    code: `Key${value.toUpperCase()}`,
    label: value.toUpperCase(),
    value,
    shifted: value.toUpperCase(),
    finger: positions[index],
    hand: positions[index].startsWith('L') ? 'L' : 'R',
  }));
}

const SYMBOLS: [string, string, string, Finger][] = [
  ['Backquote', '`', '~', 'LP'],
  ['Digit1', '1', '!', 'LP'],
  ['Digit2', '2', '@', 'LR'],
  ['Digit3', '3', '#', 'LM'],
  ['Digit4', '4', '$', 'LI'],
  ['Digit5', '5', '%', 'LI'],
  ['Digit6', '6', '^', 'RI'],
  ['Digit7', '7', '&', 'RI'],
  ['Digit8', '8', '*', 'RM'],
  ['Digit9', '9', '(', 'RR'],
  ['Digit0', '0', ')', 'RP'],
  ['Minus', '-', '_', 'RP'],
  ['Equal', '=', '+', 'RP'],
  ['BracketLeft', '[', '{', 'RP'],
  ['BracketRight', ']', '}', 'RP'],
  ['Backslash', '\\', '|', 'RP'],
  ['Semicolon', ';', ':', 'RP'],
  ['Quote', "'", '"', 'RP'],
  ['Comma', ',', '<', 'RM'],
  ['Period', '.', '>', 'RR'],
  ['Slash', '/', '?', 'RP'],
];

const punctuation: Keycap[] = SYMBOLS.map(([code, value, shifted, finger]) => ({
  code,
  value,
  label: value,
  shifted,
  finger,
  hand: finger.startsWith('L') ? 'L' : 'R',
}));

const ROWS: Keycap[][] = [
  [
    ...punctuation.slice(0, 13),
    {
      code: 'Backspace',
      label: 'backspace',
      finger: 'RP',
      hand: 'R',
      width: 2,
      fn: true,
    },
  ],
  [
    {
      code: 'Tab',
      label: 'tab',
      value: '\t',
      finger: 'LP',
      hand: 'L',
      width: 1.5,
      fn: true,
    },
    ...characters('qwertyuiop', [
      'LP',
      'LR',
      'LM',
      'LI',
      'LI',
      'RI',
      'RI',
      'RM',
      'RR',
      'RP',
    ]),
    ...punctuation.slice(13, 15),
    { ...punctuation[15], width: 1.5 },
  ],
  [
    {
      code: 'CapsLock',
      label: 'caps',
      finger: 'LP',
      hand: 'L',
      width: 1.75,
      fn: true,
    },
    ...characters('asdfghjkl', [
      'LP',
      'LR',
      'LM',
      'LI',
      'LI',
      'RI',
      'RI',
      'RM',
      'RR',
    ]),
    ...punctuation.slice(16, 18),
    {
      code: 'Enter',
      label: 'enter',
      value: '\n',
      finger: 'RP',
      hand: 'R',
      width: 2.25,
      fn: true,
    },
  ],
  [
    {
      code: 'ShiftLeft',
      label: 'shift',
      finger: 'LP',
      hand: 'L',
      width: 2.25,
      fn: true,
    },
    ...characters('zxcvbnm', ['LP', 'LR', 'LM', 'LI', 'LI', 'RI', 'RI']),
    ...punctuation.slice(18),
    {
      code: 'ShiftRight',
      label: 'shift',
      finger: 'RP',
      hand: 'R',
      width: 2.75,
      fn: true,
    },
  ],
  [
    { code: 'ControlLeft', label: 'ctrl', finger: 'LP', hand: 'L', width: 1.5, fn: true },
    { code: 'MetaLeft', label: 'meta', finger: 'LT', hand: 'L', width: 1.4, fn: true },
    { code: 'AltLeft', label: 'alt', finger: 'LT', hand: 'L', width: 1.4, fn: true },
    {
      code: 'Space',
      label: 'space',
      value: ' ',
      finger: 'RT',
      hand: 'R',
      width: 6.2,
      fn: true,
    },
    { code: 'AltRight', label: 'alt', finger: 'RT', hand: 'R', width: 1.4, fn: true },
    { code: 'MetaRight', label: 'meta', finger: 'RT', hand: 'R', width: 1.4, fn: true },
    { code: 'ControlRight', label: 'ctrl', finger: 'RP', hand: 'R', width: 1.5, fn: true },
  ],
];

const KEYCAPS = ROWS.flat();

export function practiceKeyCode(code: string, key: string) {
  if (KEYCAPS.some((keycap) => keycap.code === code)) return code;
  return (
    KEYCAPS.find(({ value, shifted }) => value === key || shifted === key)
      ?.code ?? ''
  );
}

export function practiceKeyHand(code: string): 'L' | 'R' {
  const found = KEYCAPS.find((item) => item.code === code);
  return found?.hand ?? 'R';
}

function baseAsciiChar(character: string): string {
  if (character === 'đ') return 'd';
  if (character === 'Đ') return 'D';
  const stripped = character.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return stripped.length === 1 ? stripped : character;
}

function nextKey(character: string, capsLock: boolean) {
  let target = character;
  let keycap = KEYCAPS.find(
    ({ value, shifted }) => value === target || shifted === target,
  );
  if (!keycap && character.length === 1) {
    target = baseAsciiChar(character);
    keycap = KEYCAPS.find(
      ({ value, shifted }) => value === target || shifted === target,
    );
  }
  if (!keycap) return null;
  const letter = keycap.code.startsWith('Key');
  const shift = (letter && capsLock) !== (target === keycap.shifted);
  const shiftCode = shift
    ? keycap.finger?.startsWith('L')
      ? 'ShiftRight'
      : 'ShiftLeft'
    : undefined;
  const label =
    character === ' ' || character === '\t' || character === '\n'
      ? keycap.label
      : character;
  return { keycap, shiftCode, label };
}

function CatPawSvg({ mirrored = false }: { mirrored?: boolean }) {
  return (
    <svg viewBox="0 0 100 165" fill="none" className="kc-paw-svg">
      <path
        d="M22 162 C20 124, 19 88, 22 60 C23 36, 31 20, 40 19 C44 13, 56 13, 60 19 C69 20, 77 36, 78 60 C81 88, 80 124, 78 162 Z"
        fill="var(--cat-fur)"
        stroke="var(--cat-stroke)"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M23 58 C24 36, 32 20, 40 19 C44 13, 56 13, 60 19 C68 20, 76 36, 77 58 C65 64, 35 64, 23 58 Z"
        fill="var(--cat-sock)"
        opacity="0.9"
      />
      <path
        d={
          mirrored
            ? 'M77 64 C78 96, 78 128, 76 160 L67 160 C69 128, 69 96, 68 64 Z'
            : 'M23 64 C22 96, 22 128, 24 160 L33 160 C31 128, 31 96, 32 64 Z'
        }
        fill="var(--cat-fur-2)"
        opacity="0.45"
      />
      <path
        d={
          mirrored
            ? 'M77 92 C67 88, 59 88, 53 92'
            : 'M23 92 C33 88, 41 88, 47 92'
        }
        stroke="var(--cat-stripe)"
        strokeWidth="4.5"
        strokeLinecap="round"
        opacity="0.85"
      />
      <path
        d={
          mirrored
            ? 'M78 108 C66 104, 57 104, 49 108'
            : 'M22 108 C34 104, 43 104, 51 108'
        }
        stroke="var(--cat-stripe)"
        strokeWidth="4.5"
        strokeLinecap="round"
        opacity="0.85"
      />
      <rect
        x="20"
        y="138"
        width="60"
        height="10"
        rx="5"
        fill="var(--cat-cuff)"
        opacity="0.85"
      />
      <path
        d="M36 22 C36 33, 37 40, 38 45"
        stroke="var(--cat-stroke)"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M50 15 C50 28, 50 37, 50 43"
        stroke="var(--cat-stroke)"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M64 22 C64 33, 63 40, 62 45"
        stroke="var(--cat-stroke)"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <ellipse cx="30" cy="39" rx="4.5" ry="5.5" fill="var(--cat-pad)" opacity="0.85" />
      <ellipse cx="43" cy="31" rx="4.7" ry="6" fill="var(--cat-pad)" opacity="0.85" />
      <ellipse cx="57" cy="31" rx="4.7" ry="6" fill="var(--cat-pad)" opacity="0.85" />
      <ellipse cx="70" cy="39" rx="4.5" ry="5.5" fill="var(--cat-pad)" opacity="0.85" />
      <path
        d="M36 56 C36 47, 64 47, 64 56 C66 64, 57 69, 50 66 C43 69, 34 64, 36 56 Z"
        fill="var(--cat-pad)"
        opacity="0.88"
      />
    </svg>
  );
}

export function PracticeKeyboard({
  next,
  showHands,
  handMode = 'paws',
  showZones = true,
  catBreed = 'mochi',
  leftPawUrl,
  rightPawUrl,
  capsLock,
  feedback,
}: {
  next: string;
  showHands: boolean;
  handMode?: HandGuideMode;
  showZones?: boolean;
  catBreed?: CatBreed;
  leftPawUrl?: string;
  rightPawUrl?: string;
  capsLock: boolean;
  feedback: { code: string; wrong: boolean } | null;
}) {
  const t = useT();
  const shellRef = useRef<HTMLDivElement>(null);
  const [pawTransforms, setPawTransforms] = useState<{
    left: string;
    right: string;
    leftRest: boolean;
    rightRest: boolean;
  }>({ left: '', right: '', leftRest: true, rightRest: true });

  const target = nextKey(next, capsLock);
  const finger = target?.keycap.finger;
  const shiftFinger = target?.shiftCode === 'ShiftLeft' ? 'LP' : 'RP';
  const activeMode: HandGuideMode = showHands ? handMode : 'none';
  const feedbackKeycap = feedback
    ? KEYCAPS.find((item) => item.code === feedback.code)
    : null;
  const feedbackHand = feedbackKeycap?.hand;

  useEffect(() => {
    if (activeMode !== 'paws') return;

    function computePaws() {
      const shell = shellRef.current;
      if (!shell) return;
      const shellRect = shell.getBoundingClientRect();
      if (shellRect.width < 100) return;

      const calcFor = (code: string, side: 'L' | 'R', resting: boolean) => {
        const keyEl = shell.querySelector<HTMLElement>(
          `[data-code="${code}"]`,
        );
        if (!keyEl) return '';
        const keyRect = keyEl.getBoundingClientRect();
        const cx = keyRect.left - shellRect.left + keyRect.width / 2;
        const cy = keyRect.top - shellRect.top + keyRect.height / 2;
        const wristAnchor =
          side === 'L' ? shellRect.width * 0.27 : shellRect.width * 0.73;
        const angle = Math.max(-22, Math.min(22, (cx - wristAnchor) * 0.11));
        const pawW = 84;
        const offsetX = cx - pawW / 2;
        const offsetY = resting ? cy + 16 : cy - 8;
        return `translate3d(${offsetX.toFixed(1)}px, ${offsetY.toFixed(1)}px, 0) rotate(${angle.toFixed(1)}deg)`;
      };

      let leftTarget = 'KeyF';
      let leftRest = true;
      let rightTarget = 'KeyJ';
      let rightRest = true;

      if (target) {
        if (target.keycap.hand === 'L') {
          leftTarget = target.keycap.code;
          leftRest = false;
        } else {
          rightTarget = target.keycap.code;
          rightRest = false;
        }
        if (target.shiftCode === 'ShiftLeft') {
          leftTarget = 'ShiftLeft';
          leftRest = false;
        } else if (target.shiftCode === 'ShiftRight') {
          rightTarget = 'ShiftRight';
          rightRest = false;
        }
      }

      setPawTransforms({
        left: calcFor(leftTarget, 'L', leftRest),
        right: calcFor(rightTarget, 'R', rightRest),
        leftRest,
        rightRest,
      });
    }

    computePaws();
    window.addEventListener('resize', computePaws);
    return () => window.removeEventListener('resize', computePaws);
  }, [activeMode, target?.keycap.code, target?.shiftCode]);

  return (
    <section
      className={`practice-keyboard kc-kbd-section${
        activeMode !== 'none' ? ' has-hand-overlay' : ''
      }`}
      data-cat={catBreed}
      aria-label={t('keyboardHint')}
    >
      <div
        ref={shellRef}
        className={`practice-keyboard__case kc-kbd-shell${
          showZones ? ' show-zones' : ''
        }`}
        aria-hidden="true"
      >
        <div className="kc-kbd-plate">
          {ROWS.map((row) => (
            <div className="practice-keyboard__row" key={row[0].code}>
              {row.map(
                ({
                  code,
                  label,
                  value,
                  shifted,
                  width = 1,
                  finger: keyFinger,
                  fn,
                }) => (
                  <kbd
                    key={code}
                    className={`kc-keycap${fn ? ' is-fn' : ''}${
                      value === 'f' || value === 'j' ? ' is-home-bump' : ''
                    }`}
                    data-code={code}
                    data-finger={keyFinger}
                    data-target={
                      target?.keycap.code === code
                        ? 'key'
                        : target?.shiftCode === code
                          ? 'shift'
                          : undefined
                    }
                    data-feedback={
                      feedback?.code === code
                        ? feedback.wrong
                          ? 'wrong'
                          : 'pressed'
                        : undefined
                    }
                    data-caps={
                      code === 'CapsLock' && capsLock ? 'on' : undefined
                    }
                    style={{ flex: `${width} 1 0` }}
                  >
                    <span className="kc-keycap-top">
                      {code === 'CapsLock' && (
                        <span
                          className={`kc-caps-led${capsLock ? ' is-on' : ''}`}
                        />
                      )}
                      {shifted && !code.startsWith('Key') && (
                        <small>{shifted}</small>
                      )}
                      <span>{label}</span>
                      {(value === 'f' || value === 'j') && <i />}
                    </span>
                  </kbd>
                ),
              )}
            </div>
          ))}
        </div>

        {/* MODE 1: 2 ARTISTIC CAT PAWS */}
        {activeMode === 'paws' && (
          <div className="kc-paws-overlay finger-guide" aria-hidden="true">
            <div
              className={`kc-cat-paw${pawTransforms.leftRest ? ' is-idle' : ''}${
                feedbackHand === 'L' ? ' is-slapping' : ''
              }`}
              style={
                pawTransforms.left
                  ? { transform: pawTransforms.left }
                  : undefined
              }
            >
              <div className="kc-cat-paw-inner">
                {leftPawUrl ? (
                  <img src={leftPawUrl} alt="" className="kc-paw-img" />
                ) : (
                  <CatPawSvg />
                )}
              </div>
            </div>
            <div
              className={`kc-cat-paw${pawTransforms.rightRest ? ' is-idle' : ''}${
                feedbackHand === 'R' ? ' is-slapping' : ''
              }`}
              style={
                pawTransforms.right
                  ? { transform: pawTransforms.right }
                  : undefined
              }
            >
              <div className="kc-cat-paw-inner">
                {rightPawUrl ? (
                  <img src={rightPawUrl} alt="" className="kc-paw-img" />
                ) : (
                  <CatPawSvg mirrored />
                )}
              </div>
            </div>
          </div>
        )}

        {/* MODE 2: ANATOMICAL 10-FINGER GLASSMORPHIC HANDS */}
        {activeMode === 'wireframe' && (
          <PracticeHands
            target={finger}
            shift={target?.shiftCode ? shiftFinger : undefined}
            pressingFinger={feedbackKeycap?.finger}
          />
        )}
      </div>

      {target && (
        <div className="practice-keyboard__guidance">
          <p className="practice-keyboard__hint">
            <TbHandStop size={16} aria-hidden="true" />
            <span>
              {t('nextKey')}{' '}
              <strong>
                {target.shiftCode ? 'Shift + ' : ''}
                {target.label}
              </strong>
            </span>
            {showHands && finger && (
              <span className="practice-keyboard__fingers">
                {target.shiftCode && <>{t(FINGER_LABELS[shiftFinger])} (Shift) + </>}
                {t(FINGER_LABELS[finger])}
              </span>
            )}
          </p>
        </div>
      )}
    </section>
  );
}
