import { useEffect, useState, type FormEvent } from 'react';
import {
  TbCat,
  TbCheck,
  TbKey,
  TbMail,
  TbSettings,
  TbUser,
} from 'react-icons/tb';
import { Link, useSearchParams } from 'react-router';
import { apiMessage, apiRequest, type Account } from '../auth/auth-api';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { PageHeading } from '../components/ui/PageHeading';
import { useT } from '../Locale';
import { HideRequestPanel } from '../moderation/HideRequestPanel';

export type Settings = {
  uiLanguage: 'vi' | 'en';
  theme: 'light' | 'dark';
  typingFont: 'monospace' | 'sans-serif';
  fontSize: number;
  showKeyboard: boolean;
  showHands: boolean;
  soundEnabled: boolean;
};

export const defaultSettings: Settings = {
  uiLanguage: 'vi',
  theme: 'light',
  typingFont: 'monospace',
  fontSize: 24,
  showKeyboard: true,
  showHands: true,
  soundEnabled: false,
};

const avatars = [
  { url: '', label: 'avatarDefault' },
  { url: '/brand/mascot.webp', label: 'avatarMascot' },
  { url: '/brand/moon-cat.webp', label: 'avatarMoon' },
  { url: '/brand/ketycat-mark.png', label: 'avatarLogo' },
] as const;

function GoogleSignInCard({
  profile,
  busy,
  onUpdate,
}: {
  profile: Account;
  busy: boolean;
  onUpdate: (linked: boolean) => Promise<void>;
}) {
  const t = useT();
  const linked = profile.linkedProviders?.includes('GOOGLE') ?? false;
  return (
    <Card className="kc-modern-form">
      <h2>{t('googleSignIn')}</h2>
      {linked && <p>{t('googleLinked')}</p>}
      {!linked && !profile.emailVerified && <p>{t('googleLinkVerify')}</p>}
      {linked && profile.hasPassword === false && (
        <p>
          {t('googleUnlinkSetPassword')}{' '}
          <Link to="/settings/password">{t('setPassword')}</Link>
        </p>
      )}
      <Button
        type="button"
        variant="outline"
        disabled={
          busy ||
          (linked ? profile.hasPassword === false : !profile.emailVerified)
        }
        onClick={() => void onUpdate(linked)}
      >
        {busy ? t('loading') : t(linked ? 'unlinkGoogle' : 'linkGoogle')}
      </Button>
    </Card>
  );
}

