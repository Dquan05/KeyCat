import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  isValidTypingText,
  MAX_EVENTS,
  normalizeTypingText,
  type TypingEvent,
} from '../../../../packages/typing-core/src/index';
import { PracticeKeyboard } from '../practice/PracticeKeyboard';
import { Button } from '../components/ui/Button';
import {
  finishDuelRound,
  sendDuelProgress,
  type DuelMatch,
  type DuelProgress,
  type DuelState,
  type RaceStage,
} from './duels-api';
import type { DuelCopy } from './DuelTyping';

function prefix(a: string, b: string) {
  let length = 0;
  while (length < a.length && length < b.length && a[length] === b[length])
    length++;
  return length;
}

function formatTime(ms: number) {
  const centiseconds = Math.floor(Math.max(0, ms) / 10);
  return `${Math.floor(centiseconds / 6000)}:${String(Math.floor(centiseconds / 100) % 60).padStart(2, '0')}.${String(centiseconds % 100).padStart(2, '0')}`;
}

function StageInput({
  match,
  stage,
  offset,
  onResult,
  copy,
}: {
  match: DuelMatch;
  stage: RaceStage;
  offset: number;
  onResult: (state: DuelState, started: number) => void;
  copy: DuelCopy;
}) {
  const key = `keycat:race:${match.id}:${stage.number}`;
  const [saved] = useState(() => {
    try {
      const entry = JSON.parse(sessionStorage.getItem(key) ?? 'null');
      if (
        entry &&
        typeof entry.text === 'string' &&
        Array.isArray(entry.events)
      )
        return entry as { text: string; events: TypingEvent[] };
    } catch {
      /* Continue with an empty stage if storage is unavailable. */
    }
    return { text: '', events: [] as TypingEvent[] };
  });
  const [draft, setDraft] = useState(saved.text);
  const [committed, setCommitted] = useState(saved.text);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [capsLock, setCapsLock] = useState(false);
  const current = useRef(saved);
  const composing = useRef(false);
  const handler = useRef(onResult);
  handler.current = onResult;
  const finished = committed === stage.text;
  const lastProgress = useRef(-1);

  useEffect(() => {
    const interval = window.setInterval(() => {
      const correct = prefix(current.current.text, stage.text);
      if (correct === lastProgress.current) return;
      lastProgress.current = correct;
      void sendDuelProgress(match.id, stage.number, correct).catch(() => {});
    }, 650);
    return () => window.clearInterval(interval);
  }, [match.id, stage.number, stage.text]);

  useEffect(() => {
    if (!finished || current.current.text !== stage.text) return;
    let live = true;
    const started = Date.now();
    void finishDuelRound(match.id, stage.number, current.current.events)
      .then((state) => {
        if (!live) return;
        try {
          sessionStorage.removeItem(key);
        } catch {
          /* Optional recovery storage. */
        }
        handler.current(state, started);
      })
      .catch(() => {
        if (live) setError(true);
      });
    return () => {
      live = false;
    };
  }, [finished, key, match.id, retry, stage.number, stage.text]);

  function commit(value: string) {
    const next = normalizeTypingText(value).slice(0, stage.text.length);
    const old = current.current;
    if (next && !isValidTypingText(next)) {
      setDraft(old.text);
      return;
    }
    const shared = prefix(old.text, next);
    const deletes = old.text.length - shared;
    const inserts = next.slice(shared);
    if (old.events.length + deletes + inserts.length > MAX_EVENTS) {
      setDraft(old.text);
      return;
    }
    const events = [...old.events];
    let time = Math.max(
      0,
      Date.now() + offset - stage.startedAt,
      (events.at(-1)?.activeTimeMs ?? -1) + 1,
    );
    for (let i = 0; i < deletes; i++)
      events.push({
        seq: events.length + 1,
        kind: 'BACKSPACE',
        activeTimeMs: time++,
      });
    for (const char of inserts)
      events.push({
        seq: events.length + 1,
        kind: 'INSERT',
        char,
        activeTimeMs: time++,
      });
    current.current = { text: next, events };
    setDraft(next);
    setCommitted(next);
    try {
      sessionStorage.setItem(key, JSON.stringify(current.current));
    } catch {
      /* The current tab keeps the proof. */
    }
  }

  const correct = prefix(draft, stage.text);
  return (
    <div className="race-stage">
      <div className="duel-typing" aria-hidden="true">
        {Array.from(stage.text, (char, index) => (
          <span
            key={index}
            className={
              index < correct
                ? 'correct'
                : index === draft.length
                  ? 'cursor'
                  : index < draft.length && draft[index] !== char
                    ? 'wrong'
                    : ''
            }
          >
            {char}
          </span>
        ))}
      </div>
      <textarea
        autoFocus
        rows={2}
        value={draft}
        aria-label={copy('Vùng gõ thi đấu', 'Race typing area')}
        aria-describedby="race-target"
        lang={match.race?.language}
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="off"
        autoComplete="off"
        readOnly={finished}
        onKeyDown={(event) => setCapsLock(event.getModifierState('CapsLock'))}
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={(event) => {
          composing.current = false;
          commit(event.currentTarget.value);
        }}
        onChange={(event) => {
          if (composing.current) setDraft(event.target.value);
          else commit(event.target.value);
        }}
        onPaste={(event) => event.preventDefault()}
        onDrop={(event) => event.preventDefault()}
        onCut={(event) => event.preventDefault()}
      />
      <p id="race-target" className="race-sr">
        {stage.text}
      </p>
      <div className="race-stage-footer">
        <progress
          value={correct}
          max={stage.text.length}
          aria-label={copy('Tiến độ của bạn', 'Your progress')}
        />
        <span className="font-mono-typing">
          {correct}/{stage.text.length}
        </span>
      </div>
      {error && (
        <button
          type="button"
          onClick={() => {
            setError(false);
            setRetry(retry + 1);
          }}
        >
          {copy('Thử nộp lại màn', 'Retry stage submission')}
        </button>
      )}
      {finished && !error && (
        <p role="status">{copy('Đang xác nhận màn…', 'Verifying stage…')}</p>
      )}
      <details className="race-keyboard">
        <summary>{copy('Bàn phím gợi ý', 'Keyboard guide')}</summary>
        <PracticeKeyboard
          next={stage.text[correct] ?? ''}
          capsLock={capsLock}
          feedback={null}
          showHands={false}
        />
      </details>
    </div>
  );
}

