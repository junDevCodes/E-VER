import { resolveGarmentModelUrl } from "@/lib/ar/garmentAssetCatalog";

export type ShowcaseProduct = {
  id: string;
  slug: string;
  brand: string;
  name: string;
  price: string;
  color: string;
  imageType: "sweatshirt" | "hoodie" | "pants" | "sneakers" | "tee" | "cap";
  imageSrc?: string;
  garmentModelUrl?: string | null;
  reviewText?: string;
  detailImages?: {
    front: string;
    back: string;
    detail: string;
    side: string;
  };
};

export const showcaseProducts: ShowcaseProduct[] = [
  {
    id: "1",
    slug: "oversized-logo-hoodie",
    brand: "ZAVANAS",
    name: "Extreme sweat shirt",
    price: "$89.00",
    color: "#36479b",
    imageType: "sweatshirt",
    imageSrc: "/product/oversized-logo-hoodie/front.webp",
    reviewText: "2457 REV",
    detailImages: {
      front: "/product/oversized-logo-hoodie/front.webp",
      back: "/product/oversized-logo-hoodie/back.webp",
      detail: "/product/oversized-logo-hoodie/detail.webp",
      side: "/product/oversized-logo-hoodie/side.webp",
    },
  },
  {
    id: "2",
    slug: "extreme-sweatshirt-brown",
    brand: "ZAVANAS",
    name: "Extreme sweat shirt",
    price: "$88.00",
    color: "#574238",
    imageType: "sweatshirt",
    imageSrc: "/product/extreme-sweatshirt-brown/front.webp",
    reviewText: "2457 REV",
    detailImages: {
      front: "/product/extreme-sweatshirt-brown/front.webp",
      back: "/product/extreme-sweatshirt-brown/back.webp",
      detail: "/product/extreme-sweatshirt-brown/detail.webp",
      side: "/product/extreme-sweatshirt-brown/side.webp",
    },
  },
  {
    id: "3",
    slug: "extreme-sweatshirt-cream",
    brand: "ZAVANAS",
    name: "Extreme sweat shirt",
    price: "$88.00",
    color: "#efe5bb",
    imageType: "sweatshirt",
    imageSrc: "/product/extreme-sweatshirt-cream/front.webp",
    reviewText: "2457 REV",
    detailImages: {
      front: "/product/extreme-sweatshirt-cream/front.webp",
      back: "/product/extreme-sweatshirt-cream/back.jpg",
      detail: "/product/extreme-sweatshirt-cream/detail.jpg",
      side: "/product/extreme-sweatshirt-cream/side.jpg",
    },
  },
  {
    id: "4",
    slug: "extreme-sweatshirt-lavender",
    brand: "ZAVANAS",
    name: "Extreme sweat shirt",
    price: "$88.00",
    color: "#bbb7cb",
    imageType: "sweatshirt",
    imageSrc: "/product/extreme-sweatshirt-lavender/front.webp",
    reviewText: "2457 REV",
    detailImages: {
      front: "/product/extreme-sweatshirt-lavender/front.webp",
      back: "/product/extreme-sweatshirt-lavender/back.webp",
      detail: "/product/extreme-sweatshirt-lavender/detail.webp",
      side: "/product/extreme-sweatshirt-lavender/side.webp",
    },
  },
  {
    id: "5",
    slug: "extreme-sweatshirt-sage",
    brand: "ZAVANAS",
    name: "Extreme sweat shirt",
    price: "$88.00",
    color: "#9ca493",
    imageType: "sweatshirt",
    imageSrc: "/product/extreme-sweatshirt-sage/front.png",
    reviewText: "2457 REV",
    detailImages: {
      front: "/product/extreme-sweatshirt-sage/front.png",
      back: "/product/extreme-sweatshirt-sage/back.png",
      detail: "/product/extreme-sweatshirt-sage/detail.png",
      side: "/product/extreme-sweatshirt-sage/side.png",
    },
  },
  {
    id: "6",
    slug: "extreme-sweatshirt-blue",
    brand: "ZAVANAS",
    name: "Extreme sweat shirt",
    price: "$88.00",
    color: "#36479b",
    imageType: "sweatshirt",
    imageSrc: "/product/extreme-sweatshirt-blue/front.png",
    reviewText: "2457 REV",
    detailImages: {
      front: "/product/extreme-sweatshirt-blue/front.png",
      back: "/product/extreme-sweatshirt-blue/back.png",
      detail: "/product/extreme-sweatshirt-blue/detail.png",
      side: "/product/extreme-sweatshirt-blue/side.png",
    },
  },
];

