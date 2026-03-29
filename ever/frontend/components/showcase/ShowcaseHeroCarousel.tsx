"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

type HeroSlide = {
  id: string;
  eyebrow: string;
  title: string[];
  description: string[];
  primaryCta: {
    href: string;
    label: string;
    className: string;
  };
  secondaryCta?: {
    href: string;
    label: string;
    className: string;
  };
  image: {
    src: string;
    alt: string;
    frameClassName: string;
    imageClassName: string;
    priority?: boolean;
  };
  contentClassName: string;
  titleClassName: string;
  sectionClassName: string;
};

const HERO_SLIDES: HeroSlide[] = [
  {
    id: "collection",
    eyebrow: "MODERN COLLECTION",
    title: ["ENJOY", "VIRTUAL", "EVERY", "REALITY"],
    description: ["A new way to browse curated digital styling."],
    primaryCta: {
      href: "/showcase/lab",
      label: "컬렉션 둘러보기",
      className:
        "inline-flex min-w-[196px] items-center justify-center bg-[#f8f1ea] px-7 py-4 text-[12px] font-semibold tracking-[0.18em] text-[#5f4a39] shadow-[0_0_0_1px_rgba(91,63,38,0.08)] transition hover:bg-[#f1e6db] sm:min-w-[184px] sm:px-9 sm:py-[18px]",
    },
    image: {
      src: "/showcase-images/hero-model.png",
      alt: "Fashion campaign hero model",
      priority: true,
      frameClassName:
        "relative h-[260px] w-full max-w-[280px] sm:h-[320px] sm:max-w-[420px] md:h-[430px] md:max-w-[560px] lg:h-[460px] lg:max-w-[620px]",
      imageClassName:
        "object-contain object-[82%_center] scale-[1.01] drop-shadow-[0_22px_36px_rgba(91,63,38,0.12)] sm:object-[84%_center] sm:scale-[1.03] sm:drop-shadow-[0_28px_45px_rgba(91,63,38,0.14)] md:object-[88%_center] md:scale-[1.08] lg:object-[98%_center] lg:scale-[1.12]",
    },
    contentClassName:
      "mx-auto flex w-full max-w-[280px] flex-col items-center justify-center gap-5 text-center sm:max-w-[360px] md:max-w-[460px] lg:-translate-x-28 lg:pr-12",
    titleClassName:
      "text-[40px] font-black leading-[0.94] tracking-[-0.08em] text-[#4b3626] sm:text-[54px] md:text-[76px] xl:text-[100px]",
    sectionClassName: "bg-[#eeeeee]",
  },
  {
    id: "fitting-lab",
    eyebrow: "E-VER",
    title: ["AI", "VIRTUAL", "FITTING", "LAB"],
    description: [
      "독자적인 바디 매핑 기술을 통해 99.8%의",
      "정밀한 가상 피팅 경험을 제공합니다.",
      "에디토리얼 스타일과 기술적 혁신의 만남을 확인해 보세요.",
    ],
    primaryCta: {
      href: "/showcase/oversized-logo-hoodie/fit",
      label: "가상 피팅 시작하기",
      className:
        "inline-flex min-w-[168px] items-center justify-center bg-[#111111] px-6 py-4 text-[11px] font-semibold tracking-[0.08em] text-white transition hover:bg-[#1f1f1f]",
    },
    secondaryCta: {
      href: "/showcase/oversized-logo-hoodie",
      label: "이용 방법",
      className:
        "inline-flex min-w-[116px] items-center justify-center border border-[#cfcfcf] bg-white px-6 py-4 text-[11px] font-semibold tracking-[0.08em] text-[#444] transition hover:border-[#a8a8a8]",
    },
    image: {
      src: "/showcase-images/hero-fitting.png",
      alt: "Virtual fitting lab model preview",
      frameClassName:
        "relative h-[320px] w-full max-w-[320px] overflow-hidden bg-[radial-gradient(circle_at_36%_22%,rgba(38,59,54,0.4),transparent_24%),linear-gradient(135deg,#111716_0%,#0b0f10_100%)] shadow-[0_22px_50px_rgba(0,0,0,0.2)] sm:h-[360px] sm:max-w-[360px] md:h-[410px] md:max-w-[460px] lg:h-[430px] lg:max-w-[500px]",
      imageClassName:
        "object-cover object-center scale-[1.02] contrast-[1.02] saturate-[0.92] drop-shadow-[0_24px_50px_rgba(0,0,0,0.38)]",
    },
    contentClassName:
      "mx-auto flex w-full max-w-[290px] flex-col items-start justify-center gap-5 text-left sm:max-w-[360px] md:max-w-[420px]",
    titleClassName:
      "text-[44px] font-black leading-[0.88] tracking-[-0.08em] text-[#111] sm:text-[60px] md:text-[82px]",
    sectionClassName: "bg-[#f7f7f5]",
  },
];

