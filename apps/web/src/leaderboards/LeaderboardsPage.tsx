import { useContext, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  TbAward,
  TbBook2,
  TbGauge,
  TbStarFilled,
  TbTrophy,
} from 'react-icons/tb';
import { apiMessage, apiRequest, type Account } from '../auth/auth-api';
import type { Session } from '../RequireSession';
import { LocaleContext, useT } from '../Locale';
import { useShopLoadout } from '../cat-house/shop-context';
import { TappoAvatar } from '../cat-house/TappoAvatar';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { PageHeading } from '../components/ui/PageHeading';

const boards = [
  'LESSONS_TOTAL',
  'SPEED_TEST',
  'CONTRIBUTORS',
  'DUELS_RATING_VI',
  'DUELS_RATING_EN',
  'DILIGENCE',
  'GAMES_TOTAL',
] as const;
type Board = (typeof boards)[number];
type SpeedConfig = {
  id: string;
  mode: 'TIME' | 'WORDS';
  timeLimitSec: number | null;
  wordTarget: number | null;
  punctuationEnabled: boolean;
  numbersEnabled: boolean;
  wordPoolVersion: string;
};
type Leaderboard = {
  status: 'AVAILABLE' | 'COMING_SOON';
  myRank: number | null;
  myMetric?: number | null;
  items: {
    rank: number;
    user: { id: string; username: string };
    metric: number;
  }[];
};
type ProgressSummary = {
  lessonsPassed: number;
  averageWpm: number | null;
  averageFirstTryAccuracy: number | null;
};

