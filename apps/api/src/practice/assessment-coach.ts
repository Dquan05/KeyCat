export const coachPromptVersion = 'typing-assessment-coach-v1';
export const coachModel = 'local-deterministic-v1';
export const fixtures = [
  'baseline',
  'timeout',
  'invalid-output',
  'untrusted-guide',
] as const;
export type CoachFixture = (typeof fixtures)[number];
export type Locale = 'vi' | 'en';
type ObservationKind = 'speed' | 'accuracy' | 'key_pattern' | 'comparison';
type Metrics = {
  effectiveWpm: number;
  firstTryAccuracy: number;
  durationMs: number;
  correctCharacters: number;
  keyErrors: { key: string; attempts: number; mistakes: number }[];
};

export type Guidance = {
  ref: string;
  lessonRef: string | null;
  title: string;
  evidence: string;
};

export type CoachInput = {
  locale: Locale;
  latest: Metrics;
  best: Metrics | null;
  guidance: Guidance;
};

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function between(value: unknown, min: number, max = Infinity): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max
  );
}

export function coachMetrics(value: unknown): Metrics | null {
  if (!object(value)) return null;
  const { effectiveWpm, firstTryAccuracy, durationMs, correctCharacters } =
    value;
  if (
    !between(effectiveWpm, 0) ||
    !between(firstTryAccuracy, 0, 100) ||
    !between(durationMs, 1) ||
    !between(correctCharacters, 1)
  )
    return null;
  const keyErrors = Array.isArray(value.keyErrors)
    ? value.keyErrors.flatMap((entry: unknown) => {
        if (!object(entry)) return [];
        const { key, attempts, mistakes } = entry;
        if (
          typeof key !== 'string' ||
          !/^[\x20-\x7e]$/.test(key) ||
          !between(attempts, 5) ||
          !Number.isInteger(attempts) ||
          !between(mistakes, 1, attempts) ||
          !Number.isInteger(mistakes)
        )
          return [];
        return [{ key, attempts, mistakes }];
      })
    : [];
  keyErrors.sort(
    (a, b) =>
      b.mistakes / b.attempts - a.mistakes / a.attempts ||
      b.mistakes - a.mistakes ||
      a.key.charCodeAt(0) - b.key.charCodeAt(0),
  );
  return {
    effectiveWpm,
    firstTryAccuracy,
    durationMs,
    correctCharacters,
    keyErrors: keyErrors.slice(0, 5),
  };
}

const groups = {
  home: "asdfghjkl;'",
  top: 'qwertyuiop[]\\',
  bottom: 'zxcvbnm,./',
  numbers: '0123456789',
};

export function guideTopic(latest: Metrics): keyof typeof groups | 'accuracy' {
  const key = latest.keyErrors[0]?.key.toLowerCase();
  return (
    (key &&
      (Object.keys(groups) as (keyof typeof groups)[]).find((group) =>
        groups[group].includes(key),
      )) ||
    'accuracy'
  );
}

export function guidanceFor(
  locale: Locale,
  topic: ReturnType<typeof guideTopic>,
  lessonRef: string | null,
): Guidance {
  const titles =
    locale === 'vi'
      ? {
          home: 'hàng phím cơ sở',
          top: 'hàng phím trên',
          bottom: 'hàng phím dưới',
          numbers: 'hàng phím số',
          accuracy: 'độ chính xác',
        }
      : {
          home: 'home row',
          top: 'top row',
          bottom: 'bottom row',
          numbers: 'number row',
          accuracy: 'accuracy',
        };
  return {
    ref: `guide:${topic}-v1`,
    lessonRef,
    title: titles[topic],
    evidence:
      locale === 'vi'
        ? 'Luyện chậm và đều. Quay về vị trí đặt tay sau mỗi nhóm phím.'
        : 'Type slowly and evenly. Return to the home position after each key group.',
  };
}

