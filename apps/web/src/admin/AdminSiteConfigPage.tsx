import {
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  TbAlertTriangle,
  TbPhoto,
  TbPlus,
  TbSettings,
  TbUpload,
} from 'react-icons/tb';
import { useSearchParams } from 'react-router';
import { apiMessage, apiRequest } from '../auth/auth-api';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { HelpPopover } from '../components/ui/HelpPopover';
import { KeyCatPagination } from '../components/ui/KeyCatPagination';
import { PageHeading } from '../components/ui/PageHeading';
import { useToast } from '../components/ui/Toast';
import { useT } from '../Locale';
import { AdminFormModal, AdminStatusBadge } from './admin-ui';

type SiteTab = 'settings' | 'banners';

type BannerItem = {
  id: string;
  title: string;
  imageUrl: string;
  targetUrl: string | null;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
};

const BANNER_PAGE_SIZE = 6;

export function AdminSiteConfigPage({
  defaultTab = 'settings',
}: {
  defaultTab?: SiteTab;
} = {}) {
  const t = useT();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const rawTab = params.get('tab');
  const activeTab: SiteTab =
    rawTab === 'banners' || rawTab === 'settings' ? rawTab : defaultTab;

  // Site settings state
  const [maintenanceNotice, setMaintenanceNotice] = useState('');
  const [footerText, setFooterText] = useState('');
  const [loadingSettings, setLoadingSettings] = useState(true);

  // Banners state
  const [banners, setBanners] = useState<BannerItem[]>([]);
  const [bannerPage, setBannerPage] = useState(1);
  const [selectedBannerId, setSelectedBannerId] = useState<string | 'NEW'>('');
  const [bannerImageUrl, setBannerImageUrl] = useState('');
  const [uploadingBanner, setUploadingBanner] = useState(false);
  const [loadingBanners, setLoadingBanners] = useState(true);

  const [busy, setBusy] = useState(false);

  async function loadSettings() {
    setLoadingSettings(true);
    try {
      const res = await apiRequest<{
        items: { key: string; valueJson: unknown }[];
      }>('/admin/site-settings');
      const map = Object.fromEntries(
        res.data.items.map((item) => [
          item.key,
          typeof item.valueJson === 'string' ? item.valueJson : '',
        ]),
      );
      setMaintenanceNotice(map.maintenanceNotice ?? '');
      setFooterText(map.footerText ?? '');
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setLoadingSettings(false);
    }
  }

  async function loadBanners() {
    setLoadingBanners(true);
    try {
      const res = await apiRequest<{ items: BannerItem[] }>('/admin/banners');
      setBanners(res.data.items);
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setLoadingBanners(false);
    }
  }

  useEffect(() => {
    void loadSettings();
    void loadBanners();
  }, []);

  const totalBannerPages = Math.max(
    1,
    Math.ceil(banners.length / BANNER_PAGE_SIZE),
  );
  const safeBannerPage = Math.min(bannerPage, totalBannerPages);
  const pagedBanners = useMemo(
    () =>
      banners.slice(
        (safeBannerPage - 1) * BANNER_PAGE_SIZE,
        safeBannerPage * BANNER_PAGE_SIZE,
      ),
    [banners, safeBannerPage],
  );

  const selectedBanner =
    selectedBannerId && selectedBannerId !== 'NEW'
      ? (banners.find((b) => b.id === selectedBannerId) ?? null)
      : null;

  function openBannerModal(id: string | 'NEW') {
    setSelectedBannerId(id);
    if (id === 'NEW') {
      setBannerImageUrl('');
    } else {
      const found = banners.find((b) => b.id === id);
      setBannerImageUrl(found?.imageUrl ?? '');
    }
  }

  async function handleBannerUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploadingBanner(true);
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
      setBannerImageUrl(data.url);
      toast.show({
        type: 'info',
        title: t('adminBanner'),
        desc: file.name,
      });
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setUploadingBanner(false);
    }
  }

  async function saveSettings(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      await apiRequest('/admin/site-settings', {
        method: 'PATCH',
        body: { maintenanceNotice, footerText },
      });
      toast.show({
        type: 'success',
        title: t('adminSiteSettings'),
        desc: t('adminSaved'),
      });
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function saveBanner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fd = new FormData(event.currentTarget);
    const title = String(fd.get('title') ?? '').trim();
    const imageUrl = bannerImageUrl.trim();
    const targetUrl = String(fd.get('targetUrl') ?? '').trim();
    const status = String(fd.get('status') ?? 'DRAFT');
    setBusy(true);
    try {
      const body = {
        title,
        imageUrl,
        targetUrl: targetUrl || null,
        status,
      };
      if (selectedBannerId === 'NEW') {
        await apiRequest<BannerItem>('/admin/banners', {
          method: 'POST',
          body,
        });
      } else if (selectedBannerId) {
        await apiRequest(`/admin/banners/${selectedBannerId}`, {
          method: 'PATCH',
          body,
        });
      }
      toast.show({
        type: 'success',
        title: t('adminSiteSettings'),
        desc: t('adminSaved'),
      });
      setSelectedBannerId('');
      await loadBanners();
    } catch (cause) {
      toast.error(apiMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="page admin-page">
      <PageHeading title={t('adminSiteConfig')} />

      {/* Unified Toolbar with Segmented Tabs + Help (?) + Create Action */}
      <div className="kc-admin-toolbar" style={{ marginBottom: '1rem' }}>
        <div className="kc-segmented-control" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'settings'}
            className={`kc-segmented-btn${activeTab === 'settings' ? ' is-active' : ''}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
            onClick={() => {
              setSelectedBannerId('');
              setParams({}, { replace: true });
            }}
          >
            <TbSettings size={15} aria-hidden="true" />
            <span>{t('adminSiteSettings')}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'banners'}
            className={`kc-segmented-btn${activeTab === 'banners' ? ' is-active' : ''}`}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
            onClick={() => setParams({ tab: 'banners' }, { replace: true })}
          >
            <TbPhoto size={15} aria-hidden="true" />
            <span>
              {t('adminBanner')} ({banners.length})
            </span>
          </button>
        </div>

        <div className="kc-admin-toolbar__group">
          {activeTab === 'banners' && (
            <>
              <HelpPopover title={t('adminBanner')}>
                <p>{t('adminBannerHint')}</p>
              </HelpPopover>
              <Button
                type="button"
                variant="accent"
                size="sm"
                onClick={() => openBannerModal('NEW')}
              >
                <TbPlus size={16} aria-hidden="true" />
                {t('adminCreateNew')}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Centered Site Settings Form + Live Preview */}
      {activeTab === 'settings' && (
        <div className="kc-site-config-centered">
          <Card as="section">
            <div className="kc-admin-card-header">
              <h2>{t('adminAllowedSettings')}</h2>
            </div>
            {loadingSettings ? (
              <p role="status">{t('adminLoading')}</p>
            ) : (
              <form
                onSubmit={(e) => void saveSettings(e)}
                style={{ display: 'grid', gap: '0.9rem' }}
              >
                <label>
                  {t('adminMaintenance')}
                  <input
                    value={maintenanceNotice}
                    maxLength={200}
                    placeholder="Để trống nếu không có thông báo bảo trì…"
                    onChange={(e) => setMaintenanceNotice(e.target.value)}
                  />
                </label>
                <label>
                  {t('adminFooter')}
                  <input
                    value={footerText}
                    maxLength={200}
                    placeholder="KeyCat — Luyện gõ phím 10 ngón"
                    onChange={(e) => setFooterText(e.target.value)}
                  />
                </label>
                <div>
                  <Button type="submit" variant="accent" disabled={busy}>
                    {t('adminSave')}
                  </Button>
                </div>
              </form>
            )}
          </Card>

          <Card as="section">
            <div className="kc-admin-card-header">
              <h2>{t('adminSitePreview')}</h2>
            </div>
            <div className="kc-site-preview-stack">
              <div>
                <small className="kc-admin-field-label">
                  {t('adminMaintenanceBannerPreview')}
                </small>
                {maintenanceNotice.trim() ? (
                  <div className="kc-maintenance-bar">
                    <TbAlertTriangle size={16} aria-hidden="true" />
                    <span>{maintenanceNotice}</span>
                  </div>
                ) : (
                  <p className="muted" style={{ margin: '0.35rem 0 0' }}>
                    —
                  </p>
                )}
              </div>
              <div>
                <small className="kc-admin-field-label">
                  {t('adminFooterPreview')}
                </small>
                <div className="kc-footer-preview-box">
                  {footerText.trim() || t('footer')}
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Visual Banner Gallery + Pagination + Modal */}
      {activeTab === 'banners' && (
        <div style={{ display: 'grid', gap: '1rem' }}>
          {loadingBanners ? (
            <p role="status">{t('adminLoading')}</p>
          ) : pagedBanners.length ? (
            <>
              <div className="kc-banner-gallery-grid">
                {pagedBanners.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className="kc-banner-card"
                    onClick={() => openBannerModal(b.id)}
                  >
                    <div>
                      <div className="kc-banner-card__hero">
                        <AdminStatusBadge status={b.status} />
                        <strong style={{ fontSize: '0.98rem', lineHeight: 1.35 }}>
                          {b.title}
                        </strong>
                      </div>
                      <div className="kc-banner-card__meta">
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            gap: '0.5rem',
                          }}
                        >
                          <span className="kc-admin-list-sub">
                            {t('adminImage')}
                          </span>
                          <span className="font-mono-typing">{b.imageUrl}</span>
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            gap: '0.5rem',
                          }}
                        >
                          <span className="kc-admin-list-sub">
                            {t('adminTargetUrl')}
                          </span>
                          <span
                            className="font-mono-typing"
                            style={{ color: '#dc6b51' }}
                          >
                            {b.targetUrl || '—'}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="kc-banner-card__foot">
                      <span />
                      <span className="kc-admin-table__action">
                        {t('adminEdit')} →
                      </span>
                    </div>
                  </button>
                ))}
              </div>

              <KeyCatPagination
                page={safeBannerPage}
                totalPages={totalBannerPages}
                onPageChange={setBannerPage}
              />
            </>
          ) : (
            <Card className="kc-admin-table__empty">
              <p>{t('adminEmpty')}</p>
            </Card>
          )}
        </div>
      )}

      {/* Centered Form Modal: Create / Edit Banner (with Image Import) */}
      <AdminFormModal
        open={selectedBannerId === 'NEW' || !!selectedBanner}
        onOpenChange={(open) => {
          if (!open) setSelectedBannerId('');
        }}
        title={
          selectedBannerId === 'NEW'
            ? t('adminCreateNew')
            : (selectedBanner?.title ?? t('adminBanner'))
        }
        badge={
          selectedBanner ? (
            <AdminStatusBadge status={selectedBanner.status} />
          ) : undefined
        }
        closeLabel={t('cancel')}
      >
        {bannerImageUrl && (
          <img
            src={bannerImageUrl}
            alt=""
            className="kc-admin-banner-preview"
          />
        )}
        <form key={selectedBannerId} onSubmit={(e) => void saveBanner(e)}>
          <div className="admin-form-grid">
            <label>
              {t('adminTitle')}
              <input
                name="title"
                required
                defaultValue={selectedBanner?.title ?? ''}
              />
            </label>
            <label>
              {t('adminStatus')}
              <select
                name="status"
                defaultValue={selectedBanner?.status ?? 'DRAFT'}
              >
                <option value="DRAFT">DRAFT</option>
                <option value="PUBLISHED">PUBLISHED</option>
                <option value="ARCHIVED">ARCHIVED</option>
              </select>
            </label>
          </div>

          <div className="kc-admin-img-field">
            <label style={{ marginBottom: 0 }}>{t('adminImage')}</label>
            <div className="kc-admin-img-row">
              <input
                name="imageUrl"
                required
                className="font-mono-typing"
                placeholder="/assets/banner.png"
                value={bannerImageUrl}
                onChange={(e) => setBannerImageUrl(e.target.value)}
              />
              <label className="kc-upload-btn">
                <TbUpload size={16} aria-hidden="true" />
                <span>{uploadingBanner ? '...' : t('adminShopUpload')}</span>
                <input
                  type="file"
                  accept="image/png,image/webp,image/jpeg,image/gif"
                  hidden
                  disabled={uploadingBanner}
                  onChange={(e) => void handleBannerUpload(e)}
                />
              </label>
            </div>
          </div>

          <label>
            {t('adminTargetUrl')}
            <input
              name="targetUrl"
              className="font-mono-typing"
              placeholder="/lessons"
              defaultValue={selectedBanner?.targetUrl ?? ''}
            />
          </label>

          <div className="kc-admin-modal-footer">
            <Button type="submit" variant="accent" disabled={busy}>
              {t('adminSave')}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setSelectedBannerId('')}
            >
              {t('cancel')}
            </Button>
          </div>
        </form>
      </AdminFormModal>
    </section>
  );
}
