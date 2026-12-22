// The papers an administrator checks before approving a company: registration, tax certificate,
// transport licence and so on. Used on the application page and the company page.
import { Download, FileText, Trash2, Upload } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { ApiError } from '../api/error.ts';
import { api } from '../api/index.js';
import { useAction } from '../hooks.js';
import { saveFile } from '../services/download.ts';
import { useI18n } from '../state/language.tsx';
import {
  DOCUMENT_TYPES, MAX_DOCUMENTS, type Company, type CompanyDocument, type DocumentType,
} from '../types/operator.ts';
import { ConfirmDialog } from './modals/ConfirmDialog.tsx';
import { ErrorAlert } from './ui.jsx';

const FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

// The backend calls one type "other", which the language files keep for plurals.
export const typeKey = (type: DocumentType) => `documentType.${type === 'other' ? 'otherDocument' : type}`;

/** Also used by admins reviewing a company, who pass their own `open`. */
export function DocumentRow({
  document, canRemove = false, onRemove, open,
}: {
  document: CompanyDocument;
  canRemove?: boolean;
  onRemove?: (document: CompanyDocument) => void;
  open?: (id: string) => Promise<{ blob: Blob; name: string }>;
}) {
  const { t, formatDateTime, language } = useI18n();
  const opening = useAction(async () => {
    const { blob, name } = await (open ?? api.openCompanyDocument!)(document.id);
    saveFile(blob, name);
  });
  const kilobytes = Math.max(1, Math.round(document.size / 1024));
  return (
    <li className="grid gap-3 px-5 py-4 sm:flex sm:items-center sm:justify-between">
      <div className="flex min-w-0 gap-3">
        <FileText size={22} strokeWidth={1.75} className="mt-0.5 flex-none text-brand" aria-hidden="true" />
        <div className="min-w-0">
          <p className="font-semibold">{t(typeKey(document.type))}</p>
          <p className="text-sm wrap-break-words text-ink-soft">
            {t('documents.file', {
              name: document.name,
              size: kilobytes.toLocaleString(language),
              date: formatDateTime(document.uploadedAt),
            })}
          </p>
          {opening.error && <ErrorAlert error={opening.error} title={t('documents.openFailed')} />}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="button button-quiet min-h-10 py-1.5 text-sm"
          disabled={opening.busy}
          aria-label={t('documents.downloadLabel', { name: document.name })}
          onClick={() => opening.run()}
        >
          <Download size={16} aria-hidden="true" />
          {t('documents.download')}
        </button>
        {canRemove && (
          <button
            type="button"
            className="button button-soft min-h-10 py-1.5 text-sm"
            aria-label={t('documents.removeLabel', { name: document.name })}
            onClick={() => onRemove?.(document)}
          >
            <Trash2 size={16} aria-hidden="true" />
            {t('documents.remove')}
          </button>
        )}
      </div>
    </li>
  );
}

