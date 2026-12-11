import { useContext, useEffect, useState } from 'react';
import { LocaleContext } from '../Locale';

export function TappoAvatar({
  avatarUrl,
  pose,
}: {
  avatarUrl?: string | null;
  pose?: 'left' | 'right' | 'celebrate';
}) {
  const [failedAvatar, setFailedAvatar] = useState<string>();
  const fallback = '/brand/mascot.webp';
  return (
    <span className="tappo-avatar" data-pose={pose} aria-hidden="true">
      <img
        src={avatarUrl && avatarUrl !== failedAvatar ? avatarUrl : fallback}
        onError={() => {
          if (avatarUrl) setFailedAvatar(avatarUrl);
        }}
        width="256"
        height="256"
        alt=""
      />
      <i />
      <i />
    </span>
  );
}

export function CountUp({ value }: { value: number }) {
  const locale = useContext(LocaleContext);
  const [shown, setShown] = useState(0);
  const format = new Intl.NumberFormat(locale);
  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reducedMotion.matches || value === 0) {
      setShown(value);
      return;
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const progress = Math.min(1, (now - start) / 650);
      setShown(Math.round(value * (1 - Math.pow(1 - progress, 3))));
      if (progress < 1 && !reducedMotion.matches) {
        frame = requestAnimationFrame(tick);
      } else {
        setShown(value);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return (
    <>
      <span aria-hidden="true">{format.format(shown)}</span>
      <span className="sr-only">{format.format(value)}</span>
    </>
  );
}
