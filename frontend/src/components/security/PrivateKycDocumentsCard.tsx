import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckCircle2,
  ExternalLink,
  FileText,
  Lock,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  getPrivateDocumentSignedUrl,
  listPrivateDocuments,
  resolveUploadErrorCode,
  uploadPrivateDocument,
} from '../../lib/uploadImage';
import type { PrivateDocumentSummary } from '../../types';

function formatDocumentBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function formatMimeBadge(mimeType: string): string {
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType === 'image/webp') return 'WebP';
  if (mimeType === 'image/png') return 'PNG';
  if (mimeType === 'image/jpeg') return 'JPEG';
  return mimeType;
}

function resolveScanStatusStyle(status: PrivateDocumentSummary['scanStatus']) {
  if (status === 'CLEAN') return 'bg-green-100 text-green-800';
  if (status === 'QUARANTINED') return 'bg-red-100 text-red-700';
  return 'bg-amber-100 text-amber-800';
}

function DocumentListSkeleton() {
  return (
    <div className="space-y-2.5" aria-busy="true">
      <div className="h-14 w-full animate-pulse rounded-lg bg-gray-100" />
      <div className="h-14 w-full animate-pulse rounded-lg bg-gray-100" />
    </div>
  );
}

/**
 * Secao de envio e visualizacao de documentos privados KYC no onboarding de vendedor.
 * Nunca persiste URL assinada em localStorage nem em estado de longa duracao.
 */
