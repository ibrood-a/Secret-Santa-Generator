import type { Prisma } from "@prisma/client";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import authOptions from "../app/lib/authOptions";
import { prisma } from "./prisma";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function cleanName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= 80 ? trimmed : null;
}

export function cleanEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length <= 254 && EMAIL_RE.test(trimmed) ? trimmed : null;
}

export type OwnedGame = {
  id: string;
  name: string;
  organizerName: string;
  userId: string;
};

/**
 * Resolves the game only when the signed-in user owns it. Returns a ready
 * response for every other case: 401 when signed out, 404 when the game does
 * not exist or belongs to someone else (so ids cannot be probed).
 */
export async function requireOwnedGame(
  gameId: string
): Promise<{ game: OwnedGame } | { response: NextResponse }> {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return {
      response: NextResponse.json(
        { error: "You're signed out. Sign in again to manage this game." },
        { status: 401 }
      )
    };
  }
  const game = await prisma.game.findUnique({
    where: { id: gameId },
    select: { id: true, name: true, organizerName: true, userId: true }
  });
  if (!game || game.userId !== userId) {
    return { response: NextResponse.json({ error: "Game not found." }, { status: 404 }) };
  }
  return { game };
}

export async function readJson(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json();
    return body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/**
 * Serializes every change to one game's draw. Add, edit and reshuffle each take
 * this row lock first, so two of them can never interleave and break the chain.
 */
export async function lockGame(tx: Prisma.TransactionClient, gameId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Game" WHERE id = ${gameId} FOR UPDATE`;
}

/** Interactive-transaction options for draw changes: room for big or tightly restricted games. */
export const DRAW_TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 } as const;
