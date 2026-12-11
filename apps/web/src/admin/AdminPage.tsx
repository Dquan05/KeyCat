import { useT, type CopyKey } from '../Locale';
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { PageHeading } from '../components/ui/PageHeading';
import { adminResources, type AdminArea as Area } from './admin-navigation';
import { apiMessage, apiRequest } from '../auth/auth-api';

const HiddenAccountActivity = lazy(async () => ({
  default: (await import('./HiddenAccountActivity')).HiddenAccountActivity,
}));

type Item = Record<string, unknown> & {
  id?: string;
  status?: string;
  key?: string;
  title?: string;
  name?: string;
  slug?: string;
  themeKey?: string;
  username?: string;
  action?: string;
  reasonCode?: string;
  reporter?: { username: string };
  contentVersion?: { versionNo: number; contentText: string };
};
type Field = {
  name: string;
  label: CopyKey;
  kind?: 'number' | 'checkbox' | 'textarea' | 'select' | 'nullable-number';
  options?: string[];
  required?: boolean;
};
const field = (
  name: string,
  label: CopyKey,
  kind?: Field['kind'],
  options?: string[],
  required = false,
): Field => ({ name, label, kind, options, required });
const forms: Partial<Record<Area, { create: Field[]; edit: Field[] }>> = {
  courses: {
    create: [
      field('slug', 'adminSlug', undefined, undefined, true),
      field('title', 'adminCourseTitle', undefined, undefined, true),
      field('locale', 'adminLocale', 'select', ['en', 'vi'], true),
      field('description', 'adminDescription'),
    ],
    edit: [
      field('title', 'adminCourseTitle'),
      field('description', 'adminDescription'),
      field('status', 'adminStatus', 'select', [
        'DRAFT',
        'PUBLISHED',
        'ARCHIVED',
      ]),
    ],
  },
  sections: {
    create: [
      field('courseId', 'adminParentCourse', undefined, undefined, true),
      field('title', 'adminSectionTitle', undefined, undefined, true),
      field('orderIndex', 'adminOrder', 'number', undefined, true),
    ],
    edit: [
      field('title', 'adminSectionTitle'),
      field('orderIndex', 'adminOrder', 'number'),
    ],
  },
  lessons: {
    create: [
      field('courseId', 'adminParentCourse', undefined, undefined, true),
      field('sectionId', 'adminParentSection', undefined, undefined, true),
      field('courseOrdinal', 'adminOrdinal', 'number', undefined, true),
      field('slug', 'adminSlug', undefined, undefined, true),
      field('title', 'adminLessonTitle', undefined, undefined, true),
      field(
        'lessonType',
        'adminLessonType',
        'select',
        ['INTRO', 'KEY_DRILL', 'REVIEW', 'PRACTICE'],
        true,
      ),
    ],
    edit: [
      field('title', 'adminLessonTitle'),
      field('sectionId', 'adminParentSection'),
      field('courseOrdinal', 'adminOrdinal', 'number'),
      field('contentText', 'adminDraftContent', 'textarea'),
      field('goalWpm', 'adminGoalWPM', 'number'),
      field('minAccuracy', 'adminMinAccuracy', 'number'),
      field('minPassWpm', 'adminMinPassWpm', 'number'),
      field('status', 'adminArchive', 'select', ['ARCHIVED']),
    ],
  },
  'speed-configs': {
    create: [
      field('slug', 'adminSlug', undefined, undefined, true),
      field('mode', 'adminMode', 'select', ['TIME', 'WORDS'], true),
      field('timeLimitSec', 'adminSeconds', 'nullable-number'),
      field('wordTarget', 'adminWordCount', 'nullable-number'),
      field('punctuationEnabled', 'adminPunctuation', 'checkbox'),
      field('numbersEnabled', 'adminNumber', 'checkbox'),
    ],
    edit: [
      field('mode', 'adminMode', 'select', ['TIME', 'WORDS']),
      field('timeLimitSec', 'adminSeconds', 'nullable-number'),
      field('wordTarget', 'adminWordCount', 'nullable-number'),
      field('punctuationEnabled', 'adminPunctuation', 'checkbox'),
      field('numbersEnabled', 'adminNumber', 'checkbox'),
      field('status', 'adminArchive', 'select', ['ARCHIVED']),
    ],
  },
  themes: {
    create: [
      field('themeKey', 'adminTheme', 'select', ['light', 'dark'], true),
      field('name', 'adminName', undefined, undefined, true),
      field('background', 'adminBackground', undefined, undefined, true),
      field('surface', 'adminSurface', undefined, undefined, true),
      field('text', 'adminText', undefined, undefined, true),
      field('accent', 'adminAccent', undefined, undefined, true),
      field('isActive', 'adminActive', 'checkbox'),
    ],
    edit: [
      field('name', 'adminName'),
      field('background', 'adminBackground'),
      field('surface', 'adminSurface'),
      field('text', 'adminText'),
      field('accent', 'adminAccent'),
      field('isActive', 'adminActive', 'checkbox'),
    ],
  },
  banners: {
    create: [
      field('title', 'adminTitle', undefined, undefined, true),
      field('imageUrl', 'adminImage', undefined, undefined, true),
      field('targetUrl', 'adminTargetUrl'),
      field('status', 'adminStatus', 'select', [
        'DRAFT',
        'PUBLISHED',
        'ARCHIVED',
      ]),
    ],
    edit: [
      field('title', 'adminTitle'),
      field('imageUrl', 'adminImage'),
      field('targetUrl', 'adminTargetUrl'),
      field('status', 'adminStatus', 'select', [
        'DRAFT',
        'PUBLISHED',
        'ARCHIVED',
      ]),
    ],
  },
};

