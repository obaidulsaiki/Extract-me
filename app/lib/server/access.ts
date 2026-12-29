import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SESSION_COOKIE, loginMode, readSession } from "./session";

export const currentUser = async () => readSession((await cookies()).get(SESSION_COOKIE)?.value);

/** Sends signed-out visitors to sign in, then back to the page they wanted. Data is guarded separately by the API. */
export async function requirePage(path: string): Promise<void> {
  if (loginMode() !== "unconfigured" && !(await currentUser())) {
    redirect(path === "/" ? "/login" : `/login?next=${encodeURIComponent(path)}`);
  }
}
