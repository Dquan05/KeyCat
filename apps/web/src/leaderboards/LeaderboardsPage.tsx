import { PageHeading } from '../components/ui/PageHeading';
import { useContext, useEffect, useState } from 'react';
import { apiMessage, apiRequest } from '../auth/auth-api';
import { LocaleContext, useT } from '../Locale';
import { Card } from '../components/ui/Card';

const boards = [
  'LESSONS_TOTAL',
  'SPEED_TEST',
  'CONTRIBUTORS',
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
  items: {
    rank: number;
    user: { id: string; username: string };
    metric: number;
  }[];
};

export function LeaderboardsPage({ signedIn }: { signedIn: boolean }) {
  const t = useT();
  const locale = useContext(LocaleContext);
  const [board, setBoard] = useState<Board>('LESSONS_TOTAL');
  const [period, setPeriod] = useState('all_time');
  const [configs, setConfigs] = useState<SpeedConfig[] | null>(null);
  const [configId, setConfigId] = useState('');
  const [cursor, setCursor] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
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
  const selected = configId || configs?.[0]?.id;
  const isSpeed = board === 'SPEED_TEST';
  const labels = {
    LESSONS_TOTAL: t('lessons'),
    SPEED_TEST: 'Speed Test',
    CONTRIBUTORS: t('contributors'),
    GAMES_TOTAL: t('leaderboardGames'),
  };
  const params = new URLSearchParams({ boardKey: board, period });
  if (isSpeed && selected) params.set('speedConfigId', selected);
  if (cursor) params.set('cursor', cursor);
  const path = isSpeed && !selected ? null : `/leaderboards?${params}`;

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
  const metricLabel =
    board === 'LESSONS_TOTAL'
      ? t('score')
      : isSpeed
        ? 'WPM'
        : t('leaderboardPlayers');
  const number = new Intl.NumberFormat(locale);

  return (
    <section className="page narrow">
      <PageHeading title={t('leaderboards')} />
      <Card className="leaderboard-filters member-filters">
        <label>
          {t('leaderboardBoard')}
          <select
            value={board}
            onChange={(event) => {
              setBoard(event.target.value as Board);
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
        {board !== 'GAMES_TOTAL' && (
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
        <>
          {result.data.status === 'COMING_SOON' ? (
            <p role="status">{t('leaderboardComingSoon')}</p>
          ) : (
            <>
              {signedIn && (
                <p role="status">
                  {t('leaderboardMyRank')} ·{' '}
                  {result.data.myRank === null
                    ? t('leaderboardUnranked')
                    : number.format(result.data.myRank)}
                </p>
              )}
              {result.data.items.length === 0 ? (
                <p>{t('leaderboardEmpty')}</p>
              ) : (
                <table className="leaderboard-table" aria-label={labels[board]}>
                  <thead>
                    <tr>
                      <th scope="col">{t('leaderboardRank')}</th>
                      <th scope="col">{t('username')}</th>
                      <th scope="col">{metricLabel}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.data.items.map((item) => (
                      <tr key={item.user.id}>
                        <td>{number.format(item.rank)}</td>
                        <th scope="row">{item.user.username}</th>
                        <td>{number.format(item.metric)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <div className="actions">
                {cursor && (
                  <button type="button" onClick={() => setCursor(null)}>
                    {t('firstPage')}
                  </button>
                )}
                {result.next && (
                  <button type="button" onClick={() => setCursor(result.next)}>
                    {t('nextPage')}
                  </button>
                )}
              </div>
            </>
          )}
        </>
      ) : (
        <p role="status">
          {isSpeed && configs?.length === 0
            ? t('leaderboardEmpty')
            : t('loading')}
        </p>
      )}
    </section>
  );
}
