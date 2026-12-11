import { useEffect, useState, type FormEvent } from 'react';
import { PageHeading } from '../components/ui/PageHeading';
import { apiMessage } from '../auth/auth-api';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useT } from '../Locale';
import { hideRequestLabels } from '../moderation/HideRequestPanel';
import {
  decideHideRequest,
  listHideRequests,
  type AdminHideRequest,
  type HideRequestStatus,
} from '../moderation/moderation-api';

export function AdminHideRequestsPage() {
  const t = useT();
  const [status, setStatus] = useState<HideRequestStatus>('PENDING');
  const [items, setItems] = useState<AdminHideRequest[]>([]);
  const [selected, setSelected] = useState('');
  const [cursor, setCursor] = useState<string>();
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void listHideRequests(status, cursor)
      .then(({ data, meta }) => {
        if (active) {
          setItems(data.items);
          setNextCursor(meta.nextCursor ?? null);
        }
      })
      .catch((cause) => {
        if (active) {
          setItems([]);
          setNextCursor(null);
          setError(apiMessage(cause));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [status, cursor, revision]);

  const request = items.find((item) => item.id === selected);
  const stale =
    !!request?.templateId &&
    request.template?.practiceTarget?.publishedTemplateVersionId !==
      request.contentVersionId;

  function reload() {
    setError('');
    setSelected('');
    setCursor(undefined);
    setRevision((value) => value + 1);
  }

  async function decide(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!request || saving) return;
    const data = new FormData(
      event.currentTarget,
      event.nativeEvent instanceof SubmitEvent
        ? event.nativeEvent.submitter
        : undefined,
    );
    const decision = data.get('decision');
    const reason = String(data.get('reason') ?? '').trim();
    if ((decision !== 'APPROVED' && decision !== 'REJECTED') || !reason) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await decideHideRequest(request.id, decision, reason);
      setNotice(t('adminSaved'));
      reload();
    } catch (cause) {
      setError(apiMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="page admin-page">
      <PageHeading title={t('hideRequests')} />
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="notice notice-error" role="alert">
          {error}{' '}
          <button type="button" onClick={reload}>
            {t('adminReload')}
          </button>
        </p>
      )}
      <div className="admin-layout">
        <div>
          <label className="review-filter">
            {t('adminStatus')}
            <select
              value={status}
              disabled={saving}
              onChange={(event) => {
                setStatus(event.target.value as HideRequestStatus);
                setNotice('');
                reload();
              }}
            >
              {Object.entries(hideRequestLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {t(label)}
                </option>
              ))}
            </select>
          </label>
          {loading ? (
            <p role="status">{t('adminLoading')}</p>
          ) : items.length ? (
            <ul className="admin-list">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    disabled={saving}
                    aria-pressed={selected === item.id}
                    onClick={() => setSelected(item.id)}
                  >
                    <strong>
                      {item.template?.title ?? item.requester.username}
                    </strong>
                    <span>
                      {t(
                        item.templateId
                          ? 'templateHideRequest'
                          : 'accountHideRequest',
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty-state">{t('adminEmpty')}</p>
          )}
          <div className="actions">
            {cursor && (
              <Button
                type="button"
                variant="outline"
                disabled={loading || saving}
                onClick={reload}
              >
                {t('adminFirstPage')}
              </Button>
            )}
            {nextCursor && (
              <Button
                type="button"
                variant="outline"
                disabled={loading || saving}
                onClick={() => {
                  setSelected('');
                  setCursor(nextCursor);
                }}
              >
                {t('adminNextPage')}
              </Button>
            )}
          </div>
        </div>
        {request && !loading && (
          <Card as="section" className="hide-request-panel">
            <h2>{request.template?.title ?? request.requester.username}</h2>
            <p>
              {request.requester.username}
              {request.contentVersion &&
                ` · v${request.contentVersion.versionNo}`}
            </p>
            <p>
              <strong>{t('adminReason')}</strong> {request.reason}
            </p>
            {request.decisionReason && (
              <p>
                <strong>{t('hideDecisionReason')}</strong>{' '}
                {request.decisionReason}
              </p>
            )}
            {request.status === 'PENDING' && (
              <form key={request.id} onSubmit={decide}>
                {stale && <p className="notice">{t('staleHideRequest')}</p>}
                <label>
                  {t('hideDecisionReason')}
                  <textarea name="reason" maxLength={500} rows={3} required />
                </label>
                <div className="actions">
                  <Button
                    type="submit"
                    name="decision"
                    value="APPROVED"
                    disabled={saving || stale}
                  >
                    {t('adminApprove')}
                  </Button>
                  <Button
                    type="submit"
                    name="decision"
                    value="REJECTED"
                    variant="outline"
                    disabled={saving}
                  >
                    {t('adminReject')}
                  </Button>
                </div>
              </form>
            )}
          </Card>
        )}
      </div>
    </section>
  );
}
