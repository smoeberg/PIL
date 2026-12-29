"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  createMessageThread,
  fetchMessageThread,
  fetchMessageThreads,
  markMessageThreadRead,
  sendMessage,
  type Me,
  type Message,
  type MessageThread,
} from "../lib/auth";

export default function MessagesPanel({ me }: { me: Me }) {
  const [threads, setThreads] = useState<MessageThread[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [participantId, setParticipantId] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const isTeacher = me.user.role === "TEACHER";
  const participants = useMemo(
    () => (isTeacher ? me.teacherOf.map((item) => item.student) : me.studentOf.map((item) => item.teacher)),
    [isTeacher, me],
  );

  const refresh = useCallback(async () => {
    try {
      setThreads(await fetchMessageThreads());
    } catch {
      setNotice("Kunne ikke hente beskeder.");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 10000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    const load = async () => {
      try {
        const thread = await fetchMessageThread(selectedId);
        if (cancelled) return;
        setMessages(thread.messages);
        const hasUnread = thread.messages.some(
          (message) => message.senderId !== me.user.id && !message.readAt,
        );
        if (hasUnread) {
          await markMessageThreadRead(selectedId);
          if (!cancelled) await refresh();
        }
      } catch {
        if (!cancelled) setNotice("Kunne ikke hente samtalen.");
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 10000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [selectedId, refresh, me.user.id]);

  async function openOrCreate() {
    if (!participantId) return;
    try {
      const thread = await createMessageThread(participantId);
      setSelectedId(thread.id);
      setParticipantId("");
      setNotice(null);
      await refresh();
    } catch {
      setNotice("Samtalen kan ikke oprettes. Kontrollér, at undervisningsrelationen er aktiv.");
    }
  }

  async function submitMessage() {
    const body = draft.trim();
    if (!selectedId || !body || loading) return;
    setLoading(true);
    try {
      const message = await sendMessage(selectedId, body);
      setMessages((current) => [...current, message]);
      setDraft("");
      await refresh();
    } catch {
      setNotice("Beskeden kunne ikke sendes.");
    } finally {
      setLoading(false);
    }
  }

  const selected = threads.find((thread) => thread.id === selectedId);
  const selectedName = selected
    ? (isTeacher ? selected.student.displayName : selected.teacher.displayName) ?? "Samtale"
    : "Vælg en samtale";

  return (
    <section className="panel" id="beskeder" style={{ marginTop: 16 }}>
      <div className="panel-head">
        <div>
          <h2 className="panel-title">Beskeder</h2>
          <p className="panel-hint">Direkte beskeder mellem aktiv lærer og elev. Beskeder er ikke AI-genereret.</p>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(190px, 0.7fr) minmax(0, 1.5fr)", gap: 16 }}>
        <div>
          <div className="composer-form" style={{ marginBottom: 10 }}>
            <label>
              Ny samtale
              <select value={participantId} onChange={(event) => setParticipantId(event.target.value)}>
                <option value="">Vælg {isTeacher ? "elev" : "lærer"}</option>
                {participants.map((participant) => (
                  <option key={participant.id} value={participant.id}>
                    {participant.displayName ?? "Uden navn"}
                  </option>
                ))}
              </select>
            </label>
            <button className="primary-small" type="button" disabled={!participantId} onClick={() => void openOrCreate()}>
              Åbn samtale
            </button>
          </div>
          <div className="goal-list">
            {threads.length === 0 && <p className="task-desc">Ingen samtaler endnu.</p>}
            {threads.map((thread) => {
              const name = (isTeacher ? thread.student.displayName : thread.teacher.displayName) ?? "Samtale";
              const unread = thread.unreadCount > 0;
              return (
                <button
                  type="button"
                  key={thread.id}
                  className="goal-item"
                  aria-pressed={selectedId === thread.id}
                  onClick={() => setSelectedId(thread.id)}
                  style={{ width: "100%", textAlign: "left", cursor: "pointer", border: 0 }}
                >
                  <span>
                    <strong>{name}</strong>
                    <small style={{ display: "block", opacity: 0.7 }}>
                      {thread.lastMessage?.body ?? "Ingen beskeder endnu"}
                    </small>
                  </span>
                  {unread && <span className="mini-tag">Ny</span>}
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ minHeight: 280, display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="panel-head" style={{ padding: 0 }}>
            <strong>{selectedName}</strong>
          </div>
          <div
            aria-live="polite"
            style={{
              flex: 1,
              minHeight: 180,
              maxHeight: 360,
              overflowY: "auto",
              padding: 10,
              border: "1px solid rgba(0,0,0,0.08)",
              borderRadius: 10,
            }}
          >
            {messages.length === 0 ? (
              <p className="task-desc">Vælg en samtale eller start en ny.</p>
            ) : (
              messages.map((message) => (
                <div
                  key={message.id}
                  style={{
                    marginBottom: 10,
                    display: "flex",
                    justifyContent: message.senderId === me.user.id ? "flex-end" : "flex-start",
                  }}
                >
                  <div
                    style={{
                      maxWidth: "80%",
                      padding: "8px 11px",
                      borderRadius: 10,
                      background: message.senderId === me.user.id ? "rgba(82,123,88,0.12)" : "rgba(0,0,0,0.05)",
                    }}
                  >
                    <div>{message.body}</div>
                    <small style={{ opacity: 0.6 }}>
                      {new Date(message.createdAt).toLocaleString("da-DK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </small>
                  </div>
                </div>
              ))
            )}
          </div>
          {selectedId && (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submitMessage();
              }}
              style={{ display: "flex", gap: 8 }}
            >
              <input
                aria-label="Besked"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                maxLength={4000}
                placeholder="Skriv en besked…"
                style={{ flex: 1 }}
              />
              <button className="primary-small" type="submit" disabled={!draft.trim() || loading}>
                {loading ? "Sender…" : "Send"}
              </button>
            </form>
          )}
          {notice && <p className="task-desc" role="status">{notice}</p>}
        </div>
      </div>
    </section>
  );
}
