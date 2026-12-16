import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  initialState,
  MAX_EVENTS,
  metrics,
  normalizeKey,
  reduceEvent,
  replayEvents,
  type TypingEvent,
} from '../../../../packages/typing-core/src/index';
import {
  finishDuelRound,
  sendDuelProgress,
  type DuelRound,
  type DuelState,
} from './duels-api';

export type DuelCopy = (vi: string, en: string) => string;

export function DuelTyping({
  matchId,
  round,
  offset,
  submitting,
  onResult,
  copy,
}: {
  matchId: string;
  round: DuelRound & { text: string };
  offset: number;
  submitting: boolean;
  onResult: (state: DuelState) => void;
  copy: DuelCopy;
}) {
  const key = `keycat:duel:${matchId}:${round.number}`;
  const [restored] = useState(() => {
    try {
      const events = JSON.parse(
        sessionStorage.getItem(key) ?? '[]',
      ) as TypingEvent[];
      return { events, state: replayEvents(round.text, events) };
    } catch {
      return { events: [] as TypingEvent[], state: initialState(round.text) };
    }
  });
  const events = useRef(restored.events);
  const current = useRef(restored.state);
  const [rendered, setRendered] = useState(current.current);
  const [submitError, setSubmitError] = useState(false);
  const [focused, setFocused] = useState(false);
  const lastSent = useRef(-1);
  const target = useRef<HTMLDivElement>(null);
  const result = useRef(onResult);
  result.current = onResult;
  const end = useRef(round.endsAt - offset);
  end.current = round.endsAt - offset;

  useEffect(() => {
    if (!submitting && document.activeElement === document.body)
      target.current?.focus();
  }, [submitting]);

  useEffect(() => {
    if (submitting) return;
    const timer = window.setInterval(() => {
      const state = current.current;
      if (state.lastSeq === lastSent.current || Date.now() >= end.current)
        return;
      lastSent.current = state.lastSeq;
      void sendDuelProgress(
        matchId,
        round.number,
        metrics(state).scoredCorrectCount,
      ).catch(() => {});
    }, 650);
    return () => window.clearInterval(timer);
  }, [matchId, round.number, submitting]);

  useEffect(() => {
    function clearProof() {
      try {
        sessionStorage.removeItem(key);
      } catch {
        // Storage can be disabled while the round is still playable.
      }
    }
    if (round.submitted) {
      clearProof();
      return;
    }
    if (!submitting) return;
    let cancelled = false;
    let retry: number | undefined;
    async function submit() {
      try {
        const state = await finishDuelRound(
          matchId,
          round.number,
          events.current,
        );
        if (!cancelled) {
          clearProof();
          result.current(state);
        }
      } catch {
        if (cancelled) return;
        setSubmitError(true);
        retry = window.setTimeout(submit, 650);
      }
    }
    void submit();
    return () => {
      cancelled = true;
      window.clearTimeout(retry);
    };
  }, [key, matchId, round.number, round.submitted, submitting]);

  function type(event: KeyboardEvent<HTMLDivElement>) {
    if (
      submitting ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.nativeEvent.isComposing
    )
      return;
    const state = current.current;
    const change = normalizeKey(
      event.key,
      true,
      state.text[state.cursor],
      false,
    );
    if (!change) return;
    event.preventDefault();
    const elapsed = Date.now() + offset - round.startsAt;
    if (
      elapsed < 0 ||
      Date.now() >= end.current ||
      state.lastSeq >= MAX_EVENTS ||
      (change.kind === 'BACKSPACE'
        ? state.cursor === 0
        : state.cursor >= state.text.length)
    )
      return;
    const previous = events.current.at(-1)?.activeTimeMs ?? -1;
    const activeTimeMs = Math.max(elapsed, previous + 1);
    if (activeTimeMs > round.endsAt - round.startsAt) return;
    const input: TypingEvent = {
      seq: state.lastSeq + 1,
      kind: change.kind,
      char: change.char,
      activeTimeMs,
    };
    const next = reduceEvent(state, input);
    current.current = next;
    events.current.push(input);
    try {
      sessionStorage.setItem(key, JSON.stringify(events.current));
    } catch {
      /* The current tab retains the proof. */
    }
    setRendered(next);
  }

  const start = Math.max(0, (Math.floor(rendered.cursor / 64) - 1) * 64);
  const visible = rendered.text.slice(start, start + 200);
  return (
    <>
      <div
        className="duel-typing"
        ref={target}
        tabIndex={submitting ? -1 : 0}
        role="textbox"
        aria-label={copy('Vùng gõ thi đấu', 'Race typing area')}
        aria-readonly={submitting}
        onKeyDown={type}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      >
        {Array.from(visible, (char, index) => {
          const position = start + index;
          const status =
            position === rendered.cursor
              ? 'cursor'
              : position < rendered.cursor
                ? rendered.typed[position] === char
                  ? 'correct'
                  : 'wrong'
                : '';
          return (
            <span key={position} className={status}>
              {char}
            </span>
          );
        })}
      </div>
      {!focused && !submitting && (
        <p>
          {copy('Chọn vùng chữ để bắt đầu gõ.', 'Focus the text area to type.')}
        </p>
      )}
      {submitting && (
        <p role="status">
          {round.submitted
            ? copy('Đã nộp bài.', 'Round submitted.')
            : submitError
              ? copy('Đang thử gửi lại kết quả…', 'Retrying submission…')
              : copy('Đang nộp bài…', 'Submitting round…')}
        </p>
      )}
    </>
  );
}
