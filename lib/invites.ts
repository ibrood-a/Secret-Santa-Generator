export type InviteKind = "invite" | "updated" | "reshuffled";

export type InviteResult = { email: string; status: string; detail?: string };

type InviteInput = {
  gameName: string;
  hostName: string;
  participantName: string;
  email: string;
  accessToken: string;
  baseUrl: string;
  kind?: InviteKind;
};

/**
 * Base URL for links in emails. Prefers the configured site URL so a request
 * header can never decide where an invite link points.
 */
export function inviteBaseUrl(origin?: string | null): string {
  const configured = process.env.APP_BASE_URL;
  if (configured) return configured.replace(/\/$/, "");
  if (origin) return origin.replace(/\/$/, "");
  return `${process.env.VERCEL_URL ? "https://" : "http://"}${process.env.VERCEL_URL ?? "localhost:3000"}`;
}

export function playLink(baseUrl: string, accessToken: string): string {
  return `${baseUrl}/play/${accessToken}`;
}

function inviteText({ gameName, hostName, participantName, kind, link }: {
  gameName: string;
  hostName: string;
  participantName: string;
  kind: InviteKind;
  link: string;
}) {
  if (kind === "reshuffled") {
    return {
      subject: `${gameName}: Secret Santa matches were redrawn`,
      text: `Hi ${participantName}! ${hostName} redrew the matches for the "${gameName}" Secret Santa, so any match you saw before no longer counts.\n\nOpen your private link to see your new match: ${link}\n\nThis Secret Santa app was built by Jacob Kennedy.`
    };
  }
  if (kind === "updated") {
    return {
      subject: `${gameName}: your updated Secret Santa link`,
      text: `Hi ${participantName}! ${hostName} updated your details for the "${gameName}" Secret Santa. Here is your private link (it replaces any earlier one): ${link}\n\nUse it to reveal your match and add your wish list.\n\nThis Secret Santa app was built by Jacob Kennedy.`
    };
  }
  return {
    subject: `${gameName} — your Secret Santa invite`,
    text: `Hi ${participantName}! ${hostName} invited you to the "${gameName}" Secret Santa.\nThis Secret Santa app was built by Jacob Kennedy.\n\nYour private link: ${link}\n\nUse this link to reveal your match and add your wishlist.`
  };
}

/** Sends one invite through Mailtrap. Never throws; the result says what happened. */
export async function sendInvite(input: InviteInput): Promise<InviteResult> {
  const mailToken = process.env.MAILTRAP_API_TOKEN || process.env.MAILTRAP_TOKEN;
  if (!mailToken) {
    return { email: input.email, status: "skipped (no MAILTRAP_API_TOKEN)" };
  }
  const fromEmail = process.env.MAIL_FROM_ADDRESS || "invite@giftswap.fyi";
  const link = playLink(input.baseUrl, input.accessToken);
  const { subject, text } = inviteText({
    gameName: input.gameName,
    hostName: input.hostName,
    participantName: input.participantName,
    kind: input.kind ?? "invite",
    link
  });

  try {
    const resp = await fetch("https://send.api.mailtrap.io/api/send", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${mailToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: { email: fromEmail, name: input.hostName },
        to: [{ email: input.email }],
        subject,
        text,
        category: "Secret Santa"
      })
    });
    if (!resp.ok) {
      const detail = await resp.text();
      console.error("Mailtrap send failed", input.email, resp.status, detail);
      return { email: input.email, status: `failed (${resp.status})`, detail };
    }
    return { email: input.email, status: "sent" };
  } catch (err) {
    console.error("Failed to send invite", input.email, err);
    return { email: input.email, status: "failed" };
  }
}
