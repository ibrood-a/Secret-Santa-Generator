import { NextRequest, NextResponse } from "next/server";
import { verifyEmailToken } from "../../../../lib/emailVerification";

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Token and email are required." }, { status: 400 });
  }

  const token = (body as { token?: unknown } | null)?.token;
  const email = (body as { email?: unknown } | null)?.email;

  if (typeof token !== "string" || typeof email !== "string" || !token || !email) {
    return NextResponse.json({ error: "Token and email are required." }, { status: 400 });
  }

  const result = await verifyEmailToken(token, email);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ ok: true });
}
