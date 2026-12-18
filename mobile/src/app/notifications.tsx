import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Bell,
  Check,
  Package,
  PackageCheck,
  Search,
  ShoppingBag,
  Sparkles,
  Tag,
  Truck,
} from 'lucide-react-native';
import { HTEasyLogo } from '../components/HTEasyLogo';
import { useNotifications } from '../contexts/NotificationContext';
import { colors } from '../theme/colors';
import type { AppNotification } from '../types';

type FilterTab = 'ALL' | 'ORDERS' | 'PROMOS';

function getVisualForNotification(item: AppNotification) {
  const stage = item.data?.stage;

  if (item.type === 'PROMOTION') {
    const isCoupon =
      item.title.toLowerCase().includes('koupon') ||
      item.title.toLowerCase().includes('coupon') ||
      item.title.toLowerCase().includes('cupom');

    if (isCoupon) {
      return {
        bg: '#f3e8ff',
        icon: <Tag size={20} color="#9333ea" />,
        tag: 'Koupon',
      };
    }
    return {
      bg: '#fef9c3',
      icon: <Sparkles size={20} color="#ca8a04" />,
      tag: 'Pwomosyon',
    };
  }

  if (item.type === 'NEW_SALE') {
    return {
      bg: '#dcfce7',
      icon: <ShoppingBag size={20} color="#16a34a" />,
      tag: 'Nouvo vant',
    };
  }

  if (item.type === 'ORDER_CONFIRMED') {
    return {
      bg: '#dcfce7',
      icon: <PackageCheck size={20} color="#16a34a" />,
      tag: 'Konfime',
    };
  }

  if (stage === 'DELIVERED') {
    return {
      bg: '#dcfce7',
      icon: <Package size={20} color="#16a34a" />,
      tag: 'Livre',
    };
  }

  if (item.type === 'ORDER_STATUS_UPDATED') {
    return {
      bg: '#dbeafe',
      icon: <Truck size={20} color={colors.brandPrimary} />,
      tag: 'Swivi kòmand',
    };
  }

  return {
    bg: '#f3f4f6',
    icon: <Bell size={20} color={colors.textSecondary} />,
    tag: 'HTEasy',
  };
}

