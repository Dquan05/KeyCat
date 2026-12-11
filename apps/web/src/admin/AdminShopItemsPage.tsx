import {
  useEffect,
  useId,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { TbCat, TbFish, TbPaw, TbPlus, TbUpload } from 'react-icons/tb';
import { apiMessage, apiRequest } from '../auth/auth-api';
import { useT } from '../Locale';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { KeyCatPagination } from '../components/ui/KeyCatPagination';
import { PageHeading } from '../components/ui/PageHeading';
import { useToast } from '../components/ui/Toast';
import type { ShopCategory } from '../cat-house/shop-context';
import { AdminSlideOverDrawer, AdminStatusBadge } from './admin-ui';

type AdminShopItem = {
  id: string;
  key: string;
  category: ShopCategory;
  name: string;
  description: string;
  price: number;
  active: boolean;
  sortOrder: number;
  config: Record<string, unknown>;
  updatedAt: string;
};

type FormDraft = {
  id?: string;
  key: string;
  category: ShopCategory;
  name: string;
  description: string;
  price: number;
  sortOrder: number;
  active: boolean;
  config: Record<string, string>;
};

const PAGE_SIZE = 8;

const DEFAULT_THEME_CONFIG: Record<string, string> = {
  mode: 'light',
  background: '#f8fafc',
  surface: '#ffffff',
  surfaceMuted: '#f1f5f9',
  text: '#334155',
  accent: '#F18F4C',
  accentWarm: '#D97335',
};

const EMPTY_DRAFT = (category: ShopCategory = 'AVATAR'): FormDraft => ({
  key: '',
  category,
  name: '',
  description: '',
  price: 20,
  sortOrder: 50,
  active: true,
  config: category === 'THEME' ? { ...DEFAULT_THEME_CONFIG } : {},
});

function toStringConfig(raw: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  Object.entries(raw).forEach(([k, v]) => {
    if (typeof v === 'string') out[k] = v;
  });
  return out;
}

function ImageField({
  label,
  value,
  onChange,
  onUpload,
  uploading,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  onUpload: (file: File) => Promise<void>;
  uploading: boolean;
}) {
  const t = useT();
  const inputId = useId();
  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) void onUpload(file);
    event.target.value = '';
  }

  return (
    <div className="kc-admin-img-field">
      <label htmlFor={inputId} style={{ marginBottom: 0 }}>
        {label}
      </label>
      <div className="kc-admin-img-row">
        <input
          id={inputId}
          type="text"
          value={value}
          placeholder="/brand/... or https://..."
          onChange={(event) => onChange(event.target.value)}
        />
        <label className="kc-upload-btn">
          <TbUpload size={16} aria-hidden="true" />
          <span>{uploading ? '...' : t('adminShopUpload')}</span>
          <input
            type="file"
            accept="image/png,image/webp,image/jpeg,image/gif"
            hidden
            disabled={uploading}
            onChange={handleFile}
          />
        </label>
      </div>
      {value && <img src={value} alt="" className="kc-admin-img-thumb" />}
    </div>
  );
}

