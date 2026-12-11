import { useState } from 'react';
import { apiMessage } from '../auth/auth-api';
import { Button } from '../components/ui/Button';
import { useT } from '../Locale';
import {
  readHiddenActivity,
  type HiddenActivity,
} from '../moderation/moderation-api';

export function HiddenAccountActivity({ id }: { id: string }) {
  const t = useT();
  const [data, setData] = useState<HiddenActivity | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [next, setNext] = useState<string | null>(null);

  async function load(cursor?: string) {
    setLoading(true);
    setError('');
    try {
      const response = await readHiddenActivity(id, cursor);
      setData(response.data);
      setNext(response.meta.nextCursor ?? null);
    } catch (cause) {
      setError(apiMessage(cause));
    } finally {
      setLoading(false);
    }
  }

  return (
    <details
      onToggle={(event) => {
        if (event.currentTarget.open && !data && !loading && !error)
          void load();
      }}
    >
      <summary>{t('hiddenActivity')}</summary>
      {loading && <p role="status">{t('adminLoading')}</p>}
      {error && (
        <p role="alert">
          {error}{' '}
          <button type="button" onClick={() => void load()}>
            {t('adminReload')}
          </button>
        </p>
      )}
      {data && (
        <>
          <h3>{t('history')}</h3>
          {data.items.length ? (
            <ul>
              {data.items.map((item) => (
                <li key={item.id}>
                  {item.mode} · {item.result?.effectiveWpm ?? '—'} WPM ·{' '}
                  {item.result?.firstTryAccuracy ?? '—'}%
                </li>
              ))}
            </ul>
          ) : (
            <p>{t('adminEmpty')}</p>
          )}
          {next && (
            <Button
              type="button"
              variant="outline"
              disabled={loading}
              onClick={() => void load(next)}
            >
              {t('adminNextPage')}
            </Button>
          )}
          {data.assessment && (
            <>
              <h3>{t('assessmentTitle')}</h3>
              <p>
                {data.assessment.latest.effectiveWpm} WPM ·{' '}
                {data.assessment.latest.firstTryAccuracy}%
              </p>
              {data.assessment.best && (
                <p>
                  {t('assessmentBest')} {data.assessment.best.effectiveWpm} WPM
                  · {data.assessment.best.firstTryAccuracy}%
                </p>
              )}
            </>
          )}
          <h3>{t('adminAudit')}</h3>
          <ul>
            {data.audit.map((entry) => (
              <li key={entry.id}>
                {entry.action}
                {entry.afterJson?.reason && ` · ${entry.afterJson.reason}`}
              </li>
            ))}
          </ul>
        </>
      )}
    </details>
  );
}
