import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  CheckCheck,
  PackageCheck,
  ShoppingBag,
  Tag,
  Truck,
  X,
} from 'lucide-react-native';
import { colors } from '../theme/colors';
import type { AppNotification, NotificationType } from '../types';

interface NotificationsModalProps {
  visible: boolean;
  onClose: () => void;
  notifications: AppNotification[];
  unreadCount: number;
  loading: boolean;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
}

function renderNotificationIcon(type: NotificationType) {
  switch (type) {
    case 'NEW_SALE':
      return <ShoppingBag size={18} color={colors.success} />;
    case 'ORDER_CONFIRMED':
      return <PackageCheck size={18} color={colors.brandPrimary} />;
    case 'ORDER_STATUS_UPDATED':
      return <Truck size={18} color={colors.warning} />;
    case 'PROMOTION':
      return <Tag size={18} color="#7c3aed" />;
    default:
      return <Bell size={18} color={colors.textSecondary} />;
  }
}

export function NotificationsModal({
  visible,
  onClose,
  notifications,
  unreadCount,
  loading,
  onMarkRead,
  onMarkAllRead,
}: NotificationsModalProps) {
  const { t } = useTranslation();
  const router = useRouter();

  const formatRelativeTime = (isoDate: string): string => {
    const diffMs = Date.now() - new Date(isoDate).getTime();
    const diffMinutes = Math.max(0, Math.floor(diffMs / 60000));
    if (diffMinutes < 1) {
      return t('notifications.justNow', { defaultValue: 'Kounye a' });
    }
    if (diffMinutes < 60) {
      return t('notifications.minutesAgo', {
        count: diffMinutes,
        defaultValue: `Sa gen ${diffMinutes} min`,
      });
    }
    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours < 24) {
      return t('notifications.hoursAgo', {
        count: diffHours,
        defaultValue: `Sa gen ${diffHours} è`,
      });
    }
    const diffDays = Math.floor(diffHours / 24);
    return t('notifications.daysAgo', {
      count: diffDays,
      defaultValue: `Sa gen ${diffDays} jou`,
    });
  };

  const handlePressItem = (item: AppNotification) => {
    if (!item.readAt) {
      onMarkRead(item.id);
    }
    onClose();

    if (item.data?.route === '/seller' || item.type === 'NEW_SALE') {
      router.push('/seller');
    } else if (item.data?.route === '/catalog' || item.type === 'PROMOTION') {
      router.push('/(tabs)/catalog');
    } else if (item.data?.route === '/') {
      router.push('/');
    } else {
      router.push('/(tabs)/orders');
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Text style={styles.headerTitle}>
                {t('notifications.title', { defaultValue: 'Notifikasyon yo' })}
              </Text>
              {unreadCount > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{unreadCount}</Text>
                </View>
              )}
            </View>

            <View style={styles.headerRight}>
              {unreadCount > 0 && (
                <Pressable onPress={onMarkAllRead} style={styles.markAllBtn}>
                  <CheckCheck size={14} color={colors.brandPrimary} />
                  <Text style={styles.markAllText}>
                    {t('notifications.markAllRead', {
                      defaultValue: 'Make tout kòm li',
                    })}
                  </Text>
                </Pressable>
              )}

              <Pressable onPress={onClose} style={styles.closeBtn}>
                <X size={20} color={colors.textSecondary} />
              </Pressable>
            </View>
          </View>

          {loading && notifications.length === 0 ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="small" color={colors.brandPrimary} />
            </View>
          ) : notifications.length === 0 ? (
            <View style={styles.centerBox}>
              <Bell size={28} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>
                {t('notifications.emptyTitle', {
                  defaultValue: 'Pa gen okenn notifikasyon',
                })}
              </Text>
              <Text style={styles.emptyDesc}>
                {t('notifications.emptyDesc', {
                  defaultValue:
                    'Lè ou resevwa yon vant oswa yon mizajou kòmand, l ap parèt isit la.',
                })}
              </Text>
            </View>
          ) : (
            <ScrollView
              style={styles.list}
              contentContainerStyle={styles.listContent}
            >
              {notifications.map((item) => {
                const isUnread = !item.readAt;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => handlePressItem(item)}
                    style={[styles.itemRow, isUnread && styles.itemRowUnread]}
                  >
                    <View style={styles.iconBox}>
                      {renderNotificationIcon(item.type)}
                    </View>

                    <View style={styles.itemBody}>
                      <View style={styles.itemTop}>
                        <Text
                          style={[
                            styles.itemTitle,
                            isUnread && styles.itemTitleUnread,
                          ]}
                          numberOfLines={2}
                        >
                          {item.title}
                        </Text>
                        {isUnread && <View style={styles.unreadDot} />}
                      </View>

                      <Text style={styles.itemMessage} numberOfLines={3}>
                        {item.body}
                      </Text>

                      <Text style={styles.itemTime}>
                        {formatRelativeTime(item.createdAt)}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    maxHeight: '80%',
    minHeight: 320,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  badge: {
    backgroundColor: colors.brandLight,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.brandPrimary,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  markAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.brandLight,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  markAllText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  closeBtn: {
    padding: 4,
  },
  centerBox: {
    paddingVertical: 44,
    paddingHorizontal: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: 4,
  },
  emptyDesc: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 18,
  },
  list: {
    flexGrow: 0,
  },
  listContent: {
    paddingBottom: 24,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  itemRowUnread: {
    backgroundColor: '#eff6ff',
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  itemBody: {
    flex: 1,
    gap: 4,
  },
  itemTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  itemTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  itemTitleUnread: {
    color: colors.textPrimary,
    fontWeight: '800',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.brandPrimary,
    marginTop: 4,
  },
  itemMessage: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 17,
  },
  itemTime: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
});