import type { IconType } from 'react-icons';
import {
  TbBook2,
  TbClipboardCheck,
  TbFileText,
  TbFlag,
  TbHistory,
  TbLayoutDashboard,
  TbListCheck,
  TbPalette,
  TbPhoto,
  TbSettings,
  TbShield,
  TbShoppingBag,
  TbStack2,
  TbStopwatch,
  TbUsers,
} from 'react-icons/tb';
import type { CopyKey } from '../Locale';

type AdminEntry = { label: CopyKey; icon: IconType };

export const adminResources = {
  courses: { label: 'adminCourses', icon: TbBook2 },
  sections: { label: 'adminSections', icon: TbStack2 },
  lessons: { label: 'adminLessons', icon: TbListCheck },
  'speed-configs': { label: 'adminSpeedTest', icon: TbStopwatch },
  users: { label: 'adminUsers', icon: TbUsers },
  themes: { label: 'adminThemes', icon: TbPalette },
  banners: { label: 'adminBanner', icon: TbPhoto },
  'site-settings': { label: 'adminSiteSettings', icon: TbSettings },
  'template-reports': { label: 'adminReports', icon: TbFlag },
  'audit-logs': { label: 'adminAudit', icon: TbHistory },
} satisfies Record<string, AdminEntry>;

export type AdminArea = keyof typeof adminResources;

function resource(area: AdminArea) {
  return { to: '/admin/' + area, ...adminResources[area] };
}

export const adminOverview = {
  to: '/admin',
  label: 'adminOverview',
  icon: TbLayoutDashboard,
  exact: true,
} as const;

export const adminGroups: {
  title: CopyKey;
  items: (AdminEntry & { to: string })[];
}[] = [
  {
    title: 'adminCurriculumGroup',
    items: [
      resource('courses'),
      resource('sections'),
      resource('lessons'),
      resource('speed-configs'),
    ],
  },
  {
    title: 'adminModerationGroup',
    items: [
      { to: '/admin/template-reviews', label: 'adminReviews', icon: TbFileText },
      resource('template-reports'),
      { to: '/admin/hide-requests', label: 'hideRequests', icon: TbShield },
    ],
  },
  {
    title: 'adminAppearanceGroup',
    items: [
      { to: '/admin/shop-items', label: 'adminShopItems', icon: TbShoppingBag },
      resource('themes'),
      resource('banners'),
      resource('site-settings'),
    ],
  },
  {
    title: 'adminOperationsGroup',
    items: [
      resource('users'),
      resource('audit-logs'),
      {
        to: '/admin/assessment-ai',
        label: 'analysisOperations',
        icon: TbClipboardCheck,
      },
    ],
  },
];
