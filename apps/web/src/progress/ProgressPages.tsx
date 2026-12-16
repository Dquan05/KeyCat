import { useContext, useEffect, useState, type MouseEvent } from 'react';
import { Link } from 'react-router';
import {
  TbArrowRight,
  TbBook2,
  TbCat,
  TbClipboardCheck,
  TbClock,
  TbFish,
  TbGauge,
  TbHistory,
  TbKeyboard,
  TbStarFilled,
  TbStopwatch,
  TbTarget,
  TbTrophy,
} from 'react-icons/tb';
import { apiMessage, apiRequest } from '../auth/auth-api';
import { getLessons, type Lesson } from '../lessons/lessons-api';
import { resultPath } from '../practice/PracticePages';
import { LocaleContext, useStatusLabel, useT } from '../Locale';
import { playMechanicalSound } from '../lib/key-sound';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { PageHeading } from '../components/ui/PageHeading';
import { CountUp, TappoAvatar } from '../cat-house/TappoAvatar';
import { WalkingCatWidget } from '../components/WalkingCatWidget';
import { QuickWarmupCard, WeakKeyHeatmap } from './DashboardWidgets';

type DayStats = {
  day: string;
  averageWpm: number;
  averageFirstTryAccuracy?: number;
};
type Stats = {
  empty: boolean;
  attemptsCompleted: number;
  lessonsPracticed: number;
  lessonsPassed: number;
  lessonStreak?: number;
  totalActiveMs: number;
  averageWpm: number | null;
  averageFirstTryAccuracy: number | null;
  chart: DayStats[];
  weakKeys: { key: string; mistakeRate: number }[];
};
type HistoryItem = {
  attemptId: string;
  mode: string;
  status: string;
  title: string | null;
  createdAt: string;
  result: {
    effectiveWpm?: number | null;
    firstTryAccuracy?: number | null;
  } | null;
};
type CatHouseSummary = {
  balance: number;
  avatarUrl: string;
};

function HistoryList({ items }: { items: HistoryItem[] }) {
  const t = useT();
  const locale = useContext(LocaleContext);
  const statusLabel = useStatusLabel();
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const number = new Intl.NumberFormat(locale);
  return (
    <ul className="history-list">
      {items.map((item) => (
        <li key={item.attemptId} className="history-entry">
          <span className="history-entry__icon">
            <TbHistory size={18} aria-hidden="true" />
          </span>
          <div>
            <Link
              className="history-entry__title"
              to={resultPath(item.attemptId)}
            >
              {item.title || item.mode}
            </Link>
            <p>
              <time dateTime={item.createdAt}>
                {date.format(new Date(item.createdAt))}
              </time>{' '}
              · {statusLabel(item.status)}
            </p>
          </div>
          <p className="history-entry__metrics font-mono-typing">
            {item.result?.effectiveWpm != null && (
              <span>{number.format(item.result.effectiveWpm)} WPM</span>
            )}
            {item.result?.firstTryAccuracy != null && (
              <span>{number.format(item.result.firstTryAccuracy)}%</span>
            )}
          </p>
          <Button variant="ghost" size="sm" asChild>
            <Link to={resultPath(item.attemptId)}>
              {t('viewResult')}
              <TbArrowRight size={15} aria-hidden="true" />
            </Link>
          </Button>
        </li>
      ))}
    </ul>
  );
}

