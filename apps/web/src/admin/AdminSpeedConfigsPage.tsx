import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { TbArchive, TbCat, TbPaw, TbPlus, TbRocket } from 'react-icons/tb';
import { apiMessage, apiRequest } from '../auth/auth-api';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { KeyCatPagination } from '../components/ui/KeyCatPagination';
import { PageHeading } from '../components/ui/PageHeading';
import { useToast } from '../components/ui/Toast';
import { useT } from '../Locale';
import { AdminFormModal, AdminStatusBadge } from './admin-ui';

type SpeedVersion = {
  id: string;
  versionNo: number;
  publishedAt: string | null;
  configJson: Record<string, unknown>;
};

type SpeedConfigItem = {
  id: string;
  slug: string;
  mode: 'TIME' | 'WORDS';
  timeLimitSec: number | null;
  wordTarget: number | null;
  punctuationEnabled: boolean;
  numbersEnabled: boolean;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  practiceTarget?: {
    currentContentVersionId: string | null;
    contentVersions: SpeedVersion[];
  } | null;
};

const TIME_PRESETS = [60, 120] as const;
const WORD_PRESETS = [25, 50, 100] as const;
const PAGE_SIZE = 9;

function buildSlug(
  mode: 'TIME' | 'WORDS',
  preset: number,
  punctuation: boolean,
  numbers: boolean,
): string {
  const parts = [mode === 'TIME' ? `time-${preset}s` : `words-${preset}`];
  if (punctuation) parts.push('punct');
  if (numbers) parts.push('num');
  return parts.join('-');
}

