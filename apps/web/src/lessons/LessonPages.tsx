import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  TbArrowLeft,
  TbBook2,
  TbCheck,
  TbKeyboard,
  TbPlayerPlay,
  TbSearch,
  TbStar,
  TbStarFilled,
  TbStopwatch,
  TbTarget,
} from 'react-icons/tb';
import { apiMessage, apiRequest, type Account } from '../auth/auth-api';
import { deviceSupported, saveAttempt } from '../practice/PracticePages';
import { startAttempt } from '../practice/practice-api';
import { useT } from '../Locale';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { PageHeading } from '../components/ui/PageHeading';
import { getLessons, type Lesson } from './lessons-api';

const lessonTypes = {
  INTRO: 'intro',
  KEY_DRILL: 'lessonKeyDrill',
  REVIEW: 'lessonReview',
  PRACTICE: 'lessonPractice',
} as const;

function LessonTypeGraphic({ type }: { type: string }) {
  if (type === 'REVIEW') {
    return (
      <span className="kc-tile-icon kc-tile-icon--review" aria-hidden="true">
        <TbSearch size={30} />
      </span>
    );
  }
  if (type === 'PRACTICE' || type === 'MIXED_PRACTICE') {
    return (
      <span className="kc-tile-icon kc-tile-icon--practice" aria-hidden="true">
        <TbStopwatch size={30} />
      </span>
    );
  }
  if (type === 'INTRO') {
    return (
      <span className="kc-tile-icon kc-tile-icon--intro" aria-hidden="true">
        <TbBook2 size={30} />
      </span>
    );
  }
  return (
    <span className="kc-tile-icon kc-tile-icon--drill" aria-hidden="true">
      <TbKeyboard size={30} />
    </span>
  );
}