function ShopVisualBox({
  category,
  name,
  cfg,
}: {
  category: ShopCategory;
  name: string;
  cfg: Record<string, string>;
}) {
  if (category === 'THEME') {
    const bg = cfg.background || '#0b1220';
    const surface = cfg.surface || '#172638';
    const surfaceMuted = cfg.surfaceMuted || '#1f3147';
    const text = cfg.text || '#f8fafc';
    const accent = cfg.accent || '#2563eb';
    const accentWarm = cfg.accentWarm || '#dc6b51';
    return (
      <div
        className="kc-shop-card__visual"
        style={{
          background: bg,
          color: text,
          justifyContent: 'space-between',
          alignItems: 'stretch',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '0.7rem',
            fontWeight: 700,
          }}
        >
          <span>Theme {cfg.mode || 'light'}</span>
          <span className="font-mono-typing">Aa 01</span>
        </div>
        <div
          style={{
            background: surface,
            padding: '0.45rem 0.6rem',
            borderRadius: '0.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.4rem',
          }}
        >
          <span
            className="font-mono-typing"
            style={{
              background: surfaceMuted,
              padding: '0.15rem 0.45rem',
              borderRadius: '0.35rem',
              fontSize: '0.68rem',
            }}
          >
            KeyCat
          </span>
          <span style={{ display: 'flex', gap: '0.3rem' }}>
            <span
              style={{
                width: '0.85rem',
                height: '0.85rem',
                borderRadius: '999px',
                background: accent,
                border: '1px solid rgba(255,255,255,0.35)',
              }}
            />
            <span
              style={{
                width: '0.85rem',
                height: '0.85rem',
                borderRadius: '999px',
                background: accentWarm,
                border: '1px solid rgba(255,255,255,0.35)',
              }}
            />
          </span>
        </div>
      </div>
    );
  }

  const previewUrl =
    category === 'AVATAR'
      ? cfg.imageUrl
      : category === 'TAPPO'
        ? cfg.idleUrl
        : cfg.leftPawUrl || cfg.rightPawUrl;

  if (previewUrl) {
    return (
      <div className="kc-shop-card__visual">
        <img
          src={previewUrl}
          alt={name}
          style={{ maxHeight: '5.5rem', maxWidth: '100%', objectFit: 'contain' }}
        />
      </div>
    );
  }

  return (
    <div className="kc-shop-card__visual">
      {category === 'PAWS' ? (
        <TbPaw size={34} color="#dc6b51" aria-hidden="true" />
      ) : (
        <TbCat size={34} color="#dc6b51" aria-hidden="true" />
      )}
      {cfg.preset && (
        <span
          className="kc-admin-id-pill font-mono-typing"
          style={{ marginTop: '0.35rem' }}
        >
          {cfg.preset}
        </span>
      )}
    </div>
  );
}

