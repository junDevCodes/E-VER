export type ShowcaseProduct = {
  id: string;
  slug: string;
  brand: string;
  name: string;
  price: string;
  color: string;
  imageType: "sweatshirt" | "hoodie" | "pants" | "sneakers" | "tee" | "cap";
  imageSrc?: string;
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
    imageSrc: "/product/oversized-logo-hoodie/front.png",
    reviewText: "2457 REV",
    detailImages: {
      front: "/product/oversized-logo-hoodie/front.png",
      back: "/product/oversized-logo-hoodie/back.png",
      detail: "/product/oversized-logo-hoodie/detail.png",
      side: "/product/oversized-logo-hoodie/side.png",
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
    imageSrc: "/product/extreme-sweatshirt-brown/front.png",
    reviewText: "2457 REV",
    detailImages: {
      front: "/product/extreme-sweatshirt-brown/front.png",
      back: "/product/extreme-sweatshirt-brown/back.png",
      detail: "/product/extreme-sweatshirt-brown/detail.png",
      side: "/product/extreme-sweatshirt-brown/side.png",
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
    imageSrc: "/product/extreme-sweatshirt-cream/front.png",
    reviewText: "2457 REV",
    detailImages: {
      front: "/product/extreme-sweatshirt-cream/front.png",
      back: "/product/extreme-sweatshirt-cream/back.png",
      detail: "/product/extreme-sweatshirt-cream/detail.png",
      side: "/product/extreme-sweatshirt-cream/side.png",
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
    imageSrc: "/product/extreme-sweatshirt-lavender/front.png",
    reviewText: "2457 REV",
    detailImages: {
      front: "/product/extreme-sweatshirt-lavender/front.png",
      back: "/product/extreme-sweatshirt-lavender/back.png",
      detail: "/product/extreme-sweatshirt-lavender/detail.png",
      side: "/product/extreme-sweatshirt-lavender/side.png",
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

export function getShowcaseProduct(slug: string) {
  return (
    showcaseProducts.find((product) => product.slug === slug) ?? showcaseProducts[0]
  );
}
