
import { useEffect, useState } from 'react';
import { useDealer } from '../auth/AuthContext';

type Notification = {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
};

const STORAGE_PREFIX = 'quorum-dealer-notifications';

function getStorageKey(dealerId: string) {
  return `${STORAGE_PREFIX}-${dealerId}`;
}

function isNotification(value: unknown): value is Notification {
  if (!value || typeof value !== 'object') return false;

  const item = value as Record<string, unknown>;

  return (
    typeof item.id === 'string' &&
    typeof item.title === 'string' &&
    typeof item.message === 'string' &&
    typeof item.time === 'string' &&
    typeof item.read === 'boolean'
  );
}

function loadNotifications(dealerId: string): Notification[] {
  try {
    const saved = localStorage.getItem(getStorageKey(dealerId));

    if (!saved) {
      return [{
        id: 'welcome',
        title: 'Welcome to QUORUM',
        message: 'Your dealer notification center is ready.',
        time: new Date().toISOString(),
        read: false,
      }];
    }

    const parsed: unknown = JSON.parse(saved);

    if (!Array.isArray(parsed)) return [];

    return parsed.filter(isNotification);
  } catch {
    return [];
  }
}

export function NotificationCenter() {
  const dealer = useDealer();
  const dealerId = dealer.id;

  const [notifications, setNotifications] = useState<Notification[]>(
    () => loadNotifications(dealerId)
  );
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setNotifications(loadNotifications(dealerId));
    setOpen(false);
  }, [dealerId]);

  const unreadCount = notifications.filter((item) => !item.read).length;

  useEffect(() => {
    try {
      localStorage.setItem(
        getStorageKey(dealerId),
        JSON.stringify(notifications)
      );
    } catch {
      // Keep the notification center usable if storage is unavailable.
    }
  }, [notifications, dealerId]);

  useEffect(() => {
    if (!open) return;

    const closeOutside = (event: PointerEvent) => {
      const target = event.target;

      if (
        target instanceof Element &&
        !target.closest('.d-notification-center')
      ) {
        setOpen(false);
      }
    };

    const closeEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeEscape);

    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeEscape);
    };
  }, [open]);

  function markAllRead() {
    setNotifications((current) =>
      current.map((item) => ({ ...item, read: true }))
    );
  }

  function markRead(id: string) {
    setNotifications((current) =>
      current.map((item) =>
        item.id === id ? { ...item, read: true } : item
      )
    );
  }

  function clearNotifications() {
    setNotifications([]);
  }

  function formatTime(value: string) {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '';

    return date.toLocaleString([], {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  }

  return (
    <div className="d-notification-center">
      <button
        type="button"
        className="d-notification-trigger"
        aria-label={`Notifications, ${unreadCount} unread`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((current) => !current)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
          <path d="M10 21h4" />
        </svg>

        {unreadCount > 0 && (
          <span className="d-notification-count">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <section
          className="d-notification-panel"
          role="dialog"
          aria-label="Notifications"
        >
          <div className="d-notification-heading">
            <div>
              <h2>Notifications</h2>
              <p>{unreadCount} unread notifications</p>
            </div>

            <button
              type="button"
              className="d-notification-close"
              aria-label="Close notifications"
              onClick={() => setOpen(false)}
            >
              ×
            </button>
          </div>

          {notifications.length > 0 ? (
            <>
              <div className="d-notification-actions">
                <button
                  type="button"
                  onClick={markAllRead}
                  disabled={unreadCount === 0}
                >
                  Mark all as read
                </button>

                <button type="button" onClick={clearNotifications}>
                  Clear all
                </button>
              </div>

              <div className="d-notification-list">
                {notifications.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className={`d-notification-item ${item.read ? 'is-read' : 'is-unread'}`}
                    onClick={() => markRead(item.id)}
                  >
                    <span className="d-notification-dot" />

                    <span className="d-notification-content">
                      <strong>{item.title}</strong>
                      <span>{item.message}</span>
                      <small>{formatTime(item.time)}</small>
                    </span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="d-notification-empty">
              <span aria-hidden="true">✓</span>
              <strong>You're all caught up!</strong>
              <p>No notifications to display.</p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
