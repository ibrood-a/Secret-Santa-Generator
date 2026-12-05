import { NextRequest, NextResponse } from "next/server";
import { prisma } from "../../../../../lib/prisma";
import { buildAssignments } from "../../../../../lib/assignment";
import { DRAW_TX_OPTIONS, lockGame, readJson, requireOwnedGame } from "../../../../../lib/hostGame";
import { inviteBaseUrl, sendInvite } from "../../../../../lib/invites";

type Params = { params: Promise<{ gameId: string }> };

/**
 * Redraws every match (keeping the game's no-match rules and wish lists),
 * marks everyone as not drawn, and by default emails everyone to look again.
 */
export async function POST(req: NextRequest, context: Params) {
  const { gameId } = await context.params;
  const owned = await requireOwnedGame(gameId);
  if ("response" in owned) return owned.response;
  const { game } = owned;

  const body = await readJson(req);
  const notify = body?.notify !== false;

  try {
    const participants = await prisma.$transaction(async (tx) => {
      await lockGame(tx, gameId);
      const people = await tx.participant.findMany({
        where: { gameId },
        select: { id: true, name: true, email: true, accessToken: true }
      });
      if (people.length < 2) {
        throw new ReshuffleError("A game needs at least two people to draw.");
      }
      const restrictions = await tx.restriction.findMany({
        where: { participant: { gameId } },
        select: { participantId: true, blockedParticipantId: true }
      });
      let pairs;
      try {
        pairs = buildAssignments(
          people.map((p) => p.id),
          restrictions.map((r) => [r.participantId, r.blockedParticipantId] as [string, string])
        );
      } catch {
        throw new ReshuffleError("These no-match rules leave no valid draw. Nothing was changed.");
      }
      for (const pair of pairs) {
        await tx.participant.update({
          where: { id: pair.drawerId },
          data: { assignedToId: pair.recipientId, hasDrawn: false }
        });
      }
      return people;
    }, DRAW_TX_OPTIONS);

    const emails = notify
      ? await Promise.all(
          participants.map((p) =>
            sendInvite({
              gameName: game.name,
              hostName: game.organizerName,
              participantName: p.name,
              email: p.email,
              accessToken: p.accessToken,
              baseUrl: inviteBaseUrl(req.headers.get("origin")),
              kind: "reshuffled"
            })
          )
        )
      : [];

    return NextResponse.json({ reshuffled: participants.length, emails });
  } catch (err) {
    if (err instanceof ReshuffleError) {
      return NextResponse.json({ error: err.message }, { status: 422 });
    }
    console.error("Failed to reshuffle", err);
    return NextResponse.json({ error: "Could not reshuffle right now. Nothing was changed." }, { status: 500 });
  }
}

class ReshuffleError extends Error {}
