import {
  useContext,
  useEffect,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Download, FileUp } from 'lucide-react';
import { ApiError, apiMessage, apiRequest } from '../auth/auth-api';
import { Button } from '../components/ui/Button';
import { useToast } from '../components/ui/Toast';
import { LocaleContext, useT } from '../Locale';
import {
  AdminCollapsibleSection,
  AdminDataTable,
  AdminDialogFooter,
  AdminEditableRow,
  AdminFormModal,
  AdminPageToolbar,
  AdminSlideOverDrawer,
  AdminTableEditAction,
} from './admin-ui';
import './admin-duel-banks.css';

const path = '/admin/duel-banks';
const languageNames = { vi: 'Tiếng Việt', en: 'English' };
const languages = ['vi', 'en'] as const;
const difficulties = ['easy', 'medium', 'hard'] as const;
const examples = {
  vi: {
    easy: 'mèo',
    medium: 'Mèo nằm bên cửa sổ nhìn mưa rơi.',
    hard: 'Mèo_2026!',
  },
  en: {
    easy: 'cat',
    medium: 'The cat sits by the window and watches the rain.',
    hard: 'Cat_2026!',
  },
};

type BankId = {
  language: (typeof languages)[number];
  difficulty: (typeof difficulties)[number];
};
type Bank = BankId & { entries: string[]; revision: number };
type Preview = BankId & { added: number; duplicates: number };
type Copy = (vi: string, en: string) => string;

const bankKey = ({ language, difficulty }: BankId) =>
  `${language}-${difficulty}`;

