import { NextRequest, NextResponse } from "next/server";
import { prisma } from "../../../../../lib/prisma";
import { readJson, requireOwnedGame } from "../../../../../lib/hostGame";
import { inviteBaseUrl, sendInvite } from "../../../../../lib/invites";

type Params = { params: Promise<{ gameId: string }> };

/** Re-sends invite emails: to one person when participantId is given, else to everyone. */
export async function POST(req: NextRequest, context: Params) {
  const { gameId } = await context.params;
  const owned = await requireOwnedGame(gameId);
  if ("response" in owned) return owned.response;
  const { game } = owned;

  const body = await readJson(req);
  const participantId = typeof body?.participantId === "string" ? body.participantId : undefined;

  try {
    const people = await prisma.participant.findMany({
      where: { gameId, ...(participantId ? { id: participantId } : {}) },
      select: { name: true, email: true, accessToken: true }
    });
    if (participantId && people.length === 0) {
      return NextResponse.json({ error: "Person not found." }, { status: 404 });
    }

    const baseUrl = inviteBaseUrl(req.headers.get("origin"));
    const emails = await Promise.all(
      people.map((p) =>
        sendInvite({
          gameName: game.name,
          hostName: game.organizerName,
          participantName: p.name,
          email: p.email,
          accessToken: p.accessToken,
          baseUrl
        })
      )
    );
    return NextResponse.json({ emails });
  } catch (err) {
    console.error("Failed to resend invites", err);
    return NextResponse.json({ error: "Could not send right now. Try again." }, { status: 500 });
  }
}
