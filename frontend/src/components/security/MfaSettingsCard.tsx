import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import { CheckCircle2, KeyRound, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { PasswordInput } from '../common/PasswordInput';
import type { MfaFactor, User } from '../../types';

interface EnrollResponse {
  factorId: string;
  qrCode: string;
  secret: string;
  uri: string;
}

export function MfaSettingsCard() {
  const { t } = useTranslation();
  const { user, aal, verifyMfa, updateUser } = useAuth();

  const [factors, setFactors] = useState<MfaFactor[]>([]);
  const [loadingFactors, setLoadingFactors] = useState(true);
  const [enrollData, setEnrollData] = useState<EnrollResponse | null>(null);
  const [code, setCode] = useState('');
  const [disablePassword, setDisablePassword] = useState('');
  const [showDisableForm, setShowDisableForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isPrivileged = user?.role === 'SELLER' || user?.role === 'ADMIN';
  const verifiedFactor = factors.find(
    (f) => f.type === 'totp' && f.status === 'verified'
  );

  async function loadFactors() {
    setLoadingFactors(true);
    try {
      const { data } = await api.get<{ factors: MfaFactor[] }>(
        '/auth/mfa/factors'
      );
      setFactors(data.factors);
    } catch {
      // Silencia se a sessão ainda estiver em atualização
    } finally {
      setLoadingFactors(false);
    }
  }

  useEffect(() => {
    loadFactors();
  }, []);

  async function handleStartEnroll() {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const { data } = await api.post<EnrollResponse>('/auth/mfa/enroll', {
        friendlyName: 'HTEasy Authenticator',
      });
      setEnrollData(data);
      setCode('');
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || t('profile.errors.GENERIC')
          : t('profile.errors.GENERIC')
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmCode(e: FormEvent) {
    e.preventDefault();
    const targetFactorId = enrollData?.factorId || verifiedFactor?.id;
    if (!targetFactorId) return;

    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await verifyMfa(targetFactorId, code.trim());
      setEnrollData(null);
      setCode('');
      setNotice('2FA aktive epi konfime avèk siksè!');
      await loadFactors();
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || t('profile.errors.GENERIC')
          : t('profile.errors.GENERIC')
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleDisableMfa(e: FormEvent) {
    e.preventDefault();
    if (!verifiedFactor) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const { data } = await api.delete<{ user: User }>(
        `/auth/mfa/factors/${verifiedFactor.id}`,
        { data: { currentPassword: disablePassword } }
      );
      updateUser(data.user);
      setDisablePassword('');
      setShowDisableForm(false);
      setNotice('2FA dezaktive.');
      await loadFactors();
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || t('profile.errors.GENERIC')
          : t('profile.errors.GENERIC')
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {verifiedFactor ? (
            <ShieldCheck size={20} className="text-green-600" />
          ) : (
            <ShieldAlert size={20} className="text-amber-600" />
          )}
          <div>
            <h2 className="text-lg font-bold text-gray-900">
              {t('profile.security.twoFactorTitle')}
            </h2>
            <p className="text-xs text-gray-500">
              {t('profile.security.twoFactorDesc')}
            </p>
          </div>
        </div>

        <span
          className={`rounded-md px-3 py-1 text-xs font-bold ${
            verifiedFactor
              ? 'bg-green-100 text-green-800'
              : 'bg-amber-100 text-amber-800'
          }`}
        >
          {verifiedFactor ? '2FA AKTIF (TOTP)' : '2FA PA AKTIF'}
        </span>
      </div>

      {isPrivileged && !verifiedFactor && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3.5 text-xs font-medium text-amber-900">
          2FA obligatwa pou kont Vandè ak Administratè. Aktive li anba a avèk
          Google Authenticator, Microsoft Authenticator oswa Authy.
        </div>
      )}

      {notice && (
        <div className="flex items-center gap-2 rounded-lg bg-green-50 p-3 text-xs font-semibold text-green-800">
          <CheckCircle2 size={15} />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="rounded-lg bg-red-50 p-3 text-xs font-medium text-red-700">
          {error}
        </div>
      )}

      {loadingFactors ? (
        <p className="text-xs text-gray-500">{t('profile.loading')}</p>
      ) : enrollData ? (
        <form onSubmit={handleConfirmCode} className="space-y-4 border-t border-gray-100 pt-4">
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
            <img
              src={enrollData.qrCode}
              alt="HTEasy 2FA QR Code"
              className="h-44 w-44 shrink-0 rounded-lg border border-gray-200 bg-white p-2"
            />
            <div className="space-y-2 text-xs text-gray-600">
              <p className="font-semibold text-gray-900">
                1. Eskane kòd QR sa a ak aplikasyon Authenticator ou a.
              </p>
              <p>
                Si ou pa ka eskane, antre kle sekrè sa a manyèlman:
              </p>
              <code className="block break-all rounded-md bg-gray-100 px-3 py-2 font-mono text-xs font-bold text-gray-900">
                {enrollData.secret}
              </code>
              <p className="pt-1 font-semibold text-gray-900">
                2. Antre kòd 6 chif ki parèt nan aplikasyon an:
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              inputMode="numeric"
              pattern="\d{6}"
              maxLength={6}
              required
              value={code}
              onChange={(e) =>
                setCode(e.target.value.replace(/\D/g, '').slice(0, 6))
              }
              placeholder="000000"
              className="w-40 rounded-md border border-gray-300 px-3 py-2 text-center font-mono text-base tracking-widest outline-none focus:border-brand-primary"
            />
            <button
              type="submit"
              disabled={busy || code.length !== 6}
              className="cursor-pointer rounded-lg bg-brand-primary px-4 py-2 text-xs font-bold text-white transition hover:bg-brand-secondary disabled:opacity-60"
            >
              Konfime ak aktive 2FA
            </button>
            <button
              type="button"
              onClick={() => setEnrollData(null)}
              className="cursor-pointer rounded-lg border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              Anile
            </button>
          </div>
        </form>
      ) : verifiedFactor ? (
        <div className="space-y-3 border-t border-gray-100 pt-4">
          {aal !== 'aal2' && (
            <form
              onSubmit={handleConfirmCode}
              className="flex flex-wrap items-center gap-3 rounded-lg border border-blue-200 bg-blue-50/60 p-3.5"
            >
              <p className="w-full text-xs font-semibold text-brand-secondary">
                Sesyon aktyèl la bezwen verifikasyon 2FA pou aksè konplè:
              </p>
              <input
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                value={code}
                onChange={(e) =>
                  setCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                }
                placeholder="000000"
                className="w-36 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-center font-mono text-sm tracking-widest outline-none focus:border-brand-primary"
              />
              <button
                type="submit"
                disabled={busy || code.length !== 6}
                className="cursor-pointer rounded-md bg-brand-primary px-3.5 py-1.5 text-xs font-bold text-white hover:bg-brand-secondary disabled:opacity-60"
              >
                Verifye sesyon an
              </button>
            </form>
          )}

          {isPrivileged ? (
            <p className="text-xs text-gray-500">
              2FA pwoteje kont vandè/administratè ou a epi li rete obligatwa.
            </p>
          ) : !showDisableForm ? (
            <button
              type="button"
              onClick={() => setShowDisableForm(true)}
              className="cursor-pointer rounded-md border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50"
            >
              Dezaktive 2FA
            </button>
          ) : (
            <form
              onSubmit={handleDisableMfa}
              className="flex flex-wrap items-end gap-3"
            >
              <div className="w-full max-w-xs">
                <label className="block text-xs font-medium text-gray-700">
                  {t('profile.security.currentPassword')}
                </label>
                <div className="mt-1">
                  <PasswordInput
                    required
                    value={disablePassword}
                    onChange={(e) => setDisablePassword(e.target.value)}
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="cursor-pointer rounded-md bg-red-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
              >
                Konfime dezaktivasyon
              </button>
              <button
                type="button"
                onClick={() => setShowDisableForm(false)}
                className="cursor-pointer rounded-md border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                Anile
              </button>
            </form>
          )}
        </div>
      ) : (
        <div className="border-t border-gray-100 pt-4">
          <button
            type="button"
            disabled={busy}
            onClick={handleStartEnroll}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand-primary px-4 py-2.5 text-xs font-bold text-white transition hover:bg-brand-secondary disabled:opacity-60"
          >
            <KeyRound size={15} />
            Aktive 2FA kounye a (QR Code)
          </button>
        </div>
      )}
    </div>
  );
}