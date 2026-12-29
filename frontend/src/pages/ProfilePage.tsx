import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  AlertTriangle,
  Briefcase,
  Camera,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Home,
  Lock,
  Mail,
  MapPin,
  Pencil,
  Plus,
  Shield,
  Star,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  resolveUploadErrorCode,
  uploadImageBlob,
  validatePublicImageFile,
} from '../lib/uploadImage';
import {
  applyMediaVariantFallback,
  getMediaVariantUrl,
} from '../lib/mediaVariants';
import { useAuth } from '../contexts/AuthContext';
import { useInputShake } from '../hooks/useInputShake';
import { ImageCropperModal } from '../components/common/ImageCropperModal';
import { PasswordInput } from '../components/common/PasswordInput';
import type { Address, AddressType, PaymentProvider, User } from '../types';
import { MfaSettingsCard } from '../components/security/MfaSettingsCard';
import { ContactChangeCard } from '../components/security/ContactChangeCard';

type ProfileTab = 'info' | 'addresses' | 'payment' | 'security' | 'privacy';

const VALID_TABS: ProfileTab[] = [
  'info',
  'addresses',
  'payment',
  'security',
  'privacy',
];

const PAYMENT_PROVIDERS: PaymentProvider[] = [
  'MONCASH',
  'NATCASH',
  'HAITI_CARD',
  'STRIPE',
  'PAYPAL',
  'CASHAPP',
];

