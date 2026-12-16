import type { IconType } from 'react-icons';
import {
  TbBook2,
  TbCoins,
  TbGift,
  TbHistory,
  TbLayoutDashboard,
  TbSettings,
  TbShieldCheck,
  TbShoppingBag,
  TbSparkles,
  TbStopwatch,
  TbUsers,
} from 'react-icons/tb';
import type { CopyKey } from '../Locale';

export type AdminEntry = { label: CopyKey; icon: IconType };

export const adminOverview = {
  to: '/admin',
  label: 'adminOverview' as CopyKey,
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
      { to: '/admin/curriculum', label: 'adminCurriculum', icon: TbBook2 },
      { to: '/admin/duel-banks', label: 'adminDuelBanks', icon: TbBook2 },
      {
        to: '/admin/speed-configs',
        label: 'adminSpeedTest',
        icon: TbStopwatch,
      },
    ],
  },
  {
    title: 'adminModerationGroup',
    items: [
      {
        to: '/admin/moderation',
        label: 'adminModerationCenter',
        icon: TbShieldCheck,
      },
      { to: '/admin/users', label: 'adminUsers', icon: TbUsers },
    ],
  },
  {
    title: 'adminStoreGroup',
    items: [
      { to: '/admin/shop-items', label: 'adminShopItems', icon: TbShoppingBag },
      { to: '/admin/reward-codes', label: 'rewardCodes', icon: TbGift },
      { to: '/admin/payment-orders', label: 'adminTopUps', icon: TbCoins },
    ],
  },
  {
    title: 'adminAppearanceGroup',
    items: [
      { to: '/admin/site-config', label: 'adminSiteConfig', icon: TbSettings },
    ],
  },
  {
    title: 'adminSystemGroup',
    items: [
      { to: '/admin/audit-logs', label: 'adminAudit', icon: TbHistory },
      {
        to: '/admin/assessment-ai',
        label: 'analysisOperations',
        icon: TbSparkles,
      },
    ],
  },
];