export function PrivateKycDocumentsCard() {
  const { t } = useTranslation();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [documents, setDocuments] = useState<PrivateDocumentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listPrivateDocuments();
      setDocuments(list);
    } catch (err) {
      const code = resolveUploadErrorCode(err);
      setError(
        code
          ? t(`upload.errors.${code}`, {
              defaultValue: t('upload.errors.GENERIC'),
            })
          : t('upload.errors.GENERIC')
      );
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setNotice(null);
    setUploading(true);
    setUploadProgress(0);

    try {
      const created = await uploadPrivateDocument(file, 'KYC_ID', {
        onProgress: (pct) => setUploadProgress(pct),
      });
      setDocuments((prev) => [
        created,
        ...prev.filter((d) => d.id !== created.id),
      ]);
      setNotice(t('kyc.uploadSuccess'));
    } catch (err) {
      const code = resolveUploadErrorCode(err);
      setError(
        code
          ? t(`upload.errors.${code}`, {
              defaultValue: t('upload.errors.GENERIC'),
            })
          : t('upload.errors.GENERIC')
      );
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  }

  async function handleViewDocument(documentId: string) {
    setError(null);
    setOpeningId(documentId);
    try {
      const { url } = await getPrivateDocumentSignedUrl(documentId);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      const code = resolveUploadErrorCode(err);
      setError(
        code
          ? t(`upload.errors.${code}`, {
              defaultValue: t('upload.errors.GENERIC'),
            })
          : t('upload.errors.GENERIC')
      );
    } finally {
      setOpeningId(null);
    }
  }

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-brand-primary">
            <ShieldCheck size={19} />
            <h2 className="text-base font-bold text-gray-900">
              {t('kyc.title')}
            </h2>
          </div>
          <p className="text-sm text-gray-600">{t('kyc.subtitle')}</p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          aria-label={t('kyc.uploadButton')}
          onChange={handleFileChange}
          className="hidden"
        />

        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-brand-primary px-4 py-2 text-xs font-bold text-white transition hover:bg-brand-secondary active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Upload size={15} />
          {uploading
            ? uploadProgress !== null
              ? t('upload.uploadingProgress', { percent: uploadProgress })
              : t('kyc.uploading')
            : t('kyc.uploadButton')}
        </button>
      </div>

      <div className="mt-3 flex items-start gap-2 rounded-lg border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 text-xs text-gray-700">
        <Lock size={14} className="mt-0.5 shrink-0 text-brand-primary" />
        <div className="space-y-0.5">
          <p>{t('kyc.privacyNote')}</p>
          <p className="text-gray-500">{t('kyc.acceptedFormats')}</p>
        </div>
      </div>

      {uploading && uploadProgress !== null && (
        <div className="mt-3 space-y-1">
          <div className="h-2 w-full overflow-hidden rounded-md bg-gray-200">
            <div
              className="h-full bg-brand-primary transition-all duration-150"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
          <p className="text-xs font-medium text-brand-primary">
            {t('upload.uploadingProgress', { percent: uploadProgress })}
          </p>
        </div>
      )}

      {notice && (
        <div className="mt-3 flex items-center gap-2 rounded-lg bg-green-50 p-3 text-xs font-medium text-green-800">
          <CheckCircle2 size={16} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-3 rounded-lg bg-red-50 p-3 text-xs font-medium text-red-700"
        >
          {error}
        </div>
      )}

      <div className="mt-4">
        {loading ? (
          <DocumentListSkeleton />
        ) : documents.length === 0 ? (
          <p className="rounded-lg border border-dashed border-gray-200 bg-gray-50/60 px-4 py-4 text-center text-xs text-gray-500">
            {t('kyc.emptyDocs')}
          </p>
        ) : (
          <ul className="space-y-2.5">
            {documents.map((doc) => (
              <li
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-200 bg-gray-50/60 px-3.5 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-white text-brand-primary shadow-xs">
                    <FileText size={18} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-gray-900">
                        {t(`kyc.purposes.${doc.purpose}`, {
                          defaultValue: doc.purpose,
                        })}
                      </span>
                      <span className="rounded-md bg-gray-200/80 px-1.5 py-0.5 text-[10px] font-bold text-gray-700">
                        {formatMimeBadge(doc.mimeType)}
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${resolveScanStatusStyle(doc.scanStatus)}`}
                      >
                        {t(`kyc.scanStatus.${doc.scanStatus}`, {
                          defaultValue: doc.scanStatus,
                        })}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-gray-500">
                      {formatDocumentBytes(doc.sizeBytes)} ·{' '}
                      {new Date(doc.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={openingId === doc.id}
                  onClick={() => handleViewDocument(doc.id)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-brand-primary bg-white px-3 py-1.5 text-xs font-bold text-brand-primary transition hover:bg-brand-light disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <ExternalLink size={13} />
                  {openingId === doc.id
                    ? t('kyc.openingDocument')
                    : t('kyc.viewDocument')}
                </button>
              </li>
            ))}
          </ul>
        )}
        {documents.length > 0 && (
          <p className="mt-2 text-[11px] text-gray-500">
            {t('kyc.signedLinkHint')}
          </p>
        )}
      </div>
    </section>
  );
}

/**
 * Painel Admin: exibe documentos privados KYC de um candidato a vendedor
 * com geracao sob demanda de link assinado valido por 2 minutos.
 */
export function AdminCandidateKycDocs({
  ownerId,
  autoLoad = false,
}: {
  ownerId: string;
  autoLoad?: boolean;
}) {
  const { t } = useTranslation();
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(autoLoad);
  const [documents, setDocuments] = useState<PrivateDocumentSummary[]>([]);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchCandidateDocs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listPrivateDocuments(ownerId);
      setDocuments(list);
      setLoaded(true);
    } catch (err) {
      const code = resolveUploadErrorCode(err);
      setError(
        code
          ? t(`upload.errors.${code}`, {
              defaultValue: t(`auth.errors.${code}`, {
                defaultValue: t('upload.errors.GENERIC'),
              }),
            })
          : t('upload.errors.GENERIC')
      );
      setLoaded(true);
    } finally {
      setLoading(false);
    }
  }, [ownerId, t]);

  useEffect(() => {
    if (autoLoad) {
      fetchCandidateDocs();
    }
  }, [autoLoad, fetchCandidateDocs]);

  async function handleOpenSigned(documentId: string) {
    setError(null);
    setOpeningId(documentId);
    try {
      const { url } = await getPrivateDocumentSignedUrl(documentId);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      const code = resolveUploadErrorCode(err);
      setError(
        code
          ? t(`upload.errors.${code}`, {
              defaultValue: t(`auth.errors.${code}`, {
                defaultValue: t('upload.errors.GENERIC'),
              }),
            })
          : t('upload.errors.GENERIC')
      );
    } finally {
      setOpeningId(null);
    }
  }

  return (
    <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-gray-800">
          <Lock size={13} className="text-brand-primary" />
          <span>{t('kyc.adminDocsTitle')}</span>
        </div>

        {!loaded && !loading && (
          <button
            type="button"
            onClick={fetchCandidateDocs}
            className="cursor-pointer rounded-md border border-gray-300 bg-white px-2.5 py-1 text-[11px] font-bold text-gray-700 transition hover:bg-gray-100"
          >
            {t('kyc.adminLoadDocs')}
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-2 text-xs font-medium text-red-700">
          {error}
        </p>
      )}

      {loading && (
        <div className="mt-2 space-y-2" aria-busy="true">
          <div className="h-10 w-full animate-pulse rounded-md bg-gray-200/80" />
        </div>
      )}

      {loaded && !loading && documents.length === 0 && !error && (
        <p className="mt-2 text-xs text-gray-500">{t('kyc.adminNoDocs')}</p>
      )}

      {loaded && !loading && documents.length > 0 && (
        <div className="mt-2 space-y-2">
          {documents.map((doc) => (
            <div
              key={doc.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-gray-200 bg-white px-3 py-2"
            >
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <FileText size={14} className="text-brand-primary" />
                <span className="font-semibold text-gray-900">
                  {t(`kyc.purposes.${doc.purpose}`, {
                    defaultValue: doc.purpose,
                  })}
                </span>
                <span className="rounded-md bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold text-gray-700">
                  {formatMimeBadge(doc.mimeType)}
                </span>
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${resolveScanStatusStyle(doc.scanStatus)}`}
                >
                  {t(`kyc.scanStatus.${doc.scanStatus}`, {
                    defaultValue: doc.scanStatus,
                  })}
                </span>
                <span className="text-[11px] text-gray-500">
                  {formatDocumentBytes(doc.sizeBytes)} ·{' '}
                  {new Date(doc.createdAt).toLocaleDateString()}
                </span>
              </div>

              <button
                type="button"
                disabled={openingId === doc.id}
                onClick={() => handleOpenSigned(doc.id)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-brand-primary px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-brand-secondary disabled:cursor-not-allowed disabled:opacity-60"
              >
                <ExternalLink size={12} />
                {openingId === doc.id
                  ? t('kyc.openingDocument')
                  : t('kyc.viewDocument')}
              </button>
            </div>
          ))}
          <p className="text-[11px] text-gray-500">{t('kyc.signedLinkHint')}</p>
        </div>
      )}
    </div>
  );
}
