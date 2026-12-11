import { BadRequestException } from '@nestjs/common';

export type ShopCategory = 'AVATAR' | 'TAPPO' | 'PAWS' | 'THEME';

export type DefaultShopItem = {
  key: string;
  category: ShopCategory;
  name: string;
  description: string;
  price: number;
  sortOrder: number;
  configJson: Record<string, unknown>;
};

export const DEFAULT_SHOP_ITEMS: DefaultShopItem[] = [
  // AVATAR
  {
    key: 'default',
    category: 'AVATAR',
    name: 'Mặc định',
    description: 'Ảnh đại diện mặc định của tài khoản.',
    price: 0,
    sortOrder: 1,
    configJson: { imageUrl: '' },
  },
  {
    key: 'mascot',
    category: 'AVATAR',
    name: 'Mèo KeyCat',
    description: 'Linh vật KeyCat cổ điển.',
    price: 0,
    sortOrder: 2,
    configJson: { imageUrl: '/brand/mascot.webp' },
  },
  {
    key: 'moon',
    category: 'AVATAR',
    name: 'Mèo Trăng',
    description: 'Chú mèo ngắm trăng trên nền đêm.',
    price: 0,
    sortOrder: 3,
    configJson: { imageUrl: '/brand/moon-cat.webp' },
  },
  {
    key: 'logo',
    category: 'AVATAR',
    name: 'Huy hiệu KeyCat',
    description: 'Biểu tượng phím cơ dấu chân mèo.',
    price: 0,
    sortOrder: 4,
    configJson: { imageUrl: '/brand/ketycat-mark.png' },
  },
  {
    key: 'cloud',
    category: 'AVATAR',
    name: 'Mèo Mây',
    description: 'Avatar mèo mây bồng bềnh.',
    price: 30,
    sortOrder: 5,
    configJson: { imageUrl: '/brand/tappo-cloud.webp' },
  },
  {
    key: 'star',
    category: 'AVATAR',
    name: 'Mèo Sao',
    description: 'Avatar mèo sao lấp lánh.',
    price: 60,
    sortOrder: 6,
    configJson: { imageUrl: '/brand/tappo-star.webp' },
  },

  // TAPPO (interactive cutout companion cat)
  {
    key: 'tappo-mochi',
    category: 'TAPPO',
    name: 'Tappo Mochi Trắng',
    description: 'Mèo Tappo lông trắng má hồng gõ phím cùng bạn.',
    price: 0,
    sortOrder: 1,
    configJson: { preset: 'mochi' },
  },
  {
    key: 'tappo-tabby',
    category: 'TAPPO',
    name: 'Tappo Cam Vằn',
    description: 'Mèo Tappo cam vằn năng động với biểu cảm hào hứng.',
    price: 30,
    sortOrder: 2,
    configJson: { preset: 'tabby' },
  },
  {
    key: 'tappo-tuxedo',
    category: 'TAPPO',
    name: 'Tappo Tuxedo Đen',
    description: 'Mèo Tappo tuxedo đen tuyền lịch lãm.',
    price: 50,
    sortOrder: 3,
    configJson: { preset: 'tuxedo' },
  },

  // PAWS (typing paws overlay on 3D keyboard)
  {
    key: 'paws-mochi',
    category: 'PAWS',
    name: 'Chân Mèo Mochi',
    description: 'Đôi chân mèo trắng đệm hồng êm ái.',
    price: 0,
    sortOrder: 1,
    configJson: { preset: 'mochi' },
  },
  {
    key: 'paws-tabby',
    category: 'PAWS',
    name: 'Chân Mèo Cam Vằn',
    description: 'Đôi chân mèo mướp cam vằn nổi bật.',
    price: 25,
    sortOrder: 2,
    configJson: { preset: 'tabby' },
  },
  {
    key: 'paws-tuxedo',
    category: 'PAWS',
    name: 'Chân Mèo Tuxedo',
    description: 'Đôi chân mèo đen đi tất trắng.',
    price: 40,
    sortOrder: 3,
    configJson: { preset: 'tuxedo' },
  },

  // THEME (custom color palettes)
  {
    key: 'theme-daylight',
    category: 'THEME',
    name: 'Sáng · Mèo Trắng',
    description: 'Nền trắng xanh dịu mắt mặc định cho ban ngày.',
    price: 0,
    sortOrder: 1,
    configJson: {
      mode: 'light',
      background: '#f8fafc',
      surface: '#ffffff',
      surfaceMuted: '#f1f5f9',
      text: '#334155',
      accent: '#2563eb',
      accentWarm: '#dc6b51',
    },
  },
  {
    key: 'theme-nightsky',
    category: 'THEME',
    name: 'Tối · Mèo Đen',
    description: 'Không gian xanh đêm sâu chuẩn KeyCat.',
    price: 0,
    sortOrder: 2,
    configJson: {
      mode: 'dark',
      background: '#0b1220',
      surface: '#172638',
      surfaceMuted: '#1e3148',
      text: '#e2e8f0',
      accent: '#3b82f6',
      accentWarm: '#dc6b51',
    },
  },
  {
    key: 'theme-sakura',
    category: 'THEME',
    name: 'Mèo Hoa Anh Đào',
    description: 'Tông hồng phấn ấm áp và chữ nâu đậm dịu mắt.',
    price: 40,
    sortOrder: 3,
    configJson: {
      mode: 'light',
      background: '#fff5f7',
      surface: '#ffffff',
      surfaceMuted: '#ffe4ea',
      text: '#4a2534',
      accent: '#e11d48',
      accentWarm: '#f97316',
    },
  },
  {
    key: 'theme-emerald-night',
    category: 'THEME',
    name: 'Rừng Đêm Ngọc Lục',
    description: 'Giao diện tối tông lục bảo kết hợp điểm nhấn vàng hổ phách.',
    price: 50,
    sortOrder: 4,
    configJson: {
      mode: 'dark',
      background: '#071715',
      surface: '#0f2824',
      surfaceMuted: '#173832',
      text: '#e6f4f1',
      accent: '#10b981',
      accentWarm: '#f59e0b',
    },
  },
];

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function cleanUrl(value: unknown, field: string, optional = true): string {
  if (value === undefined || value === null || value === '') {
    if (optional) return '';
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: `${field} is required`,
    });
  }
  if (typeof value !== 'string') {
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: `${field} must be a string`,
    });
  }
  const trimmed = value.trim();
  if (
    trimmed !== '' &&
    !trimmed.startsWith('/') &&
    !trimmed.startsWith('https://') &&
    !trimmed.startsWith('http://')
  ) {
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: `${field} must be a relative path or http(s) URL`,
    });
  }
  if (trimmed.length > 500) {
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: `${field} is too long`,
    });
  }
  return trimmed;
}

