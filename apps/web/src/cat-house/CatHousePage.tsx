import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  TbCat,
  TbCheck,
  TbPalette,
  TbPaw,
  TbUserCircle,
} from 'react-icons/tb';
import { apiMessage, apiRequest, type Account } from '../auth/auth-api';
import { useT, type CopyKey } from '../Locale';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { TappoAvatar } from './TappoAvatar';
import {
  useShopLoadout,
  type ShopCategory,
  type ShopCollection,
  type ShopItemDto,
} from './shop-context';

const legacyNames: Record<string, CopyKey> = {
  default: 'avatarDefault',
  mascot: 'avatarMascot',
  moon: 'avatarMoon',
  logo: 'avatarLogo',
  cloud: 'avatarCloud',
  star: 'avatarStar',
};

function ItemPreview({ item }: { item: ShopItemDto }) {
  const cfg = item.config;

  if (item.category === 'AVATAR') {
    const url = typeof cfg.imageUrl === 'string' ? cfg.imageUrl : '';
    return <TappoAvatar avatarUrl={url} />;
  }

  if (item.category === 'TAPPO') {
    const idleUrl = typeof cfg.idleUrl === 'string' ? cfg.idleUrl : '';
    const preset =
      cfg.preset === 'tabby' || cfg.preset === 'tuxedo' ? cfg.preset : 'mochi';
    if (idleUrl) {
      return (
        <div className="kc-shop-preview kc-shop-preview--cutout">
          <img src={idleUrl} alt="" />
        </div>
      );
    }
    return (
      <div className="kc-shop-preview kc-shop-preview--cutout" data-cat={preset}>
        <svg viewBox="0 0 120 96" className="w-20 h-16" fill="none" aria-hidden="true">
          <path
            d="M24 38 L28 14 L42 26 H78 L92 14 L96 38 C102 48, 100 66, 90 76 C80 86, 40 86, 30 76 C20 66, 18 48, 24 38 Z"
            fill="var(--cat-fur)"
            stroke="var(--cat-stroke)"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path d="M29 33 L32 21 L40 28 Z" fill="var(--cat-pad)" />
          <path d="M91 33 L88 21 L80 28 Z" fill="var(--cat-pad)" />
          <circle cx="46" cy="50" r="3.8" fill="#252E3F" />
          <circle cx="74" cy="50" r="3.8" fill="#252E3F" />
          <path
            d="M55 58 Q60 63 65 58"
            stroke="#D97335"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      </div>
    );
  }

  if (item.category === 'PAWS') {
    const leftUrl = typeof cfg.leftPawUrl === 'string' ? cfg.leftPawUrl : '';
    const rightUrl = typeof cfg.rightPawUrl === 'string' ? cfg.rightPawUrl : '';
    const preset =
      cfg.preset === 'tabby' || cfg.preset === 'tuxedo' ? cfg.preset : 'mochi';
    if (leftUrl || rightUrl) {
      return (
        <div className="kc-shop-preview kc-shop-preview--paws">
          {leftUrl && <img src={leftUrl} alt="" />}
          {rightUrl && <img src={rightUrl} alt="" />}
        </div>
      );
    }
    return (
      <div className="kc-shop-preview kc-shop-preview--paws" data-cat={preset}>
        {[0, 1].map((idx) => (
          <svg
            key={idx}
            viewBox="0 0 80 100"
            className="w-10 h-14"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M16 96 C15 62, 18 28, 30 20 C35 14, 45 14, 50 20 C62 28, 65 62, 64 96 Z"
              fill="var(--cat-fur)"
              stroke="var(--cat-stroke)"
              strokeWidth="2.4"
            />
            <ellipse cx="28" cy="36" rx="4" ry="5" fill="var(--cat-pad)" />
            <ellipse cx="40" cy="30" rx="4.2" ry="5.5" fill="var(--cat-pad)" />
            <ellipse cx="52" cy="36" rx="4" ry="5" fill="var(--cat-pad)" />
            <ellipse cx="40" cy="52" rx="10" ry="7" fill="var(--cat-pad)" />
          </svg>
        ))}
      </div>
    );
  }

  // THEME
  const bg = typeof cfg.background === 'string' ? cfg.background : '#f8fafc';
  const bgImg =
    typeof cfg.backgroundImageUrl === 'string'
      ? cfg.backgroundImageUrl.trim()
      : '';
  const surface = typeof cfg.surface === 'string' ? cfg.surface : '#ffffff';
  const accent = typeof cfg.accent === 'string' ? cfg.accent : '#F18F4C';
  const warm = typeof cfg.accentWarm === 'string' ? cfg.accentWarm : '#D97335';
  return (
    <div
      className="kc-shop-preview kc-shop-preview--theme"
      style={{
        backgroundColor: bg,
        backgroundImage: bgImg
          ? `linear-gradient(rgba(15,23,42,0.18), rgba(15,23,42,0.18)), url("${bgImg.replace(/"/g, '\\"')}")`
          : undefined,
        backgroundSize: bgImg ? 'cover' : undefined,
        backgroundPosition: bgImg ? 'center' : undefined,
        borderColor: surface,
      }}
    >
      <div className="kc-theme-swatch-card" style={{ background: surface }}>
        <span style={{ background: accent }} />
        <span style={{ background: warm }} />
      </div>
    </div>
  );
}