type ContentParents = { courses: Item[]; sections: Item[] };

function Fields({
  fields,
  editing,
  current,
  parents,
}: {
  fields: Field[];
  editing: boolean;
  current?: Item;
  parents?: ContentParents;
}) {
  const t = useT();
  const [courseId, setCourseId] = useState(String(current?.courseId ?? ''));
  return (
    <div className="admin-form-grid">
      {fields.map((f) => (
        <label key={f.name}>
          {t(f.label)}
          {f.name === 'courseId' && parents ? (
            <select
              name={f.name}
              required
              value={courseId}
              onChange={(event) => setCourseId(event.target.value)}
            >
              <option value="">{t('adminChoose')}</option>
              {parents.courses.map(
                ({ id, title }) =>
                  id && (
                    <option key={id} value={id}>
                      {title ?? id}
                    </option>
                  ),
              )}
            </select>
          ) : f.name === 'sectionId' && parents ? (
            <select
              key={courseId}
              name={f.name}
              required={!editing}
              disabled={!courseId}
              defaultValue={editing ? String(current?.sectionId ?? '') : ''}
            >
              <option value="">
                {t(editing ? 'adminUnchanged' : 'adminChoose')}
              </option>
              {parents.sections
                .filter((section) => section.courseId === courseId)
                .map(
                  ({ id, title }) =>
                    id && (
                      <option key={id} value={id}>
                        {title ?? id}
                      </option>
                    ),
                )}
            </select>
          ) : f.kind === 'checkbox' ? (
            editing ? (
              <select name={f.name}>
                <option value="">{t('adminUnchanged')}</option>
                <option value="true">{t('adminYes')}</option>
                <option value="false">{t('adminNo')}</option>
              </select>
            ) : (
              <input name={f.name} type="checkbox" />
            )
          ) : f.kind === 'textarea' ? (
            <textarea
              name={f.name}
              rows={3}
              required={f.required && !editing}
            />
          ) : f.kind === 'select' ? (
            <select
              name={f.name}
              required={f.required && !editing}
              defaultValue={editing ? String(current?.[f.name] ?? '') : ''}
            >
              <option value="">
                {editing ? t('adminUnchanged') : t('adminChoose')}
              </option>
              {f.options?.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          ) : (
            <input
              name={f.name}
              type={
                f.kind === 'number' || f.kind === 'nullable-number'
                  ? 'number'
                  : 'text'
              }
              step={
                f.kind === 'number' &&
                ['goalWpm', 'minAccuracy', 'minPassWpm'].includes(f.name)
                  ? '0.01'
                  : undefined
              }
              required={f.required && !editing}
              defaultValue={
                editing
                  ? String(
                      (['goalWpm', 'minAccuracy', 'minPassWpm'].includes(f.name)
                        ? ''
                        : ['background', 'surface', 'text', 'accent'].includes(
                              f.name,
                            )
                          ? (
                              current?.tokensJson as
                                Record<string, unknown> | undefined
                            )?.[f.name]
                          : current?.[f.name]) ?? '',
                    )
                  : undefined
              }
            />
          )}
        </label>
      ))}
    </div>
  );
}
function payload(
  form: HTMLFormElement,
  fields: Field[],
  editing: boolean,
): Record<string, unknown> {
  const values = new FormData(form),
    body: Record<string, unknown> = {},
    tokens: Record<string, string> = {};
  for (const f of fields) {
    const value = values.get(f.name);
    if (f.kind === 'checkbox') {
      if (!editing) body[f.name] = value !== null;
      else if (value === 'true' || value === 'false')
        body[f.name] = value === 'true';
      continue;
    }
    if (typeof value !== 'string') continue;
    if (!value && editing && ['targetUrl', 'description'].includes(f.name)) {
      body[f.name] = null;
      continue;
    }
    if (!value && editing && f.kind !== 'nullable-number') continue;
    if (['background', 'surface', 'text', 'accent'].includes(f.name)) {
      if (value) tokens[f.name] = value;
      continue;
    }
    if (f.kind === 'number') {
      if (value) body[f.name] = Number(value);
    } else if (f.kind === 'nullable-number')
      body[f.name] = value ? Number(value) : null;
    else if (value) body[f.name] = value;
  }
  if (Object.keys(tokens).length) body.tokensJson = tokens;
  return body;
}
function labelFor(row: Item, fallback: string): string {
  return String(
    row.title ??
      row.name ??
      row.slug ??
      row.themeKey ??
      row.username ??
      row.action ??
      row.reasonCode ??
      row.key ??
      row.id ??
      fallback,
  );
}

const siteSettingLabels = {
  maintenanceNotice: 'adminMaintenance',
  footerText: 'adminFooter',
} as const;

export function AdminResourcePage({
  area,
  currentAdminId,
}: {
  area: Area;
  currentAdminId?: string;
}) {
  const t = useT();
  const [rows, setRows] = useState<Item[]>([]);
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cursor, setCursor] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [reportStatus, setReportStatus] = useState('OPEN');
  const [userStatus, setUserStatus] = useState('');
  const [userQuery, setUserQuery] = useState('');
  const [auditAction, setAuditAction] = useState('');
  const needsParents = area === 'sections' || area === 'lessons';
  const [parents, setParents] = useState<ContentParents>();
  const [loadingParents, setLoadingParents] = useState(needsParents);
  const [parentsError, setParentsError] = useState(false);
  const [createRevision, setCreateRevision] = useState(0);
  const latestRead = useRef(0);
  const current = rows.find((row) => row.id === selected);
  useEffect(() => {
    if (!needsParents) return;
    let active = true;
    void Promise.all([
      apiRequest<{ items: Item[] }>('/admin/courses'),
      area === 'lessons'
        ? apiRequest<{ items: Item[] }>('/admin/sections')
        : null,
    ])
      .then(([courses, sections]) => {
        if (active)
          setParents({
            courses: courses.data.items,
            sections: sections?.data.items ?? [],
          });
      })
      .catch(() => {
        if (active) setParentsError(true);
      })
      .finally(() => {
        if (active) setLoadingParents(false);
      });
    return () => {
      active = false;
    };
  }, [area, needsParents]);
  async function load(pageCursor?: string) {
    const read = ++latestRead.current;
    setLoading(true);
    setError('');
    try {
      const path =
        area === 'template-reports'
          ? '/admin/templates/reports'
          : `/admin/${area}`;
      const params = new URLSearchParams();
      if (pageCursor) params.set('cursor', pageCursor);
      if (area === 'template-reports') params.set('status', reportStatus);
      if (area === 'audit-logs' && auditAction)
        params.set('action', auditAction);
      if (area === 'users') {
        if (userStatus) params.set('status', userStatus);
        if (userQuery) params.set('query', userQuery);
      }
      const response = await apiRequest<{ items: Item[] }>(
        `${path}${params.size ? `?${params}` : ''}`,
      );
      if (read !== latestRead.current) return;
      setRows(response.data.items);
      setSelected((id) =>
        response.data.items.some((row) => row.id === id) ? id : '',
      );
      setCursor(pageCursor ?? null);
      setNextCursor(response.meta.nextCursor ?? null);
    } catch (cause) {
      if (read !== latestRead.current) return;
      setError(apiMessage(cause));
      setRows([]);
      setNextCursor(null);
    } finally {
      if (read === latestRead.current) setLoading(false);
    }
  }
  useEffect(() => {
    setSelected('');
    setNotice('');
    void load();
    return () => {
      latestRead.current += 1;
    };
  }, [area, reportStatus, userStatus, userQuery, auditAction]);
  async function mutate(
    path: string,
    method: 'POST' | 'PATCH',
    body: Record<string, unknown>,
  ): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiRequest(path, { method, body });
      setNotice(t('adminSaved'));
      await load();
      return true;
    } catch (cause) {
      setError(apiMessage(cause));
      return false;
    } finally {
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>, mode: 'create' | 'edit') {
    event.preventDefault();
    const config = forms[area];
    if (!config) return;
    const body = payload(event.currentTarget, config[mode], mode === 'edit');
    if (
      area === 'speed-configs' &&
      mode === 'edit' &&
      body.status === 'ARCHIVED'
    )
      for (const key of [
        'mode',
        'timeLimitSec',
        'wordTarget',
        'punctuationEnabled',
        'numbersEnabled',
      ])
        delete body[key];
    if (!Object.keys(body).length) {
      setError(t('adminMissingChanges'));
      return;
    }
    const form = event.currentTarget;
    void mutate(
      `/admin/${area}${mode === 'edit' ? `/${selected}` : ''}`,
      mode === 'edit' ? 'PATCH' : 'POST',
      body,
    ).then((success) => {
      if (!success) return;
      if (mode === 'create') setCreateRevision((value) => value + 1);
      else form.reset();
    });
  }
  const versions = (
    (
      current?.practiceTarget as
        | {
            contentVersions?: {
              id: string;
              versionNo: number;
              publishedAt: string | null;
            }[];
          }
        | undefined
    )?.contentVersions ?? []
  ).filter((v) => !v.publishedAt);
  return (
    <section className="page admin-page">
      <PageHeading title={t(adminResources[area].label)} />
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <div className="admin-layout">
        <Card
          as="section"
          className="admin-records"
          aria-labelledby="admin-records-heading"
        >
          <h2 id="admin-records-heading">
            {t(
              area === 'site-settings'
                ? 'adminCurrentSettings'
                : 'adminRecordList',
            )}
          </h2>
          {area === 'users' && (
            <>
              <label className="review-filter">
                {t('adminAccountStatus')}
                <select
                  disabled={busy}
                  value={userStatus}
                  onChange={(event) => setUserStatus(event.target.value)}
                >
                  <option value="">{t('allAccountStatuses')}</option>
                  <option value="ACTIVE">{t('activeAccount')}</option>
                  <option value="SUSPENDED">{t('suspendedAccount')}</option>
                  <option value="DELETED">{t('hiddenAccount')}</option>
                </select>
              </label>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  setUserQuery(
                    String(
                      new FormData(event.currentTarget).get('query') ?? '',
                    ).trim(),
                  );
                }}
              >
                <label>
                  {t('findAccount')} <Input name="query" maxLength={100} />
                </label>
                <Button
                  type="submit"
                  variant="outline"
                  disabled={loading || busy}
                >
                  {t('search')}
                </Button>
              </form>
            </>
          )}
          {area === 'template-reports' && (
            <label className="review-filter">
              {t('adminReportStatus')}
              <select
                value={reportStatus}
                onChange={(event) => setReportStatus(event.target.value)}
                disabled={busy}
              >
                <option value="OPEN">{t('adminNew')}</option>
                <option value="REVIEWED">{t('adminReviewed')}</option>
                <option value="CLOSED">{t('adminClosed')}</option>
              </select>
            </label>
          )}
          {area === 'audit-logs' && (
            <form
              className="admin-audit-filter"
              onSubmit={(event) => {
                event.preventDefault();
                setAuditAction(
                  String(
                    new FormData(event.currentTarget).get('action') ?? '',
                  ).trim(),
                );
              }}
            >
              <label>
                {t('adminAction')}
                <Input name="action" maxLength={80} />
              </label>
              <Button type="submit" variant="outline" disabled={loading}>
                {t('search')}
              </Button>
            </form>
          )}
          {loading ? (
            <p role="status">{t('adminLoading')}</p>
          ) : rows.length && area === 'site-settings' ? (
            <dl className="admin-setting-values">
              {rows.map((row) => {
                const key = row.key as keyof typeof siteSettingLabels;
                if (!Object.hasOwn(siteSettingLabels, key)) return null;
                return (
                  <div key={key}>
                    <dt>{t(siteSettingLabels[key])}</dt>
                    <dd>
                      {typeof row.valueJson === 'string' && row.valueJson
                        ? row.valueJson
                        : '—'}
                    </dd>
                  </div>
                );
              })}
            </dl>
          ) : rows.length ? (
            <ul className="admin-list">
              {rows.map((row, index) => (
                <li key={row.id ?? `${area}-${index}`}>
                  <button
                    type="button"
                    onClick={() => setSelected(row.id ?? '')}
                    disabled={busy}
                    aria-pressed={selected === row.id}
                  >
                    <strong>{labelFor(row, t('adminRecord'))}</strong>
                    <span>{row.status ?? row.id ?? ''}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty-state" role="status">
              {t('adminEmpty')}
            </p>
          )}
          {(cursor || nextCursor) && (
            <div className="admin-pagination">
              {cursor && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={loading || busy}
                  onClick={() => void load()}
                >
                  {t('adminFirstPage')}
                </Button>
              )}
              {nextCursor && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={loading || busy}
                  onClick={() => void load(nextCursor)}
                >
                  {t('adminNextPage')}
                </Button>
              )}
            </div>
          )}
          {error && !rows.length && (
            <Button
              type="button"
              variant="outline"
              disabled={loading || busy}
              onClick={() => void load(cursor ?? undefined)}
            >
              {t('retry')}
            </Button>
          )}
        </Card>
        <div className="admin-editor">
          {loadingParents && <p role="status">{t('adminLoading')}</p>}
          {parentsError && (
            <p className="notice" role="status">
              {t('adminParentLookupFailed')}
            </p>
          )}
          {forms[area] && !loadingParents && (
            <details>
              <summary>{t('adminCreateNew')}</summary>
              <form onSubmit={(event) => submit(event, 'create')}>
                <Fields
                  key={createRevision}
                  fields={forms[area]!.create}
                  editing={false}
                  parents={parents}
                />
                <Button type="submit" disabled={busy}>
                  {t('adminCreate')}
                </Button>
              </form>
            </details>
          )}
          {current && forms[area] && !loadingParents && (
            <>
              <h2>
                {t('adminEdit')}: {labelFor(current, t('adminRecord'))}
              </h2>
              <p className="muted">ID: {current.id}</p>
              <form key={selected} onSubmit={(event) => submit(event, 'edit')}>
                <Fields
                  fields={forms[area]!.edit}
                  editing
                  current={current}
                  parents={parents}
                />
                <Button type="submit" disabled={busy}>
                  {t('adminApply')}
                </Button>
              </form>
            </>
          )}
          {!current &&
            !forms[area] &&
            area !== 'site-settings' &&
            !loading &&
            rows.length > 0 && (
              <Card>
                <p>{t('adminSelectRecord')}</p>
              </Card>
            )}
          {current && (area === 'lessons' || area === 'speed-configs') && (
            <form
              key={'publish-' + selected}
              aria-labelledby="admin-publish-heading"
              onSubmit={(event) => {
                event.preventDefault();
                const id = new FormData(event.currentTarget).get(
                  'contentVersionId',
                );
                if (typeof id === 'string')
                  void mutate(`/admin/${area}/${selected}/publish`, 'POST', {
                    contentVersionId: id,
                  });
              }}
            >
              <h2 id="admin-publish-heading">{t('adminPublishDraft')}</h2>
              <label>
                {t('adminVersion')}{' '}
                <select name="contentVersionId" required>
                  <option value="">{t('adminChooseVersion')}</option>
                  {versions.map((v) => (
                    <option value={v.id} key={v.id}>
                      v{v.versionNo} · {v.id}
                    </option>
                  ))}
                </select>
              </label>
              <Button type="submit" disabled={busy || !versions.length}>
                {t('adminPublish')}
              </Button>
            </form>
          )}
          {current && area === 'users' && current.status !== 'DELETED' && (
            <form
              key={'status-' + selected + '-' + current.status}
              aria-labelledby="admin-status-heading"
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                void mutate(`/admin/users/${selected}/status`, 'PATCH', {
                  status: data.get('status'),
                  reason: data.get('reason'),
                });
              }}
            >
              <h2 id="admin-status-heading">{t('adminAccountStatus')}</h2>
              <p>
                {current.username} · {current.status}
              </p>
              <label>
                {t('adminAction')}{' '}
                <select name="status" required>
                  <option value="">{t('adminChoose')}</option>
                  <option value="SUSPENDED">{t('adminSuspend')}</option>
                  <option value="ACTIVE">{t('adminRestore')}</option>
                </select>
              </label>
              <label>
                {t('adminReason')}{' '}
                <input name="reason" required maxLength={500} />
              </label>
              <Button type="submit" disabled={busy}>
                {t('adminConfirm')}
              </Button>
            </form>
          )}
          {current && area === 'users' && current.id !== currentAdminId && (
            <form
              key={`visibility-${selected}`}
              aria-labelledby="admin-visibility-heading"
              onSubmit={(event) => {
                event.preventDefault();
                const data = new FormData(event.currentTarget);
                void mutate(`/admin/users/${selected}/visibility`, 'PATCH', {
                  action: current.status === 'DELETED' ? 'RESTORE' : 'HIDE',
                  reason: data.get('reason'),
                });
              }}
            >
              <h2 id="admin-visibility-heading">
                {t(
                  current.status === 'DELETED'
                    ? 'restoreHiddenAccount'
                    : 'softDeleteAccount',
                )}
              </h2>
              <p>
                {current.username} · {current.status}
              </p>
              <p>
                {t(
                  current.status === 'DELETED'
                    ? 'restoreHiddenDescription'
                    : 'softDeleteDescription',
                )}
              </p>
              <label>
                {t('adminReason')}{' '}
                <input name="reason" required maxLength={500} />
              </label>
              <Button type="submit" disabled={busy}>
                {t('adminConfirm')}
              </Button>
            </form>
          )}
          {current?.id && area === 'users' && current.status === 'DELETED' && (
            <Suspense fallback={<p role="status">{t('adminLoading')}</p>}>
              <HiddenAccountActivity key={current.id} id={current.id} />
            </Suspense>
          )}
          {area === 'site-settings' && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const values = new FormData(event.currentTarget);
                const key = values.get('key');
                const value = values.get('value');
                if (typeof key === 'string' && typeof value === 'string')
                  void mutate('/admin/site-settings', 'PATCH', {
                    [key]: value,
                  });
              }}
            >
              <h2>{t('adminAllowedSettings')}</h2>
              <label>
                {t('adminKey')}{' '}
                <select name="key">
                  <option value="maintenanceNotice">
                    {t('adminMaintenance')}
                  </option>
                  <option value="footerText">{t('adminFooter')}</option>
                </select>
              </label>
              <label>
                {t('adminValue')} <input name="value" maxLength={200} />
              </label>
              <Button type="submit" disabled={busy}>
                {t('adminSave')}
              </Button>
            </form>
          )}
          {current && area === 'audit-logs' && (
            <Card className="admin-audit-detail">
              <h2>{String(current.action)}</h2>
              <p>
                {t('adminActor')}: {String(current.actorId)}
              </p>
              <p>
                {t('adminTarget')}: {String(current.targetType)} ·{' '}
                {String(current.targetId)}
              </p>
              <p>
                {t('adminTimestamp')}:{' '}
                <time dateTime={String(current.createdAt)}>
                  {String(current.createdAt)}
                </time>
              </p>
            </Card>
          )}
          {current && area === 'template-reports' && (
            <Card as="section" className="admin-report-detail">
              <h2>
                {current.reasonCode} · v{current.contentVersion?.versionNo}
              </h2>
              <p>
                {current.reporter?.username} · {String(current.createdAt)}
              </p>
              {current.description ? (
                <p className="review-content">{String(current.description)}</p>
              ) : null}
              <pre className="review-content">
                {current.contentVersion?.contentText}
              </pre>
              {current.status !== 'CLOSED' && (
                <form
                  key={current.id}
                  onSubmit={(event) => {
                    event.preventDefault();
                    const data = new FormData(event.currentTarget);
                    void mutate(
                      `/admin/templates/reports/${encodeURIComponent(selected)}`,
                      'PATCH',
                      { status: data.get('status'), notes: data.get('notes') },
                    );
                  }}
                >
                  <label>
                    {t('adminNewStatus')}{' '}
                    <select name="status">
                      {current.status === 'OPEN' && (
                        <option value="REVIEWED">{t('adminReviewed')}</option>
                      )}
                      <option value="CLOSED">{t('adminClosed')}</option>
                    </select>
                  </label>
                  <label>
                    {t('adminNotes')}{' '}
                    <textarea name="notes" maxLength={1000} rows={3} />
                  </label>
                  <Button type="submit" disabled={busy || loading}>
                    {t('adminUpdateReport')}
                  </Button>
                </form>
              )}
            </Card>
          )}
        </div>
      </div>
    </section>
  );
}
