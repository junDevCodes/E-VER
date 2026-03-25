import { Suspense } from "react";
import { ShowcaseFitPage } from "@/components/showcase/ShowcaseFitPage";
import { getShowcaseProduct } from "@/components/showcase/data";

export default async function ShowcaseFitCompactPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const product = getShowcaseProduct(id);

  return (
    <Suspense>
      <ShowcaseFitPage product={product} compactSidebar />
    </Suspense>
  );
}