function downloadBank({ language, difficulty, entries }: Bank) {
  const contents = JSON.stringify(
    { banks: [{ language, difficulty, entries }] },
    null,
    2,
  );
  const url = URL.createObjectURL(
    new Blob([contents], { type: 'application/json;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = `keycat-${bankKey({ language, difficulty })}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export function AdminDuelBanksPage() {
  const english = useContext(LocaleContext) === 'en';
  const copy: Copy = (vi, en) => (english ? en : vi);
  const t = useT();
  const [banks, setBanks] = useState<Bank[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [collapsed, setCollapsed] = useState({ vi: false, en: false });

  const levels = {
    easy: {
      name: copy('Dễ', 'Easy'),
      kind: copy('Từ đơn', 'Single words'),
      unit: copy('từ', 'words'),
      rule: copy(
        'Mỗi dòng là một từ viết thường, tối đa 24 ký tự.',
        'Use one lowercase word per line, up to 24 characters.',
      ),
    },
    medium: {
      name: copy('Trung bình', 'Medium'),
      kind: copy('Đoạn văn', 'Passages'),
      unit: copy('đoạn', 'passages'),
      rule: copy(
        'Mỗi dòng là một đoạn văn từ 30 đến 400 ký tự.',
        'Use one passage of 30 to 400 characters per line.',
      ),
    },
    hard: {
      name: copy('Khó', 'Hard'),
      kind: copy('Chuỗi ký tự', 'Character strings'),
      unit: copy('chuỗi', 'strings'),
      rule: copy(
        'Mỗi dòng là một chuỗi tối đa 28 ký tự, không có khoảng trắng.',
        'Use one string per line, up to 28 characters with no whitespace.',
      ),
    },
  };
  const label = (bank: BankId) =>
    `${languageNames[bank.language]} · ${levels[bank.difficulty].name}`;

  useEffect(() => {
    let active = true;
    void apiRequest<{ banks: Bank[] }>(path)
      .then(({ data }) => {
        if (active) setBanks(data.banks);
      })
      .catch((cause) => {
        if (active) setLoadError(apiMessage(cause));
      });
    return () => {
      active = false;
    };
  }, [loadAttempt]);

  return (
    <section className="page admin-page">
      <AdminPageToolbar title={t('adminDuelBanks')} />
      {loadError && (
        <div className="card duel-bank-panel">
          <p className="notice notice-error" role="alert">
            {loadError}
          </p>
          <div>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setLoadError('');
                setLoadAttempt((attempt) => attempt + 1);
              }}
            >
              {copy('Thử lại', 'Retry')}
            </Button>
          </div>
        </div>
      )}
      {!banks && !loadError && (
        <p className="kc-admin-table-card kc-admin-table__empty" role="status">
          {t('loading')}
        </p>
      )}
      {banks?.length === 0 && (
        <p className="kc-admin-table-card kc-admin-table__empty" role="status">
          {copy('Chưa có bộ đề.', 'No prompt banks available.')}
        </p>
      )}
      {banks && banks.length > 0 && (
        <div className="kc-chapter-stack">
          {languages.map((language) => {
            const rows = difficulties.flatMap((difficulty) =>
              banks.filter(
                (bank) =>
                  bank.language === language && bank.difficulty === difficulty,
              ),
            );
            if (!rows.length) return null;
            return (
              <AdminCollapsibleSection
                key={language}
                title={languageNames[language]}
                badge={<span aria-hidden="true">{language.toUpperCase()}</span>}
                count={rows.length}
                open={!collapsed[language]}
                onToggle={() =>
                  setCollapsed((previous) => ({
                    ...previous,
                    [language]: !previous[language],
                  }))
                }
              >
                <AdminDataTable
                  className="duel-bank-table"
                  aria-label={copy(
                    `Bộ đề ${languageNames[language]}`,
                    `Prompt banks · ${languageNames[language]}`,
                  )}
                >
                  <thead>
                    <tr>
                      <th scope="col" className="duel-bank-difficulty">
                        {copy('Độ khó', 'Difficulty')}
                      </th>
                      <th scope="col" className="duel-bank-kind">
                        {copy('Loại nội dung', 'Content type')}
                      </th>
                      <th scope="col" className="duel-bank-published">
                        {copy('Đã xuất bản', 'Published')}
                      </th>
                      <th scope="col" className="duel-bank-table-actions">
                        {copy('Thao tác', 'Actions')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((bank) => (
                      <DuelBankRow
                        key={bankKey(bank)}
                        bank={bank}
                        copy={copy}
                        title={label(bank)}
                        editLabel={t('adminEdit')}
                        level={levels[bank.difficulty]}
                        onUpdate={setBanks}
                      />
                    ))}
                  </tbody>
                </AdminDataTable>
              </AdminCollapsibleSection>
            );
          })}
        </div>
      )}
    </section>
  );
}

function DuelBankRow({
  bank,
  copy,
  title,
  editLabel,
  level: { name, kind, rule, unit },
  onUpdate,
}: {
  bank: Bank;
  copy: Copy;
  title: string;
  editLabel: string;
  level: { name: string; kind: string; rule: string; unit: string };
  onUpdate: (banks: Bank[]) => void;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const published = bank.entries.join('\n');
  const [text, setText] = useState(published);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dismissHint, setDismissHint] = useState(false);
  const changed = text !== published;
  const entriesId = `duel-bank-entries-${bankKey(bank)}`;
  const formId = `duel-bank-form-${bankKey(bank)}`;
  const rulesId = `duel-bank-rules-${bankKey(bank)}`;
  const entries = text
    .split(/\r?\n/)
    .map((line, index) => ({ value: line.trim(), line: index + 1 }))
    .filter(({ value }) => Boolean(value));
  const invalidCount = entries.length < 1 || entries.length > 500;

  function changeOpen(next: boolean) {
    if (busy) return;
    if (!next && changed) {
      setDismissHint(true);
      return;
    }
    if (next) {
      setText(published);
      setError('');
      setDismissHint(false);
    }
    setOpen(next);
  }

  async function publish(event: FormEvent) {
    event.preventDefault();
    if (busy || !changed || invalidCount) return;
    setBusy(true);
    setError('');
    try {
      const { language, difficulty, revision } = bank;
      const { data } = await apiRequest<{ banks: Bank[] }>(path, {
        method: 'PATCH',
        body: {
          language,
          difficulty,
          revision,
          entries: entries.map(({ value }) => value),
        },
      });
      setOpen(false);
      onUpdate(data.banks);
      toast.success(copy('Đã xuất bản bộ đề.', 'Prompt bank published.'));
    } catch (cause) {
      const invalidEntry =
        cause instanceof ApiError && cause.code === 'DUEL_INVALID'
          ? /^Invalid entry (\d+)/.exec(cause.message)
          : null;
      const line = invalidEntry
        ? entries[Number(invalidEntry[1]) - 1]?.line
        : undefined;
      if (line) {
        setError(
          copy(
            `Dòng ${line} không đúng định dạng của bộ đề.`,
            `Line ${line} does not match this bank’s format.`,
          ),
        );
      } else if (cause instanceof ApiError && cause.code === 'DUEL_CONFLICT') {
        setError(
          copy(
            'Bộ đề đã được cập nhật ở nơi khác. Hãy sao chép nội dung đang soạn rồi tải lại trang để lấy phiên bản mới.',
            'This bank was updated elsewhere. Copy your draft, then reload the page to get the latest version.',
          ),
        );
      } else {
        setError(apiMessage(cause));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminEditableRow onEdit={() => changeOpen(true)}>
      <th scope="row">
        <button
          type="button"
          className="kc-admin-table__title-btn"
          onClick={() => changeOpen(true)}
        >
          {name}
        </button>
        {bank.entries[0] && (
          <span
            className="kc-admin-list-sub font-mono-typing duel-bank-sample"
            lang={bank.language}
          >
            {bank.entries[0]}
          </span>
        )}
      </th>
      <td className="duel-bank-kind">
        <span className="kc-admin-id-pill">{kind}</span>
      </td>
      <td className="duel-bank-count">
        {bank.entries.length} {unit}
      </td>
      <td>
        <div className="duel-bank-actions duel-bank-table-actions">
          <DuelBankImport
            bank={bank}
            bankLabel={title}
            copy={copy}
            onImport={(updated) => {
              onUpdate(updated);
              toast.success(
                copy(
                  `Đã nhập và xuất bản các mục mới cho bộ ${title}.`,
                  `New entries imported and published for ${title}.`,
                ),
              );
            }}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="duel-bank-json"
            aria-label={copy(`Xuất bộ ${title}`, `Export ${title}`)}
            title={copy('Xuất bộ này', 'Export this bank')}
            onClick={() => downloadBank(bank)}
          >
            <Download size={16} aria-hidden="true" />
            <span className="duel-bank-json-label">
              {copy('Xuất', 'Export')}
            </span>
          </Button>
          <AdminSlideOverDrawer
            open={open}
            onOpenChange={changeOpen}
            title={title}
            closeLabel={copy('Đóng', 'Close')}
            footer={
              <>
                <p className="duel-bank-hint duel-bank-editor-note">
                  {copy(
                    'Thay đổi áp dụng cho các trận tạo sau khi xuất bản.',
                    'Changes apply to duels created after publishing.',
                  )}
                </p>
                <Button
                  type="submit"
                  form={formId}
                  variant="accent"
                  disabled={busy || !changed || invalidCount}
                >
                  {busy
                    ? copy('Đang xuất bản…', 'Publishing…')
                    : copy('Xuất bản bộ đề', 'Publish bank')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setOpen(false)}
                >
                  {changed
                    ? copy('Bỏ thay đổi', 'Discard edits')
                    : copy('Đóng', 'Close')}
                </Button>
              </>
            }
            trigger={
              <AdminTableEditAction
                label={editLabel}
                aria-label={`${editLabel}: ${title}`}
              />
            }
          >
            <form id={formId} className="duel-bank-editor" onSubmit={publish}>
              {error && (
                <p className="notice notice-error" role="alert">
                  {error}
                </p>
              )}
              <div className="kc-drawer-section duel-bank-input">
                <div className="kc-admin-label-row">
                  <label htmlFor={entriesId}>
                    {copy('Nội dung bộ đề', 'Prompt entries')}
                  </label>
                  <span className="kc-admin-id-pill font-mono-typing">
                    {entries.length}/500 {unit}
                  </span>
                </div>
                <div id={rulesId} className="duel-bank-hint">
                  <p>
                    {rule}{' '}
                    {bank.language === 'en' &&
                      copy(
                        'Chỉ dùng ký tự ASCII.',
                        'Use ASCII characters only.',
                      )}
                  </p>
                  <p>
                    {copy('Ví dụ', 'Example')}{' '}
                    <code lang={bank.language}>
                      {examples[bank.language][bank.difficulty]}
                    </code>
                  </p>
                </div>
                <textarea
                  id={entriesId}
                  className="font-mono-typing"
                  aria-describedby={rulesId}
                  lang={bank.language}
                  spellCheck={false}
                  rows={12}
                  readOnly={busy}
                  value={text}
                  onChange={(event) => {
                    setText(event.target.value);
                    setError('');
                  }}
                />
                {changed && invalidCount && (
                  <p className="duel-bank-hint" role="status">
                    {copy(
                      'Bộ đề cần từ 1 đến 500 mục để xuất bản.',
                      'Enter between 1 and 500 entries to publish.',
                    )}
                  </p>
                )}
              </div>
              {dismissHint && changed && (
                <p className="notice" role="status">
                  {copy(
                    'Xuất bản hoặc chọn Bỏ thay đổi để đóng vùng soạn.',
                    'Publish or discard your edits to close the editor.',
                  )}
                </p>
              )}
            </form>
          </AdminSlideOverDrawer>
        </div>
      </td>
    </AdminEditableRow>
  );
}

function DuelBankImport({
  bank,
  bankLabel,
  copy,
  onImport,
}: {
  bank: BankId;
  bankLabel: string;
  copy: Copy;
  onImport: (banks: Bank[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<'preview' | 'import' | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<{
    filename: string;
    payload: unknown;
    preview: Preview;
  } | null>(null);
  const added = pending?.preview.added ?? 0;
  const title = copy(`Nhập JSON · ${bankLabel}`, `Import JSON · ${bankLabel}`);
  const fileId = `duel-bank-file-${bankKey(bank)}`;

  function changeOpen(next: boolean) {
    if (busy) return;
    setOpen(next);
    if (!next) {
      setError('');
      setPending(null);
    }
  }

  async function inspect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy) return;
    setPending(null);
    setError('');
    if (file.size > 244_000) {
      setError(
        copy('Tệp JSON vượt quá 244 KB.', 'The JSON file exceeds 244 KB.'),
      );
      return;
    }
    setBusy('preview');
    try {
      const contents = await file.text();
      const payload: unknown = JSON.parse(contents);
      const rows: unknown =
        payload && typeof payload === 'object' && 'banks' in payload
          ? payload.banks
          : undefined;
      if (!Array.isArray(rows) || rows.length !== 1) {
        setError(
          copy(
            'Tệp JSON phải chứa đúng một bộ đề. Bạn có thể xuất JSON của bộ này để lấy mẫu.',
            'The JSON file must contain exactly one bank. Export this bank to get a sample file.',
          ),
        );
        return;
      }
      const [target]: unknown[] = rows;
      if (
        !target ||
        typeof target !== 'object' ||
        !('language' in target) ||
        target.language !== bank.language ||
        !('difficulty' in target) ||
        target.difficulty !== bank.difficulty
      ) {
        setError(
          copy(
            `Tệp JSON không khớp với bộ đề ${bankLabel}.`,
            `The JSON file does not match ${bankLabel}.`,
          ),
        );
        return;
      }
      const { data } = await apiRequest<{ banks: Preview[] }>(
        `${path}/preview`,
        { method: 'POST', body: payload },
      );
      const [preview] = data.banks;
      setPending({ filename: file.name, payload, preview });
    } catch (cause) {
      setError(
        cause instanceof SyntaxError
          ? copy(
              'Tệp không chứa JSON hợp lệ.',
              'The file does not contain valid JSON.',
            )
          : apiMessage(cause),
      );
    } finally {
      setBusy(null);
    }
  }

  async function importBanks() {
    if (!pending || !added || busy) return;
    setBusy('import');
    setError('');
    try {
      const { data } = await apiRequest<{ banks: Bank[] }>(`${path}/import`, {
        method: 'POST',
        body: pending.payload,
      });
      setPending(null);
      setOpen(false);
      onImport(data.banks);
    } catch (cause) {
      setError(apiMessage(cause));
    } finally {
      setBusy(null);
    }
  }

  return (
    <AdminFormModal
      open={open}
      onOpenChange={changeOpen}
      title={title}
      subtitle={copy(
        'Chọn tệp JSON của bộ đề này để xem trước các mục mới trước khi nhập.',
        'Choose a JSON file for this bank to preview new entries before importing.',
      )}
      closeLabel={copy('Đóng', 'Close')}
      trigger={
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="duel-bank-json"
          aria-label={copy(
            `Nhập JSON cho bộ ${bankLabel}`,
            `Import JSON for ${bankLabel}`,
          )}
          title={copy('Nhập bộ này', 'Import this bank')}
        >
          <FileUp size={16} aria-hidden="true" />
          <span className="duel-bank-json-label">{copy('Nhập', 'Import')}</span>
        </Button>
      }
    >
      <div className="duel-bank-input">
        <label htmlFor={fileId}>
          {copy('Tệp JSON để nhập', 'JSON file to import')}
        </label>
        <input
          id={fileId}
          type="file"
          accept=".json,application/json"
          disabled={Boolean(busy)}
          onChange={inspect}
        />
      </div>
      {busy === 'preview' && (
        <p className="duel-bank-hint" role="status">
          {copy('Đang kiểm tra tệp…', 'Checking file…')}
        </p>
      )}
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}
      {pending && (
        <div className="duel-bank-preview">
          <AdminDataTable>
            <caption>
              {copy('Xem trước', 'Preview')} · {pending.filename}
            </caption>
            <thead>
              <tr>
                <th scope="col">{copy('Bộ đề', 'Prompt bank')}</th>
                <th scope="col">{copy('Mục mới', 'New')}</th>
                <th scope="col">{copy('Đã có', 'Existing')}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{bankLabel}</td>
                <td>{pending.preview.added}</td>
                <td>{pending.preview.duplicates}</td>
              </tr>
            </tbody>
          </AdminDataTable>
          {!added && (
            <p className="duel-bank-hint" role="status">
              {copy(
                'Tệp không có mục mới để nhập.',
                'There are no new entries to import.',
              )}
            </p>
          )}
        </div>
      )}
      <AdminDialogFooter>
        <Button
          type="button"
          variant="accent"
          disabled={!added || Boolean(busy)}
          onClick={importBanks}
        >
          {busy === 'import'
            ? copy('Đang nhập…', 'Importing…')
            : added
              ? copy(
                  `Nhập và xuất bản ${added} mục mới`,
                  `Import and publish ${added} new entries`,
                )
              : copy('Xác nhận nhập', 'Confirm import')}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={Boolean(busy)}
          onClick={() => changeOpen(false)}
        >
          {copy('Hủy', 'Cancel')}
        </Button>
      </AdminDialogFooter>
    </AdminFormModal>
  );
}
