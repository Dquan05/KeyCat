import type { ReactNode } from 'react';
import { HelpPopover } from './HelpPopover';

export function PageHeading({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  const hasControls = Boolean(description || actions);
  return (
    <header
      className={`page-heading${hasControls ? '' : ' page-heading--title-only'}`}
    >
      <div className="page-heading__title">
        <h1>{title}</h1>
        {description && <p className="lede page-heading__lede">{description}</p>}
      </div>
      {hasControls && (
        <div className="page-heading__actions">
          {description && (
            <HelpPopover title={title}>
              <p>{description}</p>
            </HelpPopover>
          )}
          {actions}
        </div>
      )}
    </header>
  );
}
