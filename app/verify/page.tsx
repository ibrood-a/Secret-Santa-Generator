import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { verifyEmailToken } from "../../lib/emailVerification";

export const metadata: Metadata = {
  title: "Verify your Secret Santa account",
  description: "Confirm your email to finish setting up Secret Santa Drawer.",
  robots: { index: false, follow: false },
  alternates: { canonical: "/verify" }
};

type VerifyPageProps = {
  // Next 15+ passes searchParams as a Promise; Next 16 removed synchronous access.
  searchParams: Promise<{ token?: string | string[]; email?: string | string[] }>;
};

export default async function VerifyPage({ searchParams }: VerifyPageProps) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : undefined;
  const email = typeof params.email === "string" ? params.email : undefined;

  if (!token || !email) {
    redirect("/login");
  }

  const result = await verifyEmailToken(token, email);
  if (result.ok) {
    redirect("/login?verified=1");
  }

  return (
    <main className="page-shell">
      <div className="frosted" style={{ padding: 28, maxWidth: 520, margin: "0 auto" }}>
        <h2 style={{ margin: "0 0 8px" }}>Verification failed</h2>
        <p style={{ margin: 0, color: "var(--muted)" }}>{result.error}</p>
        <p style={{ margin: "12px 0 0", color: "var(--muted)" }}>
          Already used this link? Some email apps open links automatically, so your account may already be
          verified. <a href="/login">Try signing in</a>.
        </p>
      </div>
    </main>
  );
}
