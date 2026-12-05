"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export type HostParticipant = {
  id: string;
  name: string;
  email: string;
  hasDrawn: boolean;
  hasWishlist: boolean;
  link: string;
};

type EmailResult = { email: string; status: string };
type Notice = { tone: "ok" | "error"; text: string; signIn?: boolean };

const quietButton: React.CSSProperties = {
  padding: "8px 12px",
  fontSize: 13,
  background: "rgba(255,255,255,0.06)",
  color: "var(--text)",
  boxShadow: "none"
};

function summarizeEmails(emails: EmailResult[] | undefined): string {
  if (!emails || emails.length === 0) return "";
  const sent = emails.filter((e) => e.status === "sent").length;
  const failed = emails.filter((e) => e.status !== "sent");
  if (failed.length === 0) return sent === 1 ? " Email sent." : ` ${sent} emails sent.`;
  return ` ${sent} of ${emails.length} emails sent; failed: ${failed.map((e) => e.email).join(", ")}.`;
}

export default function HostGameControls({
  gameId,
  participants
}: {
  gameId: string;
  participants: HostParticipant[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [confirmReshuffle, setConfirmReshuffle] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function call(key: string, url: string, method: string, body?: unknown) {
    setBusy(key);
    setNotice(null);
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice({
          tone: "error",
          text: data?.error || "Something went wrong. Try again.",
          signIn: res.status === 401
        });
        return null;
      }
      return data;
    } catch {
      setNotice({ tone: "error", text: "Could not reach the server. Try again." });
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function saveEdit(p: HostParticipant) {
    const body: { name?: string; email?: string } = {};
    if (editName.trim() !== p.name) body.name = editName;
    if (editEmail.trim() !== p.email) body.email = editEmail;
    if (!body.name && !body.email) {
      setEditingId(null);
      return;
    }
    const data = await call(`edit-${p.id}`, `/api/games/${gameId}/participants/${p.id}`, "PATCH", body);
    if (!data) return;
    setEditingId(null);
    const linkNote = data.newLinkSent
      ? data.newLinkSent.status === "sent"
        ? ` New link emailed to ${data.participant.email}; the old link no longer works.`
        : ` The new link could not be emailed (${data.newLinkSent.status}); copy it from the card.`
      : "";
    setNotice({ tone: "ok", text: `Saved ${data.participant.name}.${linkNote}` });
    router.refresh();
  }

  async function addPerson(e: React.FormEvent) {
    e.preventDefault();
    const data = await call("add", `/api/games/${gameId}/participants`, "POST", {
      name: newName,
      email: newEmail
    });
    if (!data) return;
    setNewName("");
    setNewEmail("");
    const changed = data.changedMatchFor
      ? ` Everyone had already drawn, so ${data.changedMatchFor} got a new match and was emailed.`
      : "";
    setNotice({ tone: "ok", text: `Added ${data.added.name}.${summarizeEmails(data.emails)}${changed}` });
    router.refresh();
  }

  async function resend(participantId?: string) {
    const data = await call(
      participantId ? `resend-${participantId}` : "resend-all",
      `/api/games/${gameId}/resend`,
      "POST",
      participantId ? { participantId } : {}
    );
    if (!data) return;
    setNotice({ tone: "ok", text: `Invite${participantId ? "" : "s"} re-sent.${summarizeEmails(data.emails)}` });
  }

  async function reshuffle() {
    const data = await call("reshuffle", `/api/games/${gameId}/reshuffle`, "POST", { notify: true });
    setConfirmReshuffle(false);
    if (!data) return;
    setNotice({
      tone: "ok",
      text: `Matches redrawn for ${data.reshuffled} people.${summarizeEmails(data.emails)}`
    });
    router.refresh();
  }

  async function copyLink(p: HostParticipant) {
    try {
      await navigator.clipboard.writeText(p.link);
      setCopiedId(p.id);
      setTimeout(() => setCopiedId((id) => (id === p.id ? null : id)), 1500);
    } catch {
      setNotice({ tone: "error", text: "Could not copy. Select the link and copy it manually." });
    }
  }

  const drawnCount = participants.filter((p) => p.hasDrawn).length;

  return (
    <div style={{ display: "grid", gap: 14 }}>
      {notice ? (
        <div
          role="status"
          className="status-card"
          style={{
            borderColor: notice.tone === "error" ? "rgba(255,120,120,0.5)" : "rgba(120,220,170,0.4)",
            fontSize: 14
          }}
        >
          {notice.text}
          {notice.signIn ? (
            <>
              {" "}
              <a href="/login">Sign in again</a>
            </>
          ) : null}
        </div>
      ) : null}

      <div className="status-card" style={{ display: "grid", gap: 10 }}>
        <div style={{ fontWeight: 700 }}>Manage the draw</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="button"
            style={quietButton}
            disabled={busy !== null}
            onClick={() => resend()}
          >
            {busy === "resend-all" ? "Sending…" : "Resend all invites"}
          </button>
          {confirmReshuffle ? (
            <>
              <button
                type="button"
                className="button"
                style={{ padding: "8px 12px", fontSize: 13 }}
                disabled={busy !== null}
                onClick={reshuffle}
              >
                {busy === "reshuffle" ? "Redrawing…" : "Yes, redraw and email everyone"}
              </button>
              <button
                type="button"
                className="button"
                style={quietButton}
                disabled={busy !== null}
                onClick={() => setConfirmReshuffle(false)}
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              className="button"
              style={quietButton}
              disabled={busy !== null}
              onClick={() => setConfirmReshuffle(true)}
            >
              Reshuffle matches
            </button>
          )}
        </div>
        {confirmReshuffle ? (
          <div style={{ color: "var(--muted)", fontSize: 13 }}>
            Everyone gets a new match{drawnCount > 0 ? `, including the ${drawnCount} who already looked` : ""}.
            Wish lists and no-match rules are kept, and everyone is emailed to check their link again.
          </div>
        ) : null}

        <form onSubmit={addPerson} style={{ display: "grid", gap: 8 }}>
          <label htmlFor="add-name" style={{ fontSize: 14 }}>
            Add a person
          </label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <input
              id="add-name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Name"
              required
              style={{ flex: "1 1 140px" }}
            />
            <input
              id="add-email"
              type="email"
              aria-label="Email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="Email"
              required
              style={{ flex: "2 1 200px" }}
            />
            <button type="submit" className="button" style={{ padding: "10px 14px" }} disabled={busy !== null}>
              {busy === "add" ? "Adding…" : "Add and invite"}
            </button>
          </div>
          <div style={{ color: "var(--muted)", fontSize: 13 }}>
            They get a match and an invite email right away. Nobody else&apos;s match changes unless
            everyone has already drawn.
          </div>
        </form>
      </div>

      <div className="status-grid">
        {participants.map((p) => (
          <div key={p.id} className="status-card" style={{ display: "grid", gap: 8 }}>
            {editingId === p.id ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  saveEdit(p);
                }}
                style={{ display: "grid", gap: 8 }}
              >
                <input
                  aria-label={`Name for ${p.name}`}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                />
                <input
                  aria-label={`Email for ${p.name}`}
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  required
                />
                <div style={{ color: "var(--muted)", fontSize: 12 }}>
                  Changing the email sends them a new link and turns off the old one. Their match stays
                  the same.
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button type="submit" className="button" style={{ padding: "8px 12px", fontSize: 13 }} disabled={busy !== null}>
                    {busy === `edit-${p.id}` ? "Saving…" : "Save"}
                  </button>
                  <button
                    type="button"
                    className="button"
                    style={quietButton}
                    disabled={busy !== null}
                    onClick={() => setEditingId(null)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700 }}>{p.name}</div>
                    <div style={{ color: "var(--muted)", fontSize: 13, wordBreak: "break-all" }}>{p.email}</div>
                  </div>
                  <div style={{ color: "var(--muted)", fontSize: 14, whiteSpace: "nowrap" }}>
                    {p.hasDrawn ? "🎉 Drawn" : "⏳ Waiting"}
                  </div>
                </div>
                <code style={{ fontSize: 12, wordBreak: "break-all" }}>{p.link}</code>
                <div style={{ color: "var(--muted)", fontSize: 13 }}>
                  Wish list: {p.hasWishlist ? "Added" : "Not yet"}
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="button"
                    style={quietButton}
                    disabled={busy !== null}
                    onClick={() => {
                      setEditingId(p.id);
                      setEditName(p.name);
                      setEditEmail(p.email);
                      setNotice(null);
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="button"
                    style={quietButton}
                    disabled={busy !== null}
                    onClick={() => resend(p.id)}
                  >
                    {busy === `resend-${p.id}` ? "Sending…" : "Resend invite"}
                  </button>
                  <button type="button" className="button" style={quietButton} onClick={() => copyLink(p)}>
                    {copiedId === p.id ? "Copied" : "Copy link"}
                  </button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