export function makeCoaching(input: CoachInput) {
  const { locale, latest, best, guidance } = input;
  const vi = locale === 'vi';
  const n = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const summary = vi
    ? `Bài gần nhất đạt ${n.format(latest.effectiveWpm)} WPM và ${n.format(latest.firstTryAccuracy)}% chính xác ở lần gõ đầu.`
    : `Your latest assessment reached ${n.format(latest.effectiveWpm)} WPM and ${n.format(latest.firstTryAccuracy)}% first-try accuracy.`;
  const observations: { kind: ObservationKind; text: string }[] = [];
  if (latest.keyErrors.length && guideTopic(latest) !== 'accuracy') {
    observations.push({
      kind: 'key_pattern',
      text: vi
        ? `Thống kê của lượt này cho thấy bạn có thể luyện thêm ${guidance.title}.`
        : `The key samples from this attempt suggest practising the ${guidance.title}.`,
    });
  }
  if (best) {
    const signed = new Intl.NumberFormat(locale, {
      maximumFractionDigits: 2,
      signDisplay: 'exceptZero',
    });
    const speed = signed.format(latest.effectiveWpm - best.effectiveWpm);
    const accuracy = signed.format(
      latest.firstTryAccuracy - best.firstTryAccuracy,
    );
    observations.push({
      kind: 'comparison',
      text: vi
        ? `So với lần tốt nhất cùng phiên bản, lần gần nhất chênh ${speed} WPM và ${accuracy} điểm phần trăm về độ chính xác.`
        : `Compared with your best on the same version, your latest result differs by ${speed} WPM and ${accuracy} percentage points of accuracy.`,
    });
  }
  return {
    summary,
    observations,
    drills: [
      {
        title: vi
          ? `Luyện ${guidance.title} với nhịp đều`
          : `Practise ${guidance.title} at a steady pace`,
        minutes: 5,
        lessonRef: guidance.lessonRef,
        sourceRefs: [guidance.ref],
      },
    ],
    limitations: [
      vi
        ? 'Nhận xét dựa trên bài test hiện tại và chưa dùng thang phân loại trình độ.'
        : 'This advice uses the current assessment and does not assign a proficiency level.',
    ],
  };
}

export function validCoaching(
  value: unknown,
  guidance: Guidance,
  sourceRefs = [guidance.ref],
): value is ReturnType<typeof makeCoaching> {
  const exact = (
    row: unknown,
    keys: string[],
  ): row is Record<string, unknown> =>
    object(row) &&
    Object.keys(row).length === keys.length &&
    keys.every((key) => Object.hasOwn(row, key));
  const text = (value: unknown, max: number) =>
    typeof value === 'string' && value.trim().length > 0 && value.length <= max;
  return (
    exact(value, ['summary', 'observations', 'drills', 'limitations']) &&
    text(value.summary, 320) &&
    Array.isArray(value.observations) &&
    value.observations.length <= 4 &&
    value.observations.every(
      (item: unknown) =>
        exact(item, ['kind', 'text']) &&
        typeof item.kind === 'string' &&
        ['speed', 'accuracy', 'key_pattern', 'comparison'].includes(
          item.kind,
        ) &&
        text(item.text, 240),
    ) &&
    Array.isArray(value.drills) &&
    value.drills.length >= 1 &&
    value.drills.length <= 3 &&
    value.drills.every(
      (item: unknown) =>
        exact(item, ['title', 'minutes', 'lessonRef', 'sourceRefs']) &&
        text(item.title, 160) &&
        between(item.minutes, 2, 10) &&
        Number.isInteger(item.minutes) &&
        (item.lessonRef === null || item.lessonRef === guidance.lessonRef) &&
        Array.isArray(item.sourceRefs) &&
        item.sourceRefs.length <= 3 &&
        item.sourceRefs.every((ref: unknown) => typeof ref === 'string' && sourceRefs.includes(ref)),
    ) &&
    Array.isArray(value.limitations) &&
    value.limitations.length <= 3 &&
    value.limitations.every((item: unknown) => text(item, 240))
  );
}
