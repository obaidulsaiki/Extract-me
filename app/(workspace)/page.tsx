import type { Metadata } from "next";
import { DocumentsView } from "../components/documents-view";
import { requirePage } from "../lib/server/access";

export const metadata: Metadata = { title: "Documents" };

export default async function DocumentsPage() {
  await requirePage("/");
  return <DocumentsView />;
}
