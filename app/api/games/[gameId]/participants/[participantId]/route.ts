import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "../../../../../../lib/prisma";
import {
  DRAW_TX_OPTIONS,
  cleanEmail,
  cleanName,
  lockGame,
  readJson,
  requireOwnedGame
} from "../../../../../../lib/hostGame";
import { inviteBaseUrl, sendInvite } from "../../../../../../lib/invites";

type Params = { params: Promise<{ gameId: string; participantId: string }> };

/**
 * Edits a participant's name and/or email. Changing the email issues a new
 * private link (the old one stops working, since it may have gone to the wrong
 * inbox) and emails it to the new address. Their match is kept.
 */
export async function PATCH(req: NextRequest, context: Params) {
  const { gameId, participantId } = await context.params;
  const owned = await requireOwnedGame(gameId);
  if ("response" in owned) return owned.response;
  const { game } = owned;

  const body = await readJson(req);
  if (!body) return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  const name = body.name === undefined ? undefined : cleanName(body.name);
  const email = body.email === undefined ? undefined : cleanEmail(body.email);
  if (name === null) return NextResponse.json({ error: "Enter a name." }, { status: 400 });
  if (email === null) return NextResponse.json({ error: "Enter a valid email." }, { status: 400 });
  if (name === undefined && email === undefined) {
    return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  }

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      await lockGame(tx, gameId);
      const current = await tx.participant.findFirst({
        where: { id: participantId, gameId },
        select: { id: true, name: true, email: true, accessToken: true }
      });
      if (!current) return { error: "Person not found.", status: 404 as const };

      if (name && name.toLowerCase() !== current.name.toLowerCase()) {
        // Compared in JS (same rule as add); ILIKE would treat "_" and "%" as wildcards.
        const others = await tx.participant.findMany({
          where: { gameId, id: { not: participantId } },
          select: { name: true }
        });
        const clash = others.some((o) => o.name.toLowerCase() === name.toLowerCase());
        if (clash) return { error: "Someone in this game already has that name.", status: 409 as const };
      }

      const emailChanged = email !== undefined && email.toLowerCase() !== current.email.toLowerCase();
      const updated = await tx.participant.update({
        where: { id: participantId },
        data: {
          ...(name ? { name } : {}),
          ...(email !== undefined ? { email } : {}),
          ...(emailChanged ? { accessToken: crypto.randomUUID() } : {})
        },
        select: { id: true, name: true, email: true, accessToken: true }
      });
      return { updated, emailChanged };
    }, DRAW_TX_OPTIONS);

    if ("error" in outcome) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }

    const emailResult = outcome.emailChanged
      ? await sendInvite({
          gameName: game.name,
          hostName: game.organizerName,
          participantName: outcome.updated.name,
          email: outcome.updated.email,
          accessToken: outcome.updated.accessToken,
          baseUrl: inviteBaseUrl(req.headers.get("origin")),
          kind: "updated"
        })
      : null;

    return NextResponse.json({
      participant: { id: outcome.updated.id, name: outcome.updated.name, email: outcome.updated.email },
      newLinkSent: emailResult
    });
  } catch (err) {
    console.error("Failed to update participant", err);
    return NextResponse.json({ error: "Could not save that change. Try again." }, { status: 500 });
  }
}
