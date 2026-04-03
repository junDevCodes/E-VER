import { ShowcaseFitPage } from "@/components/showcase/ShowcaseFitPage";
import { getShowcaseProduct } from "@/components/showcase/data";
import { preloadShowcaseGarments } from "@/components/showcase/showcaseGarmentPreload";
import { Suspense } from "react";
import { notFound } from "next/navigation";

export default async function ShowcaseFitCompactPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  preloadShowcaseGarments();
  const { id } = await params;
  const product = getShowcaseProduct(id);

  if (!product) {
    notFound();
  }

  return (
    <Suspense>
      <ShowcaseFitPage product={product} compactSidebar />
    </Suspense>
  );
}
