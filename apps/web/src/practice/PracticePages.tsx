import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type CompositionEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  TbArrowLeft,
  TbCat,
  TbFlame,
  TbGauge,
  TbHandStop,
  TbKeyboard,
  TbPalette,
  TbPaw,
  TbStopwatch,
  TbTarget,
  TbVolume,
  TbVolume2,
  TbVolumeOff,
} from 'react-icons/tb';
import {
  initialState,
  isValidTypingChar,
  metrics,
  normalizeKey,
  reduceEvent,
  MAX_EVENTS,
  MAX_PROOF_BYTES,
  type TypingEvent,
  type TypingState,
} from '../../../../packages/typing-core/src/index';
import { ApiError, apiMessage } from '../auth/auth-api';
import { useT } from '../Locale';
import {
  playCelebrationChime,
  playMechanicalSound,
  type KeySoundMode,
} from '../lib/key-sound';
import { Button } from '../components/ui/Button';
import { HelpPopover } from '../components/ui/HelpPopover';
import { useShopLoadout } from '../cat-house/shop-context';
import { DraggableTappo } from './DraggableTappo';
import {
  PracticeKeyboard,
  practiceKeyCode,
  practiceKeyHand,
  type CatBreed,
  type HandGuideMode,
} from './PracticeKeyboard';
import {
  abandonAttempt,
  finishAttempt,
  getAttempt,
  type Attempt,
  type Mode,
} from './practice-api';

type Stored = {
  attempt: Attempt;
  events: TypingEvent[];
  pending?: { key: string; body: unknown };
  source: string;
  pauseStarted?: number;
  pausedMs?: number;
  inputStarted?: number;
};

const attemptStoragePrefix = 'keycat-attempt:';
const storageKey = (id: string) => `${attemptStoragePrefix}${id}`;

export function readStored(id: string): Stored | null {
  try {
    return JSON.parse(
      sessionStorage.getItem(storageKey(id)) || 'null',
    ) as Stored | null;
  } catch {
    return null;
  }
}

function saveStored(value: Stored) {
  sessionStorage.setItem(
    storageKey(value.attempt.attemptId),
    JSON.stringify(value),
  );
}

function retireStoredAttempt(value: Stored) {
  if (value.attempt.mode === 'ASSESSMENT')
    sessionStorage.removeItem(storageKey(value.attempt.attemptId));
  else saveStored({ attempt: value.attempt, source: value.source, events: [] });
}

export function clearPracticeStorage(
  expiredOnly = false,
  resumeAttemptId?: string,
) {
  try {
    for (let index = sessionStorage.length - 1; index >= 0; index--) {
      const key = sessionStorage.key(index);
      if (!key?.startsWith(attemptStoragePrefix)) continue;
      if (resumeAttemptId && key === storageKey(resumeAttemptId)) continue;
      const stored = expiredOnly
        ? readStored(key.slice(attemptStoragePrefix.length))
        : null;
      if (stored && Date.parse(stored.attempt?.expiresAt) > Date.now())
        continue;
      sessionStorage.removeItem(key);
    }
  } catch {
    // Browser storage may be disabled.
  }
}

function completedDestination(saved: Stored) {
  return saved.attempt.mode === 'ASSESSMENT'
    ? '/typing-assessment'
    : resultPath(saved.attempt.attemptId);
}

export const isTemplate = (mode: Mode) =>
  mode === 'TEMPLATE_TEXT' || mode === 'TEMPLATE_GAME_CONTENT';

const isTimed = (attempt: Attempt) =>
  attempt.mode === 'SPEED_TIME' ||
  (attempt.mode === 'TEMPLATE_GAME_CONTENT' &&
    attempt.configSnapshot.speedMode === 'TIME');

function typingProof(saved: Stored) {
  return isTemplate(saved.attempt.mode)
    ? {
        eventLogVersion: 3,
        events: saved.events.map(({ kind, activeTimeMs, char }) =>
          kind === 'INSERT' ? [kind, activeTimeMs, char] : [kind, activeTimeMs],
        ),
      }
    : { eventLogVersion: 1, events: saved.events };
}

export function saveAttempt(attempt: Attempt, source: string) {
  saveStored({ attempt, events: [], source });
}

export function deviceSupported() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(pointer: fine)').matches &&
    window.innerWidth >= 720
  );
}

