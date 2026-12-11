import { useContext, useState } from 'react';
import { TbPaw, TbX } from 'react-icons/tb';
import { LocaleContext, useT } from '../Locale';
import { playMechanicalSound, type KeySoundMode } from '../lib/key-sound';

const QUOTES_VI = [
  'Meo~ Cùng luyện gõ nhé! 🐾',
  'Thử bấm F hoặc J xem mèo gõ kìa!',
  'Giữ thẳng lưng & đặt 10 ngón nào!',
  'Gõ đều nhịp là bứt phá WPM ngay! ✨',
];

const QUOTES_EN = [
  'Meow~ Let’s practise typing! 🐾',
  'Try pressing F or J to see the cat tap!',
  'Keep wrists relaxed on the home row!',
  'Steady rhythm beats rushing every time! ✨',
];

export function WalkingCatWidget({
  soundMode = 'thock',
}: {
  soundMode?: KeySoundMode;
}) {
  const t = useT();
  const locale = useContext(LocaleContext);
  const quotes = locale === 'en' ? QUOTES_EN : QUOTES_VI;
  const [quoteIdx, setQuoteIdx] = useState(0);
  const [bubbleVisible, setBubbleVisible] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  function petCat() {
    setQuoteIdx((current) => (current + 1) % quotes.length);
    setBubbleVisible(true);
    playMechanicalSound(soundMode, false);
    window.setTimeout(() => setBubbleVisible(false), 2400);
  }

  if (collapsed) {
    return (
      <div className="kc-walking-cat-wrap">
        <button
          type="button"
          className="kc-walking-cat-restore"
          onClick={() => setCollapsed(false)}
          aria-label={t('landingWalkingCatTooltip')}
          title={t('landingWalkingCatTooltip')}
        >
          <TbPaw size={18} aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div className="kc-walking-cat-wrap">
      <div
        className={`kc-walking-cat-bubble${bubbleVisible ? ' is-open' : ''}`}
        role="status"
        aria-live="polite"
      >
        {quotes[quoteIdx]}
      </div>
      <div className="kc-walking-cat-card">
        <button
          type="button"
          className="kc-walking-cat-trigger"
          onClick={petCat}
          title={t('landingWalkingCatTooltip')}
          aria-label={t('landingWalkingCatTooltip')}
        >
          <svg
            viewBox="0 0 120 74"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="kc-walking-cat-svg"
            aria-hidden="true"
          >
            <line
              className="kc-walk-ground"
              x1="10"
              y1="66"
              x2="110"
              y2="66"
              stroke="#64748B"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <g className="kc-walk-body">
              <path
                className="kc-cat-tail"
                d="M30 38 C16 36, 12 22, 20 16"
                stroke="#D97335"
                strokeWidth="5.5"
                strokeLinecap="round"
                fill="none"
              />
              <rect
                className="kc-walk-leg-b"
                x="34"
                y="45"
                width="7"
                height="17"
                rx="3.5"
                fill="#CBD5E1"
              />
              <rect
                className="kc-walk-leg-a"
                x="66"
                y="45"
                width="7"
                height="17"
                rx="3.5"
                fill="#CBD5E1"
              />
              <rect
                x="28"
                y="30"
                width="48"
                height="24"
                rx="12"
                fill="#F8FAFC"
                stroke="#252E3F"
                strokeWidth="1.5"
              />
              <path
                d="M36 30 C44 30, 52 32, 54 40 C44 42, 34 38, 36 30 Z"
                fill="#D97335"
              />
              <rect
                className="kc-walk-leg-a"
                x="31"
                y="46"
                width="7.5"
                height="17"
                rx="3.75"
                fill="#F8FAFC"
                stroke="#CBD5E1"
                strokeWidth="1"
              />
              <rect
                className="kc-walk-leg-b"
                x="69"
                y="46"
                width="7.5"
                height="17"
                rx="3.75"
                fill="#F8FAFC"
                stroke="#CBD5E1"
                strokeWidth="1"
              />
              <circle
                cx="82"
                cy="30"
                r="14"
                fill="#F8FAFC"
                stroke="#252E3F"
                strokeWidth="1.5"
              />
              <polygon points="73,21 71,10 81,17" fill="#D97335" />
              <polygon points="84,18 91,10 92,22" fill="#334155" />
              <circle cx="87" cy="29" r="2.2" fill="#0F172A" />
              <circle cx="87.7" cy="28.3" r="0.7" fill="#FFFFFF" />
              <ellipse
                cx="83"
                cy="33"
                rx="2.8"
                ry="1.5"
                fill="#D97335"
                opacity="0.45"
              />
              <circle cx="94" cy="31" r="1.6" fill="#D97335" />
              <path
                d="M68 38 Q78 44 86 38"
                stroke="#F18F4C"
                strokeWidth="4"
                strokeLinecap="round"
                fill="none"
              />
            </g>
          </svg>
        </button>
        <button
          type="button"
          className="kc-walking-cat-close"
          onClick={() => setCollapsed(true)}
          aria-label={t('closeMenu')}
        >
          <TbX size={13} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
