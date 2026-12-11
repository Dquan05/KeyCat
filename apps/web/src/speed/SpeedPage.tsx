import { useEffect, useState } from 'react';
import {
  TbClock,
  TbHash,
  TbLetterCase,
  TbPlayerPlay,
  TbQuote,
  TbTrophy,
} from 'react-icons/tb';
import { Link, useNavigate } from 'react-router';
import { apiMessage, apiRequest, type Account } from '../auth/auth-api';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { PageHeading } from '../components/ui/PageHeading';
import { useT } from '../Locale';
import { startAttempt } from '../practice/practice-api';
import { deviceSupported, saveAttempt } from '../practice/PracticePages';

type Config = {
  id: string;
  practiceTargetId: string;
  mode: 'TIME' | 'WORDS';
  timeLimitSec: number | null;
  wordTarget: number | null;
  punctuationEnabled: boolean;
  numbersEnabled: boolean;
};

export function SpeedPage({ account }: { account: Account }) {
  const t = useT();
  const navigate = useNavigate();
  const [configs, setConfigs] = useState<Config[]>([]);
  const [mode, setMode] = useState<'TIME' | 'WORDS'>('TIME');
  const [preset, setPreset] = useState(60);
  const [punctuation, setPunctuation] = useState(false);
  const [numbers, setNumbers] = useState(false);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      setConfigs(
        (await apiRequest<{ items: Config[] }>('/speed-test/configs')).data
          .items,
      );
    } catch (cause) {
      setError(apiMessage(cause));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const available = configs.filter(
    (item) =>
      item.mode === mode &&
      item.punctuationEnabled === punctuation &&
      item.numbersEnabled === numbers,
  );
  const presets = [
    ...new Set(
      available.map((item) =>
        mode === 'TIME' ? item.timeLimitSec! : item.wordTarget!,
      ),
    ),
  ].sort((a, b) => a - b);
  const activePreset = presets.includes(preset) ? preset : presets[0];
  const selected = available.find(
    (item) =>
      (mode === 'TIME' ? item.timeLimitSec : item.wordTarget) === activePreset,
  );

  async function start() {
    if (!selected) return;
    setStarting(true);
    setError('');
    try {
      const attempt = await startAttempt(
        selected.practiceTargetId,
        mode === 'TIME' ? 'SPEED_TIME' : 'SPEED_WORDS',
      );
      saveAttempt(attempt, '/speed-test');
      navigate(`/practice/${attempt.attemptId}`);
    } catch (cause) {
      setError(apiMessage(cause));
    } finally {
      setStarting(false);
    }
  }

  return (
    <section className="page narrow">
      <PageHeading
        title={t('speed')}
        description={t('landingSpeed')}
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link to="/leaderboards">
              <TbTrophy size={16} aria-hidden="true" />
              {t('speedViewLeaderboard')}
            </Link>
          </Button>
        }
      />

      {loading && <p role="status">{t('loadingConfig')}</p>}
      {error && (
        <p className="notice notice-error" role="alert">
          {error}{' '}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void load()}
          >
            {t('retry')}
          </Button>
        </p>
      )}

      <Card className="kc-speed-config-card">
        <div className="kc-speed-section">
          <span className="kc-admin-field-label">{t('mode')}</span>
          <div className="kc-pill-group">
            <button
              type="button"
              disabled={loading || starting}
              className={`kc-pill-btn${mode === 'TIME' ? ' is-active' : ''}`}
              onClick={() => {
                setMode('TIME');
                setPreset(60);
              }}
            >
              <TbClock size={16} aria-hidden="true" />
              <span>{t('time')}</span>
            </button>
            <button
              type="button"
              disabled={loading || starting}
              className={`kc-pill-btn${mode === 'WORDS' ? ' is-active' : ''}`}
              onClick={() => {
                setMode('WORDS');
                setPreset(25);
              }}
            >
              <TbLetterCase size={16} aria-hidden="true" />
              <span>{t('words')}</span>
            </button>
          </div>
        </div>

        <div className="kc-speed-section">
          <span className="kc-admin-field-label">
            {mode === 'TIME' ? t('duration') : t('wordCount')}
          </span>
          <div className="kc-pill-group">
            {presets.map((value) => (
              <button
                key={value}
                type="button"
                disabled={loading || starting}
                className={`kc-pill-btn font-mono-typing${activePreset === value ? ' is-active' : ''}`}
                onClick={() => setPreset(value)}
              >
                {value} {mode === 'TIME' ? t('secondsUnit') : t('wordsUnit')}
              </button>
            ))}
          </div>
        </div>

        <div className="kc-speed-section">
          <span className="kc-admin-field-label">{t('options')}</span>
          <div className="kc-pill-group">
            <button
              type="button"
              disabled={loading || starting}
              aria-pressed={punctuation}
              className={`kc-pill-btn${punctuation ? ' is-active' : ''}`}
              onClick={() => setPunctuation((v) => !v)}
            >
              <TbQuote size={16} aria-hidden="true" />
              <span>{t('punctuation')}</span>
            </button>
            <button
              type="button"
              disabled={loading || starting}
              aria-pressed={numbers}
              className={`kc-pill-btn${numbers ? ' is-active' : ''}`}
              onClick={() => setNumbers((v) => !v)}
            >
              <TbHash size={16} aria-hidden="true" />
              <span>{t('numbers')}</span>
            </button>
          </div>
        </div>

        <p className="kc-admin-field-hint" style={{ margin: 0 }}>
          {t('speedRulesNote')}
        </p>

        {!loading && !selected && (
          <p className="empty-state">{t('noConfig')}</p>
        )}
        {!account.emailVerified && (
          <p className="notice notice-error">{t('verifyToStart')}</p>
        )}
        {!deviceSupported() && (
          <p className="notice notice-error">{t('unsupported')}</p>
        )}

        <Button
          type="button"
          variant="accent"
          size="lg"
          disabled={
            loading ||
            starting ||
            !selected ||
            !account.emailVerified ||
            !deviceSupported()
          }
          onClick={() => void start()}
        >
          <TbPlayerPlay size={18} aria-hidden="true" />
          {starting ? t('loading') : t('start')}
        </Button>
      </Card>
    </section>
  );
}
