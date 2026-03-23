import { getShowcaseProduct } from "@/components/showcase/data";
import { ShowcaseProductDetailPage } from "@/components/showcase/ShowcaseProductDetailPage";

export default async function ShowcaseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const product = getShowcaseProduct(id);

  return <ShowcaseProductDetailPage product={product} />;
}
