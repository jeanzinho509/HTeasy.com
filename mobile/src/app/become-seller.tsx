import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  ImageIcon,
  Lock,
  ShieldCheck,
  Store,
} from 'lucide-react-native';
import { api } from '../lib/api';
import {
  getPrivateDocumentSignedUrl,
  listPrivateDocuments,
  pickAndUploadPrivateDocument,
  resolveMobileUploadErrorCode,
} from '../lib/uploadImage';
import { useAuth } from '../contexts/AuthContext';
import { colors } from '../theme/colors';
import type {
  PrivateDocumentSummary,
  SellerApplicationStatus,
} from '../types';

const DOC_TYPES: Array<'CIN' | 'NIF' | 'PASSPORT' | 'LICENSE'> = [
  'CIN',
  'NIF',
  'PASSPORT',
  'LICENSE',
];

function formatDocSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function formatMimeLabel(mimeType: string): string {
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType === 'image/webp') return 'WebP';
  if (mimeType === 'image/png') return 'PNG';
  if (mimeType === 'image/jpeg') return 'JPEG';
  return mimeType;
}

export default function BecomeSellerScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user, aal, refreshUser } = useAuth();

  const [loading, setLoading] = useState(true);
  const [sellerStatus, setSellerStatus] =
    useState<SellerApplicationStatus>('NONE');
  const [rejectionReason, setRejectionReason] = useState<string | null>(null);

  const [storeName, setStoreName] = useState('');
  const [storeDescription, setStoreDescription] = useState('');
  const [businessPhone, setBusinessPhone] = useState(user?.phone || '');
  const [businessAddress, setBusinessAddress] = useState('');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('Haiti');
  const [documentType, setDocumentType] = useState<
    'CIN' | 'NIF' | 'PASSPORT' | 'LICENSE'
  >('CIN');
  const [documentNumber, setDocumentNumber] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Documentos privados KYC (Bloco 5)
  const [kycDocs, setKycDocs] = useState<PrivateDocumentSummary[]>([]);
  const [loadingKycDocs, setLoadingKycDocs] = useState(true);
  const [uploadingKyc, setUploadingKyc] = useState(false);
  const [kycUploadProgress, setKycUploadProgress] = useState<number | null>(
    null
  );
  const [openingDocId, setOpeningDocId] = useState<string | null>(null);
  const [kycError, setKycError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    if (!user) {
      setLoading(false);
      setLoadingKycDocs(false);
      return;
    }
    setLoading(true);
    setLoadingKycDocs(true);
    try {
      const [statusRes, docsRes] = await Promise.allSettled([
        api.get<{
          sellerStatus: SellerApplicationStatus;
          application?: {
            storeName: string;
            storeDescription: string;
            businessPhone: string;
            businessAddress: string;
            city: string;
            country: string;
            rejectionReason?: string | null;
          } | null;
        }>('/seller-applications/me'),
        listPrivateDocuments(),
      ]);

      if (statusRes.status === 'fulfilled') {
        const data = statusRes.value.data;
        setSellerStatus(data.sellerStatus);
        if (data.application) {
          setStoreName(data.application.storeName);
          setStoreDescription(data.application.storeDescription);
          setBusinessPhone(data.application.businessPhone);
          setBusinessAddress(data.application.businessAddress);
          setCity(data.application.city);
          setCountry(data.application.country || 'Haiti');
          setRejectionReason(data.application.rejectionReason ?? null);
        }
      }

      if (docsRes.status === 'fulfilled') {
        setKycDocs(docsRes.value);
      }
    } finally {
      setLoading(false);
      setLoadingKycDocs(false);
    }
  }, [user]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const emailOk = Boolean(user?.emailVerified);
  const mfaOk = Boolean(user?.twoFactorEnabled) && aal === 'aal2';

  async function handleUploadKyc(source: 'camera' | 'library') {
    setKycError(null);
    setUploadingKyc(true);
    setKycUploadProgress(0);
    try {
      const created = await pickAndUploadPrivateDocument(source, 'KYC_ID', {
        onProgress: (pct) => setKycUploadProgress(pct),
      });
      if (created) {
        setKycDocs((prev) => [
          created,
          ...prev.filter((d) => d.id !== created.id),
        ]);
        Alert.alert('HTEasy', t('kyc.uploadSuccess'));
      }
    } catch (err) {
      const code = resolveMobileUploadErrorCode(err);
      setKycError(
        code
          ? t(`upload.errors.${code}`, {
              defaultValue: t('upload.errors.GENERIC'),
            })
          : t('upload.errors.GENERIC')
      );
    } finally {
      setUploadingKyc(false);
      setKycUploadProgress(null);
    }
  }

  async function handleOpenKycDocument(documentId: string) {
    setKycError(null);
    setOpeningDocId(documentId);
    try {
      const { url } = await getPrivateDocumentSignedUrl(documentId);
      await Linking.openURL(url);
    } catch (err) {
      const code = resolveMobileUploadErrorCode(err);
      setKycError(
        code
          ? t(`upload.errors.${code}`, {
              defaultValue: t('upload.errors.GENERIC'),
            })
          : t('upload.errors.GENERIC')
      );
    } finally {
      setOpeningDocId(null);
    }
  }

  async function handleSubmit() {
    if (
      storeName.trim().length < 3 ||
      storeDescription.trim().length < 10 ||
      businessPhone.trim().length < 6 ||
      businessAddress.trim().length < 5 ||
      city.trim().length < 2 ||
      documentNumber.trim().length < 5
    ) {
      Alert.alert('HTEasy', 'Tanpri ranpli tout chan obligatwa yo kòrèkteman.');
      return;
    }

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
      await refreshUser();
      await loadStatus();
      Alert.alert(
        'HTEasy',
        'Dosye vandè ou a soumèt! Ekip administrasyon an pral verifye li byento.'
      );
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? err.response?.data?.message || 'Nou pa t ka soumèt demann lan.'
        : 'Nou pa t ka soumèt demann lan.';
      Alert.alert('HTEasy', msg);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.brandPrimary} />
      </View>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: 'Vin Vandè sou HTEasy' }} />
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.card}>
            <View style={styles.headerRow}>
              <Store size={20} color={colors.brandPrimary} />
              <Text style={styles.title}>Konplete dosye vandè ou a</Text>
            </View>
            <Text style={styles.muted}>
              Verifye imèl ou, aktive 2FA epi voye enfòmasyon boutik ou pou
              apwobasyon.
            </Text>

            <View style={styles.checkRow}>
              {emailOk ? (
                <CheckCircle2 size={17} color="#16a34a" />
              ) : (
                <AlertTriangle size={17} color="#d97706" />
              )}
              <Text style={styles.checkText}>1. Imèl verifye</Text>
              {!emailOk && user && (
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: '/auth/verify-email',
                      params: { email: user.email, autoSend: '1' },
                    })
                  }
                  style={styles.smallBtn}
                >
                  <Text style={styles.smallBtnText}>Verifye</Text>
                </Pressable>
              )}
            </View>

            <View style={styles.checkRow}>
              {mfaOk ? (
                <ShieldCheck size={17} color="#16a34a" />
              ) : (
                <AlertTriangle size={17} color="#d97706" />
              )}
              <Text style={styles.checkText}>2. 2FA aktive epi konfime</Text>
              {!mfaOk && (
                <Pressable
                  onPress={() => router.push('/profile/security')}
                  style={styles.smallBtn}
                >
                  <Text style={styles.smallBtnText}>Sekirite</Text>
                </Pressable>
              )}
            </View>
          </View>

          {/* Secao de documento privado KYC (Bloco 5) */}
          <View style={styles.card}>
            <View style={styles.headerRow}>
              <ShieldCheck size={19} color={colors.brandPrimary} />
              <Text style={styles.title}>{t('kyc.title')}</Text>
            </View>
            <Text style={styles.muted}>{t('kyc.subtitle')}</Text>

            <View style={styles.privacyBox}>
              <Lock size={14} color={colors.brandPrimary} />
              <Text style={styles.privacyText}>{t('kyc.privacyNote')}</Text>
            </View>

            <View style={styles.kycBtnRow}>
              <Pressable
                disabled={uploadingKyc}
                onPress={() => handleUploadKyc('camera')}
                style={[styles.kycBtn, uploadingKyc && { opacity: 0.6 }]}
              >
                <Camera size={15} color="#ffffff" />
                <Text style={styles.kycBtnText}>
                  {uploadingKyc && kycUploadProgress !== null
                    ? t('upload.uploadingProgress', {
                        percent: kycUploadProgress,
                      })
                    : t('kyc.cameraButton')}
                </Text>
              </Pressable>

              <Pressable
                disabled={uploadingKyc}
                onPress={() => handleUploadKyc('library')}
                style={[styles.kycBtnOutline, uploadingKyc && { opacity: 0.6 }]}
              >
                <ImageIcon size={15} color={colors.brandPrimary} />
                <Text style={styles.kycBtnOutlineText}>
                  {t('kyc.galleryButton')}
                </Text>
              </Pressable>
            </View>

            {uploadingKyc && kycUploadProgress !== null && (
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressBar,
                    { width: `${kycUploadProgress}%` },
                  ]}
                />
              </View>
            )}

            {kycError && <Text style={styles.errorText}>{kycError}</Text>}

            {loadingKycDocs ? (
              <View style={styles.skeletonBox} />
            ) : kycDocs.length === 0 ? (
              <Text style={styles.muted}>{t('kyc.emptyDocs')}</Text>
            ) : (
              <View style={{ gap: 8 }}>
                {kycDocs.map((doc) => (
                  <View key={doc.id} style={styles.docItemRow}>
                    <FileText size={16} color={colors.brandPrimary} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.docItemTitle}>
                        {t(`kyc.purposes.${doc.purpose}`, {
                          defaultValue: doc.purpose,
                        })}{' '}
                        ({formatMimeLabel(doc.mimeType)})
                      </Text>
                      <Text style={styles.docItemMeta}>
                        {formatDocSize(doc.sizeBytes)} ·{' '}
                        {t(`kyc.scanStatus.${doc.scanStatus}`, {
                          defaultValue: doc.scanStatus,
                        })}
                      </Text>
                    </View>
                    <Pressable
                      disabled={openingDocId === doc.id}
                      onPress={() => handleOpenKycDocument(doc.id)}
                      style={[
                        styles.viewDocBtn,
                        openingDocId === doc.id && { opacity: 0.6 },
                      ]}
                    >
                      <ExternalLink size={12} color={colors.brandPrimary} />
                      <Text style={styles.viewDocBtnText}>
                        {openingDocId === doc.id
                          ? t('kyc.openingDocument')
                          : t('kyc.viewDocument')}
                      </Text>
                    </Pressable>
                  </View>
                ))}
                <Text style={styles.docItemMeta}>{t('kyc.signedLinkHint')}</Text>
              </View>
            )}
          </View>

          {sellerStatus === 'UNDER_REVIEW' ? (
            <View style={styles.reviewCard}>
              <Clock size={22} color={colors.brandPrimary} />
              <Text style={styles.reviewTitle}>
                Demann ou a an kou verifikasyon
              </Text>
              <Text style={styles.muted}>
                N ap voye yon notifikasyon kou administrasyon an apwouve boutik
                ou a.
              </Text>
            </View>
          ) : (
            <View style={styles.card}>
              {sellerStatus === 'REJECTED' && rejectionReason && (
                <Text style={styles.errorText}>
                  Rezon refi anvan an: {rejectionReason}
                </Text>
              )}

              <Text style={styles.label}>Non boutik la</Text>
              <TextInput
                value={storeName}
                onChangeText={setStoreName}
                placeholder="Egz: Boutik Lakay Tech"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />

              <Text style={styles.label}>Deskripsyon boutik la</Text>
              <TextInput
                value={storeDescription}
                onChangeText={setStoreDescription}
                multiline
                numberOfLines={3}
                placeholder="Pwodwi ou pral vann..."
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { minHeight: 80, textAlignVertical: 'top' }]}
              />

              <Text style={styles.label}>Telefòn komèsyal (WhatsApp)</Text>
              <TextInput
                value={businessPhone}
                onChangeText={setBusinessPhone}
                keyboardType="phone-pad"
                placeholder="+509 3712-3456"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />

              <Text style={styles.label}>Adrès boutik / pwen retrè</Text>
              <TextInput
                value={businessAddress}
                onChangeText={setBusinessAddress}
                placeholder="Ri, nimewo ak katye"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />

              <Text style={styles.label}>Vil</Text>
              <TextInput
                value={city}
                onChangeText={setCity}
                placeholder="Port-au-Prince"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />

              <Text style={styles.label}>Kalite dokiman idantite</Text>
              <View style={styles.docRow}>
                {DOC_TYPES.map((dt) => {
                  const active = documentType === dt;
                  return (
                    <Pressable
                      key={dt}
                      onPress={() => setDocumentType(dt)}
                      style={[styles.docBtn, active && styles.docBtnActive]}
                    >
                      <Text
                        style={[
                          styles.docBtnText,
                          active && styles.docBtnTextActive,
                        ]}
                      >
                        {dt}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>Nimewo dokiman idantite</Text>
              <TextInput
                value={documentNumber}
                onChangeText={setDocumentNumber}
                placeholder="CIN, NIF oswa Paspò"
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />

              <Pressable
                disabled={!emailOk || !mfaOk || submitting}
                onPress={handleSubmit}
                style={[
                  styles.submitBtn,
                  (!emailOk || !mfaOk || submitting) && { opacity: 0.5 },
                ]}
              >
                <Text style={styles.submitBtnText}>
                  {submitting ? 'Ap voye...' : 'Soumèt demann vandè mwen'}
                </Text>
              </Pressable>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: { padding: 14, gap: 14, paddingBottom: 32 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 15,
    gap: 10,
  },
  reviewCard: {
    backgroundColor: colors.brandLight,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#bfdbfe',
    padding: 18,
    alignItems: 'center',
    gap: 8,
  },
  reviewTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.brandSecondary,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  muted: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  privacyBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: colors.brandLight,
    borderRadius: 6,
    padding: 10,
  },
  privacyText: {
    flex: 1,
    fontSize: 11,
    color: colors.textPrimary,
    lineHeight: 16,
  },
  kycBtnRow: { flexDirection: 'row', gap: 8 },
  kycBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  kycBtnText: { color: '#ffffff', fontSize: 12, fontWeight: '800' },
  kycBtnOutline: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  kycBtnOutlineText: {
    color: colors.brandPrimary,
    fontSize: 12,
    fontWeight: '800',
  },
  progressTrack: {
    height: 6,
    backgroundColor: '#e5e7eb',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressBar: {
    height: '100%',
    backgroundColor: colors.brandPrimary,
  },
  skeletonBox: {
    height: 46,
    borderRadius: 6,
    backgroundColor: '#f3f4f6',
  },
  docItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    padding: 10,
    backgroundColor: colors.background,
  },
  docItemTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  docItemMeta: { fontSize: 11, color: colors.textMuted },
  viewDocBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: colors.surface,
  },
  viewDocBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 6,
  },
  checkText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  smallBtn: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  smallBtnText: { color: '#ffffff', fontSize: 11, fontWeight: '800' },
  label: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 11,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.textPrimary,
  },
  docRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  docBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  docBtnActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  docBtnText: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
  docBtnTextActive: { color: '#ffffff' },
  errorText: { fontSize: 12, fontWeight: '700', color: colors.danger },
  submitBtn: {
    marginTop: 6,
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 13,
    alignItems: 'center',
  },
  submitBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '800' },
});