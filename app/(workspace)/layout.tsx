import { Shell } from "../components/shell";
import { currentUser } from "../lib/server/access";
import { loginMode } from "../lib/server/session";

// The password is read when the server runs, so these pages must not be built in advance
export const dynamic = "force-dynamic";

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  if (loginMode() === "unconfigured") {
    return (
      <main className="mx-auto max-w-md px-6 py-24">
        <h1>This server has no password yet</h1>
        <p className="mt-2 text-palette-muted">Set APP_PASSWORD (see .env.example) and restart it.</p>
      </main>
    );
  }
  const user = await currentUser();
  return <Shell user={user ?? ""} canSignOut={loginMode() === "password"}>{children}</Shell>;
}