function UploadForm({ onSaved }: { onSaved: (company: Company) => void }) {
  const { t, fieldError } = useI18n();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [type, setType] = useState<DocumentType | ''>('');
  const [file, setFile] = useState<File | null>(null);
  const [missing, setMissing] = useState<{ type?: string; file?: string }>({});
  const uploading = useAction(async () => {
    if (!file || !type) return;
    if (!FILE_TYPES.includes(file.type)) {
      throw new ApiError('DOCUMENT_TYPE', 'document type');
    }
    onSaved(await api.addCompanyDocument!(type, file));
    toast.success(t('documents.added'));
    setType('');
    setFile(null);
    if (input.current) input.current.value = '';
  });

  return (
    <form
      noValidate
      className="grid gap-4 border-t border-line bg-canvas p-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
      onSubmit={(event) => {
        event.preventDefault();
        const problems = { type: type ? '' : 'documentType', file: file ? '' : 'documentFile' };
        setMissing(problems);
        if (!problems.type && !problems.file) uploading.run();
      }}
    >
      <div>
        <label htmlFor={`${id}-type`} className="mb-1.5 block text-sm font-medium">
          {t('documents.type')}
        </label>
        <select
          id={`${id}-type`}
          className="input"
          value={type}
          aria-invalid={missing.type ? true : undefined}
          aria-describedby={missing.type ? `${id}-type-error` : undefined}
          onChange={(event) => setType(event.target.value as DocumentType)}
        >
          <option value="">{t('agency.choose')}</option>
          {DOCUMENT_TYPES.map((value) => (
            <option key={value} value={value}>{t(typeKey(value))}</option>
          ))}
        </select>
        {missing.type && (
          <p id={`${id}-type-error`} className="mt-1.5 text-sm font-medium text-alert">
            {fieldError(missing.type)}
          </p>
        )}
      </div>
      <div>
        <label htmlFor={`${id}-file`} className="mb-1.5 block text-sm font-medium">
          {t('documents.chooseFile')}
        </label>
        <input
          ref={input}
          id={`${id}-file`}
          type="file"
          className="input py-2"
          accept={FILE_TYPES.join(',')}
          aria-invalid={missing.file ? true : undefined}
          aria-describedby={missing.file ? `${id}-file-error` : undefined}
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
        {missing.file && (
          <p id={`${id}-file-error`} className="mt-1.5 text-sm font-medium text-alert">
            {fieldError(missing.file)}
          </p>
        )}
      </div>
      <button type="submit" className="button" disabled={uploading.busy}>
        <Upload size={18} aria-hidden="true" />
        {uploading.busy ? t('documents.uploading') : t('documents.upload')}
      </button>
      {uploading.error && (
        <div className="sm:col-span-3">
          <ErrorAlert error={uploading.error} title={t('documents.uploadFailed')} />
        </div>
      )}
    </form>
  );
}

/**
 * `company` is the latest copy; `onChange` receives the new one after each change. Documents of
 * an approved company can only be removed by an administrator, so they stay.
 */
export function CompanyDocuments({
  company, onChange, headingLevel: Heading = 'h2',
}: {
  company: Company;
  onChange: (company: Company) => void;
  headingLevel?: 'h2' | 'h3';
}) {
  const { t } = useI18n();
  const [removing, setRemoving] = useState<CompanyDocument | null>(null);
  const removal = useAction(async () => {
    onChange(await api.removeCompanyDocument!(removing!.id));
    setRemoving(null);
    toast.success(t('documents.removed'));
  });
  const editable = company.status !== 'suspended';
  const canRemove = editable && company.status !== 'approved';
  const full = company.documents.length >= MAX_DOCUMENTS;
  const titleId = useId();

  return (
    <section className="card min-w-0 overflow-hidden" aria-labelledby={titleId}>
      <div className="border-b border-line px-5 py-4">
        <Heading id={titleId} className="text-lg">{t('documents.title')}</Heading>
        <p className="mt-1 text-sm text-ink-soft">
          {t(company.status === 'approved' ? 'documents.introApproved' : 'documents.intro')}
        </p>
      </div>
      {company.documents.length ? (
        <ul className="divide-y divide-line">
          {company.documents.map((document) => (
            <DocumentRow
              key={document.id}
              document={document}
              canRemove={canRemove}
              onRemove={(chosen) => {
                removal.clearError();
                setRemoving(chosen);
              }}
            />
          ))}
        </ul>
      ) : (
        <p className="px-5 py-4 text-ink-soft">{t('documents.none')}</p>
      )}
      {editable && !full && <UploadForm onSaved={onChange} />}
      {editable && (
        <p className="border-t border-line px-5 py-3 text-sm text-ink-soft">
          {full ? t('documents.full', { count: MAX_DOCUMENTS }) : t('documents.hint')}
        </p>
      )}
      <ConfirmDialog
        open={Boolean(removing)}
        onClose={() => setRemoving(null)}
        title={t('documents.confirmRemove')}
        confirmLabel={t('documents.yesRemove')}
        cancelLabel={t('common.keep')}
        busy={removal.busy}
        error={removal.error && <ErrorAlert error={removal.error} title={t('documents.removeFailed')} />}
        onConfirm={() => removal.run()}
      >
        {removing && <p>{removing.name}</p>}
      </ConfirmDialog>
    </section>
  );
}
