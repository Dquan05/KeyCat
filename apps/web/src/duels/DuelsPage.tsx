import {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Link, useSearchParams } from 'react-router';
import { TbBolt, TbDoorEnter, TbUsers } from 'react-icons/tb';
import { ApiError, apiMessage } from '../auth/auth-api';
import { useShopLoadout } from '../cat-house/shop-context';
import { Button } from '../components/ui/Button';
import { LocaleContext } from '../Locale';
import { DuelTyping, type DuelCopy } from './DuelTyping';
import { RaceArena } from './RaceArena';
import {
  duelAction,
  duelState,
  watchDuels,
  type DuelProgress,
  type DuelState,
  type RoomSettings,
  type RaceLanguage,
} from './duels-api';
import './duels.css';

const defaults = { capacity: 6, roundCount: 3, durationSeconds: 60 };

function SettingsFields({
  settings,
  onChange,
  copy,
  timed = false,
}: {
  settings: RoomSettings;
  onChange: (settings: RoomSettings) => void;
  copy: DuelCopy;
  timed?: boolean;
}) {
  const fields = [
    {
      key: 'capacity',
      label: copy('Số người tối đa', 'Max players'),
      options: [2, 3, 4, 5, 6],
    },
    {
      key: 'roundCount',
      label: timed ? copy('Số ván', 'Rounds') : copy('Số màn', 'Stages'),
      options: [1, 2, 3, 4, 5],
    },
    {
      key: 'durationSeconds',
      label: copy('Giây mỗi ván', 'Seconds per round'),
      options: [30, 60, 90, 120],
    },
  ] as const;
  return (
    <div className="duel-settings">
      {fields
        .filter(({ key }) => timed || key !== 'durationSeconds')
        .map(({ key, label, options }) => (
          <label key={key}>
            {label}
            <select
              value={settings[key]}
              onChange={(event) =>
                onChange({ ...settings, [key]: Number(event.target.value) })
              }
            >
              {options.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
        ))}
    </div>
  );
}

function LanguageField({
  language,
  onChange,
  copy,
}: {
  language: RaceLanguage;
  onChange: (language: RaceLanguage) => void;
  copy: DuelCopy;
}) {
  return (
    <label>
      {copy('Ngôn ngữ đề', 'Prompt language')}
      <select
        value={language}
        onChange={(event) => onChange(event.target.value as RaceLanguage)}
      >
        <option value="vi">Tiếng Việt</option>
        <option value="en">English</option>
      </select>
    </label>
  );
}

export function DuelsPage() {
  const english = useContext(LocaleContext) === 'en';
  const number = new Intl.NumberFormat(english ? 'en' : 'vi');
  const copy = useCallback<DuelCopy>(
    (vi, en) => (english ? en : vi),
    [english],
  );
  const [search, setSearch] = useSearchParams();
  const [code, setCode] = useState(search.get('invite') ?? '');
  const [roomMode, setRoomMode] = useState<'create' | 'join'>(
    search.has('invite') ? 'join' : 'create',
  );
  const [settings, setSettings] = useState<RoomSettings>(defaults);
  const [quickLanguage, setQuickLanguage] = useState<RaceLanguage>(
    english ? 'en' : 'vi',
  );
  const [roomLanguage, setRoomLanguage] = useState<RaceLanguage>(
    english ? 'en' : 'vi',
  );
  const [draftLanguage, setDraftLanguage] = useState<RaceLanguage | null>(null);
  const [draft, setDraft] = useState<RoomSettings | null>(null);
  const [state, setState] = useState<DuelState | null>(null);
  const [offset, setOffset] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [connectionLost, setConnectionLost] = useState(false);
  const [progress, setProgress] = useState<Record<string, DuelProgress>>({});
  const [copied, setCopied] = useState(false);
  const selected = useRef<string | undefined>(search.get('match') ?? undefined);
  const generation = useRef(0);
  const reading = useRef(false);
  const changing = useRef(false);
  const busyRef = useRef(false);
  const setSearchRef = useRef(setSearch);
  setSearchRef.current = setSearch;

  const apply = useCallback((next: DuelState, before: number) => {
    generation.current++;
    const received = Date.now();
    setOffset(next.serverNow - Math.round((before + received) / 2));
    setNow(received);
    setState(next);
    setConnectionLost(false);
    if (selected.current !== next.match?.id) {
      selected.current = next.match?.id;
      setProgress({});
      setSearchRef.current(next.match ? { match: next.match.id } : {}, {
        replace: true,
      });
    }
  }, []);

  const refresh = useCallback(async () => {
    if (reading.current || changing.current) return;
    reading.current = true;
    const before = Date.now();
    const version = generation.current;
    try {
      const matchId = selected.current;
      let next;
      try {
        next = await duelState(matchId);
      } catch (cause) {
        if (
          !matchId ||
          !(cause instanceof ApiError) ||
          !['DUEL_NOT_FOUND', 'VALIDATION_ERROR'].includes(cause.code)
        )
          throw cause;
        next = await duelState();
      }
      if (version === generation.current && !changing.current)
        apply(next, before);
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === 'EMAIL_UNVERIFIED')
        setError(apiMessage(cause));
      else setConnectionLost(true);
    } finally {
      reading.current = false;
    }
  }, [apply]);

  useEffect(() => {
    void refresh();
    const controller = new AbortController();
    let timer: number | undefined;
    async function connect() {
      try {
        await watchDuels(controller.signal, (update) => {
          if (update.type === 'changed') void refresh();
          if (
            update.type === 'progress' &&
            update.matchId === selected.current
          ) {
            setProgress((previous) => ({
              ...previous,
              [update.playerId]: update,
            }));
          }
        });
      } catch {
        // The periodic snapshot also works when a proxy interrupts the stream.
      }
      if (!controller.signal.aborted) timer = window.setTimeout(connect, 1_500);
    }
    void connect();
    const poll = window.setInterval(refresh, 2_000);
    const clock = window.setInterval(() => setNow(Date.now()), 200);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.clearInterval(poll);
      window.clearInterval(clock);
    };
  }, [refresh]);

  const match = state?.match;
  const positionPoints = match?.roomCode && match.scoringVersion === 2;
  const { refreshShop } = useShopLoadout();
  const rewardedMatch = match?.rewards?.dailyFish ? match.id : null;
  useEffect(() => {
    if (rewardedMatch) void refreshShop();
  }, [rewardedMatch, refreshShop]);
  const round = match?.round;
  const boundary = match?.race
    ? match.phase === 'COUNTDOWN'
      ? (match.race.startsAt ?? undefined)
      : undefined
    : match?.phase === 'PLAYING'
      ? round?.endsAt
      : match?.phase === 'SUBMITTING'
        ? round?.submitUntil
        : round?.startsAt;
  useEffect(() => {
    if (boundary === undefined) return;
    const timer = window.setTimeout(
      refresh,
      Math.max(0, boundary - Date.now() - offset + 45),
    );
    return () => window.clearTimeout(timer);
  }, [boundary, offset, refresh]);

  async function act(action: string, payload: Record<string, unknown> = {}) {
    if (busyRef.current) return;
    busyRef.current = true;
    changing.current = true;
    setBusy(true);
    setError('');
    const before = Date.now();
    try {
      apply(await duelAction({ action, ...payload }), before);
      setDraft(null);
      setDraftLanguage(null);
    } catch (cause) {
      const known = cause instanceof ApiError ? cause.code : '';
      setError(
        known === 'DUEL_NOT_FOUND'
          ? copy(
              'Không tìm thấy phòng hoặc phòng đã hết hạn.',
              'Room not found or expired.',
            )
          : known === 'DUEL_CONFLICT'
            ? copy(
                'Trạng thái phòng đã thay đổi hoặc thao tác không hợp lệ.',
                'The room changed or this action is unavailable.',
              )
            : known === 'DUEL_INVALID'
              ? copy(
                  'Kiểm tra lại mã phòng và cài đặt.',
                  'Check the room code and settings.',
                )
              : apiMessage(cause),
      );
    } finally {
      changing.current = false;
      busyRef.current = false;
      setBusy(false);
    }
  }

  function join(event: FormEvent) {
    event.preventDefault();
    void act('join', { roomCode: code.trim() });
  }

  async function share(roomCode: string) {
    setError('');
    try {
      const url = new URL(window.location.pathname, window.location.origin);
      url.searchParams.set('invite', roomCode);
      await navigator.clipboard.writeText(url.href);
      setCopied(true);
    } catch {
      setError(
        copy(
          'Hãy sao chép mã phòng hiển thị bên dưới.',
          'Copy the displayed room code to invite someone.',
        ),
      );
    }
  }

  function exitResult() {
    generation.current++;
    selected.current = undefined;
    setSearch({}, { replace: true });
    setState(state ? { ...state, match: null } : null);
    void refresh();
  }

  const secondsTo = (time: number) =>
    Math.max(0, Math.ceil((time - now - offset) / 1_000));
  const host = !!match && match.hostId === state?.userId;
  const self = match?.players.find((player) => player.userId === state?.userId);
  const finished = match?.phase === 'FINISHED' || match?.phase === 'EXPIRED';
  const raceSelf = match?.race?.players.find(
    (player) => player.userId === state?.userId,
  );
  const canForfeit =
    raceSelf &&
    !raceSelf.forfeited &&
    raceSelf.finishMs === null &&
    (match?.phase === 'COUNTDOWN' || match?.phase === 'PLAYING');
  const currentSettings =
    draft ??
    (match
      ? {
          capacity: match.capacity,
          roundCount: match.roundCount,
          durationSeconds: match.durationSeconds,
        }
      : defaults);

  return (
    <section className="page duels-page">
      <h1 className="sr-only">{copy('Đấu gõ', 'Typing Duels')}</h1>
      {match && (
        <header className="duel-page-heading">
          <p>
            {match.roomCode
              ? copy('Phòng riêng', 'Private room')
              : copy('Đấu nhanh 1v1', 'Quick 1v1')}
            {' · '}
            {match.roundCount}{' '}
            {match.race ? copy('màn', 'stages') : copy('ván', 'rounds')} {' · '}
            {match.race
              ? match.race.language === 'vi'
                ? 'Tiếng Việt'
                : 'English'
              : `${match.durationSeconds} ${copy('giây/ván', 'seconds per round')}`}
          </p>
        </header>
      )}
      {error && (
        <p role="alert" className="duel-error">
          {error}
        </p>
      )}
      {connectionLost && (
        <p role="status">{copy('Đang kết nối lại…', 'Reconnecting…')}</p>
      )}
      {!state && !error && <p role="status">{copy('Đang tải…', 'Loading…')}</p>}
      {state && !match && (
        <div className="duel-grid duel-entry-grid">
          <section className="duel-card duel-entry-quick">
            <div className="duel-mode-icon">
              <TbBolt size={24} aria-hidden="true" />
            </div>
            <h2>{copy('Đấu nhanh 1v1', 'Quick 1v1')}</h2>
            <p>
              {copy(
                '3 màn · Dễ, Trung bình, Khó',
                '3 stages · Easy, Medium, Hard',
              )}
            </p>
            {state.queueExpiresAt ? (
              <>
                <p role="status" className="duel-search-state">
                  <strong>
                    {copy('Đang tìm đối thủ…', 'Finding an opponent…')}
                  </strong>
                  <span>
                    {state.queueLanguage
                      ? (state.queueLanguage === 'vi'
                          ? 'Tiếng Việt'
                          : 'English') + ' · '
                      : ''}
                    {secondsTo(state.queueExpiresAt)}s
                  </span>
                </p>
                <Button
                  variant="outline"
                  type="button"
                  disabled={busy}
                  onClick={() => void act('cancelSearch')}
                >
                  {copy('Hủy tìm', 'Cancel search')}
                </Button>
              </>
            ) : (
              <>
                <LanguageField
                  language={quickLanguage}
                  onChange={setQuickLanguage}
                  copy={copy}
                />
                <Button
                  variant="accent"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void act('search', { language: quickLanguage })
                  }
                >
                  {copy('Tìm trận', 'Find a match')}
                </Button>
              </>
            )}
          </section>
          <section className="duel-card duel-entry-room">
            <div className="duel-mode-icon">
              <TbUsers size={24} aria-hidden="true" />
            </div>
            <h2>{copy('Phòng riêng', 'Private room')}</h2>
            <div
              className="duel-room-switch"
              role="group"
              aria-label={copy('Phòng riêng', 'Private room')}
            >
              <Button
                type="button"
                size="sm"
                variant={roomMode === 'create' ? 'secondary' : 'ghost'}
                aria-pressed={roomMode === 'create'}
                onClick={() => setRoomMode('create')}
              >
                {copy('Tạo phòng', 'Create room')}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={roomMode === 'join' ? 'secondary' : 'ghost'}
                aria-pressed={roomMode === 'join'}
                onClick={() => setRoomMode('join')}
              >
                {copy('Nhập mã phòng', 'Enter room code')}
              </Button>
            </div>
            {roomMode === 'create' ? (
              <div className="duel-room-options">
                <LanguageField
                  language={roomLanguage}
                  onChange={setRoomLanguage}
                  copy={copy}
                />
                <SettingsFields
                  settings={settings}
                  onChange={setSettings}
                  copy={copy}
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void act('create', { ...settings, language: roomLanguage })
                  }
                >
                  {copy('Tạo phòng', 'Create room')}
                </Button>
              </div>
            ) : (
              <form onSubmit={join}>
                <label>
                  {copy('Mã phòng', 'Room code')}
                  <input
                    value={code}
                    onChange={(event) =>
                      setCode(event.target.value.toUpperCase())
                    }
                    maxLength={10}
                    required
                    pattern="[0-9A-Fa-f]{10}"
                  />
                </label>
                <Button type="submit" variant="outline" disabled={busy}>
                  <TbDoorEnter size={17} aria-hidden="true" />
                  {copy('Vào phòng', 'Join room')}
                </Button>
              </form>
            )}
          </section>
        </div>
      )}
      {match?.phase === 'LOBBY' && (
        <div className="duel-grid">
          <section className="duel-card">
            <h2>
              {copy('Sảnh chờ', 'Lobby')} · {match.players.length}/
              {match.capacity}
            </h2>
            <div className="duel-invite">
              <strong>{match.roomCode}</strong>
              <Button
                type="button"
                variant="outline"
                onClick={() => void share(match.roomCode!)}
              >
                {copied
                  ? copy('Đã sao chép', 'Copied')
                  : copy('Sao chép liên kết mời', 'Copy invite link')}
              </Button>
            </div>
            <ul className="duel-list">
              {match.players.map((player) => (
                <li key={player.userId}>
                  <span>
                    {player.name}
                    {player.userId === match.hostId &&
                      ` (${copy('chủ phòng', 'host')})`}
                  </span>
                  <span className="duel-ready" data-ready={player.ready}>
                    {player.ready
                      ? copy('Sẵn sàng', 'Ready')
                      : copy('Chưa sẵn sàng', 'Waiting')}
                  </span>
                </li>
              ))}
            </ul>
            <div className="duel-actions">
              <Button
                variant={self?.ready ? 'outline' : 'accent'}
                type="button"
                disabled={busy}
                onClick={() =>
                  void act('ready', { matchId: match.id, ready: !self?.ready })
                }
              >
                {self?.ready
                  ? copy('Hủy sẵn sàng', 'Unready')
                  : copy('Sẵn sàng', 'Ready')}
              </Button>
              {host && (
                <Button
                  variant={self?.ready ? 'accent' : 'outline'}
                  type="button"
                  disabled={
                    busy ||
                    match.players.length < 2 ||
                    match.players.some((player) => !player.ready)
                  }
                  onClick={() => void act('start', { matchId: match.id })}
                >
                  {copy('Bắt đầu', 'Start')}
                </Button>
              )}
              <Button
                variant="ghost"
                type="button"
                disabled={busy}
                onClick={() => void act('leave', { matchId: match.id })}
              >
                {copy('Rời phòng', 'Leave room')}
              </Button>
            </div>
          </section>
          {host && (
            <details className="duel-card duel-room-settings">
              <summary>{copy('Cài đặt phòng', 'Room settings')}</summary>
              <SettingsFields
                settings={currentSettings}
                onChange={setDraft}
                copy={copy}
                timed={!match.race}
              />
              {match.race && (
                <LanguageField
                  language={draftLanguage ?? match.race.language}
                  onChange={setDraftLanguage}
                  copy={copy}
                />
              )}
              <button
                type="button"
                disabled={
                  (!draft && !draftLanguage) ||
                  busy ||
                  currentSettings.capacity < match.players.length
                }
                onClick={() =>
                  void act('configure', {
                    ...currentSettings,
                    matchId: match.id,
                    language: draftLanguage ?? undefined,
                  })
                }
              >
                {copy('Lưu cài đặt', 'Save settings')}
              </button>
            </details>
          )}
        </div>
      )}
      {match?.race && state && !['LOBBY', 'EXPIRED'].includes(match.phase) && (
        <RaceArena
          match={match}
          userId={state.userId}
          now={now}
          offset={offset}
          progress={progress}
          forfeit={
            canForfeit
              ? () => {
                  if (
                    window.confirm(
                      copy(
                        'Thoát trận sẽ tính là bỏ cuộc. Bạn có muốn thoát không?',
                        'Leaving the race counts as a forfeit. Leave this race?',
                      ),
                    )
                  )
                    void act('leave', { matchId: match.id });
                }
              : undefined
          }
          busy={busy}
          onResult={(next, before) => {
            if (!changing.current) apply(next, before);
          }}
          copy={copy}
        />
      )}
      {match && round && (
        <section className="duel-card">
          <div className="duel-header">
            <h2>
              {copy('Ván', 'Round')} {round.number}/{match.roundCount}
            </h2>
            <strong>
              {secondsTo(
                match.phase === 'PLAYING' ? round.endsAt : round.startsAt,
              )}
              s
            </strong>
          </div>
          {match.phase === 'COUNTDOWN' && (
            <p role="status">{copy('Chuẩn bị bắt đầu.', 'Get ready.')}</p>
          )}
          {match.phase === 'BREAK' && (
            <p role="status">
              {copy(
                'Ván tiếp theo sắp bắt đầu.',
                'The next round starts shortly.',
              )}
            </p>
          )}
          {round.text !== null && (
            <DuelTyping
              key={`${match.id}:${round.number}`}
              matchId={match.id}
              round={{ ...round, text: round.text }}
              offset={offset}
              submitting={match.phase === 'SUBMITTING'}
              onResult={(next) => apply(next, Date.now())}
              copy={copy}
            />
          )}
          <ul className="duel-list">
            {match.players.map((player) => {
              const live = progress[player.userId];
              return (
                <li key={player.userId}>
                  <span>{player.name}</span>
                  <span>
                    {live?.round === round.number ? live.correct : 0}{' '}
                    {copy('ký tự đúng (tạm tính)', 'correct chars (live)')}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {match && !match.race && match.rounds.length > 0 && (
        <section className="duel-card">
          <h2>{copy('Kết quả', 'Results')}</h2>
          {match.phase === 'FINISHED' && (
            <p role="status">
              {match.winnerIds.length === 1
                ? `${copy('Thắng trận', 'Match winner')} · ${match.players.find((player) => player.userId === match.winnerIds[0])?.name}`
                : match.winnerIds.length
                  ? copy('Hòa trận', 'Draw')
                  : copy(
                      'Trận kết thúc không có người thắng.',
                      'The match ended without a winner.',
                    )}
            </p>
          )}
          {match.rewards && (
            <div className="duel-actions">
              {match.rewards.dailyFish > 0 && (
                <span>
                  +{match.rewards.dailyFish}{' '}
                  {copy('Cá chuỗi ngày', 'daily streak Fish')}
                </span>
              )}
              {match.rewards.ratingDelta !== null ? (
                <span>
                  {new Intl.NumberFormat(english ? 'en' : 'vi', {
                    signDisplay: 'exceptZero',
                  }).format(match.rewards.ratingDelta)}{' '}
                  Elo · {match.rewards.rating}
                </span>
              ) : (
                <span>
                  {match.rewards.ratingSettled
                    ? copy(
                        'Trận này không tính Elo.',
                        'This match was unrated.',
                      )
                    : copy('Đang chốt Elo…', 'Finalizing Elo…')}
                </span>
              )}
              <Link to="/leaderboards?boardKey=DUELS_RATING">
                {copy('Bảng xếp hạng 1v1', '1v1 leaderboard')}
              </Link>
            </div>
          )}
          <ul className="duel-list">
            {match.totals.map((player) => (
              <li key={player.userId}>
                <span>
                  #{player.rank} {player.name}
                </span>
                <span>
                  {positionPoints
                    ? `${number.format(player.points)} ${copy('điểm trận', 'match points')}`
                    : `${player.wins} ${copy('ván thắng', 'round wins')}`}{' '}
                  · {player.correct} {copy('ký tự đúng', 'correct chars')}
                </span>
              </li>
            ))}
          </ul>
          {[...match.rounds].reverse().map((entry) => (
            <details key={entry.number}>
              <summary>
                {copy('Ván', 'Round')} {entry.number}
              </summary>
              <ul className="duel-list">
                {entry.results.map(({ userId, name, score, points }) => (
                  <li key={userId}>
                    <span>
                      {name}
                      {entry.winnerIds.includes(userId) &&
                        ` · ${copy('Thắng ván', 'Round winner')}`}
                    </span>
                    <span>
                      {score
                        ? `${score.correct} ${copy('ký tự đúng', 'correct chars')} · ${score.accuracy}%${positionPoints ? ` · ${number.format(points)} ${copy('điểm', 'pts')}` : ''}`
                        : copy('Chưa nộp', 'No submission')}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </section>
      )}
      {(finished || raceSelf?.forfeited) && (
        <div className="duel-actions">
          {match?.phase === 'EXPIRED' && (
            <p>{copy('Phòng đã hết hạn.', 'This room has expired.')}</p>
          )}
          <button type="button" onClick={exitResult}>
            {copy('Về sảnh đấu', 'Back to duels')}
          </button>
        </div>
      )}
    </section>
  );
}