function ProgressChart({ days }: { days: DayStats[] }) {
  const t = useT();
  const locale = useContext(LocaleContext);
  const [metric, setMetric] = useState<
    'averageWpm' | 'averageFirstTryAccuracy'
  >('averageWpm');
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const date = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'numeric',
    timeZone: 'UTC',
  });
  const points = days.filter((point) => point[metric] != null).slice(-7);
  const accuracy = metric === 'averageFirstTryAccuracy';
  const max = accuracy
    ? 100
    : Math.max(
        10,
        Math.ceil(
          Math.max(0, ...points.map((point) => point.averageWpm)) / 10,
        ) * 10,
      );
  const suffix = accuracy ? '%' : ' WPM';

  const W = 600;
  const H = 200;
  const padL = 40;
  const padR = 20;
  const padT = 18;
  const padB = 30;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const coords = points.map((point, index) => {
    const value = point[metric]!;
    const x =
      points.length === 1
        ? padL + innerW / 2
        : padL + (index / (points.length - 1)) * innerW;
    const y = padT + innerH - (value / max) * innerH;
    return {
      x,
      y,
      value,
      day: point.day,
      label: date.format(new Date(point.day)),
    };
  });

  const linePath = coords
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${padT + innerH} L ${coords[0].x.toFixed(1)} ${padT + innerH} Z`
      : '';
  const hovered = activeIdx !== null ? coords[activeIdx] : null;
  const strokeColor = accuracy ? '#D97335' : '#F18F4C';

  return (
    <Card
      as="section"
      aria-labelledby="daily-progress"
      className="kc-panel dashboard-chart"
    >
      <div className="dashboard-panel-heading">
        <div>
          <h2 id="daily-progress">{t('chart')}</h2>
          <p className="kc-panel__sub">{t('dashboardChartSubtitle')}</p>
        </div>
        <div className="dashboard-chart__controls">
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={!accuracy}
            onClick={() => {
              setMetric('averageWpm');
              setActiveIdx(null);
            }}
          >
            WPM
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={accuracy}
            onClick={() => {
              setMetric('averageFirstTryAccuracy');
              setActiveIdx(null);
            }}
          >
            {t('firstAccuracy')}
          </Button>
        </div>
      </div>

      {points.length ? (
        <>
          <p className="dashboard-chart__scale">
            {t(accuracy ? 'averageAccuracy' : 'averageWpm')} · 0–
            {number.format(max)}
            {suffix}
          </p>

          <div className="kc-svg-chart-wrap">
            <svg
              className="kc-svg-chart"
              viewBox={`0 0 ${W} ${H}`}
              role="img"
              aria-label={t(accuracy ? 'averageAccuracy' : 'averageWpm')}
            >
              <defs>
                <linearGradient id="kcChartFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
                  <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
                </linearGradient>
              </defs>

              {[0, 0.5, 1].map((ratio) => {
                const y = padT + innerH - ratio * innerH;
                const val = Math.round(max * ratio);
                return (
                  <g key={ratio}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={W - padR}
                      y2={y}
                      className="kc-chart-grid"
                    />
                    <text
                      x={padL - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="kc-chart-axis"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {hovered && (
                <line
                  x1={hovered.x}
                  y1={padT}
                  x2={hovered.x}
                  y2={padT + innerH}
                  stroke={strokeColor}
                  strokeDasharray="3 3"
                  strokeOpacity="0.55"
                  strokeWidth="1.5"
                />
              )}

              {coords.length > 1 && (
                <>
                  <path d={areaPath} fill="url(#kcChartFill)" />
                  <path
                    d={linePath}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="kc-chart-line"
                  />
                </>
              )}

              {coords.map((pt, idx) => (
                <g key={pt.day}>
                  <text
                    x={pt.x}
                    y={H - 8}
                    textAnchor="middle"
                    className="kc-chart-axis"
                  >
                    {pt.label}
                  </text>
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={activeIdx === idx ? 7 : 5}
                    fill={strokeColor}
                    stroke="var(--surface)"
                    strokeWidth="2.5"
                    className="kc-chart-dot"
                    onMouseEnter={() => setActiveIdx(idx)}
                    onMouseLeave={() => setActiveIdx(null)}
                  />
                </g>
              ))}
            </svg>

            {hovered && (
              <div
                className="kc-chart-tooltip font-mono-typing"
                style={{
                  left: `${Math.min(82, Math.max(18, (hovered.x / W) * 100))}%`,
                }}
              >
                <small>{hovered.label}</small>
                <strong>
                  {number.format(hovered.value)}
                  {suffix}
                </strong>
              </div>
            )}
          </div>

          <ol
            className="kc-chart-chips"
            aria-label={t(accuracy ? 'averageAccuracy' : 'averageWpm')}
          >
            {coords.map((pt, idx) => (
              <li
                key={pt.day}
                className={activeIdx === idx ? 'is-active' : undefined}
                onMouseEnter={() => setActiveIdx(idx)}
                onMouseLeave={() => setActiveIdx(null)}
              >
                <time dateTime={pt.day} title={pt.day}>
                  {pt.label}
                </time>
                <strong className="font-mono-typing">
                  {number.format(pt.value)}
                  {accuracy ? '%' : ''}
                </strong>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className="empty-state">{t('dashboardNoMeasurements')}</p>
      )}
    </Card>
  );
}

export function DashboardPage({ theme }: { theme: 'light' | 'dark' }) {
  const t = useT();
  const locale = useContext(LocaleContext);
  const [stats, setStats] = useState<Stats | null>(null);
  const [recent, setRecent] = useState<HistoryItem[] | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [catHouse, setCatHouse] = useState<CatHouseSummary | null>(null);
  const [lessonFilter, setLessonFilter] = useState<string>('ALL');
  const [heroTilt, setHeroTilt] = useState('');
  const [pawPress, setPawPress] = useState<'none' | 'left' | 'right'>('none');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void Promise.allSettled([
      apiRequest<Stats>('/me/stats'),
      apiRequest<{ items: HistoryItem[] }>('/me/history?limit=5'),
      getLessons(),
      apiRequest<CatHouseSummary>('/me/cat-house'),
    ]).then(([progress, history, lessonsRes, houseRes]) => {
      if (!active) return;
      if (progress.status === 'fulfilled') setStats(progress.value.data);
      if (history.status === 'fulfilled') setRecent(history.value.data.items);
      if (lessonsRes.status === 'fulfilled') {
        setLessons(lessonsRes.value.data.items);
      }
      if (houseRes.status === 'fulfilled') setCatHouse(houseRes.value.data);
      if (progress.status === 'rejected') setError(apiMessage(progress.reason));
      else if (history.status === 'rejected')
        setError(apiMessage(history.reason));
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [retry]);

  function tapHeroKey(side: 'left' | 'right') {
    playMechanicalSound('thock', false);
    setPawPress(side);
    window.setTimeout(() => setPawPress('none'), 140);
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (event.key.toLowerCase() === 'a') tapHeroKey('left');
      else if (event.key.toLowerCase() === 'd') tapHeroKey('right');
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const suggestion = lessons.find(
    (lesson) => lesson.practiceTargetId && !lesson.best,
  );
  const filteredLessons = lessons
    .filter(
      (lesson) => lessonFilter === 'ALL' || lesson.lessonType === lessonFilter,
    )
    .slice(0, 6);

  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const totalLessons = lessons.length || 0;
  const passedCount = stats?.lessonsPassed ?? 0;
  const progressPct =
    totalLessons > 0
      ? Math.min(100, Math.round((passedCount / totalLessons) * 100))
      : 0;
  const ringCircumference = 131.9;
  const ringOffset =
    ringCircumference - (ringCircumference * progressPct) / 100;

  function onHeroMove(event: MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const rx = ((event.clientY - rect.top) / rect.height - 0.5) * -4;
    const ry = ((event.clientX - rect.left) / rect.width - 0.5) * 4;
    setHeroTilt(`perspective(1000px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`);
  }

  const statsCards =
    stats &&
    ([
      {
        label: 'averageWpm',
        icon: TbGauge,
        numeric: stats.averageWpm,
        value: stats.averageWpm == null ? '—' : number.format(stats.averageWpm),
        suffix: stats.averageWpm == null ? '' : ' WPM',
        accent: 'blue',
      },
      {
        label: 'averageAccuracy',
        icon: TbTarget,
        numeric: null,
        value:
          stats.averageFirstTryAccuracy == null
            ? '—'
            : number.format(stats.averageFirstTryAccuracy) + '%',
        suffix: '',
        accent: 'emerald',
      },
      {
        label: 'activeTime',
        icon: TbClock,
        numeric: null,
        value: new Intl.NumberFormat(locale, {
          style: 'unit',
          unit: stats.totalActiveMs >= 60_000 ? 'minute' : 'second',
          unitDisplay: 'short',
          maximumFractionDigits: 1,
        }).format(
          stats.totalActiveMs / (stats.totalActiveMs >= 60_000 ? 60_000 : 1000),
        ),
        suffix: '',
        accent: 'terra',
      },
      {
        label: 'passed',
        icon: TbTrophy,
        numeric: stats.lessonsPassed,
        value: number.format(stats.lessonsPassed),
        suffix: totalLessons > 0 ? ` / ${totalLessons}` : '',
        accent: 'blue',
        ring: true,
      },
      {
        label: 'practiced',
        icon: TbBook2,
        numeric: stats.lessonsPracticed,
        value: number.format(stats.lessonsPracticed),
        suffix: '',
        accent: 'indigo',
      },
      {
        label: 'completed',
        icon: TbKeyboard,
        numeric: stats.attemptsCompleted,
        value: number.format(stats.attemptsCompleted),
        suffix: '',
        accent: 'terra',
      },
    ] as const);

  return (
    <section className="page dashboard-page">
      <PageHeading title={t('dashboard')} />
      {stats && <p>{t('lessonStreak')} · <strong>{number.format(stats.lessonStreak ?? 0)}</strong> {t('lessonStreakDays')}</p>}

      {/* HERO CARD WITH 3D TILT & THEME-REACTIVE ART */}
      <Card
        as="section"
        spotlight
        className="dashboard-hero kc-dash-hero"
        style={heroTilt ? { transform: heroTilt } : undefined}
        onMouseMove={onHeroMove}
        onMouseLeave={() => setHeroTilt('')}
      >
        <div className="kc-dash-hero__copy">
          <div className="kc-dash-badge">
            <span className="kc-pill-dot kc-pill-dot--blue" />
            <span>{t('dashboardHeroBadge')}</span>
          </div>
          <h2>{suggestion?.title ?? t('dashboardNextLesson')}</h2>
          <p>
            {stats?.empty
              ? t('noResults')
              : suggestion
                ? t('dashboardSuggestedLesson')
                : t('chooseAny')}
          </p>

          {totalLessons > 0 && (
            <div className="kc-dash-progress">
              <div className="kc-dash-progress__row">
                <span>{t('dashboardProgressLabel')}</span>
                <strong className="font-mono-typing">
                  {progressPct}% ({passedCount}/{totalLessons})
                </strong>
              </div>
              <div className="kc-dash-progress__track">
                <div
                  className="kc-dash-progress__fill"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          <div className="actions">
            <Button variant="accent" asChild>
              <Link to={suggestion ? '/lessons/' + suggestion.id : '/lessons'}>
                {t(
                  suggestion && !stats?.empty
                    ? 'dashboardContinue'
                    : 'chooseLesson',
                )}
                <TbArrowRight size={17} aria-hidden="true" />
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/typing-assessment">
                <TbClipboardCheck size={17} aria-hidden="true" />
                {t('assessmentTitle')}
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/speed-test">
                <TbStopwatch size={17} aria-hidden="true" />
                {t('speedTest')}
              </Link>
            </Button>
          </div>
        </div>

        <div className="kc-dash-hero__media">
          <img
            src={
              theme === 'dark' ? '/brand/moon-cat.webp' : '/brand/sun-cat.webp'
            }
            width="1360"
            height="768"
            alt=""
            className={
              pawPress === 'left'
                ? 'kc-hero-img-nudge-l'
                : pawPress === 'right'
                  ? 'kc-hero-img-nudge-r'
                  : undefined
            }
          />
          <div className="kc-dash-hero__keys">
            <span>{t('dashboardHeroKeyTip')}</span>
            <div>
              <button
                type="button"
                className={`kc-mech-mini${pawPress === 'left' ? ' is-pressed' : ''}`}
                onClick={() => tapHeroKey('left')}
              >
                A
              </button>
              <button
                type="button"
                className={`kc-mech-mini kc-mech-mini--terra${pawPress === 'right' ? ' is-pressed' : ''}`}
                onClick={() => tapHeroKey('right')}
              >
                D
              </button>
            </div>
          </div>
        </div>
      </Card>

      {loading && <p role="status">{t('loadingProgress')}</p>}
      {error && (
        <p className="notice notice-error" role="alert">
          {error}{' '}
          <Button
            type="button"
            variant="outline"
            onClick={() => setRetry((value) => value + 1)}
          >
            {t('retry')}
          </Button>
        </p>
      )}

      {/* KPI GRID */}
      {stats && !stats.empty && statsCards && (
        <dl className="dashboard-kpis">
          {statsCards.map((item) => {
            const Icon = item.icon;
            return (
              <Card
                spotlight
                className="dashboard-kpi kc-kpi-card"
                key={item.label}
              >
                <div className="kc-kpi-card__body">
                  <dt>
                    <span className={`kc-kpi-icon kc-kpi-icon--${item.accent}`}>
                      <Icon size={17} aria-hidden="true" />
                    </span>
                    <span>{t(item.label)}</span>
                  </dt>
                  <dd className="font-mono-typing">
                    {item.numeric !== null && Number.isInteger(item.numeric) ? (
                      <CountUp value={item.numeric} />
                    ) : (
                      item.value
                    )}
                    {item.suffix && <small>{item.suffix}</small>}
                  </dd>
                </div>
                {'ring' in item && item.ring && totalLessons > 0 && (
                  <div className="kc-kpi-ring" aria-hidden="true">
                    <svg width="48" height="48" viewBox="0 0 52 52">
                      <circle
                        cx="26"
                        cy="26"
                        r="21"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="4.5"
                        opacity="0.16"
                      />
                      <circle
                        cx="26"
                        cy="26"
                        r="21"
                        fill="none"
                        stroke="#F18F4C"
                        strokeWidth="4.5"
                        strokeLinecap="round"
                        strokeDasharray={ringCircumference}
                        strokeDashoffset={ringOffset}
                      />
                    </svg>
                    <span className="font-mono-typing">{progressPct}%</span>
                  </div>
                )}
              </Card>
            );
          })}
        </dl>
      )}

      {/* 12-COLUMN DASHBOARD LAYOUT */}
      <div className="kc-dashboard-cols">
        <div className="kc-dashboard-main">
          {stats && !stats.empty && <ProgressChart days={stats.chart} />}

          {stats && !stats.empty && (
            <WeakKeyHeatmap
              weakKeys={stats.weakKeys}
              formatNumber={(v) => number.format(v)}
            />
          )}

          {/* LESSON ROADMAP SUMMARY */}
          {lessons.length > 0 && (
            <Card as="section" className="kc-panel">
              <div className="dashboard-panel-heading">
                <div>
                  <h2>{t('dashboardRoadmapTitle')}</h2>
                  <p className="kc-panel__sub">{t('dashboardRoadmapSub')}</p>
                </div>
                <Link to="/lessons">{t('lessons')} →</Link>
              </div>

              <div className="kc-roadmap-tabs">
                {(
                  [
                    ['ALL', t('all')],
                    ['KEY_DRILL', t('lessonKeyDrill')],
                    ['REVIEW', t('lessonReview')],
                    ['MIXED_PRACTICE', t('lessonPractice')],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={lessonFilter === key ? 'is-active' : ''}
                    onClick={() => setLessonFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="kc-roadmap-grid">
                {filteredLessons.map((lesson) => {
                  const stars = lesson.best?.stars ?? 0;
                  return (
                    <Link
                      key={lesson.id}
                      to={`/lessons/${lesson.id}`}
                      className={`kc-roadmap-item${
                        suggestion?.id === lesson.id ? ' is-suggested' : ''
                      }`}
                    >
                      <div className="kc-roadmap-item__top">
                        <span className="kc-roadmap-badge">
                          {t('lessonOrdinal')} {lesson.courseOrdinal}
                        </span>
                        <span className="kc-roadmap-stars" aria-hidden="true">
                          {[1, 2, 3].map((s) => (
                            <TbStarFilled
                              key={s}
                              size={13}
                              className={s <= stars ? 'is-filled' : ''}
                            />
                          ))}
                        </span>
                      </div>
                      <strong>{lesson.title}</strong>
                      <div className="kc-roadmap-item__foot font-mono-typing">
                        <span>
                          {lesson.goalWpm ? `${lesson.goalWpm} WPM` : 'US QWERTY'}
                        </span>
                        <span className="kc-roadmap-cta">
                          {t('start')} →
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </Card>
          )}
        </div>

        <div className="kc-dashboard-side">
          <QuickWarmupCard />

          {recent && (
            <Card
              as="section"
              aria-labelledby="recent-attempts"
              className="kc-panel dashboard-recent"
            >
              <div className="dashboard-panel-heading">
                <h2 id="recent-attempts">{t('recent')}</h2>
                <Link to="/history">{t('viewAll')}</Link>
              </div>
              {recent.length ? (
                <HistoryList items={recent} />
              ) : (
                <p className="empty-state">{t('noHistory')}</p>
              )}
            </Card>
          )}

          {/* TAPPO & FISH WALLET SUMMARY */}
          <Card as="section" spotlight className="kc-panel kc-companion-card">
            <div className="dashboard-panel-heading">
              <h2>
                <TbCat size={18} aria-hidden="true" />
                {t('dashboardCompanionTitle')}
              </h2>
              {catHouse && (
                <span className="kc-fish-pill font-mono-typing">
                  <TbFish size={15} aria-hidden="true" />
                  {catHouse.balance} {t('fish')}
                </span>
              )}
            </div>
            <div className="kc-companion-stage">
              <TappoAvatar avatarUrl={catHouse?.avatarUrl} />
              <div>
                <strong>{t('tappoCompanion')}</strong>
                <p>{t('landingCatHouseCard')}</p>
              </div>
            </div>
            <Button variant="terra" size="sm" asChild className="w-full">
              <Link to="/cat-house">
                {t('dashboardOpenCatHouse')}
                <TbArrowRight size={16} aria-hidden="true" />
              </Link>
            </Button>
          </Card>
        </div>
      </div>

      <WalkingCatWidget />
    </section>
  );
}

export function HistoryPage() {
  const t = useT();
  const statusLabel = useStatusLabel();
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [mode, setMode] = useState('');
  const [status, setStatus] = useState('');
  const [pageCursor, setPageCursor] = useState('');
  const [nextCursor, setNextCursor] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);

  function resetPage() {
    setPageCursor('');
    setNextCursor('');
    setItems([]);
    setLoading(true);
  }

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ limit: '20' });
    if (mode) query.set('mode', mode);
    if (status) query.set('status', status);
    if (pageCursor) query.set('cursor', pageCursor);
    setError('');
    setLoading(true);
    void apiRequest<{ items: HistoryItem[] }>('/me/history?' + query)
      .then(({ data, meta }) => {
        if (!active) return;
        setItems((current) =>
          pageCursor ? [...current, ...data.items] : data.items,
        );
        setNextCursor(meta.nextCursor ?? '');
      })
      .catch((cause) => {
        if (active) setError(apiMessage(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [mode, status, pageCursor, retry]);

  return (
    <section className="page">
      <PageHeading title={t('history')} />
      <Card className="member-filters">
        <label>
          {t('mode')}
          <select
            value={mode}
            onChange={(event) => {
              resetPage();
              setMode(event.target.value);
            }}
          >
            <option value="">{t('all')}</option>
            <option value="LESSON">{t('lessonLabel')}</option>
            <option value="SPEED_TIME">
              {t('speedTest')} · {t('time')}
            </option>
            <option value="SPEED_WORDS">
              {t('speedTest')} · {t('words')}
            </option>
            <option value="TEMPLATE_TEXT">{t('templateText')}</option>
          </select>
        </label>
        <label>
          {t('status')}
          <select
            value={status}
            onChange={(event) => {
              resetPage();
              setStatus(event.target.value);
            }}
          >
            <option value="">{t('all')}</option>
            {['COMPLETED', 'ABANDONED', 'EXPIRED', 'FAILED'].map((value) => (
              <option key={value} value={value}>
                {statusLabel(value)}
              </option>
            ))}
          </select>
        </label>
      </Card>
      {loading && !items.length && <p role="status">{t('loadingHistory')}</p>}
      {error && (
        <p className="notice notice-error" role="alert">
          {error}{' '}
          <Button
            type="button"
            variant="outline"
            onClick={() => setRetry((value) => value + 1)}
          >
            {t('retry')}
          </Button>
        </p>
      )}
      {!loading && !items.length && !error && (
        <p className="empty-state">
          {t('noHistory')} <Link to="/lessons">{t('chooseLesson')}</Link>
        </p>
      )}
      {items.length > 0 && (
        <Card>
          <HistoryList items={items} />
        </Card>
      )}
      {nextCursor && !error && (
        <div className="actions">
          <Button
            type="button"
            variant="outline"
            disabled={loading}
            onClick={() => setPageCursor(nextCursor)}
          >
            {loading ? t('loading') : t('viewMore')}
          </Button>
        </div>
      )}
    </section>
  );
}