export function AdminSpeedConfigsPage() {
  const t = useT();
  const toast = useToast();
  const [items, setItems] = useState<SpeedConfigItem[]>([]);
  const [modeFilter, setModeFilter] = useState<'ALL' | 'TIME' | 'WORDS'>('ALL');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | 'NEW'>('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Form state
  const [slug, setSlug] = useState('');
  const [mode, setMode] = useState<'TIME' | 'WORDS'>('TIME');
  const [preset, setPreset] = useState<number>(60);
  const [punctuation, setPunctuation] = useState(false);
  const [numbers, setNumbers] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: SpeedConfigItem[] }>(
        '/admin/speed-configs',
      );
      setItems(res.data.items);
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(
    () =>
      items.filter((item) => modeFilter === 'ALL' || item.mode === modeFilter),
    [items, modeFilter],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedItems = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage],
  );

  const selected = useMemo(
    () =>
      selectedId && selectedId !== 'NEW'
        ? (items.find((i) => i.id === selectedId) ?? null)
        : null,
    [items, selectedId],
  );

  function startNew() {
    setSelectedId('NEW');
    setMode('TIME');
    setPreset(60);
    setPunctuation(false);
    setNumbers(false);
    setSlug(buildSlug('TIME', 60, false, false));
  }

  function selectItem(item: SpeedConfigItem) {
    setSelectedId(item.id);
    setSlug(item.slug);
    setMode(item.mode);
    setPreset(
      item.mode === 'TIME' ? (item.timeLimitSec ?? 60) : (item.wordTarget ?? 25),
    );
    setPunctuation(item.punctuationEnabled);
    setNumbers(item.numbersEnabled);
  }

  function handleModeChange(nextMode: 'TIME' | 'WORDS') {
    const nextPreset = nextMode === 'TIME' ? 60 : 25;
    setMode(nextMode);
    setPreset(nextPreset);
    if (selectedId === 'NEW') {
      setSlug(buildSlug(nextMode, nextPreset, punctuation, numbers));
    }
  }

  async function save(publishNow: boolean, event?: FormEvent) {
    event?.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const configPayload = {
        mode,
        timeLimitSec: mode === 'TIME' ? preset : null,
        wordTarget: mode === 'WORDS' ? preset : null,
        punctuationEnabled: punctuation,
        numbersEnabled: numbers,
      };

      if (selectedId === 'NEW') {
        const finalSlug =
          slug.trim() || buildSlug(mode, preset, punctuation, numbers);
        const created = await apiRequest<{ id: string }>(
          '/admin/speed-configs',
          { method: 'POST', body: { slug: finalSlug, ...configPayload } },
        );
        const id = created.data.id;
        const patched = await apiRequest<{ draftVersionId: string | null }>(
          `/admin/speed-configs/${id}`,
          { method: 'PATCH', body: configPayload },
        );
        if (publishNow && patched.data.draftVersionId) {
          await apiRequest(`/admin/speed-configs/${id}/publish`, {
            method: 'POST',
            body: { contentVersionId: patched.data.draftVersionId },
          });
        }
        toast.success(t('adminSaved'));
        await load();
        setSelectedId('');
      } else if (selected) {
        const patched = await apiRequest<{ draftVersionId: string | null }>(
          `/admin/speed-configs/${selected.id}`,
          { method: 'PATCH', body: configPayload },
        );
        if (publishNow && patched.data.draftVersionId) {
          await apiRequest(`/admin/speed-configs/${selected.id}/publish`, {
            method: 'POST',
            body: { contentVersionId: patched.data.draftVersionId },
          });
        }
        toast.success(t('adminSaved'));
        await load();
        setSelectedId('');
      }
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function archiveSelected() {
    if (busy || !selected) return;
    setBusy(true);
    try {
      await apiRequest(`/admin/speed-configs/${selected.id}`, {
        method: 'PATCH',
        body: { status: 'ARCHIVED' },
      });
      toast.success(t('adminSaved'));
      await load();
      setSelectedId('');
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  const presets = mode === 'TIME' ? TIME_PRESETS : WORD_PRESETS;
  const modalOpen = selectedId === 'NEW' || !!selected;

  return (
    <section className="page admin-page">
      <PageHeading title={t('adminSpeedTest')} />

      {/* Segmented Filter & Create Bar */}
      <div className="kc-admin-toolbar" style={{ marginBottom: '1rem' }}>
        <div className="kc-segmented-control" role="tablist">
          {(['ALL', 'TIME', 'WORDS'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={modeFilter === tab}
              className={`kc-segmented-btn${modeFilter === tab ? ' is-active' : ''}`}
              onClick={() => {
                setModeFilter(tab);
                setPage(1);
              }}
            >
              {tab === 'ALL' ? t('all') : tab === 'TIME' ? t('time') : t('words')}
            </button>
          ))}
        </div>

        <Button type="button" variant="accent" size="sm" onClick={startNew}>
          <TbPlus size={16} aria-hidden="true" />
          {t('adminSpeedCreateNew')}
        </Button>
      </div>

      {/* Visual Card Grid */}
      {loading ? (
        <p role="status">{t('adminLoading')}</p>
      ) : pagedItems.length ? (
        <>
          <div className="kc-speed-card-grid">
            {pagedItems.map((item) => {
              const value =
                item.mode === 'TIME'
                  ? (item.timeLimitSec ?? 60)
                  : (item.wordTarget ?? 25);
              return (
                <button
                  key={item.id}
                  type="button"
                  className="kc-speed-card"
                  onClick={() => selectItem(item)}
                >
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'space-between',
                        gap: '0.75rem',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.75rem',
                          minWidth: 0,
                        }}
                      >
                        <div
                          className={`kc-speed-badge-box ${
                            item.mode === 'TIME'
                              ? 'kc-speed-badge-box--time'
                              : 'kc-speed-badge-box--words'
                          }`}
                          aria-hidden="true"
                        >
                          {item.mode === 'TIME' ? (
                            <TbCat size={24} />
                          ) : (
                            <TbPaw size={24} />
                          )}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 800, fontSize: '0.96rem' }}>
                            {value}{' '}
                            {item.mode === 'TIME'
                              ? t('secondsUnit')
                              : t('wordsUnit')}
                          </div>
                          <div className="kc-admin-list-sub font-mono-typing">
                            {item.slug}
                          </div>
                        </div>
                      </div>
                      <AdminStatusBadge status={item.status} />
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '0.4rem',
                        marginTop: '0.85rem',
                      }}
                    >
                      <span className="kc-admin-id-pill">
                        {item.mode === 'TIME' ? t('time') : t('words')}
                      </span>
                      <span className="kc-admin-id-pill">
                        {item.punctuationEnabled
                          ? `✓ ${t('punctuation')}`
                          : `— ${t('punctuation')}`}
                      </span>
                      <span className="kc-admin-id-pill">
                        {item.numbersEnabled
                          ? `✓ ${t('numbers')}`
                          : `— ${t('numbers')}`}
                      </span>
                    </div>
                  </div>

                  <div
                    style={{
                      paddingTop: '0.7rem',
                      borderTop: '1px solid var(--border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'flex-end',
                      fontSize: '0.78rem',
                    }}
                  >
                    <span className="kc-admin-table__action">
                      {t('adminEdit')} →
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <KeyCatPagination
            page={safePage}
            totalPages={totalPages}
            onPageChange={setPage}
          />
        </>
      ) : (
        <Card className="kc-admin-table__empty">
          <p>{t('adminEmpty')}</p>
        </Card>
      )}

      {/* Centered Form Modal: Create / Edit Speed Config */}
      <AdminFormModal
        open={modalOpen}
        onOpenChange={(open) => {
          if (!open) setSelectedId('');
        }}
        title={
          selectedId === 'NEW'
            ? t('adminSpeedCreateNew')
            : (selected?.slug ?? t('adminSpeedTest'))
        }
        badge={
          selected ? <AdminStatusBadge status={selected.status} /> : undefined
        }
        closeLabel={t('cancel')}
      >
        <form onSubmit={(e) => void save(true, e)}>
          {selectedId === 'NEW' && (
            <label>
              {t('adminSlug')}
              <input
                value={slug}
                required
                className="font-mono-typing"
                onChange={(e) => setSlug(e.target.value)}
                placeholder="time-60s"
              />
            </label>
          )}

          <div className="kc-drawer-section">
            <div>
              <span
                className="kc-admin-field-label"
                style={{ display: 'block', marginBottom: '0.45rem' }}
              >
                {t('adminMode')}
              </span>
              <div className="kc-pill-group">
                {(['TIME', 'WORDS'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`kc-pill-btn${mode === m ? ' is-active' : ''}`}
                    onClick={() => handleModeChange(m)}
                  >
                    {m === 'TIME' ? t('time') : t('words')}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span
                className="kc-admin-field-label"
                style={{ display: 'block', marginBottom: '0.45rem' }}
              >
                {t('adminSpeedPresetLabel')}
              </span>
              <div className="kc-pill-group">
                {presets.map((val) => (
                  <button
                    key={val}
                    type="button"
                    className={`kc-pill-btn font-mono-typing${preset === val ? ' is-active' : ''}`}
                    onClick={() => {
                      setPreset(val);
                      if (selectedId === 'NEW') {
                        setSlug(buildSlug(mode, val, punctuation, numbers));
                      }
                    }}
                  >
                    {val}{' '}
                    {mode === 'TIME' ? t('secondsUnit') : t('wordsUnit')}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="kc-drawer-section">
            <div className="admin-form-grid">
              <label className="kc-admin-checkbox-row">
                <input
                  type="checkbox"
                  checked={punctuation}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setPunctuation(next);
                    if (selectedId === 'NEW')
                      setSlug(buildSlug(mode, preset, next, numbers));
                  }}
                />
                <span>{t('adminPunctuation')}</span>
              </label>
              <label className="kc-admin-checkbox-row">
                <input
                  type="checkbox"
                  checked={numbers}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setNumbers(next);
                    if (selectedId === 'NEW')
                      setSlug(buildSlug(mode, preset, punctuation, next));
                  }}
                />
                <span>{t('adminNumber')}</span>
              </label>
            </div>
          </div>

          <div className="kc-admin-modal-footer">
            <Button type="submit" variant="accent" disabled={busy}>
              <TbRocket size={16} aria-hidden="true" />
              {t('adminSaveAndPublish')}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void save(false)}
            >
              {t('adminSaveDraft')}
            </Button>
            {selected && selected.status !== 'ARCHIVED' && (
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => void archiveSelected()}
              >
                <TbArchive size={16} aria-hidden="true" />
                {t('adminArchive')}
              </Button>
            )}
          </div>
        </form>
      </AdminFormModal>
    </section>
  );
}
