import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  CheckCheck,
  PackageCheck,
  ShoppingBag,
  Tag,
  Truck,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import type { AppNotification, NotificationType } from '../../types';

function renderTypeIcon(type: NotificationType) {
  switch (type) {
    case 'NEW_SALE':
      return <ShoppingBag size={16} className="text-emerald-600" />;
    case 'ORDER_CONFIRMED':
      return <PackageCheck size={16} className="text-brand-primary" />;
    case 'ORDER_STATUS_UPDATED':
      return <Truck size={16} className="text-amber-600" />;
    case 'PROMOTION':
      return <Tag size={16} className="text-purple-600" />;
    default:
      return <Bell size={16} className="text-gray-600" />;
  }
}

export function NotificationBell() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  const fetchNotifications = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (!silent) setLoading(true);
      try {
        const { data } = await api.get<{
          notifications: AppNotification[];
          unreadCount: number;
        }>('/notifications?limit=20');
        setNotifications(data.notifications);
        setUnreadCount(data.unreadCount);
      } catch {
        // Falha silenciosa na atualizacao em segundo plano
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
      setOpen(false);
      return;
    }

    fetchNotifications(false);

    const intervalId = window.setInterval(() => {
      fetchNotifications(true);
    }, 30000);

    const handleFocus = () => {
      fetchNotifications(true);
    };

    window.addEventListener('focus', handleFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
    };
  }, [user, fetchNotifications]);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  if (!user) {
    return null;
  }

  const formatRelativeTime = (isoDate: string): string => {
    const diffMs = Date.now() - new Date(isoDate).getTime();
    const diffMinutes = Math.max(0, Math.floor(diffMs / 60000));
    if (diffMinutes < 1) return t('notifications.justNow');
    if (diffMinutes < 60) {
      return t('notifications.minutesAgo', { count: diffMinutes });
    }
    const diffHours = Math.floor(diffMinutes / 60);
    if (diffHours < 24) {
      return t('notifications.hoursAgo', { count: diffHours });
    }
    const diffDays = Math.floor(diffHours / 24);
    return t('notifications.daysAgo', { count: diffDays });
  };

  const handleToggle = () => {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) {
      fetchNotifications(true);
    }
  };

  const handleNotificationClick = async (item: AppNotification) => {
    if (!item.readAt) {
      const nowIso = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, readAt: nowIso } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));

      api.patch(`/notifications/${item.id}/read`).catch(() => {
        // Ignora erro de rede ao marcar leitura
      });
    }

    setOpen(false);

    const targetRoute =
      item.data?.route || (item.type === 'NEW_SALE' ? '/seller' : '/orders');
    navigate(targetRoute);
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await api.patch('/notifications/read-all');
      const nowIso = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((n) => (n.readAt ? n : { ...n, readAt: nowIso }))
      );
      setUnreadCount(0);
    } catch {
      // Ignora erro de rede
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label={t('notifications.ariaLabel')}
        aria-expanded={open}
        className="relative flex cursor-pointer items-center rounded-md p-1.5 text-white transition hover:bg-brand-secondary hover:text-brand-highlight"
      >
        <Bell size={20} />
        {unreadCount > 0 && (
          <span className="ml-1 rounded-md bg-brand-highlight px-1.5 py-0.5 text-[11px] font-extrabold leading-none text-brand-secondary">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-lg border border-gray-200 bg-white text-gray-800 shadow-lg sm:w-96">
          <div className="flex items-center justify-between border-b border-gray-100 bg-gray-50 px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-gray-900">
                {t('notifications.title')}
              </span>
              {unreadCount > 0 && (
                <span className="rounded-md bg-brand-light px-2 py-0.5 text-xs font-bold text-brand-primary">
                  {unreadCount}
                </span>
              )}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                disabled={markingAll}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-brand-primary transition hover:bg-blue-50 disabled:opacity-50"
              >
                <CheckCheck size={14} />
                <span>{t('notifications.markAllRead')}</span>
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-gray-100">
            {loading && notifications.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-gray-500">
                {t('notifications.loading')}
              </div>
            ) : notifications.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <Bell size={24} className="mx-auto text-gray-300" />
                <p className="mt-2 text-sm font-semibold text-gray-700">
                  {t('notifications.emptyTitle')}
                </p>
                <p className="mt-1 text-xs text-gray-500">
                  {t('notifications.emptyDesc')}
                </p>
              </div>
            ) : (
              notifications.map((item) => {
                const isUnread = !item.readAt;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNotificationClick(item)}
                    className={`flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left transition hover:bg-gray-50 ${
                      isUnread ? 'bg-blue-50/60' : 'bg-white'
                    }`}
                  >
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-gray-200 bg-white">
                      {renderTypeIcon(item.type)}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`text-xs leading-snug ${
                            isUnread
                              ? 'font-bold text-gray-900'
                              : 'font-semibold text-gray-700'
                          }`}
                        >
                          {item.title}
                        </p>
                        {isUnread && (
                          <span className="mt-1 h-2 w-2 shrink-0 rounded-sm bg-brand-primary" />
                        )}
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-gray-600">
                        {item.body}
                      </p>
                      <p className="mt-1.5 text-[11px] font-medium text-gray-400">
                        {formatRelativeTime(item.createdAt)}
                      </p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}