export function RaceArena({
  match,
  userId,
  now,
  offset,
  progress,
  onResult,
  copy,
  forfeit,
  busy,
}: {
  match: DuelMatch;
  userId: string;
  now: number;
  offset: number;
  progress: Record<string, DuelProgress>;
  onResult: (state: DuelState, started: number) => void;
  copy: DuelCopy;
  forfeit?: () => void;
  busy: boolean;
}) {
  const race = match.race!;
  const self = race.players.find((player) => player.userId === userId);
  const finished = match.phase === 'FINISHED';
  const rewards = finished ? match.rewards : null;
  const ms =
    self?.finishMs ??
    (race.startsAt === null
      ? 0
      : Math.min(now + offset, race.endsAt) - race.startsAt);
  const stage = race.stage;
  const levels: Record<string, string> = {
    easy: copy('Dễ', 'Easy'),
    medium: copy('Trung bình', 'Medium'),
    hard: copy('Khó', 'Hard'),
  };
  const players = race.players
    .map((player) => ({
      ...player,
      name:
        match.players.find(({ userId: id }) => player.userId === id)?.name ??
        '',
      live:
        !finished &&
        !player.forfeited &&
        progress[player.userId]?.round === player.completedStages + 1
          ? progress[player.userId]
          : null,
    }))
    .sort(
      (a, b) =>
        Number(a.forfeited) - Number(b.forfeited) ||
        (a.rank ?? Number.MAX_SAFE_INTEGER) -
          (b.rank ?? Number.MAX_SAFE_INTEGER) ||
        b.completedStages - a.completedStages ||
        (b.live?.correct ?? 0) - (a.live?.correct ?? 0),
    );
  return (
    <div className="race-layout">
      <section
        className="duel-card race-main"
        data-finished={finished || undefined}
      >
        <div className="duel-header">
          <h2>
            {stage
              ? `${copy('Màn', 'Stage')} ${stage.number}/${match.roundCount} · ${levels[stage.difficulty]}`
              : finished
                ? copy('Kết quả', 'Results')
                : copy('Đua hoàn thành', 'Completion race')}
          </h2>
          <span
            className="race-timer"
            aria-label={copy('Đồng hồ thi đấu', 'Race timer')}
          >
            {match.phase === 'COUNTDOWN'
              ? `${Math.max(0, Math.ceil(-ms / 1000))}s`
              : formatTime(finished ? Math.max(0, ms) : ms)}
          </span>
        </div>
        {match.phase === 'COUNTDOWN' && (
          <p role="status">{copy('Chuẩn bị bắt đầu', 'Get ready')}</p>
        )}
        {stage && (
          <StageInput
            key={`${match.id}:${stage.number}`}
            match={match}
            stage={stage}
            offset={offset}
            copy={copy}
            onResult={onResult}
          />
        )}
        {finished && (
          <p role="status" className="race-winner">
            {match.winnerIds.length === 1
              ? `${copy('Thắng trận', 'Match winner')} · ${players.find((player) => player.userId === match.winnerIds[0])?.name}`
              : match.winnerIds.length > 1
                ? copy('Hòa trận', 'Draw')
                : copy('Trận đã kết thúc.', 'The race has ended.')}
          </p>
        )}
        {self && self.finishMs !== null && (
          <p>
            {copy('Đã về đích', 'Finished')} · #{self.rank} ·{' '}
            {formatTime(self.finishMs)}
          </p>
        )}
        {!finished && self?.finishMs != null && (
          <p role="status" className="muted">
            {copy('Đang chờ chốt trận…', 'Waiting for final results…')}
          </p>
        )}
        {self?.forfeited && (
          <p role="status">
            {copy('Đã bỏ cuộc', 'Forfeited')} · #{self.rank}
          </p>
        )}
        {finished && self?.finishMs === null && !self.forfeited && (
          <p>
            {copy('Chưa hoàn thành', 'Did not finish')}
            {self.rank ? ` · #${self.rank}` : ''} · {self.completedStages}/
            {match.roundCount}
          </p>
        )}
        {rewards && (
          <div className="duel-actions duel-rewards">
            <strong>
              {rewards.dailyFish > 0 ? '+' : ''}
              {rewards.dailyFish} {copy('Xu Cá', 'Fish coins')}
            </strong>
            <span>
              {rewards.ratingDelta === null
                ? rewards.ratingSettled
                  ? copy(
                      'Trận chưa đủ điều kiện tính Elo.',
                      'No Elo change for this race.',
                    )
                  : copy('Đang chờ kết quả Elo…', 'Waiting for Elo results…')
                : `${rewards.ratingDelta >= 0 ? '+' : ''}${rewards.ratingDelta} Elo · ${rewards.rating}`}
            </span>
            <Link
              to={`/leaderboards?boardKey=DUELS_RATING_${race.language.toUpperCase()}`}
            >
              {copy('Bảng xếp hạng', 'Leaderboard')}
            </Link>
          </div>
        )}
      </section>
      <aside className="duel-card race-standings">
        <h2>
          {finished
            ? copy('Thứ hạng', 'Standings')
            : copy('Tiến độ trực tiếp', 'Live progress')}
        </h2>
        <ol>
          {players.map((player, index) => (
            <li
              key={player.userId}
              className={player.userId === userId ? 'race-self' : ''}
            >
              <strong>
                {player.rank
                  ? `#${player.rank}`
                  : match.phase === 'FINISHED'
                    ? '–'
                    : `#${index + 1}`}{' '}
                {player.name}
                {player.userId === userId && (
                  <small> · {copy('Bạn', 'You')}</small>
                )}
              </strong>
              <span>
                {player.forfeited
                  ? copy('Đã bỏ cuộc', 'Forfeited')
                  : player.finishMs !== null
                    ? `${copy('Về đích', 'Finished')} · ${formatTime(player.finishMs)}`
                    : finished
                      ? copy('Chưa hoàn thành', 'Did not finish')
                      : `${player.completedStages}/${match.roundCount} ${copy('màn', 'stages')}`}
              </span>
              {player.live && player.finishMs === null && (
                <progress
                  aria-label={`${player.name} · ${copy('Tiến độ màn', 'Stage progress')}`}
                  max={player.live.total ?? 1}
                  value={player.live.correct}
                />
              )}
            </li>
          ))}
        </ol>
        {forfeit && (
          <div className="race-standings-actions">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={forfeit}
            >
              {copy('Thoát trận', 'Leave race')}
            </Button>
          </div>
        )}
      </aside>
    </div>
  );
}
