import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  TbArchive,
  TbBook2,
  TbCheck,
  TbChevronDown,
  TbChevronRight,
  TbEdit,
  TbFolder,
  TbPlus,
  TbRocket,
} from 'react-icons/tb';
import { apiMessage, apiRequest } from '../auth/auth-api';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useToast } from '../components/ui/Toast';
import { useT } from '../Locale';
import {
  AdminFormModal,
  AdminSlideOverDrawer,
  AdminStatusBadge,
} from './admin-ui';

type CourseItem = {
  id: string;
  slug: string;
  title: string;
  locale: 'en' | 'vi';
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  description: string | null;
};

type SectionItem = {
  id: string;
  courseId: string;
  title: string;
  orderIndex: number;
};

type ContentVersionRow = {
  id: string;
  versionNo: number;
  publishedAt: string | null;
  contentText: string | null;
  configJson: Record<string, unknown> | null;
};

type LessonType = 'INTRO' | 'KEY_DRILL' | 'REVIEW' | 'PRACTICE';
type LessonStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

type LessonItem = {
  id: string;
  courseId: string;
  sectionId: string;
  courseOrdinal: number;
  slug: string;
  title: string;
  lessonType: LessonType;
  goalWpm: string | number | null;
  minAccuracy: string | number | null;
  minPassWpm: string | number | null;
  status: LessonStatus;
  updatedAt?: string;
  practiceTarget?: {
    currentContentVersionId: string | null;
    contentVersions: ContentVersionRow[];
  } | null;
};

