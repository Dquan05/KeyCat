import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router';
import { RequireSession, type Session } from './RequireSession';
import {
  ChangePasswordPage,
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResendVerificationPage,
  ResetPasswordPage,
  VerifyEmailPage,
} from './auth/AuthPages';
import { logout, restoreSession, type Account } from './auth/auth-api';
import { apiRequest } from './auth/auth-api';
import { LessonsPage, LessonDetailPage } from './lessons/LessonPages';
import { SpeedPage } from './speed/SpeedPage';
import { AdminOverviewPage } from './admin/AdminOverviewPage';
import { AdminCurriculumPage } from './admin/AdminCurriculumPage';
import { AdminSpeedConfigsPage } from './admin/AdminSpeedConfigsPage';
import { AdminModerationPage } from './admin/AdminModerationPage';
import { AdminUsersPage } from './admin/AdminUsersPage';
import { AdminSiteConfigPage } from './admin/AdminSiteConfigPage';
import { AdminSystemLogsPage } from './admin/AdminSystemLogsPage';
import { ToastProvider } from './components/ui/Toast';
import { ExplorePage, ExploreTemplatePage } from './explore/ExplorePages';
import { LeaderboardsPage } from './leaderboards/LeaderboardsPage';
import { TemplatePage, TemplatesPage } from './templates/TemplatesPages';
import { clearPracticeStorage, PracticePage } from './practice/PracticePages';
import { TypingAssessmentPage } from './practice/TypingAssessmentPage';
import { TypingCheckLayout } from './practice/TypingCheckLayout';
import { DashboardPage, HistoryPage } from './progress/ProgressPages';
import { LocaleContext, useT } from './Locale';
import { PublicShell, WorkspaceShell } from './components/SiteShell';
import { LandingPage } from './components/LandingPage';
import { ShopLoadoutProvider } from './cat-house/shop-context';
import {
  ProfilePage,
  defaultSettings,
  type Settings,
} from './profile/ProfilePage';

const AdminShopItemsPage = lazy(async () => ({
  default: (await import('./admin/AdminShopItemsPage')).AdminShopItemsPage,
}));
const AdminAssessmentAiPage = lazy(async () => ({
  default: (await import('./admin/AdminAssessmentAiPage')).AdminAssessmentAiPage,
}));
const CatHousePage = lazy(async () => ({
  default: (await import('./cat-house/CatHousePage')).CatHousePage,
}));
const PaymentsPage = lazy(async () => ({
  default: (await import('./cat-house/PaymentsPage')).PaymentsPage,
}));
const AdminPaymentOrdersPage = lazy(async () => ({
  default: (await import('./admin/AdminPaymentOrdersPage')).AdminPaymentOrdersPage,
}));
const AdminRewardCodesPage = lazy(async () => ({
  default: (await import('./admin/AdminRewardCodesPage')).AdminRewardCodesPage,
}));
const CoachKnowledgePage = lazy(async () => ({
  default: (await import('./admin/CoachKnowledgePage')).CoachKnowledgePage,
}));
const ResultPage = lazy(async () => ({
  default: (await import('./practice/ResultPage')).ResultPage,
}));
const DuelsPage = lazy(async () => ({
  default: (await import('./duels/DuelsPage')).DuelsPage,
}));
const AdminDuelBanksPage = lazy(async () => ({
  default: (await import('./admin/AdminDuelBanksPage')).AdminDuelBanksPage,
}));

function RouteLoading() {
  const t = useT();
  return (
    <p className="page" role="status">
      {t('loading')}
    </p>
  );
}

function NotFoundPage() {
  const t = useT();
  return (
    <section className="page narrow">
      <h1>{t('notFound')}</h1>
      <p>{t('notFoundDetail')}</p>
      <Link to="/">{t('home')}</Link>
    </section>
  );
}

