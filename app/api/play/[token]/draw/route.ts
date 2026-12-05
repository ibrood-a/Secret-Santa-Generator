import { NextRequest, NextResponse } from "next/server";
import { prisma } from "../../../../../lib/prisma";

type Params = { params: Promise<{ token: string }> };

export async function POST(_req: NextRequest, context: Params) {
  try {
    const { token } = await context.params;
    const result = await prisma.$transaction(async (tx) => {
      // Lock this participant's row so a concurrent add/reshuffle can't change
      // their match between reading it here and marking it as drawn.
      await tx.$queryRaw`SELECT id FROM "Participant" WHERE "accessToken" = ${token} FOR UPDATE`;
      const participant = await tx.participant.findUnique({
        where: { accessToken: token },
        include: { assignedTo: true }
      });

      if (!participant) {
        return { status: 404, error: "Invite not found." } as const;
      }

      if (participant.hasDrawn && participant.assignedTo) {
        return {
          status: 200 as const,
          recipientName: participant.assignedTo.name,
          recipientWishlist: participant.assignedTo.wishlist ?? "",
          alreadyDrawn: true
        };
      }

      if (!participant.assignedTo) {
        return { status: 422, error: "Assignment missing for this participant." } as const;
      }

      await tx.participant.update({
        where: { id: participant.id },
        data: { hasDrawn: true }
      });

      return {
        status: 200 as const,
        recipientName: participant.assignedTo.name,
        recipientWishlist: participant.assignedTo.wishlist ?? "",
        alreadyDrawn: false
      };
    });

    if (result.status !== 200) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({
      recipientName: result.recipientName,
      recipientWishlist: result.recipientWishlist,
      alreadyDrawn: result.alreadyDrawn
    });
  } catch (err) {
    console.error("Failed to draw", err);
    return NextResponse.json({ error: "Unable to draw right now." }, { status: 500 });
  }
}
