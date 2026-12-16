import * as Dialog from '@radix-ui/react-dialog';
import { useContext, useState, type FormEvent } from 'react';
import { TbGift, TbX } from 'react-icons/tb';
import { apiRequest } from '../auth/auth-api';
import { Button } from '../components/ui/Button';
import { LocaleContext, useT } from '../Locale';
import { useShopLoadout } from './shop-context';
import { rewardCodeMessage } from './reward-codes-api';

function RedeemForm() {
  const t = useT();
  const locale = useContext(LocaleContext);
  const { applyBalance, collection, refreshShop } = useShopLoadout();
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [credited, setCredited] = useState<number | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError('');
    setCredited(null);
    try {
      const { data } = await apiRequest<{ fish: number; balance: number }>(
        '/me/cat-house/reward-codes/redeem',
        {
          method: 'POST',
          body: { code: code.trim() },
        },
      );
      applyBalance(data.balance);
      if (!collection) void refreshShop();
      setCredited(data.fish);
      setCode('');
    } catch (cause) {
      setError(rewardCodeMessage(cause, t));
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="reward-code-form" onSubmit={submit}>
      <label htmlFor="reward-code-value">{t('rewardCodeInput')}</label>
      <input
        id="reward-code-value"
        autoComplete="off"
        spellCheck={false}
        value={code}
        onChange={(event) => {
          setCode(event.target.value.toUpperCase());
          setError('');
          setCredited(null);
        }}
        pattern="[A-Z0-9][A-Z0-9\-]{3,39}"
        maxLength={40}
        aria-invalid={!!error}
        required
      />
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {credited !== null && (
        <p className="notice" role="status">
          {t('rewardCodeCredited')} · +
          {new Intl.NumberFormat(locale).format(credited)} {t('fishCoins')}
        </p>
      )}
      <Button type="submit" disabled={pending || !code}>
        {t('rewardCodeConfirm')}
      </Button>
    </form>
  );
}

export function RewardCodeDialog({
  open,
  onOpenChange,
  restoreFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  restoreFocus: () => void;
}) {
  const t = useT();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="sheet-overlay" />
        <Dialog.Content
          className="reward-code-dialog"
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            restoreFocus();
          }}
        >
          <header>
            <Dialog.Title>
              <TbGift aria-hidden="true" /> {t('redeemRewardCode')}
            </Dialog.Title>
            <Dialog.Close asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t('closeMenu')}
              >
                <TbX size={20} />
              </Button>
            </Dialog.Close>
          </header>
          <RedeemForm />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
