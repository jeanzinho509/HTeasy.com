import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Stack, useRouter } from 'expo-router';
import axios from 'axios';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Store,
} from 'lucide-react-native';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { colors } from '../theme/colors';
import type { SellerApplicationStatus } from '../types';

const DOC_TYPES: Array<'CIN' | 'NIF' | 'PASSPORT' | 'LICENSE'> = [
  'CIN',
  'NIF',
  'PASSPORT',
  'LICENSE',
];

export default function BecomeSellerScreen() {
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

  const loadStatus = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data } = await api.get<{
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
      }>('/seller-applications/me');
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
    } catch {
      // Mantém estado inicial
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const emailOk = Boolean(user?.emailVerified);
  const mfaOk = Boolean(user?.twoFactorEnabled) && aal === 'aal2';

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