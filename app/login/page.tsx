import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser } from "../lib/server/access";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (await currentUser()) redirect("/");
  return (
    <main className="flex min-h-screen items-center justify-center bg-palette-navy px-5">
      <div className="w-full max-w-sm rounded-xl bg-white p-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.svg" alt="" className="h-11 w-11" />
        <h1 className="mt-5">Sign in to Extract me</h1>
        <p className="mt-1 text-palette-muted">Your name is recorded with every change you make.</p>
        <LoginForm />
      </div>
    </main>
  );
}