const AUTO_PLAY_MS = 6000;
const DRAG_THRESHOLD_PX = 70;

export function ShowcaseHeroCarousel() {
  const [currentSlide, setCurrentSlide] = useState(0);
  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const pointerStartXRef = useRef<number | null>(null);

  function moveToSlide(nextIndex: number) {
    const slideCount = HERO_SLIDES.length;
    setCurrentSlide(((nextIndex % slideCount) + slideCount) % slideCount);
    setDragOffset(0);
  }

  useEffect(() => {
    if (isDragging) {
      return;
    }

    const timer = window.setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % HERO_SLIDES.length);
      setDragOffset(0);
    }, AUTO_PLAY_MS);

    return () => {
      window.clearInterval(timer);
    };
  }, [isDragging]);

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }

    pointerStartXRef.current = event.clientX;
    setIsDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (pointerStartXRef.current === null) {
      return;
    }

    setDragOffset(event.clientX - pointerStartXRef.current);
  }

  function finishDrag(pointerId?: number, target?: HTMLDivElement) {
    if (dragOffset <= -DRAG_THRESHOLD_PX) {
      moveToSlide(currentSlide + 1);
    } else if (dragOffset >= DRAG_THRESHOLD_PX) {
      moveToSlide(currentSlide - 1);
    } else {
      setDragOffset(0);
    }

    if (pointerId !== undefined && target?.hasPointerCapture(pointerId)) {
      target.releasePointerCapture(pointerId);
    }

    pointerStartXRef.current = null;
    setIsDragging(false);
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    finishDrag(event.pointerId, event.currentTarget);
  }

  function handlePointerCancel(event: ReactPointerEvent<HTMLDivElement>) {
    setDragOffset(0);
    pointerStartXRef.current = null;
    setIsDragging(false);

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  return (
    <section className={HERO_SLIDES[currentSlide].sectionClassName}>
      <div
        className="mx-auto select-none overflow-hidden px-4 py-8 sm:px-6 sm:py-10 md:px-10 md:py-14"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        style={{ touchAction: "pan-y" }}
      >
        <div
          className="flex"
          style={{
            transform: `translateX(calc(${-currentSlide * 100}% + ${dragOffset}px))`,
            transition: isDragging ? "none" : "transform 480ms cubic-bezier(0.22, 1, 0.36, 1)",
          }}
        >
          {HERO_SLIDES.map((slide) => (
            <div key={slide.id} className="w-full shrink-0">
              <div className="grid min-h-[460px] items-center gap-8 sm:gap-10 md:grid-cols-[1.02fr_1fr] md:gap-10 lg:gap-14">
                <div className="flex items-center justify-center">
                  <div className={slide.image.frameClassName}>
                    <Image
                      src={slide.image.src}
                      alt={slide.image.alt}
                      fill
                      priority={slide.image.priority}
                      draggable={false}
                      className={slide.image.imageClassName}
                    />
                  </div>
                </div>

                <div className={slide.contentClassName}>
                  <p className="text-[10px] font-semibold tracking-[0.26em] text-[#787878]">
                    {slide.eyebrow}
                  </p>
                  <h1 className={slide.titleClassName}>
                    {slide.title.map((line) => (
                      <span key={line} className="block">
                        {line}
                      </span>
                    ))}
                  </h1>
                  <div className="space-y-1.5 text-[12px] leading-5 text-[#757575] md:text-[13px]">
                    {slide.description.map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-3 pt-1">
                    {slide.secondaryCta ? (
                      <Link href={slide.secondaryCta.href} className={slide.secondaryCta.className}>
                        {slide.secondaryCta.label}
                      </Link>
                    ) : null}
                    <Link href={slide.primaryCta.href} className={slide.primaryCta.className}>
                      {slide.primaryCta.label}
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-center gap-2 pb-1 pt-4 sm:pt-5">
          {HERO_SLIDES.map((slide, index) => {
            const isActive = index === currentSlide;

            return (
              <button
                key={slide.id}
                type="button"
                aria-label={`${index + 1}번 배너로 이동`}
                aria-pressed={isActive}
                onClick={() => moveToSlide(index)}
                className={`h-2.5 rounded-full transition-all ${
                  isActive ? "w-5 bg-[#222]" : "w-2.5 bg-[#c7c7c7]"
                }`}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}
