import { useEffect, useState, type FormEvent } from 'react';
import { apiMessage, apiRequest } from '../auth/auth-api';
import { PageHeading } from '../components/ui/PageHeading';
import { Button } from '../components/ui/Button';
import { useT } from '../Locale';

type Knowledge = {
  id: string;
  title: string;
  locale: 'vi' | 'en';
  topic: string;
  active: boolean;
  excerpts: string[];
};
const topics = ['home', 'top', 'bottom', 'numbers', 'accuracy'] as const;
const path = '/admin/assessment-ai/knowledge';
const blank = {
  id: '',
  title: '',
  locale: 'vi' as const,
  topic: 'home',
  active: true,
  text: '',
};

export function CoachKnowledgePage() {
  const t = useT();
  const [items, setItems] = useState<Knowledge[]>([]);
  const [draft, setDraft] = useState<
    Omit<Knowledge, 'excerpts'> & { text: string }
  >(blank);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void apiRequest<{ items: Knowledge[] }>(path)
      .then(({ data }) => {
        if (active) setItems(data.items);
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
  }, [version]);

  async function run(task: () => Promise<void>, message: string) {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      await task();
      setNotice(message);
      setVersion((count) => count + 1);
    } catch (cause) {
      setError(apiMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    const { id, ...body } = draft;
    void run(async () => {
      await apiRequest(id ? `${path}/${id}` : path, {
        method: id ? 'PATCH' : 'POST',
        body,
      });
      setDraft(blank);
    }, t('settingsSaved'));
  }

  return (
    <section className="page admin-page">
      <PageHeading title={t('coachKnowledge')} />
      {error && (
        <p role="alert" className="notice notice-error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      <form className="card kc-modern-form" onSubmit={save}>
        <label>
          {t('coachKnowledgeTitle')}
          <input
            required
            maxLength={160}
            value={draft.title}
            onChange={(event) =>
              setDraft({ ...draft, title: event.target.value })
            }
          />
        </label>
        <label>
          {t('language')}
          <select
            value={draft.locale}
            onChange={(event) =>
              setDraft({ ...draft, locale: event.target.value as 'vi' | 'en' })
            }
          >
            <option value="vi">Tiếng Việt</option>
            <option value="en">English</option>
          </select>
        </label>
        <label>
          {t('coachKnowledgeTopic')}
          <select
            value={draft.topic}
            onChange={(event) =>
              setDraft({ ...draft, topic: event.target.value })
            }
          >
            {topics.map((topic) => (
              <option key={topic} value={topic}>
                {t(`coachTopic_${topic}`)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('coachKnowledgeText')}
          <textarea
            required
            maxLength={12_100}
            rows={7}
            value={draft.text}
            onChange={(event) =>
              setDraft({ ...draft, text: event.target.value })
            }
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={draft.active}
            onChange={(event) =>
              setDraft({ ...draft, active: event.target.checked })
            }
          />{' '}
          {t('coachKnowledgeActive')}
        </label>
        <Button type="submit" disabled={busy}>
          {t('coachKnowledgeSave')}
        </Button>
        {draft.id && (
          <Button
            type="button"
            variant="outline"
            onClick={() => setDraft(blank)}
          >
            {t('cancel')}
          </Button>
        )}
      </form>
      {loading ? (
        <p role="status">{t('loading')}</p>
      ) : (
        <ul className="template-list">
          {items.map(({ excerpts, ...item }) => (
            <li className="card template-row" key={item.id}>
              <div>
                <strong>{item.title}</strong>
                <p>
                  {item.locale.toUpperCase()} ·{' '}
                  {item.active
                    ? t('coachKnowledgeActive')
                    : t('coachKnowledgeInactive')}
                </p>
              </div>
              <div>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    setDraft({ ...item, text: excerpts.join('\n\n') })
                  }
                >
                  {t('coachKnowledgeEdit')}
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await apiRequest(`${path}/${item.id}/reindex`, {
                        method: 'POST',
                      });
                    }, t('coachKnowledgeIndexed'))
                  }
                >
                  {t('coachKnowledgeIndex')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
