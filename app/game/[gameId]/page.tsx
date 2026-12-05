import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { getServerSession } from "next-auth";
import { prisma } from "../../../lib/prisma";
import { inviteBaseUrl, playLink } from "../../../lib/invites";
import authOptions from "../../lib/authOptions";
import HostGameControls from "../../../components/HostGameControls";

type PageProps = { params: Promise<{ gameId: string }> };

export const metadata: Metadata = {
  title: "Host view | Secret Santa Drawer",
  description: "Private host dashboard for Secret Santa participants and invite links.",
  robots: { index: false, follow: false }
};

export default async function GamePage({ params }: PageProps) {
  const { gameId } = await params;
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    redirect("/login");
  }

  const game = await prisma.game.findUnique({
    where: { id: gameId },
    select: {
      id: true,
      name: true,
      organizerName: true,
      userId: true,
      participants: {
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          email: true,
          hasDrawn: true,
          wishlist: true,
          accessToken: true
        }
      }
    }
  });

  // Only the host may see the private links; anyone else gets the same 404 as a missing game.
  if (!game || game.userId !== userId) {
    notFound();
  }

  const headerList = await headers();
  const baseUrl = inviteBaseUrl(headerList.get("origin"));

  return (
    <main className="page-shell">
      <div className="frosted" style={{ padding: 26, display: "grid", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div className="pill">
              <span role="img" aria-label="clipboard">
                📋
              </span>
              Host view
            </div>
            <h2 style={{ margin: "10px 0 4px", letterSpacing: -0.02 }}>
              {game.name} participants
            </h2>
            <p style={{ margin: 0, color: "var(--muted)" }}>
              Created by {game.organizerName}. Share the unique invite links below. Guests cannot see other
              matches.
            </p>
            <div style={{ marginTop: 6, color: "var(--muted)", fontSize: 13 }}>
              App built by Jacob Kennedy.
            </div>
          </div>
        </div>

        <HostGameControls
          gameId={game.id}
          participants={game.participants.map((p) => ({
            id: p.id,
            name: p.name,
            email: p.email,
            hasDrawn: p.hasDrawn,
            hasWishlist: Boolean(p.wishlist),
            link: playLink(baseUrl, p.accessToken)
          }))}
        />
      </div>
    </main>
  );
}
