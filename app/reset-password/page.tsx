import type { Metadata } from "next";
import ResetPasswordForm from "./ResetPasswordForm";

export const metadata: Metadata = {
  title: "Set a new Secret Santa password",
  description: "Securely choose a new password for your Secret Santa Drawer account.",
  robots: { index: false, follow: false },
  alternates: { canonical: "/reset-password" }
};

type ResetPasswordPageProps = {
  // Next 15+ passes searchParams as a Promise; Next 16 removed synchronous access.
  searchParams: Promise<{ token?: string | string[]; email?: string | string[] }>;
};

export default async function ResetPasswordPage({ searchParams }: ResetPasswordPageProps) {
  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token : "";
  const email = typeof params.email === "string" ? params.email : "";

  return (
    <main className="page-shell">
      <div className="frosted" style={{ padding: 28, maxWidth: 560, margin: "0 auto" }}>
        <ResetPasswordForm token={token} email={email} />
      </div>
    </main>
  );
}