export function CatHousePage({
  onProfileUpdated,
}: {
  onProfileUpdated: (user: Account) => void;
}) {
  const t = useT();
  const { applyCollection, collection: sharedCollection } = useShopLoadout();
  const [collection, setCollection] = useState<ShopCollection>();
  const [activeCategory, setActiveCategory] = useState<ShopCategory>('AVATAR');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [action, setAction] = useState<string>();
  const [reload, setReload] = useState(0);
  const inFlight = useRef(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void apiRequest<ShopCollection>('/me/cat-house')
      .then(({ data }) => {
        if (active) {
          setCollection(data);
          applyCollection(data);
        }
      })
      .catch((cause) => {
        if (active) setError(apiMessage(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reload, applyCollection]);

  const allItems: ShopItemDto[] = collection?.items?.length
    ? collection.items
    : (collection?.avatars ?? []).map((avatar) => ({
        id: avatar.key,
        key: avatar.key,
        category: 'AVATAR' as const,
        name: legacyNames[avatar.key] ? t(legacyNames[avatar.key]) : avatar.name || avatar.key,
        description: '',
        price: avatar.price,
        config: { imageUrl: avatar.url },
        owned: avatar.owned,
      }));

  const categories: { key: ShopCategory; label: string; icon: typeof TbCat }[] =
    [
      { key: 'AVATAR', label: t('shopCategoryAvatar'), icon: TbUserCircle },
      { key: 'TAPPO', label: t('shopCategoryTappo'), icon: TbCat },
      { key: 'PAWS', label: t('shopCategoryPaws'), icon: TbPaw },
      { key: 'THEME', label: t('shopCategoryTheme'), icon: TbPalette },
    ];

  const visibleItems = allItems.filter(
    (item) => item.category === activeCategory,
  );
  const balance = sharedCollection?.balance ?? collection?.balance ?? 0;

  function isEquipped(item: ShopItemDto): boolean {
    if (!collection) return false;
    if (item.category === 'AVATAR') {
      const url = typeof item.config.imageUrl === 'string' ? item.config.imageUrl : '';
      return collection.avatarUrl === url;
    }
    if (item.category === 'TAPPO')
      return collection.equipped?.tappoKey === item.key;
    if (item.category === 'PAWS')
      return collection.equipped?.pawsKey === item.key;
    if (item.category === 'THEME')
      return collection.equipped?.themeKey === item.key;
    return false;
  }

  async function handleAction(item: ShopItemDto) {
    if (inFlight.current || !collection) return;
    inFlight.current = true;
    setAction(item.key);
    setError('');
    setNotice('');
    try {
      if (item.owned) {
        if (item.category === 'AVATAR' && !collection.items) {
          const url =
            typeof item.config.imageUrl === 'string'
              ? item.config.imageUrl
              : '';
          const { data } = await apiRequest<Account>('/me', {
            method: 'PATCH',
            body: { avatarUrl: url },
          });
          onProfileUpdated(data);
          const next = { ...collection, avatarUrl: data.avatarUrl ?? '' };
          setCollection(next);
          applyCollection(next);
          setNotice(t('avatarEquippedNotice'));
        } else {
          const { data } = await apiRequest<ShopCollection>(
            '/me/cat-house/equip',
            {
              method: 'PATCH',
              body: { category: item.category, key: item.key },
            },
          );
          setCollection(data);
          applyCollection(data);
          if (item.category === 'AVATAR') {
            const me = await apiRequest<Account>('/me');
            onProfileUpdated(me.data);
            setNotice(t('avatarEquippedNotice'));
          } else {
            setNotice(t('shopItemEquippedNotice'));
          }
        }
      } else {
        const endpoint =
          item.category === 'AVATAR' && !collection.items
            ? '/me/cat-house/avatars/' + encodeURIComponent(item.key) + '/redeem'
            : '/me/cat-house/items/' + encodeURIComponent(item.key) + '/redeem';
        const { data } = await apiRequest<ShopCollection>(endpoint, {
          method: 'POST',
        });
        setCollection(data);
        applyCollection(data);
        setNotice(
          item.category === 'AVATAR'
            ? t('avatarRedeemed')
            : t('shopItemRedeemedNotice'),
        );
      }
    } catch (cause) {
      setError(apiMessage(cause));
    } finally {
      inFlight.current = false;
      setAction(undefined);
    }
  }

  return (
    <section className="page cat-house">
      <h1 className="sr-only">{t('catHouse')}</h1>
      {loading && <p role="status">{t('loading')}</p>}
      {error && (
        <div className="notice notice-error" role="alert">
          {error}{' '}
          <Button
            type="button"
            variant="outline"
            disabled={loading || !!action}
            onClick={() => setReload((value) => value + 1)}
          >
            {t('retry')}
          </Button>
        </div>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {collection && (
        <>
          <div className="kc-shop-topbar">
            <Card className="cat-house__balance shop-balance-action">
              <img src="/brand/fish-coin.png" alt="" />
              <div>
                <span>{t('fishBalance')}</span>
                <strong className="font-mono-typing">
                  {balance} {t('fishCoins')}
                </strong>
              </div>
              <Button asChild variant="accent" size="sm"><Link to="/cat-house/payments">{t('payments')}</Link></Button>
            </Card>

            <div className="kc-shop-tabs" role="group" aria-label={t('catHouse')}>
              {categories.map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={activeCategory === key}
                  className={activeCategory === key ? 'is-active' : ''}
                  onClick={() => setActiveCategory(key)}
                >
                  <Icon size={17} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          {!visibleItems.length && <p className="empty-state">{t('shopEmptyCategory')}</p>}
          <div className="cat-house__collection">
            {visibleItems.map((item) => {
              const equipped = isEquipped(item);
              const shortfall = Math.max(0, item.price - balance);
              const affordable = shortfall === 0;
              const displayName =
                item.category === 'AVATAR' && legacyNames[item.key]
                  ? t(legacyNames[item.key])
                  : item.name;
              return (
                <Card
                  as="article"
                  spotlight
                  key={item.key}
                  className="cat-house__item"
                  data-equipped={equipped}
                >
                  <ItemPreview item={item} />
                  <h2>{displayName}</h2>
                  {item.description && (
                    <p className="kc-shop-desc">{item.description}</p>
                  )}
                  {!equipped && !item.owned && (
                    <p className="font-mono-typing">
                      {item.price} {t('fishCoins')}
                    </p>
                  )}
                  {equipped ? (
                    <span className="cat-house__equipped">
                      <TbCheck size={17} aria-hidden="true" />
                      {t('avatarEquipped')}
                    </span>
                  ) : !item.owned && !item.proLocked && !affordable ? (
                    <div className="shop-item-shortfall"><small>{t('shopMissingFish')} {shortfall} {t('fishCoins')}</small>
                    <Button asChild variant="outline" size="sm"><Link to="/cat-house/payments">{t('payments')}</Link></Button></div>
                  ) : (
                    <Button
                      type="button"
                      variant={item.owned ? 'outline' : 'accent'}
                      disabled={
                        !!action || loading || item.proLocked || (!item.owned && !affordable)
                      }
                      onClick={() => void handleAction(item)}
                    >
                      {t(
                        action === item.key
                          ? 'loading'
                          : item.proLocked
                            ? 'shopProOnly'
                            : item.owned
                            ? 'avatarEquip'
                            : affordable
                              ? 'avatarRedeem'
                              : 'fishInsufficient',
                      )}
                    </Button>
                  )}
                </Card>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
