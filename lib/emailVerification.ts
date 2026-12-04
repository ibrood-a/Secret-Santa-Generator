import { prisma } from "./prisma";

export type VerifyEmailResult =
  | { ok: true }
  | { ok: false; status: 400 | 500; error: string };

/**
 * Marks the account for `email` as verified when `token` is an unexpired
 * sign-up verification token issued to that address, and consumes the token.
 *
 * Shared by the /verify page and POST /api/auth/verify so the page does not
 * have to call its own API over HTTP (which depends on APP_BASE_URL being set
 * and reachable from the server).
 */
export async function verifyEmailToken(token: string, email: string): Promise<VerifyEmailResult> {
  const normalizedEmail = email.toLowerCase();

  try {
    const record = await prisma.verificationToken.findUnique({
      where: { token }
    });

    if (!record || record.identifier.toLowerCase() !== normalizedEmail) {
      return { ok: false, status: 400, error: "Invalid verification link." };
    }

    if (record.expires < new Date()) {
      return { ok: false, status: 400, error: "Verification link expired." };
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { email: normalizedEmail },
        data: { emailVerified: new Date() }
      }),
      prisma.verificationToken.delete({
        where: { token }
      })
    ]);

    return { ok: true };
  } catch (err) {
    console.error("Verify failed", err);
    return { ok: false, status: 500, error: "Unable to verify right now." };
  }
}
