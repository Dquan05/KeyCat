import { useContext, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { TbArrowLeft, TbRefresh } from 'react-icons/tb';
import { apiMessage, apiRequest } from '../auth/auth-api';
import { Button } from '../components/ui/Button';
import { LocaleContext, useT } from '../Locale';
import { useShopLoadout } from './shop-context';

type Pack = {
  key: string;
  title: string;
  amount: number;
  fish: number;
  proDays: number;
};
type Order = {
  id: string;
  amount: number;
  fish: number;
  status: string;
  checkoutUrl: string | null;
  createdAt: string;
  provider: string;
};
type Entry = {
  id: string;
  entryType: string;
  referenceId?: string;
  delta: number;
  createdAt: string;
};
type List<T> = { items: T[]; next: string | null };
const money = (amount: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(
    amount,
  );
const checkoutKey = 'keycat-returning-checkout';

function savedCheckout(orderId?: string | null) {
  try {
    if (orderId === undefined) return sessionStorage.getItem(checkoutKey);
    if (orderId === null) sessionStorage.removeItem(checkoutKey);
    else sessionStorage.setItem(checkoutKey, orderId);
  } catch {
    /* Order history also works without browser storage. */
  }
  return null;
}

export function PaymentsPage() {
  const t = useT();
  const locale = useContext(LocaleContext);
  const { applyBalance, collection } = useShopLoadout();
  const number = new Intl.NumberFormat(locale);
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const [orders, setOrders] = useState<List<Order>>({ items: [], next: null });
  const [ledger, setLedger] = useState<List<Entry>>({ items: [], next: null });
  const [packages, setPackages] = useState<Pack[]>([]);
  const [provider, setProvider] = useState<string | null>(null);
  const [balance, setBalance] = useState(0);
  const [proUntil, setProUntil] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [confirmed, setConfirmed] = useState<Order>();
  const [reviewOrder, setReviewOrder] = useState<string>();
  const [initialCheckout] = useState(() => savedCheckout());
  const [revision, setRevision] = useState(0);
  const keys = useRef(new Map<string, string>());
  const inFlight = useRef(false);
  const pendingPanel = useRef<HTMLElement>(null);
  const checkedOrder = useRef(initialCheckout);
  const orderPath = '/payments/orders';
  const ledgerPath = '/payments/ledger';
  const waiting = orders.items.some(({ status }) => status === 'PENDING');
  useEffect(() => {
    if (reviewOrder && pendingPanel.current) {
      pendingPanel.current.focus();
      setReviewOrder(undefined);
    }
  }, [reviewOrder]);

  function trackCheckout(id: string) {
    checkedOrder.current = id;
    savedCheckout(id);
  }

  useEffect(() => {
    if ((!waiting && !checkedOrder.current) || busy) return;
    const timer = window.setInterval(() => {
      if (!document.hidden && (waiting || checkedOrder.current))
        setRevision((value) => value + 1);
    }, 8000);
    return () => window.clearInterval(timer);
  }, [waiting, busy]);

  useEffect(() => {
    if (loaded && collection && collection.balance !== balance)
      setRevision((current) => current + 1);
  }, [balance, collection, loaded]);

  useEffect(() => {
    let active = true;
    setError('');
    void Promise.all([
      apiRequest<{ items: Order[] }>(orderPath),
      apiRequest<{ items: Pack[]; provider: string | null }>(
        '/payments/packages',
      ),
      apiRequest<{ items: Entry[]; balance: number; proUntil?: string }>(
        ledgerPath,
      ),
    ])
      .then(([order, catalog, account]) => {
        if (!active) return;
        setOrders({
          items: order.data.items,
          next: order.meta.nextCursor ?? null,
        });
        setPackages(catalog.data.items);
        setProvider(catalog.data.provider);
        setLedger({
          items: account.data.items,
          next: account.meta.nextCursor ?? null,
        });
        setBalance(account.data.balance);
        applyBalance(account.data.balance);
        setProUntil(account.data.proUntil);
        const returned = order.data.items.find(
          ({ id }) => id === checkedOrder.current,
        );
        if (
          returned &&
          returned.status !== 'PENDING' &&
          (returned.status !== 'PAID' ||
            returned.fish === 0 ||
            account.data.items.some(
              (entry) =>
                entry.entryType === 'PAYMENT_TOPUP' &&
                entry.referenceId === returned.id,
            ))
        ) {
          if (returned.status === 'PAID') setConfirmed(returned);
          checkedOrder.current = null;
          savedCheckout(null);
        }
        setLoaded(true);
      })
      .catch((cause) => {
        if (active) setError(apiMessage(cause));
      });
    return () => {
      active = false;
    };
  }, [applyBalance, revision]);

  async function action(fn: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (cause) {
      setError(apiMessage(cause));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function buy(pack: Pack) {
    return action(async () => {
      const key = keys.current.get(pack.key) ?? crypto.randomUUID();
      keys.current.set(pack.key, key);
      const { data } = await apiRequest<Order>(orderPath, {
        method: 'POST',
        idempotencyKey: key,
        body: { packageKey: pack.key },
      });
      if (data.checkoutUrl && data.provider !== 'sandbox') {
        trackCheckout(data.id);
        window.location.assign(data.checkoutUrl);
      } else if (data.status === 'PENDING') setReviewOrder(data.id);
      setOrders((current) => ({
        ...current,
        items: [data, ...current.items.filter((row) => row.id !== data.id)],
      }));
      if (data.status !== 'PENDING' || data.provider === 'sandbox')
        keys.current.delete(pack.key);
    });
  }

  function more<T>(
    path: string,
    cursor: string,
    set: React.Dispatch<React.SetStateAction<List<T>>>,
  ) {
    return action(async () => {
      const { data, meta } = await apiRequest<{ items: T[] }>(
        `${path}${path.includes('?') ? '&' : '?'}cursor=${encodeURIComponent(cursor)}`,
      );
      set((current) => ({
        items: [...current.items, ...data.items],
        next: meta.nextCursor ?? null,
      }));
    });
  }

  const label = (status: string) =>
    ({
      PENDING: t('paymentPending'),
      PAID: t('paymentPaid'),
      CANCELLED: t('paymentCancelled'),
      EXPIRED: t('paymentExpired'),
      LESSON_PASS: t('lessons'),
      SHOP_REDEEM: t('catHouse'),
      DAILY_STREAK: t('paymentStreak'),
      DUEL_COMPLETION: t('paymentDuelCompletion'),
      PAYMENT_TOPUP: t('paymentTopUp'),
      REWARD_CODE: t('rewardCodes'),
      SPEED_RECORD: t('paymentSpeedRecord'),
    })[status] ?? status;

  const pendingOrders = orders.items.filter(
    ({ status }) => status === 'PENDING',
  );
  const settledOrders = orders.items.filter(
    ({ status }) => status !== 'PENDING',
  );
  const fishPacks = packages.filter(({ proDays }) => proDays === 0);
  const proPacks = packages.filter(({ proDays }) => proDays > 0);

  function packList(items: Pack[]) {
    return (
      <ul className="payment-packs">
        {items.map((pack) => (
          <li className="card payment-pack" key={pack.key}>
            {pack.fish > 0 && <img src="/brand/fish-coin.png" alt="" />}
            <h3>{pack.title}</h3>
            {pack.fish > 0 && (
              <strong>
                {number.format(pack.fish)} {t('fishCoins')}
              </strong>
            )}
            {pack.proDays > 0 && (
              <span>
                {number.format(pack.proDays)} {t('paymentProDays')}
              </span>
            )}
            <Button
              type="button"
              disabled={busy}
              onClick={() => void buy(pack)}
            >
              {t('paymentBuy')} · {money(pack.amount)}
            </Button>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section className="page payments-page">
      <h1 className="sr-only">{t('payments')}</h1>
      {!loaded && !error && <p role="status">{t('loading')}</p>}
      {error && (
        <p role="alert" className="notice notice-error">
          {error}{' '}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => setRevision((value) => value + 1)}
          >
            {t('paymentCheckStatus')}
          </Button>
        </p>
      )}
      {loaded && (
        <>
          <div className="card payments-balance shop-balance-action">
            <img src="/brand/fish-coin.png" alt="" />
            <div>
              <span>{t('fishBalance')}</span>
              <strong>
                {number.format(collection?.balance ?? balance)} {t('fishCoins')}
              </strong>
            </div>
            {proUntil && new Date(proUntil) > new Date() && (
              <span>KeyCat Pro · {date.format(new Date(proUntil))}</span>
            )}
            <Button asChild variant="outline" size="sm">
              <Link to="/cat-house">
                <TbArrowLeft size={16} aria-hidden="true" />
                {t('catHouse')}
              </Link>
            </Button>
          </div>
          {provider === 'sandbox' && (
            <p className="notice payment-sandbox" role="status">
              {t('paymentSandbox')}
            </p>
          )}
          {confirmed && (
            <p className="notice" role="status">
              {t('paymentPaid')}
              {confirmed.fish > 0
                ? ` · +${number.format(confirmed.fish)} ${t('fishCoins')}`
                : ''}
            </p>
          )}
          {pendingOrders.length > 0 && (
            <section
              className="card payment-pending"
              tabIndex={-1}
              ref={pendingPanel}
              aria-labelledby="payment-pending-heading"
            >
              <div className="payment-section-heading">
                <h2 id="payment-pending-heading">{t('paymentPendingOrder')}</h2>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => setRevision((current) => current + 1)}
                >
                  <TbRefresh size={16} aria-hidden="true" />
                  {t('paymentCheckStatus')}
                </Button>
              </div>
              <ul className="payment-records">
                {pendingOrders.map((row) => (
                  <li key={row.id}>
                    <div>
                      <strong>
                        {money(row.amount)}
                        {row.fish > 0
                          ? ` · ${number.format(row.fish)} ${t('fishCoins')}`
                          : ''}
                      </strong>
                      <small>{date.format(new Date(row.createdAt))}</small>
                    </div>
                    {row.provider === 'sandbox' && row.checkoutUrl && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          void action(async () => {
                            trackCheckout(row.id);
                            await apiRequest(
                              `${orderPath}/${row.id}/sandbox-complete`,
                              { method: 'POST' },
                            );
                            setRevision((current) => current + 1);
                          })
                        }
                      >
                        {t('paymentSimulate')}
                      </Button>
                    )}
                    {row.provider === 'payos' && row.checkoutUrl && (
                      <Button asChild size="sm">
                        <a
                          href={row.checkoutUrl}
                          onClick={() => trackCheckout(row.id)}
                        >
                          {t('paymentContinue')}
                        </a>
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section>
            <h2>{t('paymentPacks')}</h2>
            {fishPacks.length ? (
              packList(fishPacks)
            ) : (
              <p>{t('paymentNoPackages')}</p>
            )}
          </section>
          {proPacks.length > 0 && (
            <section>
              <h2>{t('paymentChoosePro')}</h2>
              {packList(proPacks)}
            </section>
          )}
        </>
      )}
      {loaded && (
        <>
          <h2>{t('paymentOrders')}</h2>
          {settledOrders.length ? (
            <ul className="template-list">
              {settledOrders.map((row) => (
                <li key={row.id} className="card template-row">
                  <div>
                    <strong>
                      {money(row.amount)}
                      {row.fish > 0 &&
                        ` · ${number.format(row.fish)} ${t('fishCoins')}`}
                    </strong>
                    <p>
                      {date.format(new Date(row.createdAt))} ·{' '}
                      <span className="payment-status" data-status={row.status}>
                        {label(row.status)}
                      </span>
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p>{t('paymentEmpty')}</p>
          )}
        </>
      )}
      {loaded && orders.next && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => void more(orderPath, orders.next!, setOrders)}
        >
          {t('viewMore')}
        </Button>
      )}
      {loaded && (
        <>
          <h2>{t('paymentHistory')}</h2>
          {ledger.items.length ? (
            <ul className="template-list">
              {ledger.items.map((row) => (
                <li className="card template-row" key={row.id}>
                  <div>
                    {label(row.entryType)}
                    <p>{new Date(row.createdAt).toLocaleString()}</p>
                  </div>
                  <strong>
                    {row.delta > 0 ? '+' : ''}
                    {number.format(row.delta)} {t('fishCoins')}
                  </strong>
                </li>
              ))}
            </ul>
          ) : (
            <p>{t('paymentEmpty')}</p>
          )}
          {ledger.next && (
            <Button
              disabled={busy}
              onClick={() => void more(ledgerPath, ledger.next!, setLedger)}
            >
              {t('viewMore')}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
