"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  createMessageThread,
  fetchMessageThread,
  fetchMessageThreads,
  fetchFeedback,
  fetchStudentApprovedAnalyses,
  markMessageThreadRead,
  sendMessage,
  type Feedback,
  type Me,
  type Message,
  type MessageThread,
  type StudentApprovedAnalysis,
} from "../lib/auth";
import { acknowledgeFeedback, buildTeacherInboxItems, markAnalysisInterpretationRead } from "../lib/teacher-inbox";
import ReadAloudButton from "./read-aloud-button";

export default function StudentTeacherInbox({ me }: { me: Me }) {
  const [threads, setThreads] = useState<MessageThread[]>([]);
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  const [analyses, setAnalyses] = useState<StudentApprovedAnalysis[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [participantId, setParticipantId] = useState("");
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    const results = await Promise.allSettled([
      fetchMessageThreads(),
      fetchFeedback(),
      fetchStudentApprovedAnalyses(),
    ]);
    if (results[0].status === "fulfilled") setThreads(results[0].value);
    if (results[1].status === "fulfilled") setFeedback(results[1].value);
    if (results[2].status === "fulfilled") setAnalyses(results[2].value);
    if (results.some((result) => result.status === "rejected")) {
      setError("Nogle beskeder kunne ikke hentes. Prøv igen.");
    } else {
      setError(null);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 10000);
    return () => window.clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (!selectedThreadId) return;
    let cancelled = false;
    const loadThread = async () => {
      try {
        const thread = await fetchMessageThread(selectedThreadId);
        if (cancelled) return;
        setMessages(thread.messages);
        const hasUnread = thread.messages.some((message) => message.senderId !== me.user.id && !message.readAt);
        if (hasUnread) {
          await markMessageThreadRead(selectedThreadId);
          if (!cancelled) await load();
        }
      } catch {
        if (!cancelled) setNotice("Kunne ikke hente samtalen.");
      }
    };
    void loadThread();
    const timer = window.setInterval(() => void loadThread(), 10000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [selectedThreadId, me.user.id, load]);

  const items = useMemo(() => buildTeacherInboxItems({ threads, feedback, analyses }), [threads, feedback, analyses]);
  const unreadCount = items.filter((item) => item.unread).length;
  const selectedThread = threads.find((thread) => thread.id === selectedThreadId);
  const participants = me.studentOf.map((item) => item.teacher);

  async function openItem(item: (typeof items)[number]) {
    if (item.kind === "message" && item.threadId) {
      setSelectedThreadId(item.threadId);
      return;
    }
    if (!item.unread) return;
    try {
      if (item.kind === "feedback" && item.feedbackId) {
        await acknowledgeFeedback(item.feedbackId);
        setFeedback((current) => current.map((entry) => entry.id === item.feedbackId ? { ...entry, status: "ACKNOWLEDGED" } : entry));
      }
      if (item.kind === "analysis" && item.jobId && item.interpretationId) {
        await markAnalysisInterpretationRead(item.jobId, item.interpretationId);
        setAnalyses((current) => current.map((job) => job.id === item.jobId ? {
          ...job,
          interpretations: job.interpretations.map((interpretation) => interpretation.id === item.interpretationId ? { ...interpretation, readAt: new Date().toISOString() } : interpretation),
        } : job));
      }
      setNotice("Beskeden er markeret som læst.");
    } catch {
      setError("Beskeden kunne ikke markeres som læst. Prøv igen.");
    }
  }

  async function openOrCreate() {
    if (!participantId) return;
    try {
      const thread = await createMessageThread(participantId);
      setSelectedThreadId(thread.id);
      setParticipantId("");
      setNotice(null);
      await load();
    } catch {
      setNotice("Samtalen kan ikke oprettes. Kontrollér, at undervisningsrelationen er aktiv.");
    }
  }

  async function submitMessage() {
    const body = draft.trim();
    if (!selectedThreadId || !body || sending) return;
    setSending(true);
    try {
      const message = await sendMessage(selectedThreadId, body);
      setMessages((current) => [...current, message]);
      setDraft("");
      await load();
    } catch {
      setNotice("Beskeden kunne ikke sendes.");
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="panel student-inbox" id="beskeder" aria-labelledby="student-inbox-title">
      <div className="panel-head">
        <div>
          <h2 className="panel-title" id="student-inbox-title">Min lærer</h2>
          <p className="panel-hint">Beskeder, feedback og godkendt analyse ét sted. {unreadCount > 0 ? `${unreadCount} ulæste.` : "Du er ajour."}</p>
        </div>
      </div>
      <div className="inbox-layout">
        <div className="inbox-list">
          <div className="inbox-new-message">
            <label>
              Ny samtale
              <select value={participantId} onChange={(event) => setParticipantId(event.target.value)}>
                <option value="">Vælg lærer</option>
                {participants.map((participant) => <option key={participant.id} value={participant.id}>{participant.displayName ?? "Uden navn"}</option>)}
              </select>
            </label>
            <button className="primary-small" type="button" disabled={!participantId} onClick={() => void openOrCreate()}>Åbn samtale</button>
          </div>
          {items.length === 0 && <p className="empty-state">Ingen beskeder endnu.</p>}
          {items.map((item) => (
            <article className={item.unread ? "inbox-item unread" : "inbox-item"} key={item.id}>
              <div className="inbox-item-copy">
                <div className="inbox-item-heading">
                  <strong>{item.title}</strong>
                  {item.unread && <span className="mini-tag">Ny</span>}
                </div>
                <p>{item.body}</p>
                <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString("da-DK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</time>
              </div>
              <div className="inbox-item-actions">
                <ReadAloudButton text={item.body} />
                {item.kind === "message" && <button className="primary-small" type="button" onClick={() => void openItem(item)}>Åbn samtale</button>}
                {item.kind !== "message" && item.unread && <button className="primary-small" type="button" onClick={() => void openItem(item)}>Marker som læst</button>}
              </div>
            </article>
          ))}
        </div>
        <div className="inbox-detail">
          {selectedThread ? (
            <>
              <h3>{selectedThread.teacher.displayName ?? "Din lærer"}</h3>
              <div className="inbox-messages" aria-live="polite">
                {messages.length === 0 ? <p className="task-desc">Ingen beskeder i samtalen endnu.</p> : messages.map((message) => (
                  <div className={message.senderId === me.user.id ? "inbox-message own" : "inbox-message"} key={message.id}>
                    <p>{message.body}</p>
                    <small>{new Date(message.createdAt).toLocaleString("da-DK", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</small>
                  </div>
                ))}
              </div>
              <form className="inbox-reply" onSubmit={(event) => { event.preventDefault(); void submitMessage(); }}>
                <input aria-label="Besked" value={draft} maxLength={4000} placeholder="Skriv en besked…" onChange={(event) => setDraft(event.target.value)} />
                <button className="primary-small" type="submit" disabled={!draft.trim() || sending}>{sending ? "Sender…" : "Send"}</button>
              </form>
            </>
          ) : <p className="empty-state">Vælg en samtale for at svare.</p>}
        </div>
      </div>
      {notice && <p className="task-desc" role="status">{notice}</p>}
      {error && <p className="task-desc" role="alert">{error} <button className="text-link" type="button" onClick={() => void load()}>Prøv igen</button></p>}
    </section>
  );
}
