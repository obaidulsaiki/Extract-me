import type { Metadata } from "next";
import { ReconcileView } from "../../components/reconcile-view";
import { requirePage } from "../../lib/server/access";

export const metadata: Metadata = { title: "Reconcile" };

export default async function ReconcilePage() {
  await requirePage("/reconcile");
  return <ReconcileView />;
}
