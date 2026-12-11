import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { TbPlus, TbUpload } from 'react-icons/tb';
import { apiMessage, apiRequest } from '../auth/auth-api';
import { useT } from '../Locale';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { PageHeading } from '../components/ui/PageHeading';
import type { ShopCategory } from '../cat-house/shop-context';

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

const EMPTY_DRAFT = (category: ShopCategory = 'AVATAR'): FormDraft => ({
  key: '',
  category,
  name: '',
  description: '',
  price: 20,
  sortOrder: 50,
  active: true,
  config:
    category === 'THEME'
      ? {
          mode: 'light',
          background: '#f8fafc',
          surface: '#ffffff',
          surfaceMuted: '#f1f5f9',
          text: '#334155',
          accent: '#2563eb',
          accentWarm: '#dc6b51',
        }
      : {},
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
  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) void onUpload(file);
    event.target.value = '';
  }

  return (
    <div className="kc-admin-img-field">
      <label>
        {label}
        <div className="kc-admin-img-row">
          <input
            type="text"
            value={value}
            placeholder="/brand/... hoặc https://..."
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
      </label>
      {value && (
        <img src={value} alt="" className="kc-admin-img-thumb" />
      )}
    </div>
  );
}

export function AdminShopItemsPage() {
  const t = useT();
  const [items, setItems] = useState<AdminShopItem[]>([]);
  const [filter, setFilter] = useState<ShopCategory | 'ALL'>('ALL');
  const [draft, setDraft] = useState<FormDraft>(() => EMPTY_DRAFT('AVATAR'));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const query = filter === 'ALL' ? '' : `?category=${filter}`;
      const { data } = await apiRequest<{ items: AdminShopItem[] }>(
        `/admin/shop-items${query}`,
      );
      setItems(data.items);
    } catch (cause) {
      setError(apiMessage(cause));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [filter]);

  function selectItem(item: AdminShopItem) {
    setNotice('');
    setError('');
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
  }

  function setCfg(field: string, value: string) {
    setDraft((prev) => ({
      ...prev,
      config: { ...prev.config, [field]: value },
    }));
  }

  async function uploadImage(field: string, file: File) {
    setUploadingField(field);
    setError('');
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
    } catch (cause) {
      setError(apiMessage(cause));
    } finally {
      setUploadingField('');
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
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
      setNotice(t('adminShopSaved'));
      await load();
    } catch (cause) {
      setError(apiMessage(cause));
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
      <PageHeading
        title={t('adminShopItems')}
        actions={
          <Button
            type="button"
            variant="accent"
            size="sm"
            onClick={() =>
              setDraft(EMPTY_DRAFT(filter === 'ALL' ? 'AVATAR' : filter))
            }
          >
            <TbPlus size={16} aria-hidden="true" />
            {t('adminShopCreate')}
          </Button>
        }
      />

      <div className="kc-roadmap-tabs">
        {(['ALL', 'AVATAR', 'TAPPO', 'PAWS', 'THEME'] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            className={filter === cat ? 'is-active' : ''}
            onClick={() => setFilter(cat)}
          >
            {cat === 'ALL' ? t('all') : categoryLabels[cat]}
          </button>
        ))}
      </div>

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
        <Card className="admin-records">
          <h2>
            {t('adminShopItems')} ({items.length})
          </h2>
          {loading ? (
            <p role="status">{t('loading')}</p>
          ) : (
            <ul className="admin-list">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-pressed={draft.id === item.id}
                    onClick={() => selectItem(item)}
                  >
                    <strong>{item.name}</strong>
                    <span>
                      {categoryLabels[item.category]} · {item.price} {t('fish')}{' '}
                      · {item.active ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="admin-editor">
          <form onSubmit={(event) => void handleSubmit(event)}>
            <h2>{draft.id ? draft.name : t('adminShopCreate')}</h2>
            <div className="admin-form-grid">
              <label>
                Loại vật phẩm
                <select
                  value={draft.category}
                  disabled={Boolean(draft.id)}
                  onChange={(event) =>
                    setDraft(EMPTY_DRAFT(event.target.value as ShopCategory))
                  }
                >
                  <option value="AVATAR">{t('shopCategoryAvatar')}</option>
                  <option value="TAPPO">{t('shopCategoryTappo')}</option>
                  <option value="PAWS">{t('shopCategoryPaws')}</option>
                  <option value="THEME">{t('shopCategoryTheme')}</option>
                </select>
              </label>

              <label>
                Mã định danh (key)
                <input
                  type="text"
                  required
                  disabled={Boolean(draft.id)}
                  value={draft.key}
                  placeholder="vd: tappo-calico"
                  onChange={(event) =>
                    setDraft((p) => ({ ...p, key: event.target.value }))
                  }
                />
              </label>

              <label>
                Tên hiển thị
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
                Giá ({t('fish')})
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
            </div>

            <label>
              Mô tả ngắn
              <input
                type="text"
                value={draft.description}
                onChange={(event) =>
                  setDraft((p) => ({ ...p, description: event.target.value }))
                }
              />
            </label>

            <label>
              <input
                type="checkbox"
                checked={draft.active}
                onChange={(event) =>
                  setDraft((p) => ({ ...p, active: event.target.checked }))
                }
              />
              Hiển thị trong Cửa hàng
            </label>

            {/* DYNAMIC FIELDS BY CATEGORY */}
            {draft.category === 'AVATAR' && (
              <ImageField
                label="Ảnh Avatar"
                value={draft.config.imageUrl ?? ''}
                onChange={(v) => setCfg('imageUrl', v)}
                onUpload={(f) => uploadImage('imageUrl', f)}
                uploading={uploadingField === 'imageUrl'}
              />
            )}

            {draft.category === 'PAWS' && (
              <>
                <label>
                  Bộ màu SVG mặc định (nếu không dùng ảnh cắt nền)
                  <select
                    value={draft.config.preset ?? ''}
                    onChange={(event) => setCfg('preset', event.target.value)}
                  >
                    <option value="">Dùng ảnh cắt nền bên dưới</option>
                    <option value="mochi">Mochi Trắng</option>
                    <option value="tabby">Cam Vằn</option>
                    <option value="tuxedo">Tuxedo Đen</option>
                  </select>
                </label>
                <ImageField
                  label="Ảnh chân trái (PNG/WebP cắt nền)"
                  value={draft.config.leftPawUrl ?? ''}
                  onChange={(v) => setCfg('leftPawUrl', v)}
                  onUpload={(f) => uploadImage('leftPawUrl', f)}
                  uploading={uploadingField === 'leftPawUrl'}
                />
                <ImageField
                  label="Ảnh chân phải (PNG/WebP cắt nền)"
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
                  Bộ mèo SVG mặc định (nếu không dùng ảnh cắt nền)
                  <select
                    value={draft.config.preset ?? ''}
                    onChange={(event) => setCfg('preset', event.target.value)}
                  >
                    <option value="">Dùng ảnh cắt nền theo trạng thái</option>
                    <option value="mochi">Mochi Trắng</option>
                    <option value="tabby">Cam Vằn</option>
                    <option value="tuxedo">Tuxedo Đen</option>
                  </select>
                </label>
                <ImageField
                  label="Ảnh trạng thái nghỉ (Idle)"
                  value={draft.config.idleUrl ?? ''}
                  onChange={(v) => setCfg('idleUrl', v)}
                  onUpload={(f) => uploadImage('idleUrl', f)}
                  uploading={uploadingField === 'idleUrl'}
                />
                <ImageField
                  label="Ảnh tay trái gõ phím (Left Tap)"
                  value={draft.config.leftTapUrl ?? ''}
                  onChange={(v) => setCfg('leftTapUrl', v)}
                  onUpload={(f) => uploadImage('leftTapUrl', f)}
                  uploading={uploadingField === 'leftTapUrl'}
                />
                <ImageField
                  label="Ảnh tay phải gõ phím (Right Tap)"
                  value={draft.config.rightTapUrl ?? ''}
                  onChange={(v) => setCfg('rightTapUrl', v)}
                  onUpload={(f) => uploadImage('rightTapUrl', f)}
                  uploading={uploadingField === 'rightTapUrl'}
                />
                <ImageField
                  label="Ảnh biểu cảm hào hứng (Combo)"
                  value={draft.config.excitedUrl ?? ''}
                  onChange={(v) => setCfg('excitedUrl', v)}
                  onUpload={(f) => uploadImage('excitedUrl', f)}
                  uploading={uploadingField === 'excitedUrl'}
                />
                <ImageField
                  label="Ảnh biểu cảm giật mình (Gõ sai)"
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
                  Chế độ nền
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
                    ['background', 'Màu nền chính'],
                    ['surface', 'Màu thẻ / bề mặt'],
                    ['surfaceMuted', 'Màu bề mặt phụ'],
                    ['text', 'Màu chữ chính'],
                    ['accent', 'Màu nhấn chính'],
                    ['accentWarm', 'Màu nhấn ấm'],
                  ] as const
                ).map(([field, label]) => (
                  <label key={field}>
                    {label}
                    <div className="kc-color-row">
                      <input
                        type="color"
                        value={draft.config[field] || '#2563eb'}
                        onChange={(event) => setCfg(field, event.target.value)}
                      />
                      <input
                        type="text"
                        value={draft.config[field] || ''}
                        onChange={(event) => setCfg(field, event.target.value)}
                      />
                    </div>
                  </label>
                ))}
              </div>
            )}

            <Button type="submit" variant="accent" disabled={saving}>
              {saving ? t('loading') : t('adminShopSave')}
            </Button>
          </form>
        </div>
      </div>
    </section>
  );
}
