"use client";

import { useState } from "react";
import { api, sendJson } from "../lib/api";

export function LoginForm() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await api("login", sendJson("POST", { name: data.get("name"), password: data.get("password") }));
      const next = new URLSearchParams(window.location.search).get("next") ?? "/";
      // Only follow paths on this site
      window.location.assign(/^\/(?![/\\])/.test(next) ? next : "/");
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-4">
      <label className="block">
        <span className="mb-1 block font-medium">Your name</span>
        <input className="input" name="name" autoComplete="name" required maxLength={80} autoFocus />
      </label>
      <label className="block">
        <span className="mb-1 block font-medium">Team password</span>
        <input className="input" name="password" type="password" autoComplete="current-password" required />
      </label>
      {error && <p role="alert" className="text-rose-700">{error}</p>}
      <button className="btn btn-primary w-full" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