export function LessonsPage() {
  const t = useT();
  const [items, setItems] = useState<Lesson[]>([]);
  const [filter, setFilter] = useState('');
  const [cursor, setCursor] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void getLessons({ cursor, lessonType: filter })
      .then(({ data, meta }) => {
        if (!active) return;
        setItems((old) => (cursor ? [...old, ...data.items] : data.items));
        setNextCursor(meta.nextCursor ?? null);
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
  }, [cursor, filter, retry]);

  function selectFilter(nextFilter: string) {
    setItems([]);
    setCursor('');
    setNextCursor(null);
    setLoading(true);
    setFilter(nextFilter);
  }

  return (
    <section className="page kc-lessons-page">
      <PageHeading title={t('lessons')} description={t('chooseAny')} />

      <div
        className="kc-lessons-filter-bar"
        role="tablist"
        aria-label={t('lessonFilter')}
      >
        <button
          type="button"
          role="tab"
          aria-selected={filter === ''}
          className={filter === '' ? 'is-active' : ''}
          onClick={() => selectFilter('')}
        >
          {t('all')}
        </button>
        {Object.entries(lessonTypes).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={filter === value}
            className={filter === value ? 'is-active' : ''}
            onClick={() => selectFilter(value)}
          >
            {t(label)}
          </button>
        ))}
      </div>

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
      {loading && !items.length && <p role="status">{t('loadingLessons')}</p>}
      {!loading && !items.length && !error && (
        <p className="empty-state">{t('noLessons')}</p>
      )}

      {items.length > 0 && (
        <div className="kc-lessons-grid">
          {items.map((item) => {
            const stars = item.best?.stars ?? 0;
            const passed = Boolean(item.best);
            const isIntro = item.lessonType === 'INTRO';
            return (
              <Link
                key={item.id}
                to={'/lessons/' + item.id}
                className={`kc-lesson-tile${passed ? ' is-completed' : ''}`}
                aria-label={`${t('viewLesson')} ${item.title}`}
              >
                <div className="kc-lesson-tile__head">
                  <span className="kc-lesson-tile__num font-mono-typing">
                    {item.courseOrdinal}
                  </span>
                  {item.best?.effectiveWpm != null && (
                    <span className="kc-lesson-tile__wpm font-mono-typing">
                      {item.best.effectiveWpm}
                    </span>
                  )}
                </div>

                <div className="kc-lesson-tile__center">
                  <LessonTypeGraphic type={item.lessonType} />
                  {isIntro && passed ? (
                    <span className="kc-tile-check" aria-hidden="true">
                      <TbCheck size={16} />
                    </span>
                  ) : (
                    <div className="kc-tile-stars" aria-hidden="true">
                      {[1, 2, 3, 4, 5].map((idx) =>
                        idx <= stars ? (
                          <TbStarFilled
                            key={idx}
                            size={16}
                            className="is-filled"
                          />
                        ) : (
                          <TbStar key={idx} size={16} className="is-empty" />
                        ),
                      )}
                    </div>
                  )}
                </div>

                <div className="kc-lesson-tile__foot">
                  <span>{item.title}</span>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {nextCursor && !error && (
        <div className="actions">
          <Button
            type="button"
            variant="outline"
            disabled={loading}
            onClick={() => setCursor(nextCursor)}
          >
            {loading ? t('loading') : t('viewMore')}
          </Button>
        </div>
      )}
    </section>
  );
}

export function LessonDetailPage({ account }: { account: Account }) {
  const t = useT();
  const { lessonId = '' } = useParams();
  const navigate = useNavigate();
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);

  async function load() {
    setLoading(true);
    setError('');
    try {
      setLesson(
        (await apiRequest<Lesson>(`/lessons/${encodeURIComponent(lessonId)}`))
          .data,
      );
    } catch (cause) {
      setError(apiMessage(cause));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [lessonId]);

  async function start() {
    if (!lesson?.practiceTargetId) return;
    setStarting(true);
    setError('');
    try {
      const attempt = await startAttempt(lesson.practiceTargetId, 'LESSON');
      saveAttempt(attempt, `/lessons/${lessonId}`);
      navigate(`/practice/${attempt.attemptId}`);
    } catch (cause) {
      setError(apiMessage(cause));
    } finally {
      setStarting(false);
    }
  }

  return (
    <section className="page narrow">
      <div className="kc-back-row">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/lessons">
            <TbArrowLeft size={16} aria-hidden="true" />
            {t('lessons')}
          </Link>
        </Button>
      </div>
      {loading && <p role="status">{t('loadingDetail')}</p>}
      {error && (
        <p className="notice notice-error" role="alert">
          {error}{' '}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void load()}
          >
            {t('retry')}
          </Button>
        </p>
      )}
      {lesson && (
        <Card className="kc-lesson-detail-card">
          <div className="kc-lesson-detail__top">
            <LessonTypeGraphic type={lesson.lessonType} />
            <div>
              <p className="eyebrow">
                {t('lessonOrdinal')} {lesson.courseOrdinal} ·{' '}
                {lesson.lessonType}
              </p>
              <h1>{lesson.title}</h1>
            </div>
          </div>

          <div className="kc-lesson-detail__meta">
            {lesson.goalWpm !== null && (
              <span>
                <TbTarget size={16} aria-hidden="true" />
                {t('lessonGoal')}: <strong>{lesson.goalWpm} WPM</strong> ·{' '}
                {t('minAccuracy')}: <strong>{lesson.minAccuracy}%</strong>
              </span>
            )}
            <span>
              <TbStarFilled size={16} aria-hidden="true" />
              {lesson.best
                ? `${t('best')}: ${lesson.best.stars} ${t('stars')}`
                : t('notPracticed')}
            </span>
          </div>

          {!account.emailVerified && (
            <p className="notice notice-error">{t('verifyToStart')}</p>
          )}
          {!deviceSupported() && (
            <p className="notice notice-error">{t('unsupported')}</p>
          )}
          {!lesson.available && (
            <p className="notice notice-error">{t('unavailable')}</p>
          )}

          <Button
            type="button"
            variant="accent"
            size="lg"
            disabled={
              starting ||
              !account.emailVerified ||
              !deviceSupported() ||
              !lesson.available
            }
            onClick={() => void start()}
          >
            <TbPlayerPlay size={18} aria-hidden="true" />
            {starting ? t('loading') : t('start')}
          </Button>
        </Card>
      )}
    </section>
  );
}
