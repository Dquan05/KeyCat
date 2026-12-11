const PALMS = [
  'M114 242 L106 164 C105 142, 122 126, 152 126 L236 126 C262 126, 276 142, 279 168 L284 242',
  'M606 242 L614 164 C615 142, 598 126, 568 126 L484 126 C458 126, 444 142, 441 168 L436 242',
];

type FingerDef = {
  finger: string;
  outline: string;
  knuckle: string | null;
  nail: {
    x: number;
    y: number;
    width: number;
    height: number;
    rx: number;
    transform?: string;
  };
  halo: { cx: number; cy: number; r: number };
};

const FINGERS: FingerDef[] = [
  {
    finger: 'LP',
    outline: 'M107 152 L99 88 C98 73, 121 71, 123 86 L131 138',
    knuckle: 'M106 112 Q114 110 121 112',
    nail: { x: 103, y: 77, width: 14, height: 12, rx: 6 },
    halo: { cx: 110, cy: 84, r: 15 },
  },
  {
    finger: 'LR',
    outline: 'M135 135 L135 60 C135 44, 160 44, 161 60 L162 130',
    knuckle: 'M140 94 Q148 92 156 94',
    nail: { x: 140, y: 48, width: 15, height: 13, rx: 6.5 },
    halo: { cx: 147, cy: 56, r: 15 },
  },
  {
    finger: 'LM',
    outline: 'M168 130 L172 44 C173 28, 198 28, 199 44 L196 128',
    knuckle: 'M177 84 Q185 82 193 84',
    nail: { x: 178, y: 33, width: 15, height: 13, rx: 6.5 },
    halo: { cx: 185, cy: 40, r: 16 },
  },
  {
    finger: 'LI',
    outline: 'M203 130 L214 60 C216 45, 241 48, 238 64 L229 134',
    knuckle: 'M214 94 Q222 93 230 96',
    nail: { x: 219, y: 50, width: 14, height: 13, rx: 6.5 },
    halo: { cx: 226, cy: 58, r: 15 },
  },
  {
    finger: 'LT',
    outline: 'M260 178 L296 150 C309 141, 323 158, 310 171 L276 208',
    knuckle: null,
    nail: {
      x: 296,
      y: 149,
      width: 14,
      height: 11,
      rx: 5.5,
      transform: 'rotate(-35 296 149)',
    },
    halo: { cx: 305, cy: 158, r: 15 },
  },
  {
    finger: 'RT',
    outline: 'M460 178 L424 150 C411 141, 397 158, 410 171 L444 208',
    knuckle: null,
    nail: {
      x: 412,
      y: 149,
      width: 14,
      height: 11,
      rx: 5.5,
      transform: 'rotate(35 412 149)',
    },
    halo: { cx: 415, cy: 158, r: 15 },
  },
  {
    finger: 'RI',
    outline: 'M517 130 L506 60 C504 45, 479 48, 482 64 L491 134',
    knuckle: 'M490 96 Q498 93 506 94',
    nail: { x: 487, y: 50, width: 14, height: 13, rx: 6.5 },
    halo: { cx: 494, cy: 58, r: 15 },
  },
  {
    finger: 'RM',
    outline: 'M552 130 L548 44 C547 28, 522 28, 521 44 L524 128',
    knuckle: 'M527 84 Q535 82 543 84',
    nail: { x: 527, y: 33, width: 15, height: 13, rx: 6.5 },
    halo: { cx: 535, cy: 40, r: 16 },
  },
  {
    finger: 'RR',
    outline: 'M585 135 L585 60 C585 44, 560 44, 559 60 L558 130',
    knuckle: 'M564 94 Q572 92 580 94',
    nail: { x: 565, y: 48, width: 15, height: 13, rx: 6.5 },
    halo: { cx: 573, cy: 56, r: 15 },
  },
  {
    finger: 'RP',
    outline: 'M613 152 L621 88 C622 73, 599 71, 597 86 L589 138',
    knuckle: 'M599 112 Q606 110 614 112',
    nail: { x: 603, y: 77, width: 14, height: 12, rx: 6 },
    halo: { cx: 610, cy: 84, r: 15 },
  },
];

export function PracticeHands({
  target,
  shift,
  pressingFinger,
}: {
  target?: string;
  shift?: string;
  pressingFinger?: string;
}) {
  return (
    <div className="kc-wireframe-overlay finger-guide" aria-hidden="true">
      <svg viewBox="0 0 720 245" className="kc-wireframe-svg" fill="none">
        <defs>
          <linearGradient id="kcActiveFingerGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F59C5E" stopOpacity="0.72" />
            <stop offset="100%" stopColor="#F18F4C" stopOpacity="0.22" />
          </linearGradient>
          <linearGradient id="kcActiveShiftGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F97316" stopOpacity="0.75" />
            <stop offset="100%" stopColor="#D97335" stopOpacity="0.22" />
          </linearGradient>
        </defs>

        {PALMS.map((outline) => (
          <path className="kc-wf-palm" key={outline} d={outline} />
        ))}

        {FINGERS.map(({ finger, outline, knuckle, nail, halo }) => {
          const isThumbTarget =
            (target === 'LT' || target === 'RT') &&
            (finger === 'LT' || finger === 'RT');
          const guide =
            finger === target || isThumbTarget
              ? 'key'
              : finger === shift
                ? 'shift'
                : undefined;
          const isPressing = pressingFinger === finger;
          return (
            <g
              key={finger}
              className={`kc-wf-finger${isPressing ? ' is-pressing' : ''}`}
              data-finger={finger}
              data-guide={guide}
            >
              <circle
                className="kc-wf-halo"
                cx={halo.cx}
                cy={halo.cy}
                r={halo.r}
                fill={
                  guide === 'shift'
                    ? 'rgba(249,115,22,0.28)'
                    : 'rgba(59,130,246,0.28)'
                }
              />
              <path className="kc-wf-outline" d={outline} />
              <rect className="kc-wf-nail" {...nail} />
              {knuckle && <path className="kc-wf-knuckle" d={knuckle} />}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
