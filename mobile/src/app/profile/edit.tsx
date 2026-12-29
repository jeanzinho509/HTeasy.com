import { useEffect, useState } from 'react';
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
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  Camera,
  ImageIcon,
  Shield,
  Trash2,
  User as UserIcon,
} from 'lucide-react-native';
import { api } from '../../lib/api';
import {
  pickAndUploadImage,
  resolveMobileUploadErrorCode,
} from '../../lib/uploadImage';
import { VariantImage } from '../../components/VariantImage';
import { useAuth } from '../../contexts/AuthContext';
import { colors } from '../../theme/colors';
import type { User } from '../../types';

export default function EditProfileScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user, updateUser } = useAuth();

  const [name, setName] = useState(user?.name || '');
  const [preferredName, setPreferredName] = useState(user?.preferredName || '');
  const [username, setUsername] = useState(user?.username || '');
  const [taxAddress, setTaxAddress] = useState(user?.taxAddress || '');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    user?.avatarUrl || null
  );

  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ user: User }>('/profile')
      .then((res) => {
        const u = res.data.user;
        updateUser(u);
        setName(u.name || '');
        setPreferredName(u.preferredName || '');
        setUsername(u.username || '');
        setTaxAddress(u.taxAddress || '');
        setAvatarUrl(u.avatarUrl || null);
      })
      .catch(() => {});
  }, []);

  async function handleAvatarUpload(source: 'camera' | 'library') {
    setError(null);
    setUploading(true);
    setUploadProgress(0);
    try {
      const url = await pickAndUploadImage(source, {
        onProgress: (pct) => setUploadProgress(pct),
      });
      if (!url) return;
      const { data } = await api.patch<{ user: User }>('/profile', {
        avatarUrl: url,
      });
      setAvatarUrl(data.user.avatarUrl || url);
      updateUser(data.user);
      Alert.alert('HTEasy', t('profile.savedNotice'));
    } catch (err) {
      const code = resolveMobileUploadErrorCode(err);
      setError(
        code
          ? t(`upload.errors.${code}`, {
              defaultValue: t('upload.uploadError'),
            })
          : t('upload.uploadError')
      );
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  }

  async function handleRemoveAvatar() {
    setUploading(true);
    try {
      const { data } = await api.patch<{ user: User }>('/profile', {
        avatarUrl: '',
      });
      setAvatarUrl(null);
      updateUser(data.user);
    } catch {
      setError(t('profile.errors.GENERIC'));
    } finally {
      setUploading(false);
    }
  }

  async function handleSave() {
    setError(null);
    setSaving(true);
    try {
      const { data } = await api.patch<{ user: User }>('/profile', {
        name: name.trim(),
        preferredName: preferredName.trim() || null,
        username: username.trim() || '',
        taxAddress: taxAddress.trim() || null,
      });
      updateUser(data.user);
      Alert.alert('HTEasy', t('profile.savedNotice'));
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const code = err.response?.data?.code as string | undefined;
        setError(
          code
            ? t(`profile.errors.${code}`, {
                defaultValue: t(`upload.errors.${code}`, {
                  defaultValue: t('profile.errors.GENERIC'),
                }),
              })
            : t('profile.errors.GENERIC')
        );
      } else {
        setError(t('profile.errors.GENERIC'));
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: t('profile.tabs.info') }} />
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.container}>
          {error && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          {/* Foto de Perfil */}
          <View style={styles.card}>
            <View style={styles.avatarRow}>
              <View style={styles.avatar}>
                {avatarUrl ? (
                  <VariantImage
                    url={avatarUrl}
                    variant="thumb"
                    style={styles.avatarImg}
                  />
                ) : (
                  <UserIcon size={32} color={colors.brandPrimary} />
                )}
              </View>

              <View style={{ flex: 1, gap: 8 }}>
                <View style={styles.photoBtns}>
                  <Pressable
                    disabled={uploading}
                    onPress={() => handleAvatarUpload('library')}
                    style={styles.photoBtn}
                  >
                    <ImageIcon size={15} color={colors.brandPrimary} />
                    <Text style={styles.photoBtnText}>
                      {uploading
                        ? uploadProgress !== null
                          ? t('upload.uploadingProgress', {
                              percent: uploadProgress,
                            })
                          : t('upload.uploading')
                        : t('upload.chooseAvatar')}
                    </Text>
                  </Pressable>

                  <Pressable
                    disabled={uploading}
                    onPress={() => handleAvatarUpload('camera')}
                    style={styles.cameraBtn}
                  >
                    <Camera size={16} color={colors.brandPrimary} />
                  </Pressable>
                </View>

                {avatarUrl && (
                  <Pressable
                    disabled={uploading}
                    onPress={handleRemoveAvatar}
                    style={styles.removeRow}
                  >
                    <Trash2 size={13} color={colors.danger} />
                    <Text style={styles.removeText}>
                      {t('upload.removeAvatar')}
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
            {uploading && <ActivityIndicator color={colors.brandPrimary} />}
          </View>

          {/* Campos de dados */}
          <View style={styles.card}>
            <View style={styles.field}>
              <Text style={styles.label}>{t('profile.info.fullNameLabel')}</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                style={styles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>
                {t('profile.info.preferredNameLabel')}
              </Text>
              <TextInput
                value={preferredName}
                onChangeText={setPreferredName}
                placeholder={t('profile.info.preferredNamePlaceholder')}
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{t('profile.info.usernameLabel')}</Text>
              <TextInput
                value={username}
                onChangeText={setUsername}
                autoCapitalize="none"
                placeholder={t('profile.info.usernamePlaceholder')}
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{t('profile.info.emailLabel')}</Text>
              <TextInput
                value={user?.email || ''}
                editable={false}
                style={[styles.input, styles.readOnlyInput]}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>{t('profile.info.phoneLabel')}</Text>
              <TextInput
                value={user?.phone || t('profile.security.contactChange.notSet')}
                editable={false}
                style={[styles.input, styles.readOnlyInput]}
              />
            </View>

            <View style={styles.securityShortcutBox}>
              <Text style={styles.securityShortcutHint}>
                {t('profile.info.managedInSecurityHint')}
              </Text>
              <Pressable
                onPress={() => router.push('/profile/security')}
                style={styles.securityShortcutBtn}
              >
                <Shield size={14} color={colors.brandPrimary} />
                <Text style={styles.securityShortcutBtnText}>
                  {t('profile.info.changeInSecurityAction')}
                </Text>
              </Pressable>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>
                {t('profile.info.taxAddressLabel')}
              </Text>
              <TextInput
                value={taxAddress}
                onChangeText={setTaxAddress}
                placeholder={t('profile.info.taxAddressPlaceholder')}
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
            </View>

            <Pressable
              disabled={saving}
              onPress={handleSave}
              style={[styles.saveBtn, saving && { opacity: 0.6 }]}
            >
              <Text style={styles.saveBtnText}>
                {saving
                  ? t('profile.info.saving')
                  : t('profile.info.saveButton')}
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: { padding: 14, gap: 14, paddingBottom: 32 },
  errorBox: { backgroundColor: colors.dangerBg, borderRadius: 6, padding: 12 },
  errorText: { color: colors.danger, fontSize: 13, fontWeight: '600' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 12,
  },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 8,
    backgroundColor: colors.brandLight,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: { width: '100%', height: '100%' },
  photoBtns: { flexDirection: 'row', gap: 8 },
  photoBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 9,
    paddingHorizontal: 10,
  },
  photoBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  cameraBtn: {
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    borderRadius: 6,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  removeRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  removeText: { fontSize: 12, fontWeight: '600', color: colors.danger },
  field: { gap: 5 },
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
  readOnlyInput: {
    backgroundColor: '#f3f4f6',
    color: colors.textMuted,
  },
  securityShortcutBox: {
    backgroundColor: '#f9fafb',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    padding: 10,
    gap: 8,
  },
  securityShortcutHint: {
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 16,
  },
  securityShortcutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignSelf: 'flex-start',
  },
  securityShortcutBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  saveBtn: {
    marginTop: 4,
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 13,
    alignItems: 'center',
  },
  saveBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '800' },
});