function cleanColor(value: unknown, fallback: string, field: string): string {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'string' || !HEX_COLOR.test(value.trim())) {
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: `${field} must be a 6-digit hex color`,
    });
  }
  return value.trim().toLowerCase();
}

export function validateShopConfig(
  category: ShopCategory,
  raw: unknown,
): Record<string, unknown> {
  const input =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  if (category === 'AVATAR') {
    return {
      imageUrl: cleanUrl(input.imageUrl, 'imageUrl', true),
    };
  }

  if (category === 'PAWS') {
    const preset =
      input.preset === 'mochi' ||
      input.preset === 'tabby' ||
      input.preset === 'tuxedo'
        ? input.preset
        : undefined;
    const leftPawUrl = cleanUrl(input.leftPawUrl, 'leftPawUrl', true);
    const rightPawUrl = cleanUrl(input.rightPawUrl, 'rightPawUrl', true);
    return {
      ...(preset ? { preset } : {}),
      ...(leftPawUrl ? { leftPawUrl } : {}),
      ...(rightPawUrl ? { rightPawUrl } : {}),
    };
  }

  if (category === 'TAPPO') {
    const preset =
      input.preset === 'mochi' ||
      input.preset === 'tabby' ||
      input.preset === 'tuxedo'
        ? input.preset
        : undefined;
    const idleUrl = cleanUrl(input.idleUrl, 'idleUrl', true);
    const leftTapUrl = cleanUrl(input.leftTapUrl, 'leftTapUrl', true);
    const rightTapUrl = cleanUrl(input.rightTapUrl, 'rightTapUrl', true);
    const excitedUrl = cleanUrl(input.excitedUrl, 'excitedUrl', true);
    const errorUrl = cleanUrl(input.errorUrl, 'errorUrl', true);
    return {
      ...(preset ? { preset } : {}),
      ...(idleUrl ? { idleUrl } : {}),
      ...(leftTapUrl ? { leftTapUrl } : {}),
      ...(rightTapUrl ? { rightTapUrl } : {}),
      ...(excitedUrl ? { excitedUrl } : {}),
      ...(errorUrl ? { errorUrl } : {}),
    };
  }

  // THEME
  const mode = input.mode === 'dark' ? 'dark' : 'light';
  const dark = mode === 'dark';
  const backgroundImageUrl = cleanUrl(
    input.backgroundImageUrl,
    'backgroundImageUrl',
    true,
  );
  return {
    mode,
    background: cleanColor(
      input.background,
      dark ? '#0b1220' : '#f8fafc',
      'background',
    ),
    surface: cleanColor(input.surface, dark ? '#172638' : '#ffffff', 'surface'),
    surfaceMuted: cleanColor(
      input.surfaceMuted,
      dark ? '#1e3148' : '#f1f5f9',
      'surfaceMuted',
    ),
    text: cleanColor(input.text, dark ? '#e2e8f0' : '#334155', 'text'),
    accent: cleanColor(input.accent, dark ? '#3b82f6' : '#2563eb', 'accent'),
    accentWarm: cleanColor(input.accentWarm, '#dc6b51', 'accentWarm'),
    ...(backgroundImageUrl ? { backgroundImageUrl } : {}),
  };
}