export function ProfilePage({
  account,
  settings,
  saveSettings,
  settingsOnly = false,
  onProfileUpdated,
}: {
  account: Account;
  settingsOnly?: boolean;
  onProfileUpdated?: (user: Account) => void;
  settings: Settings;
  saveSettings: (changes: Partial<Settings>) => Promise<void>;
}) {
  const t = useT();
  const [profile, setProfile] = useState<Account>(account);
  const [savedAvatar, setSavedAvatar] = useState(account.avatarUrl ?? '');
  const avatarChoices =
    savedAvatar && !avatars.some(({ url }) => url === savedAvatar)
      ? [...avatars, { url: savedAvatar, label: 'avatarEquipped' as const }]
      : avatars;
  const [changes, setChanges] = useState<Partial<Settings>>({});
  const draft = { ...settings, ...changes };

  function editSettings(next: Partial<Settings>) {
    setChanges((current) => ({ ...current, ...next }));
  }

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingGoogle, setUpdatingGoogle] = useState(false);
  const [params, setParams] = useSearchParams();

  async function load() {
    setLoading(true);
    setError('');
    try {
      const me = await apiRequest<Account>('/me');
      setProfile(me.data);
      setSavedAvatar(me.data.avatarUrl ?? '');
    } catch (cause) {
      setError(apiMessage(cause));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!settingsOnly) void load();
  }, [settingsOnly]);

  useEffect(() => {
    if (settingsOnly || loading) return;
    const linked = params.has('oauthLinked');
    if (linked) setNotice(t('googleLinked'));
    else if (params.has('oauthError')) setError(t('authGoogleFailed'));
    else return;
    const next = new URLSearchParams(params);
    next.delete('oauthLinked');
    next.delete('oauthError');
    setParams(next, { replace: true });
  }, [loading, params, setParams, settingsOnly, t]);

  async function updateGoogle(linked: boolean) {
    setError('');
    setNotice('');
    setUpdatingGoogle(true);
    try {
      if (!linked) {
        const { data } = await apiRequest<{ url: string }>(
          '/auth/google/link',
          { method: 'POST' },
        );
        window.location.assign(data.url);
        return;
      }
      const { data } = await apiRequest<Account>('/me/oauth/google', {
        method: 'DELETE',
      });
      setProfile((current) => ({
        ...current,
        linkedProviders: data.linkedProviders,
      }));
      onProfileUpdated?.(data);
      setNotice(t('googleUnlinked'));
    } catch (cause) {
      setError(apiMessage(cause));
    } finally {
      setUpdatingGoogle(false);
    }
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const { data } = await apiRequest<Account>('/me', {
        method: 'PATCH',
        body: {
          displayName: profile.displayName || '',
          timezone: profile.timezone || '',
          ...((profile.avatarUrl ?? '') !== savedAvatar
            ? { avatarUrl: profile.avatarUrl || '' }
            : {}),
        },
      });
      setProfile(data);
      setSavedAvatar(data.avatarUrl ?? '');
      onProfileUpdated?.(data);
      setNotice(t('profileSaved'));
    } catch (cause) {
      setError(apiMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  async function submitSettings(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    if (
      !Number.isInteger(draft.fontSize) ||
      draft.fontSize < 16 ||
      draft.fontSize > 36
    ) {
      setError(t('invalidFontSize'));
      setSaving(false);
      return;
    }
    try {
      if (Object.keys(changes).length) await saveSettings(changes);
      setChanges((current) => (current === changes ? {} : current));
      setNotice(t('settingsSaved'));
    } catch (cause) {
      setError(apiMessage(cause));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      className={
        settingsOnly ? 'page kc-settings-page' : 'page kc-profile-page'
      }
    >
      <PageHeading title={t(settingsOnly ? 'accountSettings' : 'profile')} />
      {!settingsOnly && loading && <p role="status">{t('loadingProfile')}</p>}
      {error && (
        <p className="notice notice-error" role="alert">
          {error}{' '}
          {!settingsOnly && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void load()}
            >
              {t('retry')}
            </Button>
          )}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}

      {!settingsOnly && !loading && (
        <Card className="kc-profile-banner">
          <div className="kc-profile-banner__user">
            <div className="kc-profile-avatar-lg">
              {profile.avatarUrl ? (
                <img src={profile.avatarUrl} alt="" />
              ) : (
                <span>{profile.username.slice(0, 2).toUpperCase()}</span>
              )}
            </div>
            <div>
              <h2>{profile.displayName || profile.username}</h2>
              <p className="kc-profile-meta">
                <span>@{profile.username}</span>
                <span>·</span>
                <span className="kc-profile-email">
                  <TbMail size={14} aria-hidden="true" />
                  {profile.email}
                </span>
                <span
                  className={
                    profile.emailVerified
                      ? 'kc-verified-chip'
                      : 'kc-unverified-chip'
                  }
                >
                  {profile.emailVerified && (
                    <TbCheck size={13} aria-hidden="true" />
                  )}
                  {profile.emailVerified ? t('verified') : t('unverified')}
                </span>
              </p>
            </div>
          </div>
          <div className="kc-profile-banner__actions">
            <Button variant="outline" size="sm" asChild>
              <Link to="/cat-house">
                <TbCat size={16} aria-hidden="true" />
                {t('catHouse')}
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link to="/settings/password">
                <TbKey size={16} aria-hidden="true" />
                {t('password')}
              </Link>
            </Button>
          </div>
        </Card>
      )}

      <div className={settingsOnly ? 'kc-settings-single' : 'kc-profile-grid'}>
        {!settingsOnly && !loading && (
          <div className="kc-profile-col">
            <form className="card kc-modern-form" onSubmit={saveProfile}>
              <div className="kc-form-head">
                <TbUser size={19} aria-hidden="true" />
                <h2>{t('profile')}</h2>
              </div>

              <div className="kc-form-row-2">
                <div className="kc-field">
                  <label htmlFor="display-name">{t('displayName')}</label>
                  <Input
                    id="display-name"
                    maxLength={160}
                    value={profile.displayName || ''}
                    onChange={(event) =>
                      setProfile({
                        ...profile,
                        displayName: event.target.value,
                      })
                    }
                  />
                </div>
                <div className="kc-field">
                  <label htmlFor="timezone">{t('timezone')}</label>
                  <Input
                    id="timezone"
                    maxLength={80}
                    value={profile.timezone || ''}
                    onChange={(event) =>
                      setProfile({ ...profile, timezone: event.target.value })
                    }
                  />
                </div>
              </div>

              <fieldset className="avatar-picker kc-avatar-picker">
                <legend>{t('avatar')}</legend>
                <div className="avatar-picker__options">
                  {avatarChoices.map(({ url, label }) => (
                    <label key={label}>
                      <input
                        type="radio"
                        name="avatar"
                        value={url}
                        checked={(profile.avatarUrl ?? '') === url}
                        onChange={() =>
                          setProfile({ ...profile, avatarUrl: url })
                        }
                      />
                      {url ? (
                        <img src={url} alt="" width="48" height="48" />
                      ) : (
                        <span
                          className="avatar-picker__initials"
                          aria-hidden="true"
                        >
                          {profile.username.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                      <span>{t(label)}</span>
                    </label>
                  ))}
                </div>
                <Button variant="outline" size="sm" asChild>
                  <Link to="/cat-house">
                    <TbCat size={16} aria-hidden="true" />
                    {t('profileGoToCatHouse')}
                  </Link>
                </Button>
              </fieldset>

              <Button type="submit" variant="accent" disabled={saving}>
                {t('saveProfile')}
              </Button>
            </form>

            <GoogleSignInCard
              profile={profile}
              busy={updatingGoogle}
              onUpdate={updateGoogle}
            />
            {account.role === 'MEMBER' && <HideRequestPanel />}
          </div>
        )}

        {(settingsOnly || !loading) && (
          <div className="kc-profile-col">
            <form className="card kc-modern-form" onSubmit={submitSettings}>
              <div className="kc-form-head">
                <TbSettings size={19} aria-hidden="true" />
                <h2>{t('settings')}</h2>
              </div>

              <div className="kc-form-row-2">
                <div className="kc-field">
                  <label htmlFor="language">{t('language')}</label>
                  <select
                    id="language"
                    value={draft.uiLanguage}
                    onChange={(event) =>
                      editSettings({
                        uiLanguage: event.target
                          .value as Settings['uiLanguage'],
                      })
                    }
                  >
                    <option value="vi">Tiếng Việt</option>
                    <option value="en">English</option>
                  </select>
                </div>

                <div className="kc-field">
                  <label htmlFor="theme">{t('theme')}</label>
                  <select
                    id="theme"
                    value={draft.theme}
                    onChange={(event) =>
                      editSettings({
                        theme: event.target.value as Settings['theme'],
                      })
                    }
                  >
                    <option value="light">{t('themeWhiteCat')}</option>
                    <option value="dark">{t('themeBlackCat')}</option>
                  </select>
                </div>
              </div>

              <div className="kc-form-row-2">
                <div className="kc-field">
                  <label htmlFor="typing-font">{t('font')}</label>
                  <select
                    id="typing-font"
                    value={draft.typingFont}
                    onChange={(event) =>
                      editSettings({
                        typingFont: event.target
                          .value as Settings['typingFont'],
                      })
                    }
                  >
                    <option value="monospace">JetBrains Mono</option>
                    <option value="sans-serif">Plus Jakarta Sans</option>
                  </select>
                </div>

                <div className="kc-field">
                  <label htmlFor="font-size">{t('fontSize')}</label>
                  <Input
                    id="font-size"
                    type="number"
                    min={16}
                    max={36}
                    value={draft.fontSize}
                    onChange={(event) =>
                      editSettings({ fontSize: Number(event.target.value) })
                    }
                  />
                </div>
              </div>

              <div className="kc-settings-preview-box">
                <small className="kc-admin-field-label">
                  {t('settingsLivePreview')}
                </small>
                <p
                  style={{
                    fontFamily:
                      draft.typingFont === 'monospace'
                        ? 'var(--font-mono, monospace)'
                        : 'var(--font-sans, sans-serif)',
                    fontSize: `${Math.min(36, Math.max(16, draft.fontSize || 24))}px`,
                    margin: '0.4rem 0 0',
                    lineHeight: 1.45,
                  }}
                >
                  {t('settingsPreviewSample')}
                </p>
              </div>

              <div className="kc-toggle-list">
                <label className="kc-toggle-row">
                  <input
                    type="checkbox"
                    checked={draft.showKeyboard}
                    onChange={(event) =>
                      editSettings({ showKeyboard: event.target.checked })
                    }
                  />
                  <span>{t('keyboard')}</span>
                </label>

                <label className="kc-toggle-row">
                  <input
                    type="checkbox"
                    checked={draft.showHands}
                    onChange={(event) =>
                      editSettings({ showHands: event.target.checked })
                    }
                  />
                  <span>{t('hands')}</span>
                </label>

                <label className="kc-toggle-row">
                  <input
                    type="checkbox"
                    checked={draft.soundEnabled}
                    onChange={(event) =>
                      editSettings({ soundEnabled: event.target.checked })
                    }
                  />
                  <span>{t('practiceSoundLabel')}</span>
                </label>
              </div>

              <div className="kc-form-footer">
                <Button type="submit" variant="accent" disabled={saving}>
                  {t('saveSettings')}
                </Button>
                {settingsOnly && (
                  <Button variant="outline" asChild>
                    <Link to="/settings/password">
                      <TbKey size={16} aria-hidden="true" />
                      {t('password')}
                    </Link>
                  </Button>
                )}
              </div>
            </form>
          </div>
        )}
      </div>
    </section>
  );
}
