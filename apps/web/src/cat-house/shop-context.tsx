import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { apiRequest } from '../auth/auth-api';

export type ShopCategory = 'AVATAR' | 'TAPPO' | 'PAWS' | 'THEME';

export type ShopItemDto = {
  id: string;
  key: string;
  category: ShopCategory;
  name: string;
  description: string;
  price: number;
  config: Record<string, unknown>;
  owned: boolean;
};

export type LegacyAvatarDto = {
  key: string;
  name?: string;
  url: string;
  price: number;
  owned: boolean;
};

export type ShopCollection = {
  balance: number;
  avatarUrl: string;
  avatars: LegacyAvatarDto[];
  items?: ShopItemDto[];
  equipped?: {
    avatarKey: string;
    tappoKey: string;
    pawsKey: string;
    themeKey: string;
  };
};

type ShopContextValue = {
  collection: ShopCollection | null;
  equippedTappo: ShopItemDto | null;
  equippedPaws: ShopItemDto | null;
  equippedTheme: ShopItemDto | null;
  activeThemeBackgroundUrl: string;
  themeMode: 'light' | 'dark';
  refreshShop: () => Promise<void>;
  applyCollection: (next: ShopCollection) => void;
};

const ShopContext = createContext<ShopContextValue>({
  collection: null,
  equippedTappo: null,
  equippedPaws: null,
  equippedTheme: null,
  activeThemeBackgroundUrl: '',
  themeMode: 'light',
  refreshShop: async () => {},
  applyCollection: () => {},
});

const CUSTOM_THEME_VARS = [
  '--background',
  '--surface',
  '--surface-muted',
  '--text',
  '--accent',
  '--accent-warm',
] as const;

export function getActiveThemeBackgroundUrl(
  themeItem: ShopItemDto | null,
  currentMode: 'light' | 'dark',
): string {
  if (!themeItem) return '';
  const cfg = themeItem.config;
  const itemMode = cfg.mode === 'dark' ? 'dark' : 'light';
  if (itemMode !== currentMode) return '';
  return typeof cfg.backgroundImageUrl === 'string'
    ? cfg.backgroundImageUrl.trim()
    : '';
}

export function applyCustomThemeVars(
  themeItem: ShopItemDto | null,
  currentMode: 'light' | 'dark',
) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (!themeItem) {
    CUSTOM_THEME_VARS.forEach((prop) => root.style.removeProperty(prop));
    return;
  }
  const cfg = themeItem.config;
  const itemMode = cfg.mode === 'dark' ? 'dark' : 'light';
  const isDefault =
    themeItem.key === 'theme-daylight' || themeItem.key === 'theme-nightsky';
  if (isDefault || itemMode !== currentMode) {
    CUSTOM_THEME_VARS.forEach((prop) => root.style.removeProperty(prop));
    return;
  }
  if (typeof cfg.background === 'string')
    root.style.setProperty('--background', cfg.background);
  if (typeof cfg.surface === 'string')
    root.style.setProperty('--surface', cfg.surface);
  if (typeof cfg.surfaceMuted === 'string')
    root.style.setProperty('--surface-muted', cfg.surfaceMuted);
  if (typeof cfg.text === 'string') root.style.setProperty('--text', cfg.text);
  if (typeof cfg.accent === 'string')
    root.style.setProperty('--accent', cfg.accent);
  if (typeof cfg.accentWarm === 'string')
    root.style.setProperty('--accent-warm', cfg.accentWarm);
}

export function ShopLoadoutProvider({
  signedIn,
  themeMode,
  children,
}: {
  signedIn: boolean;
  themeMode: 'light' | 'dark';
  children: ReactNode;
}) {
  const [collection, setCollection] = useState<ShopCollection | null>(null);

  const refreshShop = useCallback(async () => {
    if (!signedIn) {
      setCollection(null);
      return;
    }
    try {
      const { data } = await apiRequest<ShopCollection>('/me/cat-house');
      setCollection(data);
    } catch {
      // Gracefully ignore when CatHouse API is not mocked/available.
    }
  }, [signedIn]);

  useEffect(() => {
    void refreshShop();
  }, [refreshShop]);

  const items = collection?.items ?? [];
  const equipped = collection?.equipped;

  const equippedTappo = useMemo(
    () =>
      items.find(
        (item) =>
          item.category === 'TAPPO' && item.key === equipped?.tappoKey,
      ) ?? null,
    [items, equipped?.tappoKey],
  );

  const equippedPaws = useMemo(
    () =>
      items.find(
        (item) =>
          item.category === 'PAWS' && item.key === equipped?.pawsKey,
      ) ?? null,
    [items, equipped?.pawsKey],
  );

  const equippedTheme = useMemo(
    () =>
      items.find(
        (item) =>
          item.category === 'THEME' && item.key === equipped?.themeKey,
      ) ?? null,
    [items, equipped?.themeKey],
  );

  const activeThemeBackgroundUrl = useMemo(
    () =>
      signedIn ? getActiveThemeBackgroundUrl(equippedTheme, themeMode) : '',
    [signedIn, equippedTheme, themeMode],
  );

  useEffect(() => {
    applyCustomThemeVars(signedIn ? equippedTheme : null, themeMode);
  }, [signedIn, equippedTheme, themeMode]);

  const value = useMemo(
    () => ({
      collection,
      equippedTappo,
      equippedPaws,
      equippedTheme,
      activeThemeBackgroundUrl,
      themeMode,
      refreshShop,
      applyCollection: setCollection,
    }),
    [
      collection,
      equippedTappo,
      equippedPaws,
      equippedTheme,
      activeThemeBackgroundUrl,
      themeMode,
      refreshShop,
    ],
  );

  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}

export function useShopLoadout() {
  return useContext(ShopContext);
}
