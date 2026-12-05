import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "../../../../../lib/prisma";
import {
  DRAW_TX_OPTIONS,
  cleanEmail,
  cleanName,
  lockGame,
  readJson,
  requireOwnedGame
} from "../../../../../lib/hostGame";
import { inviteBaseUrl, sendInvite, type InviteResult } from "../../../../../lib/invites";

type Params = { params: Promise<{ gameId: string }> };

/**
 * Adds someone to an existing game without redrawing everyone: the newcomer is
 * spliced into the chain (giver -> newcomer -> giver's old recipient). A giver
 * who has not opened their link yet is preferred, so nobody's revealed match
 * changes. If everyone has already drawn, one giver's match changes and they
 * are emailed to look again.
 */
export async function POST(req: NextRequest, context: Params) {
  const { gameId } = await context.params;
  const owned = await requireOwnedGame(gameId);
  if ("response" in owned) return owned.response;
  const { game } = owned;

  const body = await readJson(req);
  const name = cleanName(body?.name);
  const email = cleanEmail(body?.email);
  if (!name) return NextResponse.json({ error: "Enter a name." }, { status: 400 });
  if (!email) return NextResponse.json({ error: "Enter a valid email." }, { status: 400 });

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      await lockGame(tx, gameId);
      const participants = await tx.participant.findMany({
        where: { gameId },
        select: { id: true, name: true, email: true, hasDrawn: true, assignedToId: true, accessToken: true }
      });
      if (participants.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
        return { error: "Someone in this game already has that name.", status: 409 as const };
      }

      const givers = participants.filter((p) => p.assignedToId);
      if (givers.length === 0) {
        return { error: "This game has no matches to add to. Try Reshuffle.", status: 409 as const };
      }
      const notDrawn = givers.filter((p) => !p.hasDrawn);
      const pool = notDrawn.length > 0 ? notDrawn : givers;
      const giver = pool[crypto.randomInt(pool.length)];

      const added = await tx.participant.create({
        data: {
          gameId,
          name,
          email,
          accessToken: crypto.randomUUID(),
          assignedToId: giver.assignedToId
        },
        select: { id: true, name: true, email: true, accessToken: true }
      });
      // Only take over the giver's slot if they still have exactly what we read:
      // if they drew in the meantime, we would silently change a match they've seen.
      const moved = await tx.participant.updateMany({
        where: { id: giver.id, assignedToId: giver.assignedToId, hasDrawn: giver.hasDrawn },
        data: { assignedToId: added.id, hasDrawn: false }
      });
      if (moved.count !== 1) {
        throw new AddConflict();
      }

      return { added, changedGiver: giver.hasDrawn ? giver : null };
    }, DRAW_TX_OPTIONS);

    if ("error" in outcome) {
      return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    }

    const baseUrl = inviteBaseUrl(req.headers.get("origin"));
    const emails: InviteResult[] = [];
    emails.push(
      await sendInvite({
        gameName: game.name,
        hostName: game.organizerName,
        participantName: outcome.added.name,
        email: outcome.added.email,
        accessToken: outcome.added.accessToken,
        baseUrl
      })
    );
    if (outcome.changedGiver) {
      emails.push(
        await sendInvite({
          gameName: game.name,
          hostName: game.organizerName,
          participantName: outcome.changedGiver.name,
          email: outcome.changedGiver.email,
          accessToken: outcome.changedGiver.accessToken,
          baseUrl,
          kind: "reshuffled"
        })
      );
    }

    return NextResponse.json({
      added: { id: outcome.added.id, name: outcome.added.name },
      changedMatchFor: outcome.changedGiver?.name ?? null,
      emails
    });
  } catch (err) {
    if (err instanceof AddConflict) {
      return NextResponse.json(
        { error: "Someone opened their link at the same moment. Nothing was changed; try again." },
        { status: 409 }
      );
    }
    console.error("Failed to add participant", err);
    return NextResponse.json({ error: "Could not add that person. Try again." }, { status: 500 });
  }
}

class AddConflict extends Error {}
