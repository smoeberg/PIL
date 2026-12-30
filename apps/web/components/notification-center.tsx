"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../lib/auth";

type NotificationItem = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  href: string | null;
  createdAt: string;
  readAt: string | null;
};

type NotificationPayload = {
  notifications: NotificationItem[];
  unreadCount: number;
};

function safeHref(href: string | null): string {
  return href && href.startsWith("/") && !href.startsWith("//") ? href : "/account";
}

function relativeDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("da-DK", { dateStyle: "short", timeStyle: "short" });
}

export default function NotificationCenter() {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [updating, setUpdating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    setError(null);
    try {
      const result = await apiFetch<NotificationPayload>("/notifications");
      setNotifications(result.notifications);
      setUnreadCount(result.unreadCount);
    } catch {
      setLoadFailed(true);
      setError("Notifikationer kunne ikke hentes. Prøv igen.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function markRead(id: string) {
    setUpdating(true);
    try {
      await apiFetch<{ updated: number }>(`/notifications/${encodeURIComponent(id)}/read`, { method: "PATCH" });
      setNotifications((current) => current.map((item) => item.id === id ? { ...item, readAt: new Date().toISOString() } : item));
      setUnreadCount((current) => Math.max(0, current - 1));
    } catch {
      setError("Notifikationen kunne ikke markeres som læst. Prøv igen.");
    } finally {
      setUpdating(false);
    }
  }

  async function markAllRead() {
    setUpdating(true);
    try {
      await apiFetch<{ updated: number }>("/notifications/read-all", { method: "POST" });
      const now = new Date().toISOString();
      setNotifications((current) => current.map((item) => item.readAt ? item : { ...item, readAt: now }));
      setUnreadCount(0);
    } catch {
      setError("Notifikationerne kunne ikke markeres som læst. Prøv igen.");
    } finally {
      setUpdating(false);
    }
  }

  return (
    <div className="notification-center">
      <button
        type="button"
        className="notification-trigger"
        aria-label={unreadCount ? `Notifikationer, ${unreadCount} ulæste` : "Notifikationer"}
        aria-expanded={open}
        aria-controls="notification-panel"
        onClick={() => setOpen((value) => !value)}
      >
        <span aria-hidden="true">♧</span>
        <span>Notifikationer</span>
        {unreadCount > 0 && <span className="notification-count" aria-label={`${unreadCount} ulæste`}>{unreadCount > 99 ? "99+" : unreadCount}</span>}
      </button>
      {open && (
        <section id="notification-panel" className="notification-panel" aria-label="Notifikationscenter">
          <div className="notification-panel-head">
            <div><h2>Notifikationer</h2><p>{unreadCount} ulæste</p></div>
            <button type="button" className="notification-close" onClick={() => setOpen(false)} aria-label="Luk notifikationer">×</button>
          </div>
          {error && <p className="notification-error" role="alert">{error} <button type="button" onClick={() => void load()}>Prøv igen</button></p>}
          {loading ? <p className="notification-state" role="status">Henter notifikationer…</p> : loadFailed ? null :
            notifications.length === 0 ? <p className="notification-state">Du har ingen notifikationer endnu.</p> : (
              <>
                {unreadCount > 0 && <button type="button" className="notification-read-all" disabled={updating} onClick={() => void markAllRead()}>Markér alle som læst</button>}
                <ul className="notification-list">
                  {notifications.map((item) => (
                    <li key={item.id} className={item.readAt ? "notification-item is-read" : "notification-item is-unread"}>
                      <div className="notification-item-copy">
                        <Link href={safeHref(item.href)} onClick={() => setOpen(false)}>{item.title}</Link>
                        {item.body && <p>{item.body}</p>}
                        <time dateTime={item.createdAt}>{relativeDate(item.createdAt)}</time>
                      </div>
                      {!item.readAt && <button type="button" className="notification-mark-read" disabled={updating} onClick={() => void markRead(item.id)} aria-label={`Markér ${item.title} som læst`}>Markér læst</button>}
                    </li>
                  ))}
                </ul>
              </>
            )}
        </section>
      )}
    </div>
  );
}