export function ProfilePage() {
  const { t } = useTranslation();
  const { user, isLoading: authLoading, updateUser, logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const tabParam = searchParams.get('tab') as ProfileTab | null;
  const activeTab: ProfileTab =
    tabParam && VALID_TABS.includes(tabParam) ? tabParam : 'info';

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Aba 1: Informações do perfil
  const [name, setName] = useState('');
  const [preferredName, setPreferredName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [taxAddress, setTaxAddress] = useState('');
  const [savingInfo, setSavingInfo] = useState(false);

  // Upload e reenquadramento da foto de perfil
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);

  // Aba 2: Endereços
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [addrLabel, setAddrLabel] = useState('');
  const [addrType, setAddrType] = useState<AddressType>('HOME');
  const [addrRecipient, setAddrRecipient] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrStreet, setAddrStreet] = useState('');
  const [addrCity, setAddrCity] = useState('');
  const [addrState, setAddrState] = useState('');
  const [addrPostalCode, setAddrPostalCode] = useState('');
  const [addrCountry, setAddrCountry] = useState('Haiti');
  const [addrBusinessHours, setAddrBusinessHours] = useState('');
  const [addrNotes, setAddrNotes] = useState('');
  const [addrIsDefault, setAddrIsDefault] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);

  // Aba 3: Pagamento preferido
  const [preferredProvider, setPreferredProvider] = useState<
    PaymentProvider | ''
  >('');
  const [savingPayment, setSavingPayment] = useState(false);

  // Aba 4: Segurança
  const [locationPermission, setLocationPermission] = useState(false);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const { shaking: shakingPassword, triggerShake: triggerPasswordShake } =
    useInputShake();

  // Aba 5: Privacidade
  const [cookieAnalytics, setCookieAnalytics] = useState(true);
  const [cookieMarketing, setCookieMarketing] = useState(false);
  const [marketingEmailsEnabled, setMarketingEmailsEnabled] = useState(true);
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [deactivatePassword, setDeactivatePassword] = useState('');
  const [deactivateConsent, setDeactivateConsent] = useState(false);
  const [deactivateError, setDeactivateError] = useState<string | null>(null);
  const [deactivateBlocked, setDeactivateBlocked] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const { shaking: shakingDeactivate, triggerShake: triggerDeactivateShake } =
    useInputShake();

  const extractError = useCallback(
    (err: unknown) => {
      if (axios.isAxiosError(err)) {
        const code = err.response?.data?.code as string | undefined;
        if (code) {
          return t(`profile.errors.${code}`, {
            defaultValue: t(`upload.errors.${code}`, {
              defaultValue: t('profile.errors.GENERIC'),
            }),
          });
        }
        return t('profile.errors.GENERIC');
      }
      return t('profile.errors.GENERIC');
    },
    [t]
  );

  const hydrateUserFields = useCallback((u: User) => {
    setName(u.name);
    setPreferredName(u.preferredName || '');
    setUsername(u.username || '');
    setEmail(u.email);
    setPhone(u.phone || '');
    setAvatarUrl(u.avatarUrl || '');
    setTaxAddress(u.taxAddress || '');
    setPreferredProvider(u.preferredPaymentProvider || '');
    setLocationPermission(Boolean(u.locationPermission));
    setTwoFactorEnabled(Boolean(u.twoFactorEnabled));
    setEmailVerified(Boolean(u.emailVerified));
    setPhoneVerified(Boolean(u.phoneVerified));
    setCookieAnalytics(u.cookieAnalytics ?? true);
    setCookieMarketing(Boolean(u.cookieMarketing));
    setMarketingEmailsEnabled(u.marketingEmailsEnabled ?? true);
  }, []);

  const userId = user?.id;
  const hydrateRef = useRef(hydrateUserFields);
  hydrateRef.current = hydrateUserFields;
  const extractErrorRef = useRef(extractError);
  extractErrorRef.current = extractError;

  useEffect(() => {
    if (authLoading) return;
    if (!userId) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    api
      .get<{ user: User; addresses: Address[] }>('/profile')
      .then(({ data }) => {
        if (cancelled) return;
        hydrateRef.current(data.user);
        updateUser(data.user);
        setAddresses(data.addresses);
      })
      .catch((err) => {
        if (!cancelled) setError(extractErrorRef.current(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authLoading, userId, updateUser]);

  function selectTab(tab: ProfileTab) {
    setNotice(null);
    setError(null);
    setSearchParams({ tab });
  }

  const [avatarUploadProgress, setAvatarUploadProgress] = useState<
    number | null
  >(null);

  function handleAvatarFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setNotice(null);
    try {
      validatePublicImageFile(file, file.name);
      setPendingAvatarFile(file);
    } catch (err) {
      const code = resolveUploadErrorCode(err);
      setError(
        code
          ? t(`upload.errors.${code}`, t('upload.uploadError'))
          : t('upload.uploadError')
      );
    }
  }

  async function handleConfirmAvatarCrop(blob: Blob) {
    setError(null);
    setNotice(null);
    setAvatarUploadProgress(0);
    try {
      const uploadedUrl = await uploadImageBlob(blob, 'avatar.jpg', {
        onProgress: (pct) => setAvatarUploadProgress(pct),
      });
      const { data } = await api.patch<{ user: User }>('/profile', {
        avatarUrl: uploadedUrl,
      });
      hydrateUserFields(data.user);
      updateUser(data.user);
      setPendingAvatarFile(null);
      setNotice(t('profile.savedNotice'));
    } catch (err) {
      const code = resolveUploadErrorCode(err);
      setError(
        code
          ? t(`upload.errors.${code}`, t('upload.uploadError'))
          : t('upload.uploadError')
      );
      setPendingAvatarFile(null);
    } finally {
      setAvatarUploadProgress(null);
    }
  }

  async function handleRemoveAvatar() {
    setError(null);
    setNotice(null);
    try {
      const { data } = await api.patch<{ user: User }>('/profile', {
        avatarUrl: null,
      });
      hydrateUserFields(data.user);
      updateUser(data.user);
      setNotice(t('profile.savedNotice'));
    } catch (err) {
      setError(extractError(err));
    }
  }

  async function handleSaveInfo(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    setError(null);
    setSavingInfo(true);

    try {
      const { data } = await api.patch<{ user: User }>('/profile', {
        name: name.trim(),
        preferredName: preferredName.trim() || null,
        username: username.trim() || null,
        avatarUrl: avatarUrl.trim() || null,
        taxAddress: taxAddress.trim() || null,
      });
      hydrateUserFields(data.user);
      updateUser(data.user);
      setNotice(t('profile.savedNotice'));
    } catch (err) {
      setError(extractError(err));
    } finally {
      setSavingInfo(false);
    }
  }

  function openNewAddressForm() {
    setEditingAddressId(null);
    setAddrLabel('');
    setAddrType('HOME');
    setAddrRecipient(user?.name || '');
    setAddrPhone(phone || '');
    setAddrStreet('');
    setAddrCity('');
    setAddrState('');
    setAddrPostalCode('');
    setAddrCountry('Haiti');
    setAddrBusinessHours('');
    setAddrNotes('');
    setAddrIsDefault(addresses.length === 0);
    setError(null);
    setNotice(null);
    setShowAddressForm(true);
  }

  function openEditAddressForm(addr: Address) {
    setEditingAddressId(addr.id);
    setAddrLabel(addr.label);
    setAddrType(addr.type);
    setAddrRecipient(addr.recipientName);
    setAddrPhone(addr.phone || '');
    setAddrStreet(addr.street);
    setAddrCity(addr.city);
    setAddrState(addr.state || '');
    setAddrPostalCode(addr.postalCode || '');
    setAddrCountry(addr.country);
    setAddrBusinessHours(addr.businessHours || '');
    setAddrNotes(addr.notes || '');
    setAddrIsDefault(addr.isDefault);
    setError(null);
    setNotice(null);
    setShowAddressForm(true);
  }

  async function handleSaveAddress(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    setError(null);
    setSavingAddress(true);

    const payload = {
      label: addrLabel.trim(),
      recipientName: addrRecipient.trim(),
      phone: addrPhone.trim() || null,
      street: addrStreet.trim(),
      city: addrCity.trim(),
      state: addrState.trim() || null,
      postalCode: addrPostalCode.trim() || null,
      country: addrCountry.trim() || 'Haiti',
      type: addrType,
      businessHours: addrBusinessHours.trim() || null,
      notes: addrNotes.trim() || null,
      isDefault: addrIsDefault,
    };

    try {
      if (editingAddressId) {
        await api.patch(`/profile/addresses/${editingAddressId}`, payload);
      } else {
        await api.post('/profile/addresses', payload);
      }
      setShowAddressForm(false);
      setEditingAddressId(null);
      setNotice(t('profile.savedNotice'));
      const res = await api.get<{ addresses: Address[] }>('/profile/addresses');
      setAddresses(res.data.addresses);
    } catch (err) {
      setError(extractError(err));
    } finally {
      setSavingAddress(false);
    }
  }

  async function handleSetDefaultAddress(addressId: string) {
    setNotice(null);
    setError(null);
    try {
      await api.patch(`/profile/addresses/${addressId}/default`);
      const res = await api.get<{ addresses: Address[] }>('/profile/addresses');
      setAddresses(res.data.addresses);
      setNotice(t('profile.savedNotice'));
    } catch (err) {
      setError(extractError(err));
    }
  }

  async function handleDeleteAddress(addr: Address) {
    if (
      !window.confirm(
        t('profile.addresses.confirmDelete', { label: addr.label })
      )
    ) {
      return;
    }
    setNotice(null);
    setError(null);
    try {
      await api.delete(`/profile/addresses/${addr.id}`);
      const res = await api.get<{ addresses: Address[] }>('/profile/addresses');
      setAddresses(res.data.addresses);
    } catch (err) {
      setError(extractError(err));
    }
  }

  async function handleSavePaymentPreference(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    setError(null);
    setSavingPayment(true);
    try {
      const { data } = await api.patch<{ user: User }>('/profile', {
        preferredPaymentProvider: preferredProvider || null,
      });
      hydrateUserFields(data.user);
      updateUser(data.user);
      setNotice(t('profile.savedNotice'));
    } catch (err) {
      setError(extractError(err));
    } finally {
      setSavingPayment(false);
    }
  }

  async function handleUpdateSecurityFlag(updates: {
    locationPermission: boolean;
  }) {
    setNotice(null);
    setError(null);
    try {
      const { data } = await api.patch<{ user: User }>(
        '/profile/security',
        updates
      );
      hydrateUserFields(data.user);
      updateUser(data.user);
      setNotice(t('profile.savedNotice'));
    } catch (err) {
      setError(extractError(err));
    }
  }

  function handleRequestBrowserLocation() {
    if (!('geolocation' in navigator)) {
      handleUpdateSecurityFlag({ locationPermission: true });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      () => {
        handleUpdateSecurityFlag({ locationPermission: true });
      },
      () => {
        handleUpdateSecurityFlag({ locationPermission: false });
      }
    );
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    setError(null);
    setPasswordError(null);
    setSavingPassword(true);

    try {
      await api.post('/profile/security/password', {
        currentPassword,
        newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setNotice(t('profile.security.passwordUpdated'));
    } catch (err) {
      const msg = extractError(err);
      setError(msg);
      setPasswordError(msg);
      triggerPasswordShake();
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleSavePrivacy(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    setError(null);
    setSavingPrivacy(true);

    try {
      const { data } = await api.patch<{ user: User }>('/profile/privacy', {
        cookieAnalytics,
        cookieMarketing,
        marketingEmailsEnabled,
      });
      hydrateUserFields(data.user);
      updateUser(data.user);
      setNotice(t('profile.savedNotice'));
    } catch (err) {
      setError(extractError(err));
    } finally {
      setSavingPrivacy(false);
    }
  }

  async function handleExportData() {
    if (exporting) return;
    setNotice(null);
    setError(null);
    setExporting(true);

    try {
      const { data } = await api.get<{ report: unknown }>('/profile/export');
      const blob = new Blob([JSON.stringify(data.report, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `hteasy-data-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setNotice(t('profile.privacy.exportSuccess'));
    } catch (err) {
      setError(extractError(err));
    } finally {
      setExporting(false);
    }
  }

  async function handleDeactivateAccount(e: FormEvent) {
    e.preventDefault();
    if (deactivating) return;
    setNotice(null);
    setError(null);
    setDeactivateError(null);
    setDeactivateBlocked(false);

    if (!deactivateConsent || !deactivatePassword.trim()) {
      setDeactivateError(t('profile.privacy.confirmPasswordLabel'));
      triggerDeactivateShake();
      return;
    }

    setDeactivating(true);

    try {
      await api.post('/profile/privacy/deactivate', {
        password: deactivatePassword,
      });
      logout();
      navigate('/', {
        state: { accountDeletedNotice: t('profile.privacy.deletedSuccess') },
      });
    } catch (err) {
      const code = axios.isAxiosError(err)
        ? (err.response?.data?.code as string | undefined)
        : undefined;
      const msg = extractError(err);
      setDeactivateError(msg);
      if (code === 'INVALID_CURRENT_PASSWORD') {
        triggerDeactivateShake();
      }
      if (code === 'ACCOUNT_DELETION_BLOCKED_PENDING_OBLIGATIONS') {
        setDeactivateBlocked(true);
      }
    } finally {
      setDeactivating(false);
    }
  }

  if (authLoading || loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 text-center text-gray-500">
        {t('profile.loading')}
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="rounded-xl border border-gray-200 bg-white p-8 shadow-sm">
          <UserIcon size={40} className="mx-auto text-brand-primary" />
          <h1 className="mt-4 text-xl font-bold text-gray-900">
            {t('profile.loginRequiredTitle')}
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            {t('profile.loginRequiredDesc')}
          </p>
          <Link
            to="/login"
            className="mt-6 inline-block rounded-lg bg-brand-primary px-6 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary"
          >
            {t('header.signIn')}
          </Link>
        </div>
      </div>
    );
  }

  const displayName = user.preferredName || user.name;
  const initials = displayName
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      {/* Cabeçalho do perfil com botão rápido de trocar foto */}
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <button
          type="button"
          onClick={() => avatarInputRef.current?.click()}
          title={t('upload.chooseAvatar')}
          className="group relative flex h-16 w-16 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full bg-brand-light text-xl font-black text-brand-primary ring-2 ring-transparent transition hover:ring-brand-primary"
        >
          {avatarUrl ? (
            <img
              src={getMediaVariantUrl(avatarUrl, 'thumb')}
              alt={displayName}
              loading="lazy"
              decoding="async"
              onError={(e) => applyMediaVariantFallback(e, avatarUrl)}
              className="h-full w-full object-cover"
            />
          ) : (
            initials
          )}
          <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-white opacity-0 transition group-hover:opacity-100">
            <Camera size={18} />
          </span>
        </button>

        <input
          ref={avatarInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={handleAvatarFileChange}
          className="hidden"
        />

        <div>
          <h1 className="text-2xl font-bold text-gray-900">{displayName}</h1>
          <p className="text-sm text-gray-500">
            {user.username ? `@${user.username} · ` : ''}
            {user.email}
          </p>
        </div>
      </div>

      {/* Navegação por abas */}
      <div className="mt-6 flex gap-2 overflow-x-auto border-b border-gray-200">
        <button
          type="button"
          onClick={() => selectTab('info')}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === 'info'
              ? 'border-brand-primary text-brand-primary'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          <UserIcon size={16} />
          {t('profile.tabs.info')}
        </button>

        <button
          type="button"
          onClick={() => selectTab('addresses')}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === 'addresses'
              ? 'border-brand-primary text-brand-primary'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          <MapPin size={16} />
          {t('profile.tabs.addresses', { count: addresses.length })}
        </button>

        <button
          type="button"
          onClick={() => selectTab('payment')}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === 'payment'
              ? 'border-brand-primary text-brand-primary'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          <CreditCard size={16} />
          {t('profile.tabs.payment')}
        </button>

        <button
          type="button"
          onClick={() => selectTab('security')}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === 'security'
              ? 'border-brand-primary text-brand-primary'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          <Shield size={16} />
          {t('profile.tabs.security')}
        </button>

        <button
          type="button"
          onClick={() => selectTab('privacy')}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
            activeTab === 'privacy'
              ? 'border-brand-primary text-brand-primary'
              : 'border-transparent text-gray-500 hover:text-gray-800'
          }`}
        >
          <Lock size={16} />
          {t('profile.tabs.privacy')}
        </button>
      </div>

      {notice && (
        <div className="mt-5 flex items-center gap-2 rounded-lg bg-green-50 p-4 text-sm font-medium text-green-800">
          <CheckCircle2 size={18} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="mt-5 rounded-lg bg-red-50 p-4 text-sm font-medium text-red-700">
          {error}
        </div>
      )}

      {/* ABA 1: Informações do perfil */}
      {activeTab === 'info' && (
        <form
          onSubmit={handleSaveInfo}
          className="mt-6 space-y-6 rounded-xl border border-gray-200 bg-white p-6 shadow-sm"
        >
          <div>
            <h2 className="text-base font-bold text-gray-900">
              {t('profile.info.personalSection')}
            </h2>

            {/* Upload de foto do dispositivo */}
            <div className="mt-4 flex flex-wrap items-center gap-4 rounded-lg border border-gray-100 bg-gray-50/70 p-4">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-gray-200 bg-brand-light text-2xl font-black text-brand-primary">
                {avatarUrl ? (
                  <img
                    src={getMediaVariantUrl(avatarUrl, 'thumb')}
                    alt={displayName}
                    loading="lazy"
                    decoding="async"
                    onError={(e) => applyMediaVariantFallback(e, avatarUrl)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  initials
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={avatarUploadProgress !== null}
                    onClick={() => avatarInputRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand-primary px-3.5 py-2 text-xs font-bold text-white transition hover:bg-brand-secondary disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Camera size={15} />
                    {avatarUploadProgress !== null
                      ? t('upload.uploadingProgress', {
                          percent: avatarUploadProgress,
                        })
                      : t('upload.chooseAvatar')}
                  </button>

                  {avatarUrl && (
                    <button
                      type="button"
                      disabled={avatarUploadProgress !== null}
                      onClick={handleRemoveAvatar}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-60"
                    >
                      <Trash2 size={14} />
                      {t('upload.removeAvatar')}
                    </button>
                  )}
                </div>

                {avatarUploadProgress !== null && (
                  <div className="max-w-xs space-y-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-md bg-gray-200">
                      <div
                        className="h-full bg-brand-primary transition-all duration-150"
                        style={{ width: `${avatarUploadProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                <p className="text-xs text-gray-500">{t('upload.avatarHint')}</p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  {t('profile.info.fullNameLabel')}
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700">
                  {t('profile.info.preferredNameLabel')}
                </label>
                <input
                  type="text"
                  value={preferredName}
                  onChange={(e) => setPreferredName(e.target.value)}
                  placeholder={t('profile.info.preferredNamePlaceholder')}
                  className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-sm font-medium text-gray-700">
                  {t('profile.info.taxAddressLabel')}
                </label>
                <input
                  type="text"
                  value={taxAddress}
                  onChange={(e) => setTaxAddress(e.target.value)}
                  placeholder={t('profile.info.taxAddressPlaceholder')}
                  className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                />
              </div>
            </div>
          </div>

          <div className="border-t border-gray-100 pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-gray-900">
                {t('profile.info.accountSection')}
              </h2>
              <button
                type="button"
                onClick={() => selectTab('security')}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-brand-primary px-3 py-1.5 text-xs font-bold text-brand-primary transition hover:bg-brand-primary/5"
              >
                <Shield size={14} />
                {t('profile.info.changeInSecurityAction')}
              </button>
            </div>
            <p className="mt-1 text-xs text-gray-500">
              {t('profile.info.managedInSecurityHint')}
            </p>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-sm font-medium text-gray-700">
                  {t('profile.info.emailLabel')}
                </label>
                <input
                  type="email"
                  readOnly
                  value={email}
                  className="mt-1 w-full cursor-not-allowed rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-600 outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700">
                  {t('profile.info.phoneLabel')}
                </label>
                <input
                  type="tel"
                  readOnly
                  value={phone || t('profile.security.contactChange.notSet')}
                  className="mt-1 w-full cursor-not-allowed rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-600 outline-none"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700">
                  {t('profile.info.usernameLabel')}
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={t('profile.info.usernamePlaceholder')}
                  className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingInfo}
              className="cursor-pointer rounded-lg bg-brand-primary px-6 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary disabled:opacity-60"
            >
              {savingInfo
                ? t('profile.info.saving')
                : t('profile.info.saveButton')}
            </button>
          </div>
        </form>
      )}

      {/* ABA 2: Endereços */}
      {activeTab === 'addresses' && (
        <div className="mt-6 space-y-5">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={openNewAddressForm}
              className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brand-primary px-4 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary"
            >
              <Plus size={18} />
              {t('profile.addresses.addNew')}
            </button>
          </div>

          {showAddressForm && (
            <form
              onSubmit={handleSaveAddress}
              className="rounded-xl border border-brand-accent/40 bg-white p-6 shadow-sm"
            >
              <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                <h2 className="text-lg font-bold text-gray-900">
                  {editingAddressId
                    ? t('profile.addresses.editTitle')
                    : t('profile.addresses.addNew')}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAddressForm(false)}
                  className="cursor-pointer text-gray-400 hover:text-gray-700"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    {t('profile.addresses.form.label')}
                  </label>
                  <input
                    type="text"
                    required
                    value={addrLabel}
                    onChange={(e) => setAddrLabel(e.target.value)}
                    placeholder={t('profile.addresses.form.labelPlaceholder')}
                    className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    {t('profile.addresses.form.type')}
                  </label>
                  <select
                    value={addrType}
                    onChange={(e) => setAddrType(e.target.value as AddressType)}
                    className="mt-1 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-primary"
                  >
                    <option value="HOME">
                      {t('profile.addresses.types.HOME')}
                    </option>
                    <option value="WORK">
                      {t('profile.addresses.types.WORK')}
                    </option>
                    <option value="OTHER">
                      {t('profile.addresses.types.OTHER')}
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    {t('profile.addresses.form.recipientName')}
                  </label>
                  <input
                    type="text"
                    required
                    value={addrRecipient}
                    onChange={(e) => setAddrRecipient(e.target.value)}
                    className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    {t('profile.addresses.form.phone')}
                  </label>
                  <input
                    type="tel"
                    value={addrPhone}
                    onChange={(e) => setAddrPhone(e.target.value)}
                    className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-gray-700">
                    {t('profile.addresses.form.street')}
                  </label>
                  <input
                    type="text"
                    required
                    value={addrStreet}
                    onChange={(e) => setAddrStreet(e.target.value)}
                    className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    {t('profile.addresses.form.city')}
                  </label>
                  <input
                    type="text"
                    required
                    value={addrCity}
                    onChange={(e) => setAddrCity(e.target.value)}
                    className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    {t('profile.addresses.form.state')}
                  </label>
                  <input
                    type="text"
                    value={addrState}
                    onChange={(e) => setAddrState(e.target.value)}
                    className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    {t('profile.addresses.form.postalCode')}
                  </label>
                  <input
                    type="text"
                    value={addrPostalCode}
                    onChange={(e) => setAddrPostalCode(e.target.value)}
                    className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700">
                    {t('profile.addresses.form.country')}
                  </label>
                  <input
                    type="text"
                    required
                    value={addrCountry}
                    onChange={(e) => setAddrCountry(e.target.value)}
                    className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-gray-700">
                    {t('profile.addresses.form.businessHours')}
                  </label>
                  <input
                    type="text"
                    value={addrBusinessHours}
                    onChange={(e) => setAddrBusinessHours(e.target.value)}
                    placeholder={t(
                      'profile.addresses.form.businessHoursPlaceholder'
                    )}
                    className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-gray-700">
                    {t('profile.addresses.form.notes')}
                  </label>
                  <input
                    type="text"
                    value={addrNotes}
                    onChange={(e) => setAddrNotes(e.target.value)}
                    placeholder={t('profile.addresses.form.notesPlaceholder')}
                    className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                  />
                </div>

                <label className="flex items-center gap-2 text-sm text-gray-700 sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={addrIsDefault}
                    onChange={(e) => setAddrIsDefault(e.target.checked)}
                    className="h-4 w-4 rounded border-gray-300"
                  />
                  {t('profile.addresses.form.isDefault')}
                </label>
              </div>

              <div className="mt-5 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowAddressForm(false)}
                  className="cursor-pointer rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  {t('profile.addresses.form.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingAddress}
                  className="cursor-pointer rounded-lg bg-brand-primary px-5 py-2 text-sm font-bold text-white hover:bg-brand-secondary disabled:opacity-60"
                >
                  {savingAddress
                    ? t('profile.info.saving')
                    : t('profile.addresses.form.save')}
                </button>
              </div>
            </form>
          )}

          {addresses.length === 0 ? (
            <div className="rounded-xl border border-gray-200 bg-white p-10 text-center text-sm text-gray-500">
              {t('profile.addresses.empty')}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {addresses.map((addr) => (
                <div
                  key={addr.id}
                  className={`flex flex-col justify-between rounded-xl border bg-white p-5 shadow-sm ${
                    addr.isDefault
                      ? 'border-brand-primary ring-1 ring-brand-primary/20'
                      : 'border-gray-200'
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-gray-700">
                        {addr.type === 'WORK' ? (
                          <Briefcase size={12} />
                        ) : (
                          <Home size={12} />
                        )}
                        {t(`profile.addresses.types.${addr.type}`)}
                      </span>
                      <h3 className="font-bold text-gray-900">{addr.label}</h3>
                      {addr.isDefault && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-brand-light px-2.5 py-0.5 text-xs font-bold text-brand-primary">
                          <Star size={11} />
                          {t('profile.addresses.defaultBadge')}
                        </span>
                      )}
                    </div>

                    <p className="mt-2 text-sm font-medium text-gray-800">
                      {addr.recipientName}
                      {addr.phone ? ` · ${addr.phone}` : ''}
                    </p>
                    <p className="mt-1 text-sm text-gray-600">{addr.street}</p>
                    <p className="text-sm text-gray-600">
                      {[addr.city, addr.state, addr.postalCode, addr.country]
                        .filter(Boolean)
                        .join(', ')}
                    </p>

                    {addr.businessHours && (
                      <p className="mt-2 flex items-center gap-1.5 text-xs text-gray-500">
                        <Clock size={13} className="text-brand-primary" />
                        {addr.businessHours}
                      </p>
                    )}

                    {addr.notes && (
                      <p className="mt-1 text-xs text-gray-500">{addr.notes}</p>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
                    {!addr.isDefault && (
                      <button
                        type="button"
                        onClick={() => handleSetDefaultAddress(addr.id)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-brand-primary/40 px-2.5 py-1 text-xs font-semibold text-brand-primary hover:bg-brand-light"
                      >
                        <Star size={12} />
                        {t('profile.addresses.setDefault')}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => openEditAddressForm(addr)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
                    >
                      <Pencil size={12} />
                      {t('profile.addresses.edit')}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteAddress(addr)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                    >
                      <Trash2 size={12} />
                      {t('profile.addresses.delete')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ABA 3: Formas de pagamento preferidas */}
      {activeTab === 'payment' && (
        <form
          onSubmit={handleSavePaymentPreference}
          className="mt-6 rounded-xl border border-gray-200 bg-white p-6 shadow-sm"
        >
          <h2 className="text-lg font-bold text-gray-900">
            {t('profile.payment.title')}
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            {t('profile.payment.description')}
          </p>

          <div className="mt-5 space-y-2.5">
            {PAYMENT_PROVIDERS.map((provider) => (
              <label
                key={provider}
                className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3.5 text-sm transition ${
                  preferredProvider === provider
                    ? 'border-brand-primary bg-brand-light/60 font-semibold text-brand-secondary'
                    : 'border-gray-200 text-gray-700 hover:border-gray-300'
                }`}
              >
                <input
                  type="radio"
                  name="preferredProvider"
                  checked={preferredProvider === provider}
                  onChange={() => setPreferredProvider(provider)}
                  className="accent-brand-primary"
                />
                <span>{t(`payment.providers.${provider}`)}</span>
              </label>
            ))}

            <label
              className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3.5 text-sm transition ${
                preferredProvider === ''
                  ? 'border-brand-primary bg-brand-light/60 font-semibold text-brand-secondary'
                  : 'border-gray-200 text-gray-700 hover:border-gray-300'
              }`}
            >
              <input
                type="radio"
                name="preferredProvider"
                checked={preferredProvider === ''}
                onChange={() => setPreferredProvider('')}
                className="accent-brand-primary"
              />
              <span>{t('profile.payment.noneOption')}</span>
            </label>
          </div>

          <div className="mt-6 flex justify-end">
            <button
              type="submit"
              disabled={savingPayment}
              className="cursor-pointer rounded-lg bg-brand-primary px-6 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary disabled:opacity-60"
            >
              {savingPayment
                ? t('profile.info.saving')
                : t('profile.payment.saveButton')}
            </button>
          </div>
        </form>
      )}

      {/* ABA 4: Segurança */}
      {activeTab === 'security' && (
        <div className="mt-6 space-y-6">
          <div className="space-y-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-bold text-gray-900">
              {t('profile.security.permissionsTitle')}
            </h2>

            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-100 pb-4">
              <div>
                <p className="font-semibold text-gray-900">
                  {t('profile.security.locationTitle')}
                </p>
                <p className="text-xs text-gray-500">
                  {t('profile.security.locationDesc')}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleRequestBrowserLocation}
                  className="cursor-pointer rounded-md border border-gray-300 px-3 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                >
                  {t('profile.security.locationBrowserGrant')}
                </button>
                <input
                  type="checkbox"
                  checked={locationPermission}
                  onChange={(e) =>
                    handleUpdateSecurityFlag({
                      locationPermission: e.target.checked,
                    })
                  }
                  className="h-5 w-5 cursor-pointer accent-brand-primary"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 border-b border-gray-100 pb-4">
              <div>
                <p className="font-semibold text-gray-900">
                  {t('profile.security.twoFactorTitle')}
                </p>
                <p className="text-xs text-gray-500">
                  {t('profile.security.twoFactorDesc')}
                </p>
              </div>
              <span
                className={`rounded-md px-3 py-1 text-xs font-bold ${
                  twoFactorEnabled
                    ? 'bg-green-100 text-green-800'
                    : 'bg-gray-100 text-gray-600'
                }`}
              >
                {twoFactorEnabled ? 'ON' : 'OFF'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 border-b border-gray-100 pb-4">
              <div>
                <p className="font-semibold text-gray-900">
                  {t('profile.security.emailVerifiedTitle')}
                </p>
                <p className="text-xs text-gray-500">
                  {t('profile.security.emailVerifiedDesc')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-md px-3 py-1 text-xs font-bold ${
                    emailVerified
                      ? 'bg-green-100 text-green-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {emailVerified
                    ? t('profile.security.verifiedBadge')
                    : t('profile.security.unverifiedBadge')}
                </span>
                {!emailVerified && (
                  <Link
                    to="/verify-email"
                    className="rounded-md bg-brand-primary px-3 py-1 text-xs font-bold text-white transition hover:bg-brand-secondary"
                  >
                    {t('auth.unverifiedBannerAction', 'Verifye kounye a')}
                  </Link>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="font-semibold text-gray-900">
                  {t('profile.security.phoneVerifiedTitle')}
                </p>
                <p className="text-xs text-gray-500">
                  {t('profile.security.phoneVerifiedDesc')}
                </p>
              </div>
              <span
                className={`rounded-md px-3 py-1 text-xs font-bold ${
                  phoneVerified
                    ? 'bg-green-100 text-green-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {phoneVerified
                  ? t('profile.security.verifiedBadge')
                  : t('profile.security.unverifiedBadge')}
              </span>
            </div>
          </div>
          <MfaSettingsCard />
          <ContactChangeCard onUserUpdated={hydrateUserFields} />
          <form
            onSubmit={handleChangePassword}
            className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm"
          >
            <h2 className="text-lg font-bold text-gray-900">
              {t('profile.security.passwordTitle')}
            </h2>

            {passwordError && (
              <div className="mt-3 rounded-md border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
                {passwordError}
              </div>
            )}

            <div
              className={`mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 ${
                shakingPassword ? 'animate-input-shake' : ''
              }`}
            >
              <div>
                <label
                  htmlFor="profile-current-password"
                  className="block text-sm font-medium text-gray-700"
                >
                  {t('profile.security.currentPassword')}
                </label>
                <div className="mt-1">
                  <PasswordInput
                    id="profile-current-password"
                    required
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => {
                      setCurrentPassword(e.target.value);
                      if (passwordError) setPasswordError(null);
                    }}
                    className={passwordError ? 'border-red-400' : ''}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="profile-new-password"
                  className="block text-sm font-medium text-gray-700"
                >
                  {t('profile.security.newPassword')}
                </label>
                <div className="mt-1">
                  <PasswordInput
                    id="profile-new-password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (passwordError) setPasswordError(null);
                    }}
                    className={passwordError ? 'border-red-400' : ''}
                  />
                </div>
                <p className="mt-1 text-xs text-gray-500">
                  {t('auth.passwordRulesHint')}
                </p>
              </div>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="submit"
                disabled={savingPassword}
                className="cursor-pointer rounded-lg bg-brand-primary px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary active:scale-[0.98] disabled:opacity-60"
              >
                {savingPassword
                  ? t('profile.info.saving')
                  : t('profile.security.changePasswordButton')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ABA 5: Privacidade */}
      {activeTab === 'privacy' && (
        <div className="mt-6 space-y-6">
          {/* Seção dedicada de E-mails Promocionais (separada dos Cookies) */}
          <form
            onSubmit={handleSavePrivacy}
            className="space-y-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm"
          >
            <div className="flex items-center gap-2">
              <Mail size={18} className="text-brand-primary" />
              <h2 className="text-lg font-bold text-gray-900">
                {t('profile.privacy.emailsSectionTitle')}
              </h2>
            </div>

            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="privacy-marketing-emails"
                    className="cursor-pointer font-semibold text-gray-900"
                  >
                    {t('profile.privacy.marketingEmailsTitle')}
                  </label>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                      marketingEmailsEnabled
                        ? 'bg-green-100 text-green-800'
                        : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {marketingEmailsEnabled
                      ? t('profile.privacy.statusEnabled')
                      : t('profile.privacy.statusDisabled')}
                  </span>
                </div>
                <p className="text-xs text-gray-500">
                  {t('profile.privacy.marketingEmailsDesc')}
                </p>
                <p className="text-xs font-medium text-brand-secondary">
                  {t('profile.privacy.marketingEmailsCriticalNote')}
                </p>
              </div>
              <input
                id="privacy-marketing-emails"
                type="checkbox"
                checked={marketingEmailsEnabled}
                onChange={(e) => setMarketingEmailsEnabled(e.target.checked)}
                className="mt-1 h-5 w-5 shrink-0 cursor-pointer accent-brand-primary"
              />
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                disabled={savingPrivacy}
                className="cursor-pointer rounded-lg bg-brand-primary px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary active:scale-[0.98] disabled:opacity-60"
              >
                {savingPrivacy
                  ? t('profile.info.saving')
                  : t('profile.privacy.savePreferences')}
              </button>
            </div>
          </form>

          {/* Seção dedicada de Cookies */}
          <form
            onSubmit={handleSavePrivacy}
            className="space-y-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm"
          >
            <h2 className="text-lg font-bold text-gray-900">
              {t('profile.privacy.cookiesTitle')}
            </h2>

            <div className="flex items-center justify-between gap-4 border-b border-gray-100 pb-4">
              <div>
                <p className="font-semibold text-gray-900">
                  {t('profile.privacy.essentialTitle')}
                </p>
                <p className="text-xs text-gray-500">
                  {t('profile.privacy.essentialDesc')}
                </p>
              </div>
              <input
                type="checkbox"
                checked
                disabled
                className="h-5 w-5 opacity-60"
              />
            </div>

            <div className="flex items-center justify-between gap-4 border-b border-gray-100 pb-4">
              <div>
                <p className="font-semibold text-gray-900">
                  {t('profile.privacy.analyticsTitle')}
                </p>
                <p className="text-xs text-gray-500">
                  {t('profile.privacy.analyticsDesc')}
                </p>
              </div>
              <input
                type="checkbox"
                checked={cookieAnalytics}
                onChange={(e) => setCookieAnalytics(e.target.checked)}
                className="h-5 w-5 cursor-pointer accent-brand-primary"
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="font-semibold text-gray-900">
                  {t('profile.privacy.marketingTitle')}
                </p>
                <p className="text-xs text-gray-500">
                  {t('profile.privacy.marketingDesc')}
                </p>
              </div>
              <input
                type="checkbox"
                checked={cookieMarketing}
                onChange={(e) => setCookieMarketing(e.target.checked)}
                className="h-5 w-5 cursor-pointer accent-brand-primary"
              />
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={savingPrivacy}
                className="cursor-pointer rounded-lg bg-brand-primary px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-secondary active:scale-[0.98] disabled:opacity-60"
              >
                {savingPrivacy
                  ? t('profile.info.saving')
                  : t('profile.privacy.saveCookies')}
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-bold text-gray-900">
              {t('profile.privacy.reportTitle')}
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              {t('profile.privacy.reportDesc')}
            </p>
            <p className="mt-2 rounded-lg border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 text-xs text-gray-700">
              {t('profile.privacy.reportIncludes')}
            </p>
            <button
              type="button"
              disabled={exporting}
              onClick={handleExportData}
              className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-brand-primary px-4 py-2.5 text-sm font-bold text-brand-primary transition hover:bg-brand-light active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Download size={16} />
              {exporting
                ? t('profile.privacy.exporting')
                : t('profile.privacy.exportButton')}
            </button>
          </div>

          <form
            onSubmit={handleDeactivateAccount}
            className="mt-10 rounded-xl border-2 border-red-200 bg-red-50/40 p-6 shadow-sm"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle size={22} className="mt-0.5 shrink-0 text-red-600" />
              <div>
                <h2 className="text-lg font-bold text-red-800">
                  {t('profile.privacy.dangerTitle')}
                </h2>
                <p className="mt-1 text-sm text-red-700">
                  {t('profile.privacy.dangerDesc')}
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-lg border border-red-200 bg-white p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-red-900">
                {t('profile.privacy.retentionTitle')}
              </p>
              <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-red-900/90">
                <li>{t('profile.privacy.retentionImmediate')}</li>
                <li>{t('profile.privacy.retentionFiscal')}</li>
                <li>{t('profile.privacy.retentionRecipients')}</li>
              </ul>
            </div>

            {deactivateError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-300 bg-red-50 p-3.5 text-sm font-medium text-red-800"
              >
                <p>{deactivateError}</p>
                {deactivateBlocked && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link
                      to="/orders"
                      className="inline-flex items-center rounded-lg border border-red-400 bg-white px-3 py-1.5 text-xs font-bold text-red-700 transition hover:bg-red-100"
                    >
                      {t('profile.privacy.goToOrdersLink')}
                    </Link>
                    {(user.role === 'SELLER' || user.role === 'ADMIN') && (
                      <Link
                        to="/seller"
                        className="inline-flex items-center rounded-lg border border-red-400 bg-white px-3 py-1.5 text-xs font-bold text-red-700 transition hover:bg-red-100"
                      >
                        {t('profile.privacy.goToSellerLink')}
                      </Link>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="mt-4 flex items-start gap-2.5">
              <input
                id="privacy-delete-consent"
                type="checkbox"
                checked={deactivateConsent}
                onChange={(e) => {
                  setDeactivateConsent(e.target.checked);
                  if (deactivateError) setDeactivateError(null);
                }}
                className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-red-600"
              />
              <label
                htmlFor="privacy-delete-consent"
                className="cursor-pointer text-sm font-semibold text-red-900"
              >
                {t('profile.privacy.deleteConsentLabel')}
              </label>
            </div>

            <div
              className={`mt-4 max-w-md ${
                shakingDeactivate ? 'animate-input-shake' : ''
              }`}
            >
              <label
                htmlFor="privacy-delete-password"
                className="block text-sm font-medium text-red-900"
              >
                {t('profile.privacy.confirmPasswordLabel')}
              </label>
              <div className="mt-1">
                <PasswordInput
                  id="privacy-delete-password"
                  required
                  autoComplete="current-password"
                  value={deactivatePassword}
                  onChange={(e) => {
                    setDeactivatePassword(e.target.value);
                    if (deactivateError) setDeactivateError(null);
                    if (deactivateBlocked) setDeactivateBlocked(false);
                  }}
                  className="border-red-300 bg-white focus:border-red-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={
                deactivating ||
                !deactivateConsent ||
                deactivatePassword.trim().length === 0
              }
              className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-lg bg-red-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-red-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Trash2 size={16} />
              {deactivating
                ? t('profile.privacy.deactivating')
                : t('profile.privacy.deactivateButton')}
            </button>
          </form>
        </div>
      )}

      {/* Modal de reenquadramento da foto de perfil */}
      {pendingAvatarFile && (
        <ImageCropperModal
          file={pendingAvatarFile}
          shape="circle"
          outputSize={400}
          title={t('upload.cropAvatarTitle')}
          onCancel={() => setPendingAvatarFile(null)}
          onConfirm={handleConfirmAvatarCrop}
        />
      )}
    </div>
  );
}