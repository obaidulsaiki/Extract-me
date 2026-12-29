import type { Metadata } from "next";
import { ReviewView } from "../../../components/review-view";
import { requirePage } from "../../../lib/server/access";

export const metadata: Metadata = { title: "Review document" };

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requirePage(`/documents/${id}`);
  // The key gives every document its own state
  return <ReviewView key={id} id={id} />;
}