export const recommendedProducts: ShowcaseProduct[] = [
  {
    id: "7",
    slug: "wide-denim",
    brand: "LOWFORM",
    name: "Blue fit denim",
    price: "$86.00",
    color: "#5175ab",
    imageType: "pants",
  },
  {
    id: "8",
    slug: "canvas-sneakers",
    brand: "NEUM",
    name: "Low canvas sneakers",
    price: "$72.00",
    color: "#ede9df",
    imageType: "sneakers",
  },
  {
    id: "9",
    slug: "soft-white-tee",
    brand: "MINTE",
    name: "Soft white tee",
    price: "$39.00",
    color: "#f4f4f1",
    imageType: "tee",
  },
  {
    id: "10",
    slug: "black-ball-cap",
    brand: "REFINE",
    name: "Ball cap",
    price: "$29.00",
    color: "#141414",
    imageType: "cap",
  },
];

export const colorOptions = [
  { name: "Black", value: "#1f2024" },
  { name: "Charcoal", value: "#4c4d52" },
  { name: "Stone", value: "#c8c5b8" },
  { name: "Ivory", value: "#ece8db" },
];

export const sizeOptions = ["S", "M", "L", "XL"];

function getShowcaseFamilyKey(product: ShowcaseProduct): string {
  return `${product.brand}::${product.name}`;
}

export function hasShowcaseProduct(slug: string): boolean {
  return showcaseProducts.some((product) => product.slug === slug);
}

export function getShowcaseProduct(slug: string): ShowcaseProduct | null {
  return showcaseProducts.find((product) => product.slug === slug) ?? null;
}

export function getShowcaseProductVariants(
  productOrSlug: ShowcaseProduct | string,
): ShowcaseProduct[] {
  const baseProduct =
    typeof productOrSlug === "string"
      ? getShowcaseProduct(productOrSlug)
      : productOrSlug;

  if (!baseProduct) {
    return [];
  }

  const familyKey = getShowcaseFamilyKey(baseProduct);

  return showcaseProducts.filter(
    (product) => getShowcaseFamilyKey(product) === familyKey,
  );
}

export function getShowcaseColorVariants(
  productOrSlug: ShowcaseProduct | string,
): ShowcaseProduct[] {
  const baseProduct =
    typeof productOrSlug === "string"
      ? getShowcaseProduct(productOrSlug)
      : productOrSlug;

  if (!baseProduct) {
    return [];
  }

  const variants = getShowcaseProductVariants(baseProduct);
  const orderedVariants = [
    baseProduct,
    ...variants.filter((variant) => variant.slug !== baseProduct.slug),
  ];
  const seenColors = new Set<string>();

  return orderedVariants.filter((variant) => {
    if (seenColors.has(variant.color)) {
      return false;
    }

    seenColors.add(variant.color);
    return true;
  });
}

export function resolveShowcaseGarmentModelUrl(
  productOrSlug: ShowcaseProduct | string,
): string {
  const product =
    typeof productOrSlug === "string"
      ? getShowcaseProduct(productOrSlug)
      : productOrSlug;
  const explicitUrl = product?.garmentModelUrl?.trim();

  if (explicitUrl) {
    return explicitUrl;
  }

  const slug = typeof productOrSlug === "string" ? productOrSlug : productOrSlug.slug;
  return resolveGarmentModelUrl(slug);
}