export default function NotificationsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    notifications,
    unreadCount,
    loading,
    refreshNotifications,
    markAsRead,
    markAllAsRead,
  } = useNotifications();

  const [activeFilter, setActiveFilter] = useState<FilterTab>('ALL');
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      refreshNotifications(true);
    }, [refreshNotifications])
  );

  const filteredList = useMemo(() => {
    if (activeFilter === 'ORDERS') {
      return notifications.filter(
        (n) =>
          n.type === 'ORDER_CONFIRMED' ||
          n.type === 'ORDER_STATUS_UPDATED' ||
          n.type === 'NEW_SALE'
      );
    }
    if (activeFilter === 'PROMOS') {
      return notifications.filter(
        (n) => n.type === 'PROMOTION' || n.type === 'SYSTEM'
      );
    }
    return notifications;
  }, [notifications, activeFilter]);

  function formatRelativeTime(isoDate: string): string {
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
        defaultValue: `Sa gen ${diffHours} èdtan`,
      });
    }
    const diffDays = Math.floor(diffHours / 24);
    return t('notifications.daysAgo', {
      count: diffDays,
      defaultValue: `Sa gen ${diffDays} jou`,
    });
  }

  function handleOpenNotification(item: AppNotification) {
    if (!item.readAt) {
      markAsRead(item.id);
    }

    if (item.data?.route === '/seller' || item.type === 'NEW_SALE') {
      router.push('/seller');
    } else if (item.data?.route === '/catalog' || item.type === 'PROMOTION') {
      router.push('/(tabs)/catalog');
    } else if (item.data?.route === '/') {
      router.push('/');
    } else {
      router.push('/(tabs)/orders');
    }
  }

  const filterTabs: Array<{ key: FilterTab; label: string }> = [
    { key: 'ALL', label: t('home.allTab', { defaultValue: 'Tout' }) },
    { key: 'ORDERS', label: t('header.orders', { defaultValue: 'Kòmand yo' }) },
    {
      key: 'PROMOS',
      label: t('coupons.adminTab', { defaultValue: 'Pwomosyon & Koupon' }),
    },
  ];

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={styles.screen}>
        {/* Cabeçalho azul com Logo oficial + HTEasy + Sino + Busca */}
        <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
          <View style={styles.headerLeft}>
            <Pressable
              onPress={() => router.back()}
              style={styles.backBtn}
              accessibilityLabel="Back"
            >
              <ArrowLeft size={20} color="#ffffff" />
            </Pressable>
            <HTEasyLogo size={22} variant="onBlue" />
            <Text style={styles.headerBrand}>HTEasy</Text>
          </View>

          <View style={styles.headerRight}>
            <View style={styles.bellWrap}>
              <Bell size={20} color="#ffffff" />
              {unreadCount > 0 && (
                <View style={styles.redBadge}>
                  <Text style={styles.redBadgeText}>
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </Text>
                </View>
              )}
            </View>

            <Pressable
              onPress={() => router.push('/(tabs)/catalog')}
              style={styles.iconBtn}
            >
              <Search size={20} color="#ffffff" />
            </Pressable>
          </View>
        </View>

        {/* Título + Marcar todas como lidas + Filtros */}
        <View style={styles.topPanel}>
          <View style={styles.titleRow}>
            <Text style={styles.pageTitle}>
              {t('notifications.title', { defaultValue: 'Notifikasyon yo' })}
            </Text>

            {unreadCount > 0 && (
              <Pressable onPress={markAllAsRead} style={styles.markAllBtn}>
                <Check size={14} color={colors.brandPrimary} />
                <Text style={styles.markAllText}>
                  {t('notifications.markAllRead', {
                    defaultValue: 'Make tout kòm li',
                  })}
                </Text>
              </Pressable>
            )}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            {filterTabs.map((tab) => {
              const active = activeFilter === tab.key;
              return (
                <Pressable
                  key={tab.key}
                  onPress={() => setActiveFilter(tab.key)}
                  style={[styles.filterChip, active && styles.filterChipActive]}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      active && styles.filterChipTextActive,
                    ]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Lista de Notificações */}
        <ScrollView
          style={styles.list}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await refreshNotifications(true);
                setRefreshing(false);
              }}
            />
          }
        >
          {loading && notifications.length === 0 ? (
            <View style={styles.centerBox}>
              <ActivityIndicator color={colors.brandPrimary} />
            </View>
          ) : filteredList.length === 0 ? (
            <View style={styles.centerBox}>
              <Bell size={34} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>
                {t('notifications.emptyTitle', {
                  defaultValue: 'Pa gen okenn notifikasyon',
                })}
              </Text>
              <Text style={styles.emptyDesc}>
                {t('notifications.emptyDesc', {
                  defaultValue:
                    'Lè ou resevwa yon vant, yon mizajou kòmand oswa yon koupon, l ap parèt isit la.',
                })}
              </Text>
            </View>
          ) : (
            filteredList.map((item) => {
              const isUnread = !item.readAt;
              const visual = getVisualForNotification(item);

              return (
                <Pressable
                  key={item.id}
                  onPress={() => handleOpenNotification(item)}
                  style={[styles.cardRow, isUnread && styles.cardRowUnread]}
                >
                  <View
                    style={[
                      styles.iconCircle,
                      { backgroundColor: visual.bg },
                    ]}
                  >
                    {visual.icon}
                  </View>

                  <View style={styles.cardBody}>
                    <View style={styles.cardTitleRow}>
                      <Text
                        style={[
                          styles.cardTitle,
                          isUnread && styles.cardTitleUnread,
                        ]}
                        numberOfLines={2}
                      >
                        {item.title}
                      </Text>
                      {isUnread && <View style={styles.unreadDot} />}
                    </View>

                    <Text style={styles.cardMessage} numberOfLines={3}>
                      {item.body}
                    </Text>

                    <Text style={styles.cardMeta}>
                      {formatRelativeTime(item.createdAt)} · {visual.tag}
                    </Text>
                  </View>
                </Pressable>
              );
            })
          )}
        </ScrollView>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: 14,
    paddingBottom: 12,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  backBtn: { padding: 4, marginRight: 2 },
  headerBrand: { color: '#ffffff', fontSize: 19, fontWeight: '800' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  bellWrap: { position: 'relative', padding: 4 },
  redBadge: {
    position: 'absolute',
    top: -2,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#ef4444',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  redBadgeText: { color: '#ffffff', fontSize: 10, fontWeight: '900' },
  iconBtn: { padding: 4 },
  topPanel: {
    backgroundColor: colors.surface,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: 14,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  pageTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  markAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#eff6ff',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  markAllText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.brandPrimary,
  },
  filterRow: { gap: 8 },
  filterChip: {
    backgroundColor: '#f3f4f6',
    borderRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  filterChipActive: {
    backgroundColor: colors.brandPrimary,
  },
  filterChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  filterChipTextActive: {
    color: '#ffffff',
  },
  list: { flex: 1, backgroundColor: colors.surface },
  listContent: { paddingBottom: 32 },
  centerBox: {
    paddingVertical: 56,
    paddingHorizontal: 24,
    alignItems: 'center',
    gap: 10,
  },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  emptyDesc: {
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 19,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  cardRowUnread: {
    backgroundColor: '#eff6ff',
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  cardBody: { flex: 1, gap: 4 },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  cardTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  cardTitleUnread: {
    fontWeight: '800',
  },
  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.brandPrimary,
    marginTop: 5,
  },
  cardMessage: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 19,
  },
  cardMeta: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 3,
  },
});