export function AppRoutes({
  session,
  onLogin = () => {},
  onLogout = async () => {},
  onProfileUpdated = () => {},
  settings = defaultSettings,
  saveSettings = async () => {},
}: {
  session: Account | Session | null;
  onLogin?: (user: Account) => void;
  onLogout?: () => Promise<void>;
  onProfileUpdated?: (user: Account) => void;
  settings?: Settings;
  saveSettings?: (changes: Partial<Settings>) => Promise<void>;
}) {
  const shellProps = { session, onLogout, settings, saveSettings };
  const avatarUrl =
    session && 'avatarUrl' in session ? session.avatarUrl : null;
  return (
    <LocaleContext.Provider value={settings.uiLanguage}>
      <ToastProvider>
        <ShopLoadoutProvider
          key={session && 'id' in session ? session.id : (session?.role ?? 'guest')}
          signedIn={!!session}
          themeMode={settings.theme}
        >
      <Routes>
        <Route element={<PublicShell {...shellProps} />}>
          <Route index element={<LandingPage signedIn={!!session} />} />
          <Route path="login" element={<LoginPage onLogin={onLogin} />} />
          <Route
            path="admin/login"
            element={
              <LoginPage
                key="admin-login"
                admin
                session={session}
                onLogin={onLogin}
              />
            }
          />
          <Route path="register" element={<RegisterPage />} />
          <Route path="verify-email" element={<VerifyEmailPage />} />
          <Route
            path="resend-verification"
            element={<ResendVerificationPage />}
          />
          <Route path="forgot-password" element={<ForgotPasswordPage />} />
          <Route path="reset-password" element={<ResetPasswordPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
        <Route
          element={
            session ? (
              <WorkspaceShell {...shellProps} />
            ) : (
              <PublicShell {...shellProps} />
            )
          }
        >
          <Route path="explore" element={<ExplorePage />} />
          <Route
            path="leaderboards"
            element={<LeaderboardsPage signedIn={!!session} session={session} />}
          />
          <Route
            path="explore/:templateId"
            element={
              <ExploreTemplatePage account={session as Account | null} />
            }
          />
          <Route element={<RequireSession session={session} preserveDuelInvite />}>
            <Route
              path="duels"
              element={
                <Suspense fallback={<RouteLoading />}>
                  <DuelsPage />
                </Suspense>
              }
            />
          </Route>
          <Route element={<RequireSession session={session} />}>
            <Route
              path="dashboard"
              element={<DashboardPage theme={settings.theme} />}
            />
            <Route path="lessons" element={<LessonsPage />} />
            <Route element={<TypingCheckLayout />}>
              <Route path="typing-assessment" element={<TypingAssessmentPage account={session as Account} />} />
              <Route path="speed-test" element={<SpeedPage account={session as Account} />} />
            </Route>
            <Route
              path="lessons/:lessonId"
              element={<LessonDetailPage account={session as Account} />}
            />
            <Route
              path="practice/:attemptId"
              element={
                <PracticePage settings={settings} avatarUrl={avatarUrl} />
              }
            />
            <Route
              path="results/:attemptId"
              element={
                <Suspense fallback={<RouteLoading />}>
                  <ResultPage avatarUrl={avatarUrl} />
                </Suspense>
              }
            />
            <Route
              path="cat-house"
              element={
                <Suspense fallback={<RouteLoading />}>
                  <CatHousePage onProfileUpdated={onProfileUpdated} />
                </Suspense>
              }
            />
            <Route path="history" element={<HistoryPage />} />
            <Route
              path="cat-house/payments"
              element={<Suspense fallback={<RouteLoading />}><PaymentsPage /></Suspense>}
            />
            <Route path="templates" element={<TemplatesPage />} />
            <Route
              path="templates/new"
              element={<TemplatePage account={session as Account} />}
            />
            <Route
              path="templates/:templateId"
              element={<TemplatePage account={session as Account} />}
            />
            <Route
              path="profile"
              element={
                <ProfilePage
                  account={session as Account}
                  settings={settings}
                  saveSettings={saveSettings}
                  onProfileUpdated={onProfileUpdated}
                />
              }
            />
            <Route
              path="settings"
              element={
                <ProfilePage
                  account={session as Account}
                  settings={settings}
                  saveSettings={saveSettings}
                  settingsOnly
                />
              }
            />
            <Route
              path="settings/password"
              element={<ChangePasswordPage />}
            />
          </Route>
        </Route>
        <Route element={<RequireSession session={session} requireAdmin />}>
          <Route
            path="admin"
            element={<WorkspaceShell {...shellProps} admin />}
          >
            <Route index element={<AdminOverviewPage />} />
            <Route path="curriculum" element={<AdminCurriculumPage />} />
            <Route path="courses" element={<AdminCurriculumPage />} />
            <Route path="sections" element={<AdminCurriculumPage />} />
            <Route path="lessons" element={<AdminCurriculumPage />} />
            <Route path="speed-configs" element={<AdminSpeedConfigsPage />} />
            <Route path="duel-banks" element={<Suspense fallback={<RouteLoading />}><AdminDuelBanksPage /></Suspense>} />
            <Route path="moderation" element={<AdminModerationPage />} />
            <Route
              path="template-reviews"
              element={<AdminModerationPage defaultTab="reviews" />}
            />
            <Route
              path="template-reports"
              element={<AdminModerationPage defaultTab="reports" />}
            />
            <Route
              path="hide-requests"
              element={<AdminModerationPage defaultTab="hide-requests" />}
            />
            <Route
              path="users"
              element={
                <AdminUsersPage
                  currentAdminId={
                    session && 'id' in session ? session.id : undefined
                  }
                />
              }
            />
            <Route
              path="shop-items"
              element={
                <Suspense fallback={<RouteLoading />}>
                  <AdminShopItemsPage />
                </Suspense>
              }
            />
            <Route
              path="themes"
              element={
                <Suspense fallback={<RouteLoading />}>
                  <AdminShopItemsPage />
                </Suspense>
              }
            />
            <Route path="site-config" element={<AdminSiteConfigPage />} />
            <Route
              path="coach-knowledge"
              element={<Suspense fallback={<RouteLoading />}><CoachKnowledgePage /></Suspense>}
            />
            <Route
              path="payment-orders"
              element={<Suspense fallback={<RouteLoading />}><AdminPaymentOrdersPage /></Suspense>}
            />
            <Route path="reward-codes" element={<Suspense fallback={<RouteLoading />}><AdminRewardCodesPage /></Suspense>} />
            <Route
              path="site-settings"
              element={<AdminSiteConfigPage defaultTab="settings" />}
            />
            <Route
              path="banners"
              element={<AdminSiteConfigPage defaultTab="banners" />}
            />
            <Route path="system-logs" element={<AdminSystemLogsPage />} />
            <Route path="audit-logs" element={<AdminSystemLogsPage />} />
            <Route
              path="assessment-ai"
              element={
                <Suspense fallback={<RouteLoading />}>
                  <AdminAssessmentAiPage />
                </Suspense>
              }
            />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
      </Routes>
      </ShopLoadoutProvider>
      </ToastProvider>
    </LocaleContext.Provider>
  );
}

const guestAppearanceKey = 'keycat-guest-appearance';

function readGuestSettings(): Settings {
  try {
    const saved = JSON.parse(
      localStorage.getItem(guestAppearanceKey) || 'null',
    );
    return {
      ...defaultSettings,
      theme: saved?.theme === 'dark' ? 'dark' : defaultSettings.theme,
      uiLanguage:
        saved?.uiLanguage === 'en' ? 'en' : defaultSettings.uiLanguage,
    };
  } catch {
    return defaultSettings;
  }
}

export default function App() {
  const [session, setSession] = useState<Account | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [settings, setSettings] = useState(readGuestSettings);
  const sessionVersion = useRef(0);
  const settingsRevision = useRef(0);
  const pendingSettings = useRef(Promise.resolve());

  function changeSession(user: Account | null) {
    sessionVersion.current += 1;
    setSession(user);
    if (!user) setSettings(readGuestSettings());
  }

  function saveSettings(changes: Partial<Settings>) {
    const version = sessionVersion.current;
    if (!session) {
      const next = { ...readGuestSettings(), ...changes };
      localStorage.setItem(
        guestAppearanceKey,
        JSON.stringify({ theme: next.theme, uiLanguage: next.uiLanguage }),
      );
      setSettings(next);
      return Promise.resolve();
    }
    const save = pendingSettings.current.then(async () => {
      if (version !== sessionVersion.current) return;
      const { data } = await apiRequest<Settings>('/me/settings', {
        method: 'PATCH',
        body: changes,
      });
      if (version !== sessionVersion.current) return;
      settingsRevision.current += 1;
      setSettings(data);
    });
    pendingSettings.current = save.catch(() => undefined);
    return save;
  }
  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.lang = settings.uiLanguage;
  }, [settings]);
  useEffect(() => {
    if (!session) return;
    let active = true;
    const version = sessionVersion.current;
    const revision = settingsRevision.current;
    void apiRequest<Settings>('/me/settings')
      .then((response) => {
        if (
          active &&
          version === sessionVersion.current &&
          revision === settingsRevision.current
        )
          setSettings(response.data);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [session?.id]);
  useEffect(() => {
    let active = true;
    clearPracticeStorage(
      true,
      window.location.pathname.match(/^\/practice\/([^/]+)\/?$/)?.[1],
    );
    void restoreSession().then((user) => {
      if (active) {
        changeSession(user);
        setRestoring(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);
  return (
    <BrowserRouter>
      {restoring ? (
        <main className="page narrow" role="status">
          {settings.uiLanguage === 'en'
            ? 'Restoring session…'
            : 'Đang khôi phục phiên…'}
        </main>
      ) : (
        <AppRoutes
          session={session}
          onLogin={changeSession}
          onProfileUpdated={(updated) =>
            setSession((current) =>
              current?.id === updated.id ? { ...current, ...updated } : current,
            )
          }
          onLogout={async () => {
            await logout();
            clearPracticeStorage();
            changeSession(null);
          }}
          settings={settings}
          saveSettings={saveSettings}
        />
      )}
    </BrowserRouter>
  );
}
