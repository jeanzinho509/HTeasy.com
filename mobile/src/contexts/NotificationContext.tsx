import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import { api } from '../lib/api';
import { useAuth } from './AuthContext';
import type { AppNotification } from '../types';

interface NotificationContextValue {
  notifications: AppNotification[];
  unreadCount: number;
  loading: boolean;
  refreshNotifications: (silent?: boolean) => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextValue>({
  notifications: [],
  unreadCount: 0,
  loading: false,
  refreshNotifications: async () => {},
  markAsRead: async () => {},
  markAllAsRead: async () => {},
});

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);

  const knownIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);

  const refreshNotifications = useCallback(
    async (silent = false) => {
      if (!user) {
        setNotifications([]);
        setUnreadCount(0);
        knownIdsRef.current.clear();
        initializedRef.current = false;
        return;
      }

      if (!silent) setLoading(true);
      try {
        const { data } = await api.get<{
          notifications: AppNotification[];
          unreadCount: number;
        }>('/notifications?limit=40');

        const list = data.notifications || [];
        setNotifications(list);
        setUnreadCount(data.unreadCount || 0);

        if (initializedRef.current) {
          const newlyArrived = list.filter(
            (item) => !item.readAt && !knownIdsRef.current.has(item.id)
          );

          for (const item of newlyArrived.slice(0, 3)) {
            Notifications.scheduleNotificationAsync({
              content: {
                title: item.title,
                body: item.body,
                sound: 'default',
                data: {
                  orderId: item.data?.orderId ?? '',
                  route:
                    item.data?.route ??
                    (item.type === 'NEW_SALE'
                      ? '/seller'
                      : item.type === 'PROMOTION'
                        ? '/catalog'
                        : '/orders'),
                },
              },
              trigger: null,
            }).catch(() => {});
          }
        }

        knownIdsRef.current = new Set(list.map((item) => item.id));
        initializedRef.current = true;
      } catch {
        // Ignora erro silencioso de rede em segundo plano
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [user]
  );

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      knownIdsRef.current.clear();
      initializedRef.current = false;
      return;
    }

    refreshNotifications(false);

    const intervalId = setInterval(() => {
      refreshNotifications(true);
    }, 20000);

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshNotifications(true);
      }
    });

    return () => {
      clearInterval(intervalId);
      appStateSub.remove();
    };
  }, [user, refreshNotifications]);

  const markAsRead = useCallback(async (id: string) => {
    const nowIso = new Date().toISOString();
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, readAt: nowIso } : n))
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
    api.patch(`/notifications/${id}/read`).catch(() => {});
  }, []);

  const markAllAsRead = useCallback(async () => {
    const nowIso = new Date().toISOString();
    setNotifications((prev) =>
      prev.map((n) => (n.readAt ? n : { ...n, readAt: nowIso }))
    );
    setUnreadCount(0);
    api.patch('/notifications/read-all').catch(() => {});
  }, []);

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        loading,
        refreshNotifications,
        markAsRead,
        markAllAsRead,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  return useContext(NotificationContext);
}