export function AdminShopItemsPage() {
  const t = useT();
  const toast = useToast();
  const [items, setItems] = useState<AdminShopItem[]>([]);
  const [filter, setFilter] = useState<ShopCategory | 'ALL'>('ALL');
  const [page, setPage] = useState(1);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [draft, setDraft] = useState<FormDraft>(() => EMPTY_DRAFT('AVATAR'));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState('');

  async function load() {
    setLoading(true);
    try {
      const query = filter === 'ALL' ? '' : `?category=${filter}`;
      const { data } = await apiRequest<{ items: AdminShopItem[] }>(
        `/admin/shop-items${query}`,
      );
      setItems(data.items);
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setPage(1);
    void load();
  }, [filter]);

  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedItems = useMemo(
    () => items.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [items, safePage],
  );

  function openCreate() {
    setDraft(EMPTY_DRAFT(filter === 'ALL' ? 'AVATAR' : filter));
    setDrawerOpen(true);
  }

  function selectItem(item: AdminShopItem) {
    setDraft({
      id: item.id,
      key: item.key,
      category: item.category,
      name: item.name,
      description: item.description,
      price: item.price,
      sortOrder: item.sortOrder,
      active: item.active,
      config: toStringConfig(item.config),
    });
    setDrawerOpen(true);
  }

  function setCfg(field: string, value: string) {
    setDraft((prev) => ({
      ...prev,
      config: { ...prev.config, [field]: value },
    }));
  }

  async function uploadImage(field: string, file: File) {
    setUploadingField(field);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Could not read file'));
        reader.readAsDataURL(file);
      });
      const { data } = await apiRequest<{ url: string }>(
        '/admin/shop-items/upload',
        { method: 'POST', body: { dataUrl } },
      );
      setCfg(field, data.url);
      toast.show({
        type: 'info',
        title: t('adminShopUpload'),
        desc: file.name,
      });
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setUploadingField('');
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const payload = {
        key: draft.key,
        category: draft.category,
        name: draft.name,
        description: draft.description,
        price: Number(draft.price),
        sortOrder: Number(draft.sortOrder),
        active: draft.active,
        config: draft.config,
      };
      if (draft.id) {
        await apiRequest(`/admin/shop-items/${encodeURIComponent(draft.id)}`, {
          method: 'PATCH',
          body: payload,
        });
      } else {
        await apiRequest('/admin/shop-items', {
          method: 'POST',
          body: payload,
        });
      }
      toast.show({
        type: 'success',
        title: draft.name || t('adminShopItems'),
        desc: t('adminShopSaved'),
      });
      setDrawerOpen(false);
      await load();
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  const categoryLabels: Record<ShopCategory, string> = {
    AVATAR: t('shopCategoryAvatar'),
    TAPPO: t('shopCategoryTappo'),
    PAWS: t('shopCategoryPaws'),
    THEME: t('shopCategoryTheme'),
  };

  return (
    <section className="page admin-page">
      <PageHeading title={t('adminShopItems')} />

      {/* Category Filter Toolbar + Create */}
      <div className="kc-admin-toolbar" style={{ marginBottom: '1rem' }}>
        <div className="kc-segmented-control" role="tablist">
          {(['ALL', 'AVATAR', 'TAPPO', 'PAWS', 'THEME'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={filter === cat}
              className={`kc-segmented-btn${filter === cat ? ' is-active' : ''}`}
              onClick={() => setFilter(cat)}
            >
              {cat === 'ALL' ? t('all') : categoryLabels[cat]}
            </button>
          ))}
        </div>

        <Button type="button" variant="accent" size="sm" onClick={openCreate}>
          <TbPlus size={16} aria-hidden="true" />
          {t('adminShopCreate')}
        </Button>
      </div>

      {/* Visual Gallery Grid */}
      {loading ? (
        <p role="status">{t('loading')}</p>
      ) : pagedItems.length ? (
        <>
          <div className="kc-shop-gallery-grid">
            {pagedItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className="kc-shop-card"
                onClick={() => selectItem(item)}
              >
                <div style={{ display: 'grid', gap: '0.65rem' }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.4rem',
                    }}
                  >
                    <span className="kc-admin-id-pill">
                      {categoryLabels[item.category]}
                    </span>
                    <AdminStatusBadge status={item.active ? 'ON' : 'OFF'} />
                  </div>

                  <ShopVisualBox
                    category={item.category}
                    name={item.name}
                    cfg={toStringConfig(item.config ?? {})}
                  />

                  <div>
                    <div style={{ fontWeight: 800, fontSize: '0.92rem' }}>
                      {item.name}
                    </div>
                    <div className="kc-admin-list-sub font-mono-typing">
                      {item.key}
                    </div>
                    {item.description && (
                      <p
                        className="kc-admin-list-sub"
                        style={{ margin: '0.35rem 0 0' }}
                      >
                        {item.description}
                      </p>
                    )}
                  </div>
                </div>

                <div
                  style={{
                    paddingTop: '0.65rem',
                    borderTop: '1px solid var(--border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: '0.8rem',
                  }}
                >
                  <strong
                    style={{
                      color: '#dc6b51',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.3rem',
                    }}
                  >
                    <TbFish size={15} aria-hidden="true" />
                    {item.price} {t('fish')}
                  </strong>
                  <span className="kc-admin-list-sub font-mono-typing">
                    #{item.sortOrder}
                  </span>
                </div>
              </button>
            ))}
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

      {/* Wide Slide-over Drawer: Left Form + Right Live Preview Card */}
      <AdminSlideOverDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        wide
        title={draft.id ? draft.name : t('adminShopCreate')}
        subtitle={draft.key || undefined}
        badge={<AdminStatusBadge status={draft.active ? 'ON' : 'OFF'} />}
        closeLabel={t('cancel')}
      >
        <div className="kc-shop-drawer-split">
          {/* Left: Form Inputs */}
          <form onSubmit={(event) => void handleSubmit(event)}>
            <div className="admin-form-grid">
              <label>
                {t('adminShopCategory')}
                <select
                  value={draft.category}
                  disabled={Boolean(draft.id)}
                  onChange={(event) => {
                    const nextCategory = event.target.value as ShopCategory;
                    setDraft((prev) => ({
                      ...prev,
                      category: nextCategory,
                      config:
                        nextCategory === 'THEME'
                          ? { ...DEFAULT_THEME_CONFIG }
                          : {},
                    }));
                  }}
                >
                  <option value="AVATAR">{t('shopCategoryAvatar')}</option>
                  <option value="TAPPO">{t('shopCategoryTappo')}</option>
                  <option value="PAWS">{t('shopCategoryPaws')}</option>
                  <option value="THEME">{t('shopCategoryTheme')}</option>
                </select>
              </label>

              <label>
                {t('adminShopKey')}
                <input
                  type="text"
                  required
                  disabled={Boolean(draft.id)}
                  value={draft.key}
                  className="font-mono-typing"
                  placeholder="tappo-calico"
                  onChange={(event) =>
                    setDraft((p) => ({ ...p, key: event.target.value }))
                  }
                />
              </label>

              <label>
                {t('adminShopDisplayName')}
                <input
                  type="text"
                  required
                  value={draft.name}
                  onChange={(event) =>
                    setDraft((p) => ({ ...p, name: event.target.value }))
                  }
                />
              </label>

              <label>
                {t('adminShopPrice')} ({t('fish')})
                <input
                  type="number"
                  min={0}
                  max={100000}
                  value={draft.price}
                  onChange={(event) =>
                    setDraft((p) => ({
                      ...p,
                      price: Number(event.target.value),
                    }))
                  }
                />
              </label>

              <label>
                {t('adminShopSortOrder')}
                <input
                  type="number"
                  min={0}
                  max={10000}
                  value={draft.sortOrder}
                  onChange={(event) =>
                    setDraft((p) => ({
                      ...p,
                      sortOrder: Number(event.target.value),
                    }))
                  }
                />
              </label>
            </div>

            <label>
              {t('adminShopShortDesc')}
              <input
                type="text"
                value={draft.description}
                onChange={(event) =>
                  setDraft((p) => ({ ...p, description: event.target.value }))
                }
              />
            </label>

            <label className="kc-admin-checkbox-row">
              <input
                type="checkbox"
                checked={draft.active}
                onChange={(event) =>
                  setDraft((p) => ({ ...p, active: event.target.checked }))
                }
              />
              <span>{t('adminShopShowInStore')}</span>
            </label>

            <div className="kc-drawer-section">
              {draft.category === 'AVATAR' && (
                <ImageField
                  label={t('adminShopAvatarImg')}
                  value={draft.config.imageUrl ?? ''}
                  onChange={(v) => setCfg('imageUrl', v)}
                  onUpload={(f) => uploadImage('imageUrl', f)}
                  uploading={uploadingField === 'imageUrl'}
                />
              )}

              {draft.category === 'PAWS' && (
                <>
                  <label>
                    {t('adminShopSvgPawPreset')}
                    <select
                      value={draft.config.preset ?? ''}
                      onChange={(event) => setCfg('preset', event.target.value)}
                    >
                      <option value="">{t('adminShopUseCutoutBelow')}</option>
                      <option value="mochi">{t('practiceBreedMochi')}</option>
                      <option value="tabby">{t('practiceBreedTabby')}</option>
                      <option value="tuxedo">{t('practiceBreedTuxedo')}</option>
                    </select>
                  </label>
                  <ImageField
                    label={t('adminShopLeftPawImg')}
                    value={draft.config.leftPawUrl ?? ''}
                    onChange={(v) => setCfg('leftPawUrl', v)}
                    onUpload={(f) => uploadImage('leftPawUrl', f)}
                    uploading={uploadingField === 'leftPawUrl'}
                  />
                  <ImageField
                    label={t('adminShopRightPawImg')}
                    value={draft.config.rightPawUrl ?? ''}
                    onChange={(v) => setCfg('rightPawUrl', v)}
                    onUpload={(f) => uploadImage('rightPawUrl', f)}
                    uploading={uploadingField === 'rightPawUrl'}
                  />
                </>
              )}

              {draft.category === 'TAPPO' && (
                <>
                  <label>
                    {t('adminShopSvgCatPreset')}
                    <select
                      value={draft.config.preset ?? ''}
                      onChange={(event) => setCfg('preset', event.target.value)}
                    >
                      <option value="">{t('adminShopUseSpritesBelow')}</option>
                      <option value="mochi">{t('practiceBreedMochi')}</option>
                      <option value="tabby">{t('practiceBreedTabby')}</option>
                      <option value="tuxedo">{t('practiceBreedTuxedo')}</option>
                    </select>
                  </label>
                  <ImageField
                    label={t('adminShopIdleImg')}
                    value={draft.config.idleUrl ?? ''}
                    onChange={(v) => setCfg('idleUrl', v)}
                    onUpload={(f) => uploadImage('idleUrl', f)}
                    uploading={uploadingField === 'idleUrl'}
                  />
                  <ImageField
                    label={t('adminShopLeftTapImg')}
                    value={draft.config.leftTapUrl ?? ''}
                    onChange={(v) => setCfg('leftTapUrl', v)}
                    onUpload={(f) => uploadImage('leftTapUrl', f)}
                    uploading={uploadingField === 'leftTapUrl'}
                  />
                  <ImageField
                    label={t('adminShopRightTapImg')}
                    value={draft.config.rightTapUrl ?? ''}
                    onChange={(v) => setCfg('rightTapUrl', v)}
                    onUpload={(f) => uploadImage('rightTapUrl', f)}
                    uploading={uploadingField === 'rightTapUrl'}
                  />
                  <ImageField
                    label={t('adminShopExcitedImg')}
                    value={draft.config.excitedUrl ?? ''}
                    onChange={(v) => setCfg('excitedUrl', v)}
                    onUpload={(f) => uploadImage('excitedUrl', f)}
                    uploading={uploadingField === 'excitedUrl'}
                  />
                  <ImageField
                    label={t('adminShopErrorImg')}
                    value={draft.config.errorUrl ?? ''}
                    onChange={(v) => setCfg('errorUrl', v)}
                    onUpload={(f) => uploadImage('errorUrl', f)}
                    uploading={uploadingField === 'errorUrl'}
                  />
                </>
              )}

              {draft.category === 'THEME' && (
                <div className="admin-form-grid">
                  <label>
                    {t('adminShopThemeMode')}
                    <select
                      value={draft.config.mode ?? 'light'}
                      onChange={(event) => setCfg('mode', event.target.value)}
                    >
                      <option value="light">Light</option>
                      <option value="dark">Dark</option>
                    </select>
                  </label>
                  {(
                    [
                      ['background', 'adminShopColorBg'],
                      ['surface', 'adminShopColorSurface'],
                      ['surfaceMuted', 'adminShopColorSurfaceMuted'],
                      ['text', 'adminShopColorText'],
                      ['accent', 'adminShopColorAccent'],
                      ['accentWarm', 'adminShopColorAccentWarm'],
                    ] as const
                  ).map(([field, labelKey]) => (
                    <label key={field}>
                      {t(labelKey)}
                      <div className="kc-color-row">
                        <input
                          type="color"
                          aria-hidden="true"
                          tabIndex={-1}
                          value={draft.config[field] || '#F18F4C'}
                          onChange={(event) =>
                            setCfg(field, event.target.value)
                          }
                        />
                        <input
                          type="text"
                          value={draft.config[field] || ''}
                          onChange={(event) =>
                            setCfg(field, event.target.value)
                          }
                        />
                      </div>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="kc-admin-modal-footer">
              <Button type="submit" variant="accent" disabled={saving}>
                {saving ? t('loading') : t('adminShopSave')}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDrawerOpen(false)}
              >
                {t('cancel')}
              </Button>
            </div>
          </form>

          {/* Right: Non-interactive Live Preview Card */}
          <aside className="kc-shop-live-preview" aria-hidden="true">
            <span className="kc-shop-live-preview__tag">
              {t('adminSitePreview')}
            </span>

            <div
              className="kc-shop-card"
              style={{ cursor: 'default', transform: 'none' }}
            >
              <div style={{ display: 'grid', gap: '0.65rem' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.4rem',
                  }}
                >
                  <span className="kc-admin-id-pill">
                    {categoryLabels[draft.category]}
                  </span>
                  <AdminStatusBadge status={draft.active ? 'ON' : 'OFF'} />
                </div>

                <ShopVisualBox
                  category={draft.category}
                  name={draft.name || 'Preview'}
                  cfg={draft.config}
                />

                <div>
                  <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>
                    {draft.name || t('adminShopDisplayName')}
                  </div>
                  <div className="kc-admin-list-sub font-mono-typing">
                    {draft.key || 'item-key'}
                  </div>
                  <p
                    className="kc-admin-list-sub"
                    style={{ margin: '0.35rem 0 0' }}
                  >
                    {draft.description || t('adminShopShortDesc')}
                  </p>
                </div>
              </div>

              <div
                style={{
                  paddingTop: '0.65rem',
                  borderTop: '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: '0.82rem',
                }}
              >
                <strong
                  style={{
                    color: '#dc6b51',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                  }}
                >
                  <TbFish size={15} />
                  {draft.price} {t('fish')}
                </strong>
                <span className="kc-admin-list-sub font-mono-typing">
                  #{draft.sortOrder}
                </span>
              </div>
            </div>

            {draft.category === 'THEME' && (
              <div
                style={{
                  borderRadius: '0.75rem',
                  padding: '0.85rem',
                  background: draft.config.background || '#0b1220',
                  color: draft.config.text || '#f8fafc',
                  border: '1px solid var(--border)',
                  display: 'grid',
                  gap: '0.5rem',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '0.72rem',
                    opacity: 0.85,
                  }}
                >
                  <span>Theme ({draft.config.mode || 'light'})</span>
                  <span className="font-mono-typing">68 WPM · 98%</span>
                </div>
                <div
                  style={{
                    background: draft.config.surface || '#172638',
                    padding: '0.55rem 0.65rem',
                    borderRadius: '0.5rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.4rem',
                  }}
                >
                  <span
                    className="font-mono-typing"
                    style={{
                      background: draft.config.surfaceMuted || '#1f3147',
                      padding: '0.2rem 0.5rem',
                      borderRadius: '0.35rem',
                      fontSize: '0.72rem',
                    }}
                  >
                    print("KeyCat")
                  </span>
                  <span style={{ display: 'flex', gap: '0.35rem' }}>
                    <span
                      style={{
                        padding: '0.18rem 0.5rem',
                        borderRadius: '0.35rem',
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        color: '#fff',
                        background: draft.config.accent || '#2563eb',
                      }}
                    >
                      Accent
                    </span>
                    <span
                      style={{
                        padding: '0.18rem 0.5rem',
                        borderRadius: '0.35rem',
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        color: '#fff',
                        background: draft.config.accentWarm || '#dc6b51',
                      }}
                    >
                      Warm
                    </span>
                  </span>
                </div>
              </div>
            )}
          </aside>
        </div>
      </AdminSlideOverDrawer>
    </section>
  );
}
