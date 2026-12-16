import { NavLink, Outlet } from 'react-router';
import { TbClipboardCheck, TbStopwatch } from 'react-icons/tb';
import { useT } from '../Locale';
import './typing-check.css';

export function TypingCheckLayout() {
  const t = useT();
  return (
    <div className="page typing-check-page">
      <h1 className="sr-only">{t('typingCheck')}</h1>
      <nav className="typing-check-navigation" aria-label={t('typingCheck')}>
        <NavLink to="/speed-test" end>
          <TbStopwatch size={18} aria-hidden="true" />
          {t('typingCheckSpeed')}
        </NavLink>
        <NavLink to="/typing-assessment" end>
          <TbClipboardCheck size={18} aria-hidden="true" />
          {t('typingCheckAssessment')}
        </NavLink>
      </nav>
      <Outlet />
    </div>
  );
}
