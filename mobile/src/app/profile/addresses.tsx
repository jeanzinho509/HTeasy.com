import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Stack, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { MapPin, Pencil, Plus, Star, Trash2 } from 'lucide-react-native';
import { api } from '../../lib/api';
import { colors } from '../../theme/colors';
import type { Address } from '../../types';

type AddressType = 'HOME' | 'WORK' | 'OTHER';

export default function AddressesScreen() {
  const { t } = useTranslation();

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [label, setLabel] = useState('');
  const [type, setType] = useState<AddressType>('HOME');
  const [recipientName, setRecipientName] = useState('');
  const [phone, setPhone] = useState('');
  const [street, setStreet] = useState('');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('Haiti');
  const [businessHours, setBusinessHours] = useState('');
  const [notes, setNotes] = useState('');
  const [isDefault, setIsDefault] = useState(false);

  const loadAddresses = useCallback(async () => {
    try {
      const { data } = await api.get<{ addresses: Address[] }>(
        '/profile/addresses'
      );
      setAddresses(data.addresses || []);
    } catch {
      setAddresses([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadAddresses();
    }, [loadAddresses])
  );

  function openNew() {
    setEditingId(null);
    setLabel('');
    setType('HOME');
    setRecipientName('');
    setPhone('');
    setStreet('');
    setCity('');
    setCountry('Haiti');
    setBusinessHours('');
    setNotes('');
    setIsDefault(addresses.length === 0);
    setShowForm(true);
  }

  function openEdit(addr: Address) {
    setEditingId(addr.id);
    setLabel(addr.label);
    setType(addr.type || 'HOME');
    setRecipientName(addr.recipientName);
    setPhone(addr.phone || '');
    setStreet(addr.street);
    setCity(addr.city);
    setCountry(addr.country || 'Haiti');
    setBusinessHours(addr.businessHours || '');
    setNotes(addr.notes || '');
    setIsDefault(addr.isDefault);
    setShowForm(true);
  }

  async function handleSave() {
    if (!label.trim() || !recipientName.trim() || !street.trim() || !city.trim()) {
      Alert.alert('HTEasy', t('profile.errors.VALIDATION_ERROR'));
      return;
    }

    setSaving(true);
    try {
      const payload = {
        label: label.trim(),
        type,
        recipientName: recipientName.trim(),
        phone: phone.trim() || null,
        street: street.trim(),
        city: city.trim(),
        country: country.trim() || 'Haiti',
        businessHours: businessHours.trim() || null,
        notes: notes.trim() || null,
        isDefault,
      };

      if (editingId) {
        await api.patch(`/profile/addresses/${editingId}`, payload);
      } else {
        await api.post('/profile/addresses', payload);
      }

      setShowForm(false);
      await loadAddresses();
      Alert.alert('HTEasy', t('profile.savedNotice'));
    } catch {
      Alert.alert('HTEasy', t('profile.errors.VALIDATION_ERROR'));
    } finally {
      setSaving(false);
    }
  }

  async function handleSetDefault(id: string) {
    try {
      await api.patch(`/profile/addresses/${id}/default`);
      await loadAddresses();
    } catch {
      Alert.alert('HTEasy', t('profile.errors.GENERIC'));
    }
  }

  function handleDelete(addr: Address) {
    Alert.alert(
      'HTEasy',
      t('profile.addresses.confirmDelete', { label: addr.label }),
      [
        { text: t('profile.addresses.form.cancel'), style: 'cancel' },
        {
          text: t('profile.addresses.delete'),
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/profile/addresses/${addr.id}`);
              await loadAddresses();
            } catch {
              Alert.alert('HTEasy', t('profile.errors.GENERIC'));
            }
          },
        },
      ]
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: t('cart.manageAddresses') }} />
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.container}>
          {!showForm && (
            <Pressable onPress={openNew} style={styles.addBtn}>
              <Plus size={18} color="#ffffff" />
              <Text style={styles.addBtnText}>
                {t('profile.addresses.addNew')}
              </Text>
            </Pressable>
          )}

          {showForm && (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>
                {editingId
                  ? t('profile.addresses.editTitle')
                  : t('profile.addresses.addNew')}
              </Text>

              <View style={styles.field}>
                <Text style={styles.label}>
                  {t('profile.addresses.form.label')}
                </Text>
                <TextInput
                  value={label}
                  onChangeText={setLabel}
                  placeholder={t('profile.addresses.form.labelPlaceholder')}
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>
                  {t('profile.addresses.form.type')}
                </Text>
                <View style={styles.typeRow}>
                  {(['HOME', 'WORK', 'OTHER'] as AddressType[]).map((opt) => (
                    <Pressable
                      key={opt}
                      onPress={() => setType(opt)}
                      style={[
                        styles.typeBtn,
                        type === opt && styles.typeBtnActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.typeText,
                          type === opt && styles.typeTextActive,
                        ]}
                      >
                        {t(`profile.addresses.types.${opt}`)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>
                  {t('profile.addresses.form.recipientName')}
                </Text>
                <TextInput
                  value={recipientName}
                  onChangeText={setRecipientName}
                  style={styles.input}
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>
                  {t('profile.addresses.form.phone')}
                </Text>
                <TextInput
                  value={phone}
                  onChangeText={setPhone}
                  keyboardType="phone-pad"
                  placeholder="+509 3700-0000"
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />
              </View>

              <View style={styles.field}>
                <Text style={styles.label}>
                  {t('profile.addresses.form.street')}
                </Text>
                <TextInput
                  value={street}
                  onChangeText={setStreet}
                  style={styles.input}
                />
              </View>

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={[styles.field, { flex: 1 }]}>
                  <Text style={styles.label}>
                    {t('profile.addresses.form.city')}
                  </Text>
                  <TextInput
                    value={city}
                    onChangeText={setCity}
                    style={styles.input}
                  />
                </View>
                <View style={[styles.field, { flex: 1 }]}>
                  <Text style={styles.label}>
                    {t('profile.addresses.form.country')}
                  </Text>
                  <TextInput
                    value={country}
                    onChangeText={setCountry}
                    style={styles.input}
                  />
                </View>
              </View>

              {type === 'WORK' && (
                <View style={styles.field}>
                  <Text style={styles.label}>
                    {t('profile.addresses.form.businessHours')}
                  </Text>
                  <TextInput
                    value={businessHours}
                    onChangeText={setBusinessHours}
                    placeholder={t(
                      'profile.addresses.form.businessHoursPlaceholder'
                    )}
                    placeholderTextColor={colors.textMuted}
                    style={styles.input}
                  />
                </View>
              )}

              <View style={styles.field}>
                <Text style={styles.label}>
                  {t('profile.addresses.form.notes')}
                </Text>
                <TextInput
                  value={notes}
                  onChangeText={setNotes}
                  placeholder={t('profile.addresses.form.notesPlaceholder')}
                  placeholderTextColor={colors.textMuted}
                  style={styles.input}
                />
              </View>

              <View style={styles.switchRow}>
                <Text style={[styles.label, { flex: 1 }]}>
                  {t('profile.addresses.form.isDefault')}
                </Text>
                <Switch
                  value={isDefault}
                  onValueChange={setIsDefault}
                  trackColor={{ false: '#d1d5db', true: colors.brandLight }}
                  thumbColor={isDefault ? colors.brandPrimary : '#f3f4f6'}
                />
              </View>

              <View style={styles.formActions}>
                <Pressable
                  onPress={() => setShowForm(false)}
                  style={styles.cancelBtn}
                >
                  <Text style={styles.cancelBtnText}>
                    {t('profile.addresses.form.cancel')}
                  </Text>
                </Pressable>
                <Pressable
                  disabled={saving}
                  onPress={handleSave}
                  style={[styles.saveBtn, saving && { opacity: 0.6 }]}
                >
                  <Text style={styles.saveBtnText}>
                    {saving
                      ? t('profile.info.saving')
                      : t('profile.addresses.form.save')}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}

          {loading ? (
            <ActivityIndicator
              color={colors.brandPrimary}
              style={{ marginTop: 24 }}
            />
          ) : addresses.length === 0 && !showForm ? (
            <View style={styles.card}>
              <Text style={styles.mutedText}>
                {t('profile.addresses.empty')}
              </Text>
            </View>
          ) : (
            addresses.map((addr) => (
              <View key={addr.id} style={styles.card}>
                <View style={styles.addrHeader}>
                  <MapPin size={16} color={colors.brandPrimary} />
                  <Text style={styles.addrTitle}>{addr.label}</Text>
                  {addr.isDefault && (
                    <View style={styles.defaultBadge}>
                      <Text style={styles.defaultBadgeText}>
                        {t('profile.addresses.defaultBadge')}
                      </Text>
                    </View>
                  )}
                </View>

                <Text style={styles.addrLine}>
                  {addr.recipientName}
                  {addr.phone ? ` | ${addr.phone}` : ''}
                </Text>
                <Text style={styles.addrLine}>
                  {addr.street}, {addr.city}, {addr.country}
                </Text>
                {addr.businessHours ? (
                  <Text style={styles.mutedText}>{addr.businessHours}</Text>
                ) : null}

                <View style={styles.addrActions}>
                  {!addr.isDefault && (
                    <Pressable
                      onPress={() => handleSetDefault(addr.id)}
                      style={styles.actionChip}
                    >
                      <Star size={13} color={colors.brandPrimary} />
                      <Text style={styles.actionChipText}>
                        {t('profile.addresses.setDefault')}
                      </Text>
                    </Pressable>
                  )}
                  <Pressable
                    onPress={() => openEdit(addr)}
                    style={styles.actionChip}
                  >
                    <Pencil size={13} color={colors.textPrimary} />
                    <Text style={styles.actionChipText}>
                      {t('profile.addresses.edit')}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleDelete(addr)}
                    style={[styles.actionChip, { borderColor: '#fecaca' }]}
                  >
                    <Trash2 size={13} color={colors.danger} />
                    <Text
                      style={[styles.actionChipText, { color: colors.danger }]}
                    >
                      {t('profile.addresses.delete')}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ))
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: { padding: 14, gap: 12, paddingBottom: 32 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 12,
  },
  addBtnText: { color: '#ffffff', fontSize: 14, fontWeight: '800' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 15,
    gap: 10,
  },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  field: { gap: 5 },
  label: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 14,
    color: colors.textPrimary,
  },
  typeRow: { flexDirection: 'row', gap: 8 },
  typeBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingVertical: 8,
    alignItems: 'center',
  },
  typeBtnActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandLight,
  },
  typeText: { fontSize: 12, fontWeight: '700', color: colors.textSecondary },
  typeTextActive: { color: colors.brandPrimary },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  formActions: { flexDirection: 'row', gap: 10, marginTop: 6 },
  cancelBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingVertical: 11,
    alignItems: 'center',
  },
  cancelBtnText: { fontSize: 13, fontWeight: '700', color: colors.textSecondary },
  saveBtn: {
    flex: 1,
    backgroundColor: colors.brandPrimary,
    borderRadius: 6,
    paddingVertical: 11,
    alignItems: 'center',
  },
  saveBtnText: { color: '#ffffff', fontSize: 13, fontWeight: '800' },
  addrHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  addrTitle: { fontSize: 15, fontWeight: '800', color: colors.textPrimary },
  defaultBadge: {
    backgroundColor: colors.brandLight,
    borderRadius: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  defaultBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  addrLine: { fontSize: 13, color: colors.textSecondary },
  mutedText: { fontSize: 12, color: colors.textMuted },
  addrActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  actionChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
});