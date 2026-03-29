import { getShowcaseProduct } from "@/components/showcase/data";
import { ShowcaseProductDetailPage } from "@/components/showcase/ShowcaseProductDetailPage";
import { notFound } from "next/navigation";

export default async function ShowcaseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const product = getShowcaseProduct(id);

  if (!product) {
    notFound();
  }

  return <ShowcaseProductDetailPage product={product} />;
}
