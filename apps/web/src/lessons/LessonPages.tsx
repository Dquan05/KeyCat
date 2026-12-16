import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  TbArrowLeft,
  TbBook2,
  TbCheck,
  TbFolder,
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
import {
  getCourses,
  getCourseSections,
  getLessons,
  type Course,
  type Lesson,
  type Section,
} from './lessons-api';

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
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseId, setCourseId] = useState('');
  const [sections, setSections] = useState<Section[]>([]);
  const [items, setItems] = useState<Lesson[]>([]);
  const [filter, setFilter] = useState('');
  const [term, setTerm] = useState('');
  const [cursor, setCursor] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    void getCourses()
      .then(({ data }) => {
        if (!active) return;
        setCourses(data.items);
        if (data.items.length === 1) setCourseId(data.items[0].id);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const targetCourseId = courseId || courses[0]?.id;
    if (!targetCourseId) {
      setSections([]);
      return;
    }
    let active = true;
    void getCourseSections(targetCourseId)
      .then(({ data }) => {
        if (active) setSections(data.items);
      })
      .catch(() => {
        if (active) setSections([]);
      });
    return () => {
      active = false;
    };
  }, [courseId, courses]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void getLessons({ cursor, lessonType: filter, courseId: courseId || undefined, term })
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
  }, [cursor, filter, courseId, retry, term]);

  function selectFilter(nextFilter: string) {
    setItems([]);
    setCursor('');
    setNextCursor(null);
    setLoading(true);
    setFilter(nextFilter);
  }

  function selectCourse(nextCourseId: string) {
    setItems([]);
    setCursor('');
    setNextCursor(null);
    setLoading(true);
    setCourseId(nextCourseId);
  }

  const groupedSections = useMemo(() => {
    if (!sections.length) return null;
    const bySection = new Map<string, Lesson[]>();
    const ungrouped: Lesson[] = [];
    for (const item of items) {
      if (item.sectionId && sections.some((s) => s.id === item.sectionId)) {
        const list = bySection.get(item.sectionId) ?? [];
        list.push(item);
        bySection.set(item.sectionId, list);
      } else {
        ungrouped.push(item);
      }
    }
    const groups = sections
      .map((sec) => ({
        section: sec,
        lessons: bySection.get(sec.id) ?? [],
      }))
      .filter((g) => g.lessons.length > 0);
    if (ungrouped.length > 0) {
      groups.push({
        section: {
          id: 'other',
          courseId: '',
          title: t('lessons'),
          orderIndex: 999,
        },
        lessons: ungrouped,
      });
    }
    return groups.length > 0 ? groups : null;
  }, [items, sections, t]);

  function renderLessonTile(item: Lesson) {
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
                  <TbStarFilled key={idx} size={16} className="is-filled" />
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
  }

  return (
    <section className="page kc-lessons-page">
      <PageHeading title={t('lessons')} description={t('chooseAny')} />

      {courses.length > 1 && (
        <div className="kc-pill-group" style={{ marginBottom: '0.75rem' }}>
          <button
            type="button"
            className={`kc-pill-btn${courseId === '' ? ' is-active' : ''}`}
            onClick={() => selectCourse('')}
          >
            {t('lessonsAllCourses')}
          </button>
          {courses.map((course) => (
            <button
              key={course.id}
              type="button"
              className={`kc-pill-btn${courseId === course.id ? ' is-active' : ''}`}
              onClick={() => selectCourse(course.id)}
            >
              {course.title}
            </button>
          ))}
        </div>
      )}

      <label>
        {t('search')}
        <input type="search" maxLength={100} value={term} onChange={(event) => {
          setCursor('');
          setNextCursor(null);
          setItems([]);
          setTerm(event.target.value);
        }} />
      </label>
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

      {items.length > 0 && groupedSections ? (
        <div className="kc-lesson-sections">
          {groupedSections.map(({ section, lessons: secLessons }) => {
            const doneCount = secLessons.filter((l) => Boolean(l.best)).length;
            return (
              <div key={section.id} className="kc-lesson-section-group">
                <div className="kc-lesson-section-head">
                  <div className="kc-lesson-section-title">
                    <TbFolder size={18} aria-hidden="true" />
                    <h2>{section.title}</h2>
                  </div>
                  <span className="kc-lesson-section-progress font-mono-typing">
                    {doneCount}/{secLessons.length} {t('lessonsCompletedCount')}
                  </span>
                </div>
                <div className="kc-lessons-grid">
                  {secLessons.map(renderLessonTile)}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        items.length > 0 && (
          <div className="kc-lessons-grid">{items.map(renderLessonTile)}</div>
        )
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
