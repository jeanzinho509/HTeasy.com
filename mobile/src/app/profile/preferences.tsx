import { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { api } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { colors } from '../../theme/colors';
import type { PaymentProvider, User } from '../../types';

const PROVIDERS: Array<PaymentProvider | null> = [
  null,
  'MONCASH',
  'NATCASH',
  'HAITI_CARD',
  'STRIPE',
  'PAYPAL',
  'CASHAPP',
];

export default function PaymentPreferenceScreen() {
  const { t } = useTranslation();
  const { user, updateUser } = useAuth();

  const [selected, setSelected] = useState<PaymentProvider | null>(
    user?.preferredPaymentProvider ?? null
  );
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      const { data } = await api.patch<{ user: User }>('/profile', {
        preferredPaymentProvider: selected,
      });
      updateUser(data.user);
      Alert.alert('HTEasy', t('profile.savedNotice'));
    } catch {
      Alert.alert('HTEasy', t('profile.errors.GENERIC'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: t('profile.tabs.payment') }} />
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.container}
      >
        <View style={styles.card}>
          <Text style={styles.title}>{t('profile.payment.title')}</Text>
          <Text style={styles.desc}>{t('profile.payment.description')}</Text>

          <View style={{ gap: 8 }}>
            {PROVIDERS.map((provider) => {
              const active = selected === provider;
              return (
                <Pressable
                  key={provider || 'NONE'}
                  onPress={() => setSelected(provider)}
                  style={[styles.option, active && styles.optionActive]}
                >
                  <Text
                    style={[
                      styles.optionText,
                      active && styles.optionTextActive,
                    ]}
                  >
                    {provider
                      ? t(`payment.providers.${provider}`)
                      : t('profile.payment.noneOption')}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            disabled={saving}
            onPress={handleSave}
            style={[styles.saveBtn, saving && { opacity: 0.6 }]}
          >
            <Text style={styles.saveBtnText}>
              {saving
                ? t('profile.info.saving')
                : t('profile.payment.saveButton')}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: { padding: 14, paddingBottom: 28 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 12,
  },
  title: { fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  desc: { fontSize: 13, color: colors.textMuted, lineHeight: 19 },
  option: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  optionActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandLight,
  },
  optionText: { fontSize: 13, fontWeight: '600', color: colors.textPrimary },
  optionTextActive: { color: colors.brandPrimary, fontWeight: '800' },
  saveBtn: {
    marginTop: 6,
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 13,
    alignItems: 'center',
  },
  saveBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '800' },
});