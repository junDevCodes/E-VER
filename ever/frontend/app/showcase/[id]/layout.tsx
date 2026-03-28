import { showcaseProducts } from "@/components/showcase/data";

export function generateStaticParams() {
  return showcaseProducts.map(({ slug }) => ({
    id: slug,
  }));
}

export default function ShowcaseProductLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
