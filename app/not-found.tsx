import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-6 py-24">
      <h1>There is nothing at this address</h1>
      <p className="mt-2 text-palette-muted">The document may have been deleted.</p>
      <Link className="btn btn-primary mt-6" href="/">Go to documents</Link>
    </main>
  );
}
