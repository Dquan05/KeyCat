import { useEffect, useState, type FormEvent } from 'react';
import { apiMessage } from '../auth/auth-api';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useT, type CopyKey } from '../Locale';
import {
  readHideRequest,
  submitHideRequest,
  withdrawHideRequest,
  type HideRequest,
  type HideRequestStatus,
} from './moderation-api';

export const hideRequestLabels: Record<HideRequestStatus, CopyKey> = {
  PENDING: 'hidePending',
  APPROVED: 'adminApproved',
  REJECTED: 'adminRejected',
  WITHDRAWN: 'hideWithdrawn',
};

export function HideRequestPanel({
  templateId,
  contentVersionId,
}: {
  templateId?: string;
  contentVersionId?: string | null;
}) {
  const t = useT();
  const [request, setRequest] = useState<HideRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [reason, setReason] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void readHideRequest(templateId)
      .then(({ data }) => {
        if (active)
          setRequest(
            data?.id && data.status in hideRequestLabels ? data : null,
          );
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
  }, [templateId, reload]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !reason.trim()) return;
    setBusy(true);
    setError('');
    try {
      const { data } = await submitHideRequest(
        reason.trim(),
        templateId,
        contentVersionId ?? undefined,
      );
      setRequest(data);
      setReason('');
    } catch (cause) {
      setError(apiMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function withdraw() {
    if (!request || busy) return;
    setBusy(true);
    setError('');
    try {
      const { data } = await withdrawHideRequest(request.id);
      setRequest({ ...request, status: data.status });
    } catch (cause) {
      setError(apiMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  const canSubmit =
    (!templateId || !!contentVersionId) && request?.status !== 'PENDING';
  if (templateId && !contentVersionId && !request) return null;
  return (
    <Card as="section" className="hide-request-panel">
      <h2>{t(templateId ? 'templateHideRequest' : 'accountHideRequest')}</h2>
      {loading && <p role="status">{t('adminLoading')}</p>}
      {error && (
        <p role="alert" className="notice notice-error">
          {error}{' '}
          <button type="button" onClick={() => setReload((value) => value + 1)}>
            {t('adminReload')}
          </button>
        </p>
      )}
      {!loading && request && (
        <div className="notice" role="status">
          <strong>{t(hideRequestLabels[request.status])}</strong>
          {request.decisionReason && <p>{request.decisionReason}</p>}
        </div>
      )}
      {!loading && request?.status === 'PENDING' && (
        <>
          <p>{t('hidePendingDescription')}</p>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void withdraw()}
          >
            {t('withdrawHideRequest')}
          </Button>
        </>
      )}
      {!loading && canSubmit && (
        <form onSubmit={submit}>
          <p>
            {t(
              templateId ? 'templateHideDescription' : 'accountHideDescription',
            )}
          </p>
          <label>
            {t('adminReason')}
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={500}
              rows={3}
              required
            />
          </label>
          <Button disabled={busy || !reason.trim()}>
            {t('sendHideRequest')}
          </Button>
        </form>
      )}
    </Card>
  );
}
