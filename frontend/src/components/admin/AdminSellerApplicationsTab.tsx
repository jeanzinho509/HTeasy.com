import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import {
  CheckCircle2,
  Clock,
  MailCheck,
  MapPin,
  Phone,
  ShieldCheck,
  Store,
  XCircle,
} from 'lucide-react';
import { api } from '../../lib/api';
import { AdminCandidateKycDocs } from '../security/PrivateKycDocumentsCard';
import type { SellerApplicationStatus } from '../../types';

interface AdminSellerApplication {
  id: string;
  userId: string;
  storeName: string;
  storeDescription: string;
  businessPhone: string;
  businessAddress: string;
  city: string;
  country: string;
  documentType?: string | null;
  documentLast4?: string | null;
  status: SellerApplicationStatus;
  rejectionReason?: string | null;
  submittedAt: string;
  reviewedAt?: string | null;
  user: {
    id: string;
    name: string;
    email: string;
    phone?: string | null;
    role: string;
    emailVerified: boolean;
    twoFactorEnabled: boolean;
    createdAt: string;
  };
  reviewedBy?: {
    id: string;
    name: string;
  } | null;
}

const STATUS_BADGE: Record<SellerApplicationStatus, string> = {
  NONE: 'bg-gray-100 text-gray-700',
  ONBOARDING_PENDING: 'bg-amber-100 text-amber-800',
  UNDER_REVIEW: 'bg-blue-100 text-blue-800',
  APPROVED: 'bg-green-100 text-green-800',
  REJECTED: 'bg-red-100 text-red-800',
};

export function AdminSellerApplicationsTab({
  onReviewed,
}: {
  onReviewed?: () => Promise<void>;
}) {
  const [applications, setApplications] = useState<AdminSellerApplication[]>(
    []
  );
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadApplications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<{
        applications: AdminSellerApplication[];
      }>('/seller-applications/admin');
      setApplications(data.applications);
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message ||
              'Nou pa t ka chaje demann vandè yo.'
          : 'Nou pa t ka chaje demann vandè yo.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadApplications();
  }, [loadApplications]);

  async function handleReview(
    id: string,
    decision: 'APPROVED' | 'REJECTED'
  ) {
    setError(null);
    setNotice(null);
    setBusyId(id);

    try {
      await api.patch(`/seller-applications/admin/${id}/review`, {
        decision,
        ...(decision === 'REJECTED' && reasons[id]?.trim()
          ? { rejectionReason: reasons[id].trim() }
          : {}),
      });

      setNotice(
        decision === 'APPROVED'
          ? 'Demann vandè a apwouve epi wòl SELLER aktive!'
          : 'Demann vandè a refize epi kandida a avèti.'
      );
      await loadApplications();
      if (onReviewed) {
        await onReviewed();
      }
    } catch (err) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || 'Erè pandan revizyon demann lan.'
          : 'Erè pandan revizyon demann lan.'
      );
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <div className="mt-5 rounded-xl border border-gray-200 bg-white p-8 text-center text-sm text-gray-500">
        Ap chaje demann vandè yo...
      </div>
    );
  }

  return (
    <div className="mt-5 space-y-4">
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

      {applications.length === 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white p-10 text-center text-sm text-gray-500">
          Pa gen okenn demann vandè soumèt pou kounye a.
        </div>
      ) : (
        applications.map((appItem) => {
          const isPending = appItem.status === 'UNDER_REVIEW';
          const readyToApprove =
            appItem.user.emailVerified && appItem.user.twoFactorEnabled;

          return (
            <div
              key={appItem.id}
              className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Store size={17} className="text-brand-primary" />
                    <h3 className="text-base font-bold text-gray-900">
                      {appItem.storeName}
                    </h3>
                    <span
                      className={`rounded-md px-2.5 py-0.5 text-xs font-bold ${STATUS_BADGE[appItem.status]}`}
                    >
                      {appItem.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-gray-600">
                    Kandida: <strong>{appItem.user.name}</strong> (
                    {appItem.user.email}) · Soumèt:{' '}
                    {new Date(appItem.submittedAt).toLocaleDateString()}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 text-xs font-semibold">
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 ${
                      appItem.user.emailVerified
                        ? 'bg-green-100 text-green-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    <MailCheck size={13} />
                    Imèl {appItem.user.emailVerified ? 'OK' : 'Non'}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 ${
                      appItem.user.twoFactorEnabled
                        ? 'bg-green-100 text-green-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    <ShieldCheck size={13} />
                    2FA {appItem.user.twoFactorEnabled ? 'OK' : 'Non'}
                  </span>
                </div>
              </div>

              <p className="mt-3 text-sm text-gray-700">
                {appItem.storeDescription}
              </p>

              <div className="mt-3 flex flex-wrap gap-4 text-xs text-gray-600">
                <span className="inline-flex items-center gap-1">
                  <Phone size={13} className="text-brand-primary" />
                  {appItem.businessPhone}
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin size={13} className="text-brand-primary" />
                  {appItem.businessAddress}, {appItem.city}, {appItem.country}
                </span>
                {appItem.documentType && appItem.documentLast4 && (
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Clock size={13} className="text-brand-primary" />
                    {appItem.documentType} ****{appItem.documentLast4}
                  </span>
                )}
              </div>

              <AdminCandidateKycDocs
                ownerId={appItem.userId}
                autoLoad={isPending}
              />

              {appItem.rejectionReason && (
                <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
                  Rezon refi: {appItem.rejectionReason}
                </p>
              )}

              {isPending && (
                <div className="mt-4 flex flex-col gap-3 border-t border-gray-100 pt-4 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    value={reasons[appItem.id] || ''}
                    onChange={(e) =>
                      setReasons((prev) => ({
                        ...prev,
                        [appItem.id]: e.target.value,
                      }))
                    }
                    placeholder="Rezon refi (opsyonèl si w ap refize)"
                    className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-xs outline-none focus:border-brand-primary"
                  />

                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busyId === appItem.id || !readyToApprove}
                      onClick={() => handleReview(appItem.id, 'APPROVED')}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-green-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <CheckCircle2 size={14} />
                      Apwouve
                    </button>

                    <button
                      type="button"
                      disabled={busyId === appItem.id}
                      onClick={() => handleReview(appItem.id, 'REJECTED')}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-red-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <XCircle size={14} />
                      Refize
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}