type EditorMode =
  | { kind: 'idle' }
  | { kind: 'lesson'; lessonId: string }
  | { kind: 'new-course' }
  | { kind: 'edit-course'; courseId: string }
  | { kind: 'new-section'; courseId: string }
  | { kind: 'edit-section'; sectionId: string }
  | { kind: 'new-lesson'; courseId: string; sectionId: string };

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function AdminCurriculumPage() {
  const t = useT();
  const toast = useToast();
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [sections, setSections] = useState<SectionItem[]>([]);
  const [lessons, setLessons] = useState<LessonItem[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({});
  const [mode, setMode] = useState<EditorMode>({ kind: 'idle' });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Unified lesson drawer state (used for both Add & Edit Lesson)
  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonSlug, setLessonSlug] = useState('');
  const [lessonSectionId, setLessonSectionId] = useState('');
  const [lessonOrdinal, setLessonOrdinal] = useState(1);
  const [lessonType, setLessonType] = useState<LessonType>('KEY_DRILL');
  const [lessonStatus, setLessonStatus] = useState<LessonStatus>('DRAFT');
  const [lessonContent, setLessonContent] = useState('');
  const [lessonGoalWpm, setLessonGoalWpm] = useState('20');
  const [lessonMinAcc, setLessonMinAcc] = useState('90');
  const [lessonMinPassWpm, setLessonMinPassWpm] = useState('16');

  async function loadAll(preferredCourseId?: string) {
    setLoading(true);
    try {
      const [cRes, sRes, lRes] = await Promise.all([
        apiRequest<{ items: CourseItem[] }>('/admin/courses'),
        apiRequest<{ items: SectionItem[] }>('/admin/sections'),
        apiRequest<{ items: LessonItem[] }>('/admin/lessons'),
      ]);
      const nextCourses = cRes.data.items;
      setCourses(nextCourses);
      setSections(sRes.data.items);
      setLessons(lRes.data.items);
      setSelectedCourseId((prev) => {
        const candidate = preferredCourseId ?? prev;
        if (candidate && nextCourses.some((c) => c.id === candidate)) {
          return candidate;
        }
        return nextCourses[0]?.id ?? '';
      });
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  const activeCourse = useMemo(
    () => courses.find((c) => c.id === selectedCourseId) ?? null,
    [courses, selectedCourseId],
  );

  const courseSections = useMemo(
    () =>
      sections
        .filter((s) => s.courseId === selectedCourseId)
        .sort((a, b) => a.orderIndex - b.orderIndex),
    [sections, selectedCourseId],
  );

  // Default: open chapter 1 only, collapse the rest whenever course changes
  useEffect(() => {
    if (!courseSections.length) return;
    setOpenSections({ [courseSections[0].id]: true });
  }, [selectedCourseId, courseSections.length]);

  const courseLessons = useMemo(
    () =>
      lessons
        .filter(
          (l) =>
            l.courseId === selectedCourseId &&
            (!statusFilter || l.status === statusFilter),
        )
        .sort((a, b) => a.courseOrdinal - b.courseOrdinal),
    [lessons, selectedCourseId, statusFilter],
  );

  const totalCourseLessons = useMemo(
    () => lessons.filter((l) => l.courseId === selectedCourseId).length,
    [lessons, selectedCourseId],
  );

  const activeLesson = useMemo(
    () =>
      mode.kind === 'lesson'
        ? (lessons.find((l) => l.id === mode.lessonId) ?? null)
        : null,
    [lessons, mode],
  );

  const activeSection = useMemo(
    () =>
      mode.kind === 'edit-section'
        ? (sections.find((s) => s.id === mode.sectionId) ?? null)
        : null,
    [sections, mode],
  );

  function nextOrdinalForCourse(courseId: string): number {
    const max = lessons
      .filter((l) => l.courseId === courseId)
      .reduce((acc, item) => Math.max(acc, item.courseOrdinal), 0);
    return max + 1;
  }

  function nextSectionOrder(courseId: string): number {
    const max = sections
      .filter((s) => s.courseId === courseId)
      .reduce((acc, item) => Math.max(acc, item.orderIndex), 0);
    return max + 1;
  }

  function openNewLessonDrawer(courseId: string, sectionId: string) {
    setLessonTitle('');
    setLessonSlug('');
    setLessonSectionId(sectionId);
    setLessonOrdinal(nextOrdinalForCourse(courseId));
    setLessonType('KEY_DRILL');
    setLessonStatus('DRAFT');
    setLessonContent('');
    setLessonGoalWpm('20');
    setLessonMinAcc('90');
    setLessonMinPassWpm('16');
    setMode({ kind: 'new-lesson', courseId, sectionId });
  }

  // Sync controlled lesson fields when activeLesson changes
  useEffect(() => {
    if (!activeLesson) return;
    const latest = activeLesson.practiceTarget?.contentVersions?.[0];
    setLessonTitle(activeLesson.title);
    setLessonSlug(activeLesson.slug);
    setLessonSectionId(activeLesson.sectionId);
    setLessonOrdinal(activeLesson.courseOrdinal);
    setLessonType(activeLesson.lessonType);
    setLessonStatus(activeLesson.status);
    setLessonContent(latest?.contentText ?? '');
    const cfg = (latest?.configJson ?? {}) as Record<string, unknown>;
    setLessonGoalWpm(String(cfg.goalWpm ?? activeLesson.goalWpm ?? '20'));
    setLessonMinAcc(
      String(cfg.minAccuracy ?? activeLesson.minAccuracy ?? '90'),
    );
    setLessonMinPassWpm(
      String(cfg.minPassWpm ?? activeLesson.minPassWpm ?? '16'),
    );
  }, [activeLesson?.id, activeLesson?.updatedAt]);

  async function handleCreateCourse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fd = new FormData(event.currentTarget);
    const title = String(fd.get('title') ?? '').trim();
    const rawSlug = String(fd.get('slug') ?? '').trim();
    const slug = rawSlug || slugify(title);
    const locale = String(fd.get('locale') ?? 'en');
    const description = String(fd.get('description') ?? '').trim() || undefined;
    setBusy(true);
    try {
      const { data } = await apiRequest<CourseItem>('/admin/courses', {
        method: 'POST',
        body: { slug, title, locale, description },
      });
      toast.success(t('adminSaved'));
      await loadAll(data.id);
      setMode({ kind: 'idle' });
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function handleEditCourse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !activeCourse) return;
    const fd = new FormData(event.currentTarget);
    const title = String(fd.get('title') ?? '').trim();
    const slug = String(fd.get('slug') ?? '').trim();
    const locale = String(fd.get('locale') ?? activeCourse.locale);
    const description = String(fd.get('description') ?? '').trim();
    const status = String(fd.get('status') ?? activeCourse.status);
    setBusy(true);
    try {
      await apiRequest(`/admin/courses/${activeCourse.id}`, {
        method: 'PATCH',
        body: {
          title,
          slug: slug || activeCourse.slug,
          locale,
          description: description || null,
          status,
        },
      });
      toast.success(t('adminSaved'));
      await loadAll(activeCourse.id);
      setMode({ kind: 'idle' });
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateSection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || mode.kind !== 'new-section') return;
    const fd = new FormData(event.currentTarget);
    const title = String(fd.get('title') ?? '').trim();
    const orderIndex = Number(fd.get('orderIndex'));
    setBusy(true);
    try {
      const res = await apiRequest<SectionItem>('/admin/sections', {
        method: 'POST',
        body: { courseId: mode.courseId, title, orderIndex },
      });
      toast.success(t('adminSaved'));
      await loadAll(mode.courseId);
      setOpenSections((prev) => ({ ...prev, [res.data.id]: true }));
      setMode({ kind: 'idle' });
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function handleEditSection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !activeSection) return;
    const fd = new FormData(event.currentTarget);
    const title = String(fd.get('title') ?? '').trim();
    const orderIndex = Number(fd.get('orderIndex'));
    setBusy(true);
    try {
      await apiRequest(`/admin/sections/${activeSection.id}`, {
        method: 'PATCH',
        body: { title, orderIndex },
      });
      toast.success(t('adminSaved'));
      await loadAll(activeSection.courseId);
      setMode({ kind: 'idle' });
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function saveLessonDrawer(publishImmediately: boolean) {
    if (busy) return;
    if (mode.kind === 'new-lesson') {
      const title = lessonTitle.trim();
      if (!title) {
        toast.error(t('adminLessonTitle'));
        return;
      }
      const slug = lessonSlug.trim() || slugify(title);
      setBusy(true);
      try {
        const created = await apiRequest<{ id: string }>('/admin/lessons', {
          method: 'POST',
          body: {
            courseId: mode.courseId,
            sectionId: lessonSectionId || mode.sectionId,
            courseOrdinal: lessonOrdinal,
            slug,
            title,
            lessonType,
          },
        });
        const lessonId = created.data.id;
        if (lessonContent.trim()) {
          const draftBody: Record<string, unknown> = {
            contentText: lessonContent,
          };
          if (lessonType !== 'INTRO') {
            draftBody.goalWpm = Number(lessonGoalWpm || 20);
            draftBody.minAccuracy = Number(lessonMinAcc || 90);
            draftBody.minPassWpm = Number(lessonMinPassWpm || 16);
          }
          const patched = await apiRequest<{ draftVersionId: string | null }>(
            `/admin/lessons/${lessonId}`,
            { method: 'PATCH', body: draftBody },
          );
          if (publishImmediately && patched.data.draftVersionId) {
            await apiRequest(`/admin/lessons/${lessonId}/publish`, {
              method: 'POST',
              body: { contentVersionId: patched.data.draftVersionId },
            });
          }
        }
        toast.success(t('adminSaved'));
        await loadAll(mode.courseId);
        setMode({ kind: 'lesson', lessonId });
      } catch (cause) {
        toast.error(apiMessage(cause));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!activeLesson) return;
    setBusy(true);
    try {
      const latest = activeLesson.practiceTarget?.contentVersions?.[0];
      const body: Record<string, unknown> = {};
      if (lessonTitle.trim() && lessonTitle.trim() !== activeLesson.title) {
        body.title = lessonTitle.trim();
      }
      if (lessonSectionId && lessonSectionId !== activeLesson.sectionId) {
        body.sectionId = lessonSectionId;
      }
      if (lessonOrdinal !== activeLesson.courseOrdinal) {
        body.courseOrdinal = lessonOrdinal;
      }
      if (lessonType !== activeLesson.lessonType) {
        body.lessonType = lessonType;
      }
      if (lessonStatus !== activeLesson.status && !publishImmediately) {
        body.status = lessonStatus;
      }
      const isIntro = lessonType === 'INTRO';
      const prevText = latest?.contentText ?? '';
      const cfg = (latest?.configJson ?? {}) as Record<string, unknown>;
      const prevGoal = String(cfg.goalWpm ?? activeLesson.goalWpm ?? '');
      const prevAcc = String(cfg.minAccuracy ?? activeLesson.minAccuracy ?? '');
      const prevPass = String(cfg.minPassWpm ?? activeLesson.minPassWpm ?? '');

      const contentChanged =
        lessonContent !== prevText ||
        (!isIntro &&
          (lessonGoalWpm !== prevGoal ||
            lessonMinAcc !== prevAcc ||
            lessonMinPassWpm !== prevPass));

      if (contentChanged) {
        body.contentText = lessonContent;
        if (!isIntro) {
          body.goalWpm = Number(lessonGoalWpm);
          body.minAccuracy = Number(lessonMinAcc);
          body.minPassWpm = Number(lessonMinPassWpm);
        }
      }

      let versionToPublish: string | null = null;
      if (Object.keys(body).length > 0) {
        const res = await apiRequest<{ draftVersionId: string | null }>(
          `/admin/lessons/${activeLesson.id}`,
          { method: 'PATCH', body },
        );
        versionToPublish = res.data.draftVersionId;
      } else if (publishImmediately) {
        const unpublished = (
          activeLesson.practiceTarget?.contentVersions ?? []
        ).find((v) => !v.publishedAt);
        versionToPublish = unpublished?.id ?? null;
      } else {
        toast.info(t('adminMissingChanges'));
        setBusy(false);
        return;
      }

      if (publishImmediately && versionToPublish) {
        await apiRequest(`/admin/lessons/${activeLesson.id}/publish`, {
          method: 'POST',
          body: { contentVersionId: versionToPublish },
        });
      }

      toast.success(t('adminSaved'));
      await loadAll(activeLesson.courseId);
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function publishSpecificVersion(versionId: string) {
    if (busy || !activeLesson) return;
    setBusy(true);
    try {
      await apiRequest(`/admin/lessons/${activeLesson.id}/publish`, {
        method: 'POST',
        body: { contentVersionId: versionId },
      });
      toast.success(t('adminSaved'));
      await loadAll(activeLesson.courseId);
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function archiveActiveLesson() {
    if (busy || !activeLesson) return;
    setBusy(true);
    try {
      await apiRequest(`/admin/lessons/${activeLesson.id}`, {
        method: 'PATCH',
        body: { status: 'ARCHIVED' },
      });
      toast.success(t('adminSaved'));
      await loadAll(activeLesson.courseId);
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  const wordCount = lessonContent.trim()
    ? lessonContent.trim().split(/\s+/).length
    : 0;
  const unpublishedVersions = (
    activeLesson?.practiceTarget?.contentVersions ?? []
  ).filter((v) => !v.publishedAt);

  const lessonDrawerOpen =
    mode.kind === 'new-lesson' || (mode.kind === 'lesson' && !!activeLesson);

  return (
    <section className="page admin-page">
      <h1 className="sr-only">{t('adminCurriculum')}</h1>

      {/* Compact Toolbar: Filter + Create Course */}
      <div className="kc-admin-toolbar" style={{ marginBottom: '0.9rem' }}>
        <div className="kc-admin-toolbar__group">
          <strong style={{ fontSize: '0.98rem' }}>{t('adminCurriculum')}</strong>
          <select
            aria-label={t('adminAllStatuses')}
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="">{t('adminAllStatuses')}</option>
            <option value="PUBLISHED">PUBLISHED</option>
            <option value="DRAFT">DRAFT</option>
            <option value="ARCHIVED">ARCHIVED</option>
          </select>
        </div>

        <Button
          type="button"
          variant="accent"
          size="sm"
          onClick={() => setMode({ kind: 'new-course' })}
        >
          <TbPlus size={16} aria-hidden="true" />
          {t('adminAddCourse')}
        </Button>
      </div>

      {/* Course Overview Banner (contains Course Selector + Edit Course + Add Section) */}
      <div
        className="kc-course-overview-banner"
        style={{ marginBottom: '1.1rem' }}
      >
        <div style={{ display: 'grid', gap: '0.5rem', flex: '1 1 24rem' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.55rem',
              flexWrap: 'wrap',
            }}
          >
            <TbBook2 size={19} color="#dc6b51" aria-hidden="true" />
            <select
              aria-label={t('adminCourses')}
              value={selectedCourseId}
              disabled={loading || busy}
              style={{
                padding: '0.45rem 0.75rem',
                borderRadius: '0.65rem',
                border: '1px solid var(--border)',
                background: 'var(--background)',
                color: 'var(--text-strong)',
                fontWeight: 750,
                fontSize: '0.92rem',
              }}
              onChange={(event) => {
                setSelectedCourseId(event.target.value);
                setMode({ kind: 'idle' });
              }}
            >
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.title} ({course.locale.toUpperCase()})
                </option>
              ))}
            </select>
            {activeCourse && (
              <>
                <AdminStatusBadge status={activeCourse.status} />
                <span className="kc-admin-id-pill font-mono-typing">
                  {activeCourse.locale.toUpperCase()}
                </span>
                <span className="kc-admin-list-sub font-mono-typing">
                  /{activeCourse.slug}
                </span>
              </>
            )}
          </div>
          {activeCourse?.description && (
            <p className="kc-admin-list-sub" style={{ margin: 0 }}>
              {activeCourse.description}
            </p>
          )}
        </div>

        {activeCourse && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.6rem',
              flexWrap: 'wrap',
            }}
          >
            <span className="kc-admin-id-pill font-mono-typing">
              {courseSections.length} {t('adminSections')} · {totalCourseLessons}{' '}
              {t('adminLessons')}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setMode({ kind: 'edit-course', courseId: activeCourse.id })
              }
            >
              <TbEdit size={15} aria-hidden="true" />
              {t('adminEditCourse')}
            </Button>
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={() =>
                setMode({ kind: 'new-section', courseId: activeCourse.id })
              }
            >
              <TbPlus size={15} aria-hidden="true" />
              {t('adminAddSection')}
            </Button>
          </div>
        )}
      </div>

      {/* Collapsible Chapter Syllabus Cards */}
      {loading ? (
        <p role="status">{t('adminLoading')}</p>
      ) : !activeCourse ? (
        <Card className="kc-admin-table__empty">
          <p>{t('adminSelectCourseHint')}</p>
        </Card>
      ) : courseSections.length === 0 ? (
        <Card className="kc-admin-table__empty">
          <p>{t('adminNoSectionsYet')}</p>
          <div style={{ marginTop: '0.75rem' }}>
            <Button
              type="button"
              variant="accent"
              size="sm"
              onClick={() =>
                setMode({ kind: 'new-section', courseId: activeCourse.id })
              }
            >
              <TbPlus size={15} aria-hidden="true" />
              {t('adminAddSection')}
            </Button>
          </div>
        </Card>
      ) : (
        <div className="kc-chapter-stack">
          {courseSections.map((section) => {
            const sectionLessons = courseLessons.filter(
              (l) => l.sectionId === section.id,
            );
            const isOpen = Boolean(openSections[section.id]);
            return (
              <section key={section.id} className="kc-chapter-card">
                <div className="kc-chapter-card__head">
                  <button
                    type="button"
                    className="kc-chapter-toggle"
                    aria-expanded={isOpen}
                    onClick={() =>
                      setOpenSections((prev) => ({
                        ...prev,
                        [section.id]: !prev[section.id],
                      }))
                    }
                  >
                    <span className="kc-chapter-toggle__chevron">
                      {isOpen ? (
                        <TbChevronDown size={15} aria-hidden="true" />
                      ) : (
                        <TbChevronRight size={15} aria-hidden="true" />
                      )}
                    </span>
                    <span className="kc-chapter-badge font-mono-typing">
                      <TbFolder
                        size={14}
                        style={{ marginRight: '0.3rem' }}
                        aria-hidden="true"
                      />
                      #{section.orderIndex}
                    </span>
                    <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 800 }}>
                      {section.title}
                    </h3>
                    <span className="kc-admin-list-sub">
                      ({sectionLessons.length})
                    </span>
                  </button>

                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setMode({
                          kind: 'edit-section',
                          sectionId: section.id,
                        })
                      }
                    >
                      <TbEdit size={14} aria-hidden="true" />
                      {t('adminEditSection')}
                    </Button>
                    <Button
                      type="button"
                      variant="accent"
                      size="sm"
                      onClick={() =>
                        openNewLessonDrawer(activeCourse.id, section.id)
                      }
                    >
                      <TbPlus size={14} aria-hidden="true" />
                      {t('adminAddLesson')}
                    </Button>
                  </div>
                </div>

                {isOpen &&
                  (sectionLessons.length === 0 ? (
                    <p className="kc-admin-table__empty">
                      {t('adminNoLessonsInSection')}
                    </p>
                  ) : (
                    <div className="kc-admin-table-wrap">
                      <table className="kc-admin-table">
                        <thead>
                          <tr>
                            <th style={{ width: '4.5rem' }}>#</th>
                            <th>{t('adminLessonTitle')}</th>
                            <th>{t('adminLessonType')}</th>
                            <th>
                              {t('adminGoalWPM')} / {t('adminMinAccuracy')}
                            </th>
                            <th>{t('adminStatus')}</th>
                            <th style={{ textAlign: 'right' }}>{t('adminEdit')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {sectionLessons.map((lesson) => {
                            const latestText =
                              lesson.practiceTarget?.contentVersions?.[0]
                                ?.contentText ?? '';
                            return (
                              <tr
                                key={lesson.id}
                                className="is-clickable"
                                onClick={() =>
                                  setMode({
                                    kind: 'lesson',
                                    lessonId: lesson.id,
                                  })
                                }
                              >
                                <td className="font-mono-typing">
                                  <strong>#{lesson.courseOrdinal}</strong>
                                </td>
                                <td>
                                  <button
                                    type="button"
                                    className="kc-admin-table__title-btn"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setMode({
                                        kind: 'lesson',
                                        lessonId: lesson.id,
                                      });
                                    }}
                                  >
                                    {lesson.title}
                                  </button>
                                  <div className="kc-admin-list-sub font-mono-typing">
                                    {lesson.slug}
                                    {latestText
                                      ? ` · "${latestText.slice(0, 44)}${latestText.length > 44 ? '…' : ''}"`
                                      : ''}
                                  </div>
                                </td>
                                <td>
                                  <span className="kc-admin-id-pill font-mono-typing">
                                    {lesson.lessonType}
                                  </span>
                                </td>
                                <td className="font-mono-typing">
                                  {lesson.lessonType === 'INTRO'
                                    ? '—'
                                    : `${lesson.goalWpm ?? 20} WPM · ${lesson.minAccuracy ?? 90}%`}
                                </td>
                                <td>
                                  <AdminStatusBadge status={lesson.status} />
                                </td>
                                <td
                                  style={{ textAlign: 'right' }}
                                  className="kc-admin-table__action"
                                >
                                  {t('adminEdit')} →
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ))}
              </section>
            );
          })}
        </div>
      )}

      {/* Modal: Create Course */}
      <AdminFormModal
        open={mode.kind === 'new-course'}
        onOpenChange={(open) => {
          if (!open) setMode({ kind: 'idle' });
        }}
        title={t('adminAddCourse')}
        closeLabel={t('cancel')}
      >
        <form onSubmit={(e) => void handleCreateCourse(e)}>
          <div className="admin-form-grid">
            <label>
              {t('adminCourseTitle')}
              <input name="title" required />
            </label>
            <label>
              {t('adminSlug')}
              <input name="slug" placeholder="auto-generated-if-empty" />
            </label>
            <label>
              {t('adminLocale')}
              <select name="locale" defaultValue="en">
                <option value="en">EN</option>
                <option value="vi">VI</option>
              </select>
            </label>
          </div>
          <label>
            {t('adminDescription')}
            <textarea name="description" rows={3} />
          </label>
          <div className="kc-admin-modal-footer">
            <Button type="submit" variant="accent" disabled={busy}>
              {t('adminCreate')}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setMode({ kind: 'idle' })}
            >
              {t('cancel')}
            </Button>
          </div>
        </form>
      </AdminFormModal>

      {/* Modal: Edit Course (includes Slug & Locale) */}
      <AdminFormModal
        open={mode.kind === 'edit-course' && !!activeCourse}
        onOpenChange={(open) => {
          if (!open) setMode({ kind: 'idle' });
        }}
        title={t('adminEditCourse')}
        subtitle={activeCourse?.title}
        badge={
          activeCourse ? (
            <AdminStatusBadge status={activeCourse.status} />
          ) : undefined
        }
        closeLabel={t('cancel')}
      >
        {activeCourse && (
          <form
            key={activeCourse.id}
            onSubmit={(e) => void handleEditCourse(e)}
          >
            <div className="admin-form-grid">
              <label>
                {t('adminCourseTitle')}
                <input
                  name="title"
                  required
                  defaultValue={activeCourse.title}
                />
              </label>
              <label>
                {t('adminSlug')}
                <input
                  name="slug"
                  required
                  className="font-mono-typing"
                  defaultValue={activeCourse.slug}
                />
              </label>
              <label>
                {t('adminLocale')}
                <select name="locale" defaultValue={activeCourse.locale}>
                  <option value="vi">VI</option>
                  <option value="en">EN</option>
                </select>
              </label>
              <label>
                {t('adminStatus')}
                <select name="status" defaultValue={activeCourse.status}>
                  <option value="DRAFT">DRAFT</option>
                  <option value="PUBLISHED">PUBLISHED</option>
                  <option value="ARCHIVED">ARCHIVED</option>
                </select>
              </label>
            </div>
            <label>
              {t('adminDescription')}
              <textarea
                name="description"
                rows={3}
                defaultValue={activeCourse.description ?? ''}
              />
            </label>
            <div className="kc-admin-modal-footer">
              <Button type="submit" variant="accent" disabled={busy}>
                {t('adminSave')}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setMode({ kind: 'idle' })}
              >
                {t('cancel')}
              </Button>
            </div>
          </form>
        )}
      </AdminFormModal>

      {/* Modal: Create Section */}
      <AdminFormModal
        open={mode.kind === 'new-section'}
        onOpenChange={(open) => {
          if (!open) setMode({ kind: 'idle' });
        }}
        title={t('adminAddSection')}
        subtitle={activeCourse?.title}
        closeLabel={t('cancel')}
      >
        {mode.kind === 'new-section' && (
          <form onSubmit={(e) => void handleCreateSection(e)}>
            <div className="admin-form-grid">
              <label>
                {t('adminSectionTitle')}
                <input name="title" required />
              </label>
              <label>
                {t('adminOrder')}
                <input
                  name="orderIndex"
                  type="number"
                  min={1}
                  required
                  defaultValue={nextSectionOrder(mode.courseId)}
                />
              </label>
            </div>
            <div className="kc-admin-modal-footer">
              <Button type="submit" variant="accent" disabled={busy}>
                {t('adminCreate')}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setMode({ kind: 'idle' })}
              >
                {t('cancel')}
              </Button>
            </div>
          </form>
        )}
      </AdminFormModal>

      {/* Modal: Edit Section */}
      <AdminFormModal
        open={mode.kind === 'edit-section' && !!activeSection}
        onOpenChange={(open) => {
          if (!open) setMode({ kind: 'idle' });
        }}
        title={t('adminEditSection')}
        subtitle={activeCourse?.title}
        closeLabel={t('cancel')}
      >
        {activeSection && (
          <form
            key={activeSection.id}
            onSubmit={(e) => void handleEditSection(e)}
          >
            <div className="admin-form-grid">
              <label>
                {t('adminSectionTitle')}
                <input
                  name="title"
                  required
                  defaultValue={activeSection.title}
                />
              </label>
              <label>
                {t('adminOrder')}
                <input
                  name="orderIndex"
                  type="number"
                  min={1}
                  required
                  defaultValue={activeSection.orderIndex}
                />
              </label>
            </div>
            <div className="kc-admin-modal-footer">
              <Button type="submit" variant="accent" disabled={busy}>
                {t('adminSave')}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setMode({ kind: 'idle' })}
              >
                {t('cancel')}
              </Button>
            </div>
          </form>
        )}
      </AdminFormModal>

      {/* Unified Slide-over Drawer: Add & Edit Lesson */}
      <AdminSlideOverDrawer
        open={lessonDrawerOpen}
        onOpenChange={(open) => {
          if (!open) setMode({ kind: 'idle' });
        }}
        title={
          mode.kind === 'new-lesson'
            ? t('adminAddLesson')
            : (activeLesson?.title ?? '')
        }
        subtitle={
          mode.kind === 'new-lesson'
            ? activeCourse?.title
            : activeLesson
              ? `${activeLesson.lessonType} · #${activeLesson.courseOrdinal} · ${activeLesson.slug}`
              : undefined
        }
        badge={
          activeLesson ? (
            <AdminStatusBadge status={activeLesson.status} />
          ) : undefined
        }
        closeLabel={t('cancel')}
      >
        {lessonDrawerOpen && (
          <>
            <div className="kc-drawer-section">
              <div className="admin-form-grid">
                <label>
                  {t('adminLessonTitle')}
                  <input
                    value={lessonTitle}
                    required
                    onChange={(e) => setLessonTitle(e.target.value)}
                    disabled={busy}
                  />
                </label>
                {mode.kind === 'new-lesson' && (
                  <label>
                    {t('adminSlug')}
                    <input
                      value={lessonSlug}
                      className="font-mono-typing"
                      placeholder="auto-generated-if-empty"
                      onChange={(e) => setLessonSlug(e.target.value)}
                      disabled={busy}
                    />
                  </label>
                )}
                <label>
                  {t('adminParentSection')}
                  <select
                    value={lessonSectionId}
                    onChange={(e) => setLessonSectionId(e.target.value)}
                    disabled={busy}
                  >
                    {courseSections.map((sec) => (
                      <option key={sec.id} value={sec.id}>
                        {sec.orderIndex}. {sec.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t('adminOrdinal')}
                  <input
                    type="number"
                    min={1}
                    value={lessonOrdinal}
                    onChange={(e) => setLessonOrdinal(Number(e.target.value))}
                    disabled={busy}
                  />
                </label>
                <label>
                  {t('adminLessonType')}
                  <select
                    value={lessonType}
                    onChange={(e) => setLessonType(e.target.value as LessonType)}
                    disabled={busy}
                  >
                    <option value="INTRO">INTRO</option>
                    <option value="KEY_DRILL">KEY_DRILL</option>
                    <option value="REVIEW">REVIEW</option>
                    <option value="PRACTICE">PRACTICE</option>
                  </select>
                </label>
                {mode.kind === 'lesson' && (
                  <label>
                    {t('adminStatus')}
                    <select
                      value={lessonStatus}
                      onChange={(e) =>
                        setLessonStatus(e.target.value as LessonStatus)
                      }
                      disabled={busy}
                    >
                      <option value="DRAFT">DRAFT</option>
                      <option value="PUBLISHED">PUBLISHED</option>
                      <option value="ARCHIVED">ARCHIVED</option>
                    </select>
                  </label>
                )}
              </div>

              <label>
                <div className="kc-admin-label-row">
                  <span>{t('adminDraftContent')}</span>
                  <span className="kc-admin-id-pill font-mono-typing">
                    {lessonContent.length} {t('adminCharCount')} · {wordCount}{' '}
                    {t('adminWordCountUnit')}
                  </span>
                </div>
                <textarea
                  rows={5}
                  className="font-mono-typing"
                  value={lessonContent}
                  placeholder="asdf jkl; ..."
                  onChange={(e) => setLessonContent(e.target.value)}
                  disabled={busy}
                />
              </label>

              {lessonType !== 'INTRO' && (
                <div className="admin-form-grid">
                  <label>
                    {t('adminGoalWPM')}
                    <input
                      type="number"
                      step="0.01"
                      value={lessonGoalWpm}
                      onChange={(e) => setLessonGoalWpm(e.target.value)}
                      disabled={busy}
                    />
                  </label>
                  <label>
                    {t('adminMinAccuracy')}
                    <input
                      type="number"
                      step="0.01"
                      value={lessonMinAcc}
                      onChange={(e) => setLessonMinAcc(e.target.value)}
                      disabled={busy}
                    />
                  </label>
                  <label>
                    {t('adminMinPassWpm')}
                    <input
                      type="number"
                      step="0.01"
                      value={lessonMinPassWpm}
                      onChange={(e) => setLessonMinPassWpm(e.target.value)}
                      disabled={busy}
                    />
                  </label>
                </div>
              )}

              <div className="kc-admin-modal-footer">
                <Button
                  type="button"
                  variant="accent"
                  disabled={busy}
                  onClick={() => void saveLessonDrawer(true)}
                >
                  <TbRocket size={16} aria-hidden="true" />
                  {t('adminSaveAndPublish')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void saveLessonDrawer(false)}
                >
                  {t('adminSaveDraft')}
                </Button>
                {activeLesson && activeLesson.status !== 'ARCHIVED' && (
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void archiveActiveLesson()}
                  >
                    <TbArchive size={16} aria-hidden="true" />
                    {t('adminArchive')}
                  </Button>
                )}
              </div>
            </div>

            {activeLesson && (
              <div className="kc-drawer-section">
                <div className="kc-admin-card-header" style={{ marginBottom: 0 }}>
                  <h3 style={{ margin: 0, fontSize: '0.92rem' }}>
                    {t('adminContentVersions')}
                  </h3>
                  <span className="kc-admin-count-pill font-mono-typing">
                    {activeLesson.practiceTarget?.contentVersions?.length ?? 0}
                  </span>
                </div>
                {(activeLesson.practiceTarget?.contentVersions ?? []).length ===
                0 ? (
                  <p className="empty-state">{t('adminEmpty')}</p>
                ) : (
                  <ul className="kc-admin-version-list">
                    {(activeLesson.practiceTarget?.contentVersions ?? []).map(
                      (ver) => {
                        const isCurrent =
                          activeLesson.practiceTarget
                            ?.currentContentVersionId === ver.id;
                        return (
                          <li key={ver.id} className="kc-admin-version-row">
                            <div>
                              <strong className="font-mono-typing">
                                v{ver.versionNo}
                              </strong>{' '}
                              <AdminStatusBadge
                                status={
                                  isCurrent
                                    ? 'PUBLISHED'
                                    : ver.publishedAt
                                      ? 'ARCHIVED'
                                      : 'DRAFT'
                                }
                                label={
                                  isCurrent
                                    ? t('adminPublishedVersion')
                                    : ver.publishedAt
                                      ? 'Superseded'
                                      : t('adminDraftVersion')
                                }
                              />
                              <p className="kc-admin-version-snippet font-mono-typing">
                                {(ver.contentText ?? '').slice(0, 80)}
                                {(ver.contentText?.length ?? 0) > 80 ? '…' : ''}
                              </p>
                            </div>
                            {!ver.publishedAt && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={busy}
                                onClick={() =>
                                  void publishSpecificVersion(ver.id)
                                }
                              >
                                <TbCheck size={15} aria-hidden="true" />
                                {t('adminPublish')}
                              </Button>
                            )}
                          </li>
                        );
                      },
                    )}
                  </ul>
                )}
                {unpublishedVersions.length > 0 && (
                  <p className="kc-admin-field-hint">
                    {unpublishedVersions.length} {t('adminDraftVersion')}
                  </p>
                )}
              </div>
            )}
          </>
        )}
      </AdminSlideOverDrawer>
    </section>
  );
}
