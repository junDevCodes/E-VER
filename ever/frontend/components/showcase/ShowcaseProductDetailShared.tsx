import Image from "next/image";
import Link from "next/link";

import {
  hasShowcaseProduct,
  type ShowcaseProduct,
} from "@/components/showcase/data";
import { ProductArtwork } from "@/components/showcase/ShowcasePrimitives";

export type DetailMedia =
  | {
      id: string;
      label: string;
      kind: "image";
      src: string;
      alt: string;
    }
  | {
      id: string;
      label: string;
      kind: "artwork";
      type: ShowcaseProduct["imageType"];
      color: string;
    }
  | {
      id: string;
      label: string;
      kind: "fabric";
      color: string;
    };

export function shiftHex(hex: string, amount: number) {
  const value = hex.replace("#", "");
  const normalized =
    value.length === 3
      ? value
          .split("")
          .map((char) => char + char)
          .join("")
      : value;

  const parts = normalized.match(/.{2}/g);

  if (!parts) {
    return hex;
  }

  const adjusted = parts.map((part) => {
    const channel = Number.parseInt(part, 16);
    const next = Math.max(0, Math.min(255, channel + amount));
    return next.toString(16).padStart(2, "0");
  });

  return `#${adjusted.join("")}`;
}

export function buildDetailMedia(product: ShowcaseProduct): DetailMedia[] {
  if (product.detailImages) {
    return [
      {
        id: "front",
        label: "정면",
        kind: "image",
        src: product.detailImages.front,
        alt: `${product.name} front`,
      },
      {
        id: "back",
        label: "후면",
        kind: "image",
        src: product.detailImages.back,
        alt: `${product.name} back`,
      },
      {
        id: "detail",
        label: "확대",
        kind: "image",
        src: product.detailImages.detail,
        alt: `${product.name} detail`,
      },
      {
        id: "side",
        label: "측면",
        kind: "image",
        src: product.detailImages.side,
        alt: `${product.name} side`,
      },
    ];
  }

  const media: DetailMedia[] = [];

  if (product.imageSrc) {
    media.push({
      id: "primary-image",
      label: "정면",
      kind: "image",
      src: product.imageSrc,
      alt: product.name,
    });
  }

  media.push(
    {
      id: "silhouette",
      label: "실루엣",
      kind: "artwork",
      type: product.imageType,
      color: product.color,
    },
    {
      id: "fabric",
      label: "소재",
      kind: "fabric",
      color: product.color,
    },
    {
      id: "tone",
      label: "컬러",
      kind: "artwork",
      type: product.imageType,
      color: shiftHex(product.color, 22),
    },
  );

  return media;
}

export function DetailMediaPreview({
  item,
  product,
  thumbnail = false,
}: {
  item: DetailMedia;
  product: ShowcaseProduct;
  thumbnail?: boolean;
}) {
  const panelClassName = thumbnail
    ? "relative h-full w-full overflow-hidden bg-[#f5f7f9]"
    : "relative h-full w-full overflow-hidden bg-[#f6f7f8]";

  if (item.kind === "image") {
    return (
      <div className={panelClassName}>
        <Image
          src={item.src}
          alt={item.alt}
          fill
          unoptimized
          quality={100}
          sizes={thumbnail ? "96px" : "(min-width: 1024px) 58vw, 100vw"}
          priority={!thumbnail}
          className={thumbnail ? "object-contain p-2" : "object-contain p-6 md:p-10"}
        />
      </div>
    );
  }

  if (item.kind === "fabric") {
    return (
      <div
        className={`${panelClassName} ${
          thumbnail ? "" : "shadow-[inset_0_0_0_1px_rgba(0,0,0,0.04)]"
        }`}
        style={{
          backgroundColor: shiftHex(item.color, -10),
          backgroundImage:
            "linear-gradient(135deg, rgba(255,255,255,0.16), rgba(255,255,255,0.02)), repeating-linear-gradient(90deg, rgba(255,255,255,0.08) 0 1px, transparent 1px 7px)",
        }}
      >
        {!thumbnail ? (
          <div className="absolute inset-x-6 bottom-6 rounded bg-white/84 px-4 py-3 text-[11px] text-[#4f5a5b] backdrop-blur-sm">
            미세한 립 텍스처와 매트한 표면감이 살아 있는 소재 디테일
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className={panelClassName}>
      <ProductArtwork
        type={item.type}
        color={item.color}
        className={
          thumbnail
            ? "h-full w-full bg-[#f5f7f9]"
            : "h-full w-full bg-[radial-gradient(circle_at_50%_25%,#ffffff_0%,#f2f4f6_55%,#eef1f3_100%)]"
        }
      />
      {!thumbnail ? (
        <div className="absolute left-6 top-6 rounded-full bg-white/85 px-3 py-1 text-[10px] font-medium tracking-[0.08em] text-[#65717b]">
          {product.brand}
        </div>
      ) : null}
    </div>
  );
}

export function StyledWithCard({ product }: { product: ShowcaseProduct }) {
  const href = hasShowcaseProduct(product.slug) ? `/showcase/${product.slug}` : null;
  const content = (
    <div className="space-y-3">
      <div className="relative h-[220px] overflow-hidden bg-[#f6f7f8]">
        {product.imageSrc ? (
          <Image
            src={product.imageSrc}
            alt={product.name}
            fill
            className="object-contain p-4 transition duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <ProductArtwork
            type={product.imageType}
            color={product.color}
            className="h-full w-full bg-[#f6f7f8]"
          />
        )}
      </div>
      <div className="space-y-1">
        <p className="text-[9px] font-medium tracking-[0.08em] text-[#9aa1ab]">
          {product.brand}
        </p>
        <p className="text-[12px] font-medium tracking-[-0.03em] text-[#1e2328]">
          {product.name}
        </p>
        <p className="text-[11px] font-semibold text-[#111]">{product.price}</p>
      </div>
    </div>
  );

  if (!href) {
    return <div className="block opacity-85">{content}</div>;
  }

  return (
    <Link href={href} className="group block">
      {content}
    </Link>
  );
}