export function resultPath(id: string) {
  return `/results/${encodeURIComponent(id)}`;
}

export function PracticePage({
  settings,
}: {
  settings: {
    showKeyboard: boolean;
    showHands: boolean;
    typingFont: string;
    fontSize: number;
    soundEnabled?: boolean;
  };
  avatarUrl?: string | null;
}) {
  const t = useT();
  const { attemptId = '' } = useParams();
  const navigate = useNavigate();
  const {
    equippedTappo,
    equippedPaws,
    activeThemeBackgroundUrl,
    themeMode,
  } = useShopLoadout();

  const [stored, setStored] = useState<Stored | null>(() =>
    readStored(attemptId),
  );
  const [state, setState] = useState<TypingState>(() => {
    const saved = readStored(attemptId);
    if (!saved) return initialState('');
    try {
      return saved.events.reduce(
        reduceEvent,
        initialState(saved.attempt.content.text),
      );
    } catch {
      return initialState(saved.attempt.content.text);
    }
  });
  const [serverStatus, setServerStatus] = useState('loading');
  const [validationRun, setValidationRun] = useState(0);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [clock, setClock] = useState(0);
  const [showTappo, setShowTappo] = useState(true);
  const [tapPose, setTapPose] = useState<'left' | 'right'>();
  const [combo, setCombo] = useState(0);
  const [tappoMood, setTappoMood] = useState<'normal' | 'excited' | 'error'>(
    'normal',
  );
  const [catSpeech, setCatSpeech] = useState('');
  const [focused, setFocused] = useState(false);
  const [keyboardOverride, setKeyboardOverride] = useState<boolean>();
  const [handsOverride, setHandsOverride] = useState<boolean>();
  const [handMode, setHandMode] = useState<HandGuideMode>('paws');
  const [showZones, setShowZones] = useState(true);
  const [soundMode, setSoundMode] = useState<KeySoundMode>(() =>
    settings.soundEnabled ? 'thock' : 'off',
  );
  const [capsLock, setCapsLock] = useState(false);
  const [feedback, setFeedback] = useState<{
    code: string;
    wrong: boolean;
  } | null>(null);
  const [caret, setCaret] = useState<{
    left: number;
    top: number;
    height: number;
    visible: boolean;
  }>({ left: 0, top: 0, height: 28, visible: false });

  const showKeyboard = keyboardOverride ?? settings.showKeyboard;
  const showHands = handsOverride ?? settings.showHands;
  const inputRef = useRef<HTMLDivElement>(null);
  const imeInputRef = useRef<HTMLTextAreaElement>(null);
  const composingRef = useRef(false);
  const [composingText, setComposingText] = useState('');
  const storedRef = useRef(stored);
  const stateRef = useRef(state);
  storedRef.current = stored;
  stateRef.current = state;

  function focusTypingInput() {
    imeInputRef.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 150);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  useEffect(() => {
    if (!tapPose) return;
    const timer = window.setTimeout(() => setTapPose(undefined), 130);
    return () => window.clearTimeout(timer);
  }, [tapPose]);

  useEffect(() => {
    if (!catSpeech) return;
    const timer = window.setTimeout(() => setCatSpeech(''), 1800);
    return () => window.clearTimeout(timer);
  }, [catSpeech]);

  useEffect(() => {
    const area = inputRef.current;
    if (!area) return;
    const cursorEl = area.querySelector<HTMLElement>('.cursor-char');
    if (cursorEl) {
      setCaret({
        left: cursorEl.offsetLeft - 1,
        top: cursorEl.offsetTop + 2,
        height: Math.max(22, cursorEl.offsetHeight - 4),
        visible: true,
      });
      const pad = 28;
      const cursorTop = cursorEl.offsetTop;
      const cursorBottom = cursorTop + cursorEl.offsetHeight;
      if (cursorTop < area.scrollTop + pad) {
        area.scrollTo({
          top: Math.max(0, cursorTop - pad),
          behavior: 'smooth',
        });
      } else if (cursorBottom > area.scrollTop + area.clientHeight - pad) {
        area.scrollTo({
          top: Math.max(0, cursorBottom - area.clientHeight + pad),
          behavior: 'smooth',
        });
      }
    } else {
      setCaret((prev) => ({ ...prev, visible: false }));
    }
  }, [
    state.cursor,
    serverStatus,
    settings.fontSize,
    settings.typingFont,
    showKeyboard,
  ]);

  useEffect(() => {
    if (!stored) {
      setServerStatus('missing');
      return;
    }
    if (
      stored.attempt.mode === 'ASSESSMENT' &&
      Date.parse(stored.attempt.expiresAt) <= Date.now()
    ) {
      expireAssessment(stored);
      return;
    }
    let active = true;
    void getAttempt(attemptId)
      .then((data) => {
        if (!active) return;
        if (data.status === 'EXPIRED' && stored.attempt.mode === 'ASSESSMENT') {
          expireAssessment(stored);
        } else if (
          data.status === 'COMPLETED' ||
          data.status === 'ABANDONED' ||
          data.status === 'EXPIRED'
        ) {
          retireStoredAttempt(stored);
          navigate(completedDestination(stored), { replace: true });
        } else setServerStatus('ready');
      })
      .catch((cause) => {
        if (active) {
          if (
            stored.attempt.mode === 'ASSESSMENT' &&
            cause instanceof ApiError &&
            cause.code === 'ATTEMPT_EXPIRED'
          ) {
            expireAssessment(stored);
          } else {
            setError(apiMessage(cause));
            setServerStatus('error');
          }
        }
      });
    return () => {
      active = false;
    };
  }, [attemptId, navigate, validationRun]);

  function expireAssessment(saved: Stored) {
    retireStoredAttempt(saved);
    navigate(completedDestination(saved), {
      replace: true,
      state: { assessmentExpired: true },
    });
  }

  function elapsed(saved: Stored) {
    if (!saved.inputStarted) return 0;
    return Math.max(
      0,
      Math.floor(
        (saved.pauseStarted ?? Date.now()) -
          saved.inputStarted -
          (saved.pausedMs ?? 0),
      ),
    );
  }

  function append(event: TypingEvent, pressedCode?: string, isWrong?: boolean) {
    const saved = storedRef.current;
    if (!saved || saved.pending) return;
    try {
      const nextState = reduceEvent(stateRef.current, event);
      const next = { ...saved, events: [...saved.events, event] };
      if (
        next.events.length > MAX_EVENTS ||
        new TextEncoder().encode(JSON.stringify(typingProof(next))).length >
          MAX_PROOF_BYTES
      ) {
        setError(t('eventLimit'));
        return;
      }
      saveStored(next);
      storedRef.current = next;
      stateRef.current = nextState;
      setStored(next);
      setState(nextState);

      if (event.kind === 'INSERT') {
        playMechanicalSound(soundMode, !!isWrong);
        if (showTappo) {
          const hand = pressedCode ? practiceKeyHand(pressedCode) : undefined;
          setTapPose(
            hand
              ? hand === 'L'
                ? 'left'
                : 'right'
              : event.seq % 2
                ? 'left'
                : 'right',
          );
        }
        if (isWrong) {
          setCombo(0);
          setTappoMood('error');
          setCatSpeech(t('practiceErrorHint'));
        } else {
          setCombo((prev) => {
            const nextCombo = prev + 1;
            if (nextCombo >= 10) {
              setTappoMood('excited');
              if (nextCombo === 10)
                setCatSpeech(`10x ${t('practiceComboGreat')}`);
              else if (nextCombo === 25)
                setCatSpeech(`25x ${t('practiceComboSpeed')}`);
            } else {
              setTappoMood('normal');
            }
            return nextCombo;
          });
        }
      }

      if (!isTimed(saved.attempt) && metrics(nextState).completed) {
        playCelebrationChime(soundMode);
        void submit(next);
      }
    } catch {
      setError(t('badKey'));
    }
  }

  async function submit(saved: Stored) {
    if (saved.pending) return;
    const body =
      saved.attempt.content.kind === 'INTRO'
        ? { eventLogVersion: 2, acknowledged: true }
        : typingProof(saved);
    const next = { ...saved, pending: { key: crypto.randomUUID(), body } };
    saveStored(next);
    storedRef.current = next;
    setStored(next);
    await retryFinish(next);
  }

  async function retryFinish(saved: Stored) {
    if (!saved.pending || submitting) return;
    if (Date.now() >= Date.parse(saved.attempt.expiresAt)) {
      if (saved.attempt.mode === 'ASSESSMENT') {
        expireAssessment(saved);
        return;
      }
      retireStoredAttempt(saved);
      setError(t('expiredAttempt'));
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const finished = await finishAttempt(
        saved.attempt.attemptId,
        saved.pending.body,
        saved.pending.key,
      );
      retireStoredAttempt(saved);
      navigate(completedDestination(saved), {
        replace: true,
        ...(finished.recorded === false && {
          state: { assessmentVersionChanged: true },
        }),
      });
    } catch (cause) {
      if (
        saved.attempt.mode === 'ASSESSMENT' &&
        cause instanceof ApiError &&
        cause.code === 'ATTEMPT_EXPIRED'
      ) {
        expireAssessment(saved);
      } else {
        setError(`${apiMessage(cause)} ${t('pendingRetry')}`);
      }
    } finally {
      setSubmitting(false);
    }
  }

  function commitCharacters(raw: string) {
    const saved = storedRef.current;
    if (
      !saved ||
      serverStatus !== 'ready' ||
      saved.pending ||
      stateRef.current.paused ||
      submitting
    )
      return;
    const text = raw.replace(/\r\n?/g, '\n').normalize('NFC');
    for (const ch of text) {
      if (!isValidTypingChar(ch)) continue;
      if (stateRef.current.cursor >= saved.attempt.content.text.length) break;
      const expected = saved.attempt.content.text[stateRef.current.cursor];
      let current = storedRef.current!;
      if (!current.inputStarted) {
        current = { ...current, inputStarted: Date.now() };
        saveStored(current);
        storedRef.current = current;
        setStored(current);
      }
      const code = practiceKeyCode('', ch);
      const isWrong = ch !== expected;
      if (showKeyboard && code) {
        setFeedback({ code, wrong: isWrong });
      }
      append(
        {
          seq: stateRef.current.lastSeq + 1,
          kind: 'INSERT',
          char: ch,
          activeTimeMs: elapsed(current),
          shift: false,
          capsLock,
        },
        code,
        isWrong,
      );
    }
  }

  function onCompositionStart() {
    composingRef.current = true;
    setComposingText('');
  }

  function onCompositionUpdate(event: CompositionEvent<HTMLTextAreaElement>) {
    setComposingText(event.data ?? '');
  }

  function onCompositionEnd(event: CompositionEvent<HTMLTextAreaElement>) {
    composingRef.current = false;
    setComposingText('');
    const el = event.currentTarget;
    const value = el.value || event.data || '';
    el.value = '';
    if (value) commitCharacters(value);
  }

  function onImeInput(event: FormEvent<HTMLTextAreaElement>) {
    if (composingRef.current) return;
    const el = event.currentTarget;
    const value = el.value;
    if (!value) return;
    el.value = '';
    commitCharacters(value);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    const saved = storedRef.current;
    if (
      !saved ||
      serverStatus !== 'ready' ||
      saved.pending ||
      stateRef.current.paused ||
      submitting
    )
      return;
    if (event.key === 'Escape') {
      imeInputRef.current?.blur();
      return;
    }
    if (
      composingRef.current ||
      event.nativeEvent.isComposing ||
      event.key === 'Process' ||
      event.key === 'Dead' ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey
    )
      return;
    const expected = saved.attempt.content.text[stateRef.current.cursor];
    const caps = event.getModifierState('CapsLock');
    setCapsLock(caps);
    const normalized = normalizeKey(event.key, true, expected, true, {
      shift: event.shiftKey,
      capsLock: caps,
    });
    const code = practiceKeyCode(event.code, event.key);
    const isWrong =
      normalized?.kind === 'INSERT' && normalized.char !== expected;

    if (
      showKeyboard &&
      (normalized || event.key === 'Shift' || event.key === 'CapsLock') &&
      code
    ) {
      setFeedback({ code, wrong: isWrong });
    }
    if (!normalized) return;
    if (normalized.preventDefault) event.preventDefault();
    if (normalized.kind === 'BACKSPACE' && stateRef.current.cursor === 0)
      return;
    if (
      normalized.kind === 'INSERT' &&
      stateRef.current.cursor >= saved.attempt.content.text.length
    )
      return;
    let current = saved;
    if (!current.inputStarted) {
      current = { ...current, inputStarted: Date.now() };
      saveStored(current);
      storedRef.current = current;
      setStored(current);
    }
    append(
      {
        seq: stateRef.current.lastSeq + 1,
        kind: normalized.kind,
        ...(normalized.char ? { char: normalized.char } : {}),
        activeTimeMs: elapsed(current),
        shift: event.shiftKey,
        capsLock: caps,
      },
      code,
      isWrong,
    );
  }

  useEffect(() => {
    const interval = window.setInterval(() => {
      const saved = storedRef.current;
      if (
        !saved ||
        !saved.inputStarted ||
        saved.pending ||
        stateRef.current.paused ||
        serverStatus !== 'ready'
      )
        return;
      const now = elapsed(saved);
      setClock(now);
      if (
        isTimed(saved.attempt) &&
        saved.attempt.configSnapshot.preset &&
        now >= saved.attempt.configSnapshot.preset * 1000
      ) {
        const event: TypingEvent = {
          seq: stateRef.current.lastSeq + 1,
          kind: 'TIMEOUT',
          activeTimeMs: Math.max(
            saved.attempt.configSnapshot.preset * 1000,
            stateRef.current.lastActiveTimeMs,
          ),
        };
        append(event);
        const updated = storedRef.current;
        if (updated) void submit(updated);
      }
    }, 100);
    return () => window.clearInterval(interval);
  }, [serverStatus]);

  useEffect(() => {
    function visibility() {
      const saved = storedRef.current;
      if (!saved?.inputStarted || saved.pending) return;
      if (
        (document.hidden || !document.hasFocus()) &&
        !stateRef.current.paused
      ) {
        const next = { ...saved, pauseStarted: Date.now() };
        saveStored(next);
        storedRef.current = next;
        setStored(next);
        append({
          seq: stateRef.current.lastSeq + 1,
          kind: 'PAUSE',
          activeTimeMs: elapsed(next),
        });
      } else if (!document.hidden && stateRef.current.paused) {
        const next = {
          ...saved,
          pausedMs:
            (saved.pausedMs ?? 0) +
            (Date.now() - (saved.pauseStarted ?? Date.now())),
          pauseStarted: undefined,
        };
        saveStored(next);
        storedRef.current = next;
        setStored(next);
        append({
          seq: stateRef.current.lastSeq + 1,
          kind: 'RESUME',
          activeTimeMs: stateRef.current.lastActiveTimeMs,
        });
      }
    }
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('blur', visibility);
    window.addEventListener('focus', visibility);
    if (stateRef.current.paused && document.hasFocus()) visibility();
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('blur', visibility);
      window.removeEventListener('focus', visibility);
    };
  }, []);

  async function abandon() {
    const saved = storedRef.current;
    if (!saved) return;
    try {
      await abandonAttempt(saved.attempt.attemptId, crypto.randomUUID());
      retireStoredAttempt(saved);
      navigate(saved.source);
    } catch (cause) {
      setError(apiMessage(cause));
    }
  }

  function selectHandMode(mode: HandGuideMode) {
    if (mode === 'none') {
      setHandsOverride(false);
    } else {
      setHandMode(mode);
      setHandsOverride(true);
    }
  }

  function cycleSound() {
    const order: KeySoundMode[] = ['thock', 'click', 'off'];
    const next = order[(order.indexOf(soundMode) + 1) % order.length];
    setSoundMode(next);
    if (next !== 'off') playMechanicalSound(next, false);
  }

  if (!stored || serverStatus === 'missing')
    return (
      <section className="page narrow">
        <h1>{t('missingAttempt')}</h1>
        <p className="notice">{t('missingAttemptDetail')}</p>
        <Link to="/history">{t('history')}</Link>
      </section>
    );

  const isIntro = stored.attempt.content.kind === 'INTRO';
  const preview = metrics(state);
  const targetText = stored.attempt.content.text;
  const speedTest = stored.attempt.mode === 'SPEED_TIME' || stored.attempt.mode === 'SPEED_WORDS';
  const wordsRemaining = stored.attempt.mode === 'SPEED_WORDS'
    ? (targetText.slice(state.cursor).match(/\S+/g)?.length ?? 0)
    : null;
  const visibleStart = Math.max(0, state.cursor - 80);
  const visibleText = targetText.slice(
    visibleStart,
    Math.max(visibleStart + 250, state.cursor + 200),
  );
  const remaining = isTimed(stored.attempt)
    ? Math.max(
        0,
        (stored.attempt.configSnapshot.preset ?? 0) - Math.floor(clock / 1000),
      )
    : null;
  const startedTyping = !!stored.inputStarted || state.cursor > 0;
  const activeHandPill: HandGuideMode = showHands ? handMode : 'none';
  const soundLabel =
    soundMode === 'thock'
      ? t('practiceSoundThock')
      : soundMode === 'click'
        ? t('practiceSoundClick')
        : t('practiceSoundOff');

  const pawsCfg = equippedPaws?.config ?? {};
  const pawsBreed: CatBreed =
    pawsCfg.preset === 'tabby' ||
    pawsCfg.preset === 'tuxedo' ||
    pawsCfg.preset === 'mochi'
      ? pawsCfg.preset
      : 'mochi';
  const leftPawUrl =
    typeof pawsCfg.leftPawUrl === 'string' ? pawsCfg.leftPawUrl : undefined;
  const rightPawUrl =
    typeof pawsCfg.rightPawUrl === 'string' ? pawsCfg.rightPawUrl : undefined;

  return (
    <section
      className={`page practice-page kc-practice-page kc-practice-compact${
        activeThemeBackgroundUrl ? ' has-theme-bg' : ''
      }`}
      data-cat={pawsBreed}
      data-theme-bg-mode={activeThemeBackgroundUrl ? themeMode : undefined}
    >
      {activeThemeBackgroundUrl && (
        <div
          className="kc-practice-theme-bg"
          aria-hidden="true"
          style={{
            backgroundImage: `url("${activeThemeBackgroundUrl.replace(/"/g, '\\"')}")`,
          }}
        />
      )}
      {/* Semantic heading hidden visually (topbar already shows Practice) */}
      <h1 className="sr-only">{isIntro ? t('intro') : t('typeText')}</h1>

      {serverStatus === 'loading' && (
        <p role="status">{t('checkingAttempt')}</p>
      )}
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {serverStatus === 'error' && (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setError('');
            setServerStatus('loading');
            setValidationRun((run) => run + 1);
          }}
        >
          {t('retry')}
        </Button>
      )}

      {isIntro ? (
        <div className="kc-intro-wrap">
          <p className="lesson-intro">{targetText}</p>
          <div className="actions">
            <Button
              type="button"
              variant="accent"
              disabled={submitting || serverStatus !== 'ready'}
              onClick={() => void submit(stored)}
            >
              {t('readingDone')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              disabled={submitting || !!stored.pending}
              onClick={() => void abandon()}
            >
              <TbArrowLeft size={17} aria-hidden="true" />
              {t('exit')}
            </Button>
          </div>
        </div>
      ) : (
        <div className={`kc-practice-layout${speedTest ? ' is-speed-test' : ''}`}>
          {/* LEFT VERTICAL COMPACT METRICS RAIL */}
          <aside
            className="kc-metrics-rail"
            aria-label={t('provisionalMetrics')}
          >
            <dl className="kc-vertical-metrics">
              <div>
                <dt>
                  <TbGauge size={15} aria-hidden="true" />
                  <span>{t('wpm')}</span>
                </dt>
                <dd className="font-mono-typing">{preview.effectiveWpm}</dd>
              </div>
              <div>
                <dt>
                  <TbTarget size={15} aria-hidden="true" />
                  <span>{t('accuracy')}</span>
                </dt>
                <dd className="font-mono-typing">
                  {preview.firstTryAccuracy}%
                </dd>
              </div>
              <div>
                <dt>
                  <TbStopwatch size={15} aria-hidden="true" />
                  <span>
                    {t(wordsRemaining !== null ? 'speedWordsRemaining' : remaining === null ? 'timeElapsed' : 'timeRemaining')}
                  </span>
                </dt>
                <dd className="font-mono-typing">
                  {wordsRemaining ?? `${remaining ?? Math.floor(clock / 1000)}s`}
                </dd>
              </div>
              {!speedTest && <div className="kc-metric-combo">
                <dt>
                  <TbFlame size={15} aria-hidden="true" />
                  <span>{t('practiceCombo')}</span>
                </dt>
                <dd className="font-mono-typing">{combo}</dd>
              </div>}
            </dl>
          </aside>

          {/* LARGE CENTER STAGE: CONTROL DOCK + TYPING BOX + 3D KEYBOARD */}
          <div
            className={`kc-practice-center${
              showKeyboard ? '' : ' is-keyboard-hidden'
            }`}
          >
            {/* Compact Control Dock */}
            <div className="kc-practice-dock">
              <div className="kc-dock-progress">
                <span id="practice-label" className="sr-only">
                  {t('typingArea')}
                </span>
                <progress
                  aria-label={t('typingProgress')}
                  value={state.cursor}
                  max={targetText.length}
                />
              </div>

              <div className="kc-dock-controls practice-controls">
                <div
                  className="kc-hand-pills kc-hand-pills--compact"
                  role="group"
                  aria-label={t('hands')}
                >
                  <button
                    type="button"
                    className={activeHandPill === 'paws' ? 'is-active' : ''}
                    disabled={!showKeyboard}
                    onClick={() => selectHandMode('paws')}
                  >
                    <TbPaw size={13} aria-hidden="true" />
                    <span>{t('practiceHandPaws')}</span>
                  </button>
                  <button
                    type="button"
                    className={
                      activeHandPill === 'wireframe' ? 'is-active' : ''
                    }
                    disabled={!showKeyboard}
                    onClick={() => selectHandMode('wireframe')}
                  >
                    <TbHandStop size={13} aria-hidden="true" />
                    <span>{t('practiceHandWireframe')}</span>
                  </button>
                  <button
                    type="button"
                    className={activeHandPill === 'none' ? 'is-active' : ''}
                    disabled={!showKeyboard}
                    onClick={() => selectHandMode('none')}
                  >
                    <span>{t('practiceHandNone')}</span>
                  </button>
                </div>

                <div className="kc-dock-icons">
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    className="kc-dock-btn"
                    aria-label={t('keyboard')}
                    title={t('keyboard')}
                    aria-pressed={showKeyboard}
                    onClick={() => setKeyboardOverride(!showKeyboard)}
                  >
                    <TbKeyboard size={16} aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    className="kc-dock-btn"
                    aria-label={t('hands')}
                    title={t('hands')}
                    aria-pressed={showHands}
                    disabled={!showKeyboard}
                    onClick={() => setHandsOverride(!showHands)}
                  >
                    <TbHandStop size={16} aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    className="kc-dock-btn"
                    aria-label={t('practiceZonesToggle')}
                    title={t('practiceZonesToggle')}
                    aria-pressed={showZones}
                    disabled={!showKeyboard}
                    onClick={() => setShowZones((prev) => !prev)}
                  >
                    <TbPalette size={16} aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    className="kc-dock-btn"
                    aria-label={`${t('practiceSoundLabel')}: ${soundLabel}`}
                    title={`${t('practiceSoundLabel')}: ${soundLabel}`}
                    aria-pressed={soundMode !== 'off'}
                    onClick={cycleSound}
                  >
                    {soundMode === 'off' ? (
                      <TbVolumeOff size={16} aria-hidden="true" />
                    ) : soundMode === 'thock' ? (
                      <TbVolume size={16} aria-hidden="true" />
                    ) : (
                      <TbVolume2 size={16} aria-hidden="true" />
                    )}
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    className="kc-dock-btn"
                    aria-label={t('showTappo')}
                    title={t('showTappo')}
                    aria-pressed={showTappo}
                    onClick={() => setShowTappo(!showTappo)}
                  >
                    <TbCat size={16} aria-hidden="true" />
                  </Button>
                  <HelpPopover
                    title={t('helpGuide')}
                    className="kc-dock-btn"
                  >
                    <p>{t('typingInstruction')}</p>
                    <p>{t('provisionalMetrics')}</p>
                    <p>{t('practiceDragTappo')}</p>
                  </HelpPopover>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="kc-dock-exit"
                    disabled={submitting || !!stored.pending}
                    onClick={() => void abandon()}
                  >
                    <TbArrowLeft size={16} aria-hidden="true" />
                    <span>{t('exit')}</span>
                  </Button>
                </div>
              </div>
            </div>

            {/* Typing Stage */}
            {serverStatus === 'ready' && (
              <div className="practice-input kc-practice-input">
                <div className="kc-typing-stage-box">
                  {!startedTyping && (
                    <span className="kc-start-pill" aria-hidden="true">
                      <TbPaw size={13} aria-hidden="true" />
                      {t('practiceStartRibbon')}
                    </span>
                  )}

                  {!focused && startedTyping && !stored.pending && (
                    <button
                      type="button"
                      className="kc-focus-overlay"
                      onClick={focusTypingInput}
                    >
                      <span className="kc-focus-overlay__pill">
                        <TbPaw size={14} aria-hidden="true" />
                        <span>{t('practiceFocusBanner')}</span>
                      </span>
                    </button>
                  )}

                  <textarea
                    ref={imeInputRef}
                    className="kc-ime-proxy"
                    aria-labelledby="practice-label"
                    autoCapitalize="off"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    onKeyDown={onKeyDown}
                    onKeyUp={(event) =>
                      setCapsLock(event.getModifierState('CapsLock'))
                    }
                    onCompositionStart={onCompositionStart}
                    onCompositionUpdate={onCompositionUpdate}
                    onCompositionEnd={onCompositionEnd}
                    onInput={onImeInput}
                    onPaste={(event) => event.preventDefault()}
                    onFocus={() => setFocused(true)}
                    onBlur={() => {
                      composingRef.current = false;
                      setComposingText('');
                      setFocused(false);
                      setFeedback(null);
                    }}
                  />

                  <div
                    ref={inputRef}
                    className={`typing-area kc-typing-area font-mono-typing${
                      focused ? ' is-focused' : ''
                    }${targetText.includes('\n') ? ' is-multiline-code' : ''}`}
                    onClick={focusTypingInput}
                    style={{
                      fontFamily:
                        settings.typingFont === 'monospace'
                          ? "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, monospace"
                          : settings.typingFont,
                      fontSize: settings.fontSize,
                    }}
                  >
                    {caret.visible && (
                      <span
                        className="kc-gliding-caret"
                        style={{
                          left: caret.left,
                          top: caret.top,
                          height: caret.height,
                        }}
                        aria-hidden="true"
                      />
                    )}
                    {composingText && caret.visible && (
                      <span
                        className="kc-ime-preview"
                        style={{
                          left: caret.left,
                          top: Math.max(0, caret.top - 26),
                        }}
                        aria-hidden="true"
                      >
                        {composingText}
                      </span>
                    )}
                    {Array.from(visibleText, (char, offset) => {
                      const index = visibleStart + offset;
                      const cls =
                        index === state.cursor
                          ? 'cursor-char'
                          : index < state.cursor
                            ? state.typed[index] === char
                              ? 'correct-char'
                              : 'wrong-char'
                            : '';
                      if (char === '\n') {
                        return (
                          <Fragment key={index}>
                            <span className={`${cls} kc-newline-char`}>↵</span>
                            <br />
                          </Fragment>
                        );
                      }
                      return (
                        <span key={index} className={cls}>
                          {char === '\t' ? '⇥' : char}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Compact Tilted 3D Mechanical Keyboard */}
            {serverStatus === 'ready' && showKeyboard && (
              <PracticeKeyboard
                next={targetText[state.cursor] ?? ''}
                showHands={showHands}
                handMode={handMode}
                showZones={showZones}
                catBreed={pawsBreed}
                leftPawUrl={leftPawUrl}
                rightPawUrl={rightPawUrl}
                capsLock={capsLock}
                feedback={feedback}
              />
            )}
          </div>
        </div>
      )}

      {/* Draggable Cutout Tappo Cat (Detached from User Avatar) */}
      {!isIntro && showTappo && serverStatus === 'ready' && (
        <DraggableTappo
          tappoItem={equippedTappo}
          fallbackBreed={pawsBreed}
          pose={tapPose}
          mood={tappoMood}
          speech={catSpeech}
          correctCount={preview.scoredCorrectCount}
        />
      )}

      {stored.pending && (
        <div className="notice" role="status">
          <p>{t('pendingResult')}</p>
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={() => void retryFinish(stored)}
          >
            {submitting ? t('loading') : t('retryResult')}
          </Button>
        </div>
      )}
    </section>
  );
}
