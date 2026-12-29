import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Store,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { MfaSettingsCard } from '../components/security/MfaSettingsCard';
import { PrivateKycDocumentsCard } from '../components/security/PrivateKycDocumentsCard';
import type { SellerApplication, SellerApplicationStatus } from '../types';

interface MyApplicationResponse {
  role: string;
  wantsToSell: boolean;
  sellerStatus: SellerApplicationStatus;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  application: SellerApplication | null;
}

const DOCUMENT_TYPES = [
  { value: 'CIN', label: 'CIN (Kat Idantite Nasyonal)' },
  { value: 'NIF', label: 'NIF' },
  { value: 'PASSPORT', label: 'Paspò' },
  { value: 'LICENSE', label: 'Pèmi kondwi' },
] as const;

export function BecomeSellerPage() {
  const { t } = useTranslation();
  const { user, isLoading: authLoading, aal, refreshUser } = useAuth();

  const [statusData, setStatusData] = useState<MyApplicationResponse | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [storeName, setStoreName] = useState('');
  const [storeDescription, setStoreDescription] = useState('');
  const [businessPhone, setBusinessPhone] = useState('');
  const [businessAddress, setBusinessAddress] = useState('');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('Haiti');
  const [documentType, setDocumentType] = useState<
    'CIN' | 'NIF' | 'PASSPORT' | 'LICENSE'
  >('CIN');
  const [documentNumber, setDocumentNumber] = useState('');

  const loadStatus = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<MyApplicationResponse>(
        '/seller-applications/me'
      );
      setStatusData(data);

      if (data.application) {
        setStoreName(data.application.storeName);
        setStoreDescription(data.application.storeDescription);
        setBusinessPhone(data.application.businessPhone);
        setBusinessAddress(data.application.businessAddress);
        setCity(data.application.city);
        setCountry(data.application.country || 'Haiti');
        if (
          data.application.documentType === 'CIN' ||
          data.application.documentType === 'NIF' ||
          data.application.documentType === 'PASSPORT' ||
          data.application.documentType === 'LICENSE'
        ) {
          setDocumentType(data.application.documentType);
        }
      } else if (user.phone) {
        setBusinessPhone(user.phone);
      }
    } catch {
      setError('Nou pa t ka chaje estati demann vandè ou a.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    loadStatus();
  }, [authLoading, loadStatus]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);

    try {
      await api.post('/seller-applications', {
        storeName: storeName.trim(),
        storeDescription: storeDescription.trim(),
        businessPhone: businessPhone.trim(),
        businessAddress: businessAddress.trim(),
        city: city.trim(),
        country: country.trim() || 'Haiti',
        documentType,
        documentNumber: documentNumber.trim(),
      });

      setDocumentNumber('');
      setNotice(
        'Dosye vandè ou a soumèt avèk siksè! Ekip administrasyon an pral verifye li byento.'
      );
      await refreshUser();
      await loadStatus();
    } catch (err) {
      if (axios.isAxiosError(err)) {
        setError(
          err.response?.data?.message ||
            'Nou pa t ka soumèt demann vandè a. Verifye chan yo.'
        );
      } else {
        setError('Nou pa t ka soumèt demann vandè a.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (authLoading || loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center text-gray-500">
        {t('profile.loading')}
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="rounded-xl border border-gray-200 bg-white p-8 shadow-sm">
          <Store size={40} className="mx-auto text-brand-primary" />
          <h1 className="mt-4 text-xl font-bold text-gray-900">
            Vann sou HTEasy Marketplace
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            Konekte oswa kreye yon kont anvan ou konplete dosye vandè ou a.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              to="/login"
              className="rounded-md bg-brand-primary px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary"
            >
              {t('header.signIn')}
            </Link>
            <Link
              to="/register"
              className="rounded-md border border-brand-primary px-5 py-2.5 text-sm font-bold text-brand-primary transition hover:bg-brand-light"
            >
              {t('auth.createAccountLink')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (user.role === 'SELLER' || user.role === 'ADMIN') {
    return (
      <div className="mx-auto max-w-xl px-4 py-14 text-center">
        <div className="rounded-xl border border-green-200 bg-white p-8 shadow-sm">
          <CheckCircle2 size={42} className="mx-auto text-green-600" />
          <h1 className="mt-4 text-xl font-bold text-gray-900">
            Kont vandè ou an deja aktif!
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            Ou ka pibliye pwodwi epi jere kòmand ou yo dirèkteman nan Espas
            Vandè a.
          </p>
          <Link
            to="/seller"
            className="mt-6 inline-block rounded-md bg-brand-primary px-6 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary"
          >
            Louvri Espas Vandè a
          </Link>
        </div>
      </div>
    );
  }

  const emailOk = Boolean(user.emailVerified);
  const mfaOk = Boolean(user.twoFactorEnabled) && aal === 'aal2';
  const currentStatus = statusData?.sellerStatus ?? user.sellerStatus ?? 'NONE';
  const canSubmitForm =
    emailOk && mfaOk && currentStatus !== 'UNDER_REVIEW';

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <div>
        <div className="flex items-center gap-2 text-brand-primary">
          <Store size={24} />
          <h1 className="text-2xl font-bold text-gray-900">
            Konplete enskripsyon vandè ou a
          </h1>
        </div>
        <p className="mt-1 text-sm text-gray-600">
          Pou pwoteje achtè ak vandè sou HTEasy, tout kont vandè dwe verifye
          imèl yo, aktive 2FA epi pase pa apwobasyon ekip nou an.
        </p>
      </div>

      {/* Status atual da solicitação */}
      {currentStatus === 'UNDER_REVIEW' && statusData?.application && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-5">
          <div className="flex items-center gap-2 font-bold text-brand-secondary">
            <Clock size={18} />
            <span>Demann ou a an kou verifikasyon</span>
          </div>
          <p className="mt-1.5 text-sm text-gray-700">
            Boutik <strong>{statusData.application.storeName}</strong> (
            {statusData.application.city}, {statusData.application.country})
            soumèt nan dat{' '}
            {new Date(statusData.application.submittedAt).toLocaleDateString()}.
            N ap voye yon notifikasyon ak yon imèl kou administrasyon an fini
            verifye dosye a.
          </p>
        </div>
      )}

      {currentStatus === 'REJECTED' && statusData?.application && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-5">
          <div className="flex items-center gap-2 font-bold text-red-800">
            <XCircle size={18} />
            <span>Demann anvan an pa t apwouve</span>
          </div>
          {statusData.application.rejectionReason && (
            <p className="mt-1.5 text-sm text-red-700">
              Rezon: {statusData.application.rejectionReason}
            </p>
          )}
          <p className="mt-1 text-xs text-red-600">
            Ou ka korije enfòmasyon yo anba a epi soumèt dosye a ankò.
          </p>
        </div>
      )}

      {/* Checklist de pré-requisitos */}
      <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-bold uppercase tracking-wide text-gray-500">
          Etap obligatwa anvan soumisyon
        </h2>

        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-100 bg-gray-50/70 px-4 py-3 text-sm">
            <div className="flex items-center gap-2.5">
              {emailOk ? (
                <CheckCircle2 size={18} className="text-green-600" />
              ) : (
                <AlertTriangle size={18} className="text-amber-600" />
              )}
              <span className="font-semibold text-gray-900">
                1. Adrès imèl verifye ({user.email})
              </span>
            </div>
            {!emailOk && (
              <Link
                to={`/verify-email?email=${encodeURIComponent(user.email)}`}
                state={{ email: user.email, autoSend: true }}
                className="rounded-md bg-brand-primary px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-secondary"
              >
                Verifye imèl la
              </Link>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-100 bg-gray-50/70 px-4 py-3 text-sm">
            <div className="flex items-center gap-2.5">
              {mfaOk ? (
                <ShieldCheck size={18} className="text-green-600" />
              ) : (
                <AlertTriangle size={18} className="text-amber-600" />
              )}
              <span className="font-semibold text-gray-900">
                2. Otantifikasyon de faktè (2FA) aktive epi konfime
              </span>
            </div>
            <span
              className={`rounded-md px-2.5 py-1 text-xs font-bold ${
                mfaOk
                  ? 'bg-green-100 text-green-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {mfaOk ? 'OK (AAL2)' : 'Obligatwa'}
            </span>
          </div>
        </div>
      </div>

      {/* Embute o card real de 2FA se ainda faltar ativar ou validar AAL2 */}
      {!mfaOk && <MfaSettingsCard />}

      {/* Upload privado de documento KYC com URL assinada de 120s */}
      <PrivateKycDocumentsCard />

      {notice && (
        <div className="flex items-center gap-2 rounded-lg bg-green-50 p-4 text-sm font-medium text-green-800">
          <CheckCircle2 size={18} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="rounded-lg bg-red-50 p-4 text-sm font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Formulário da loja */}
      {currentStatus !== 'UNDER_REVIEW' && (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm"
        >
          <h2 className="text-lg font-bold text-gray-900">
            3. Enfòmasyon sou boutik ou ak idantite ou
          </h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label
                htmlFor="store-name"
                className="block text-sm font-medium text-gray-700"
              >
                Non boutik la
              </label>
              <input
                id="store-name"
                type="text"
                required
                minLength={3}
                maxLength={100}
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="Egz: Boutik Lakay Tech"
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="store-desc"
                className="block text-sm font-medium text-gray-700"
              >
                Deskripsyon boutik la ak pwodwi ou pral vann
              </label>
              <textarea
                id="store-desc"
                required
                minLength={10}
                maxLength={600}
                rows={3}
                value={storeDescription}
                onChange={(e) => setStoreDescription(e.target.value)}
                placeholder="Dekri kalite pwodwi ou yo, kote ou livre ak orè ou..."
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            <div>
              <label
                htmlFor="biz-phone"
                className="block text-sm font-medium text-gray-700"
              >
                Telefòn komèsyal (WhatsApp)
              </label>
              <input
                id="biz-phone"
                type="tel"
                required
                minLength={6}
                maxLength={40}
                value={businessPhone}
                onChange={(e) => setBusinessPhone(e.target.value)}
                placeholder="+509 3712-3456"
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            <div>
              <label
                htmlFor="biz-city"
                className="block text-sm font-medium text-gray-700"
              >
                Vil
              </label>
              <input
                id="biz-city"
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Port-au-Prince, Cap-Haïtien..."
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="biz-addr"
                className="block text-sm font-medium text-gray-700"
              >
                Adrès boutik la oswa pwen retrè a
              </label>
              <input
                id="biz-addr"
                type="text"
                required
                minLength={5}
                maxLength={200}
                value={businessAddress}
                onChange={(e) => setBusinessAddress(e.target.value)}
                placeholder="Ri, nimewo ak katye an Ayiti"
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            <div>
              <label
                htmlFor="biz-country"
                className="block text-sm font-medium text-gray-700"
              >
                Peyi
              </label>
              <input
                id="biz-country"
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            <div>
              <label
                htmlFor="doc-type"
                className="block text-sm font-medium text-gray-700"
              >
                Kalite dokiman idantite
              </label>
              <select
                id="doc-type"
                value={documentType}
                onChange={(e) =>
                  setDocumentType(
                    e.target.value as 'CIN' | 'NIF' | 'PASSPORT' | 'LICENSE'
                  )
                }
                className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-primary"
              >
                {DOCUMENT_TYPES.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="doc-number"
                className="block text-sm font-medium text-gray-700"
              >
                Nimewo dokiman idantite (sèlman pou verifikasyon inik)
              </label>
              <input
                id="doc-number"
                type="text"
                required
                minLength={5}
                maxLength={40}
                value={documentNumber}
                onChange={(e) => setDocumentNumber(e.target.value)}
                placeholder="Antre nimewo CIN, NIF oswa paspò ou"
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
              <p className="mt-1 text-xs text-gray-500">
                Nimewo konplè a pa janm estoke an tèks klè: li kripte sou sèvè a
                pou anpeche doub kont.
              </p>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={!canSubmitForm || submitting}
              className="cursor-pointer rounded-md bg-brand-primary px-6 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? t('auth.submitting') : 'Soumèt demann vandè mwen'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}