export function LeaderboardsPage({
  signedIn,
  session,
}: {
  signedIn: boolean;
  session?: Account | Session | null;
}) {
  const t = useT();
  const locale = useContext(LocaleContext);
  const { collection } = useShopLoadout();
  const [query] = useSearchParams();
  const initialBoard =
    boards.find((key) => key === query.get('boardKey')) ?? 'LESSONS_TOTAL';
  const [board, setBoard] = useState<Board>(initialBoard);
  const [period, setPeriod] = useState('all_time');
  const [configs, setConfigs] = useState<SpeedConfig[] | null>(null);
  const [configId, setConfigId] = useState(query.get('speedConfigId') ?? '');
  const [cursor, setCursor] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [summary, setSummary] = useState<ProgressSummary | null>(null);
  const [state, setState] = useState<
    | {
        path: string;
        signedIn: boolean;
        retry: number;
        data: Leaderboard;
        next: string | null;
      }
    | { path: string; signedIn: boolean; retry: number; error: string }
    | null
  >(null);
  const [configError, setConfigError] = useState('');
  const selected = configs?.find(({ id }) => id === configId)?.id ?? configs?.[0]?.id;
  const isSpeed = board === 'SPEED_TEST';
  const isDuel = board === 'DUELS_RATING_VI' || board === 'DUELS_RATING_EN';
  const labels = {
    LESSONS_TOTAL: t('lessons'),
    SPEED_TEST: 'Speed Test',
    CONTRIBUTORS: t('contributors'),
    GAMES_TOTAL: t('leaderboardGames'),
    DUELS_RATING_VI: t('leaderboardDuelsVi'),
    DUELS_RATING_EN: t('leaderboardDuelsEn'),
    DILIGENCE: t('leaderboardDiligence'),
  };
  const params = new URLSearchParams({
    boardKey: board,
    period: isDuel || board === 'DILIGENCE' ? 'all_time' : period,
  });
  if (isSpeed && selected) params.set('speedConfigId', selected);
  if (cursor) params.set('cursor', cursor);
  const path = isSpeed && !selected ? null : `/leaderboards?${params}`;

  useEffect(() => {
    if (!signedIn) {
      setSummary(null);
      return;
    }
    let active = true;
    void apiRequest<ProgressSummary>('/me/progress/summary')
      .then(({ data }) => {
        if (active) setSummary(data);
      })
      .catch(() => {
        if (active) setSummary(null);
      });
    return () => {
      active = false;
    };
  }, [signedIn]);

  useEffect(() => {
    if (!isSpeed || configs) return;
    let active = true;
    void apiRequest<{ items: SpeedConfig[] }>('/leaderboards/speed-configs')
      .then(({ data }) => {
        if (active) setConfigs(data.items);
      })
      .catch((cause: unknown) => {
        if (active) setConfigError(apiMessage(cause));
      });
    return () => {
      active = false;
    };
  }, [isSpeed, configs, retry]);

  useEffect(() => {
    if (!path) return;
    let active = true;
    void apiRequest<Leaderboard>(path)
      .then(({ data, meta }) => {
        if (active)
          setState({
            path,
            signedIn,
            retry,
            data,
            next: meta.nextCursor ?? null,
          });
      })
      .catch((cause: unknown) => {
        if (active)
          setState({ path, signedIn, retry, error: apiMessage(cause) });
      });
    return () => {
      active = false;
    };
  }, [path, signedIn, retry]);

  const current =
    state?.path === path && state.signedIn === signedIn && state.retry === retry
      ? state
      : null;
  const error =
    (isSpeed && !configs && configError) ||
    (current && 'error' in current ? current.error : '');
  const result = current && 'data' in current ? current : null;
  const metricLabel = {
    LESSONS_TOTAL: t('leaderboardTotalScore'),
    SPEED_TEST: 'WPM',
    DUELS_RATING_VI: 'Elo',
    DUELS_RATING_EN: 'Elo',
    DILIGENCE: t('leaderboardLessonStars'),
    CONTRIBUTORS: t('leaderboardPlayers'),
    GAMES_TOTAL: t('score'),
  }[board];
  const number = new Intl.NumberFormat(locale);

  const account = session && 'username' in session ? session : null;
  const myUserId = account?.id ?? null;
  const displayName = account?.displayName || account?.username || t('account');
  const username = account?.username ?? '';
  const avatarUrl = collection?.avatarUrl || account?.avatarUrl || '';
  const totalScore = collection?.totalScore ?? 0;
  const fishBalance = collection?.balance ?? 0;

  const myRank = result?.data.myRank ?? null;
  const myMetric = result?.data.myMetric ?? null;

  return (
    <section className="page kc-leaderboard-page">
      <PageHeading title={t('leaderboards')} />

      <div className="kc-leaderboard-layout">
        {/* Left Column: Main Leaderboard */}
        <div className="kc-leaderboard-main">
          <Card className="leaderboard-filters member-filters">
            <label>
              {t('leaderboardBoard')}
              <select
                value={board}
                onChange={(event) => {
                  const next = event.target.value as Board;
                  setBoard(next);
                  setCursor(null);
                }}
              >
                {boards.map((key) => (
                  <option key={key} value={key}>
                    {labels[key]}
                  </option>
                ))}
              </select>
            </label>
            {board !== 'GAMES_TOTAL' && board !== 'DILIGENCE' && !isDuel && (
              <label>
                {t('leaderboardPeriod')}
                <select
                  value={period}
                  onChange={(event) => {
                    setPeriod(event.target.value);
                    setCursor(null);
                  }}
                >
                  <option value="all_time">{t('leaderboardAllTime')}</option>
                  <option value="weekly">{t('leaderboardWeek')}</option>
                  <option value="monthly">{t('leaderboardMonth')}</option>
                </select>
              </label>
            )}
            {isSpeed && !!configs?.length && (
              <label>
                {t('mode')}
                <select
                  value={selected}
                  onChange={(event) => {
                    setConfigId(event.target.value);
                    setCursor(null);
                  }}
                >
                  {configs.map((config) => (
                    <option key={config.id} value={config.id}>
                      {[
                        config.mode === 'TIME'
                          ? `${config.timeLimitSec} s`
                          : `${config.wordTarget} ${t('leaderboardWords')}`,
                        config.punctuationEnabled && t('punctuation'),
                        config.numbersEnabled && t('numbers'),
                        config.wordPoolVersion,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </Card>
          {isDuel && <p>{t('leaderboardDuelsRule')}</p>}
          {board === 'DILIGENCE' && <p>{t('leaderboardDiligenceRule')}</p>}

          {error ? (
            <div className="notice notice-error" role="alert">
              {error}{' '}
              <button
                type="button"
                onClick={() => {
                  setConfigError('');
                  setCursor(null);
                  setRetry((value) => value + 1);
                }}
              >
                {t('retry')}
              </button>
            </div>
          ) : result ? (
            <Card className="kc-leaderboard-table-card">
              {result.data.status === 'COMING_SOON' ? (
                <p role="status" className="kc-leaderboard-empty">
                  {t('leaderboardComingSoon')}
                </p>
              ) : (
                <>
                  {result.data.items.length === 0 ? (
                    <p className="kc-leaderboard-empty">
                      {t('leaderboardEmpty')}
                    </p>
                  ) : (
                    <table
                      className="leaderboard-table kc-leaderboard-table"
                      aria-label={labels[board]}
                    >
                      <thead>
                        <tr>
                          <th scope="col">{t('leaderboardRank')}</th>
                          <th scope="col">{t('username')}</th>
                          <th scope="col">{metricLabel}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.data.items.map((item) => {
                          const isMe = myUserId && item.user.id === myUserId;
                          const medal =
                            item.rank === 1
                              ? 'is-gold'
                              : item.rank === 2
                                ? 'is-silver'
                                : item.rank === 3
                                  ? 'is-bronze'
                                  : '';
                          return (
                            <tr
                              key={item.user.id}
                              className={isMe ? 'is-me' : undefined}
                            >
                              <td>
                                <span
                                  className={`kc-rank-pill font-mono-typing${
                                    medal ? ` ${medal}` : ''
                                  }`}
                                >
                                  {number.format(item.rank)}
                                </span>
                              </td>
                              <th scope="row">{item.user.username}</th>
                              <td className="font-mono-typing">
                                {number.format(item.metric)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                  {(cursor || result.next) && (
                    <div className="actions kc-leaderboard-pager">
                      {cursor && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setCursor(null)}
                        >
                          {t('firstPage')}
                        </Button>
                      )}
                      {result.next && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setCursor(result.next)}
                        >
                          {t('nextPage')}
                        </Button>
                      )}
                    </div>
                  )}
                </>
              )}
            </Card>
          ) : (
            <Card className="kc-leaderboard-table-card">
              <p role="status" className="kc-leaderboard-empty">
                {isSpeed && configs?.length === 0
                  ? t('leaderboardEmpty')
                  : t('loading')}
              </p>
            </Card>
          )}
        </div>

        {/* Right Column: Smaller Personal Avatar + Achievements & Rank */}
        <aside className="kc-leaderboard-sidebar">
          <Card className="kc-leaderboard-me-card">
            {signedIn ? (
              <>
                <div className="kc-leaderboard-me-hero">
                  <div className="kc-leaderboard-me-avatar">
                    <TappoAvatar avatarUrl={avatarUrl} />
                  </div>
                  <strong className="kc-leaderboard-me-name">
                    {displayName}
                  </strong>
                  {username && (
                    <span className="kc-leaderboard-me-handle font-mono-typing">
                      @{username}
                    </span>
                  )}
                </div>

                <div className="kc-leaderboard-me-rank" role="status">
                  <span className="kc-leaderboard-me-rank__label">
                    <TbTrophy size={15} aria-hidden="true" />
                    {t('leaderboardMyRank')} ·{' '}
                    {myRank === null
                      ? t('leaderboardUnranked')
                      : number.format(myRank)}
                  </span>
                  <div className="kc-leaderboard-me-rank__value font-mono-typing">
                    {myRank === null ? '—' : `#${number.format(myRank)}`}
                  </div>
                  {myMetric !== null && (
                    <span className="kc-leaderboard-me-rank__sub">
                      {t('leaderboardMyMetric')}:{' '}
                      <strong className="font-mono-typing">
                        {number.format(myMetric)} {metricLabel}
                      </strong>
                    </span>
                  )}
                </div>

                <div className="kc-leaderboard-me-section">
                  <h2 className="kc-leaderboard-me-heading">
                    <TbAward size={16} aria-hidden="true" />
                    <span>{t('leaderboardMySummary')}</span>
                  </h2>
                  <div className="kc-leaderboard-me-stats">
                    <div className="kc-leaderboard-stat-tile">
                      <span className="kc-leaderboard-stat-icon kc-topbar-star-icon">
                        <TbStarFilled size={16} aria-hidden="true" />
                      </span>
                      <div>
                        <small>{t('leaderboardTotalScore')}</small>
                        <strong className="font-mono-typing">
                          {number.format(totalScore)}
                        </strong>
                      </div>
                    </div>

                    <div className="kc-leaderboard-stat-tile">
                      <img
                        src="/brand/fish-coin.png"
                        alt=""
                        className="kc-topbar-fish-icon"
                        aria-hidden="true"
                      />
                      <div>
                        <small>{t('fish')}</small>
                        <strong className="font-mono-typing">
                          {number.format(fishBalance)}
                        </strong>
                      </div>
                    </div>

                    <div className="kc-leaderboard-stat-tile">
                      <span className="kc-leaderboard-stat-icon is-accent">
                        <TbBook2 size={16} aria-hidden="true" />
                      </span>
                      <div>
                        <small>{t('leaderboardLessonsDone')}</small>
                        <strong className="font-mono-typing">
                          {summary ? number.format(summary.lessonsPassed) : '—'}
                        </strong>
                      </div>
                    </div>

                    <div className="kc-leaderboard-stat-tile">
                      <span className="kc-leaderboard-stat-icon is-accent">
                        <TbGauge size={16} aria-hidden="true" />
                      </span>
                      <div>
                        <small>{t('averageWpm')}</small>
                        <strong className="font-mono-typing">
                          {summary?.averageWpm != null
                            ? `${number.format(Math.round(summary.averageWpm))}`
                            : '—'}
                        </strong>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="kc-leaderboard-guest">
                <div className="kc-leaderboard-me-avatar">
                  <TappoAvatar avatarUrl="" />
                </div>
                <strong>{t('leaderboardMySummary')}</strong>
                <p>{t('leaderboardSignInHint')}</p>
                <Button variant="accent" size="sm" asChild>
                  <Link to="/login">{t('login')}</Link>
                </Button>
              </div>
            )}
          </Card>
        </aside>
      </div>
    </section>
  );
}
