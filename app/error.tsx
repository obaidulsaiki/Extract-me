"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-md px-6 py-24">
      <h1>This page stopped working</h1>
      <p className="mt-2 text-palette-muted">Your documents are safe. Try loading the page again.</p>
      <button className="btn btn-primary mt-6" onClick={reset}>Try again</button>
    </main>
  );
}
