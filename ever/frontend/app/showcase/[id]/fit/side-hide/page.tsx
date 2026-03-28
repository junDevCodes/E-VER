import { ShowcaseFitPage } from "@/components/showcase/ShowcaseFitPage";
import { getShowcaseProduct } from "@/components/showcase/data";
import { Suspense } from "react";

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
