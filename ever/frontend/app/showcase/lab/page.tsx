import type { Metadata } from "next";
import { LabIntroDemo } from "@/components/showcase/ShowcaseSections";
import { ShowcaseStage } from "@/components/showcase/ShowcasePrimitives";
import { createNoIndexMetadata } from "@/lib/seo";

export const metadata: Metadata = createNoIndexMetadata({
  title: "쇼케이스 랩",
  description: "E-VER 쇼케이스 실험용 화면",
});

export default function ShowcaseLabPage() {
  return (
    <ShowcaseStage title="E-VER DEMO main homepage" pathLabel="/showcase/lab">
      <LabIntroDemo />
    </ShowcaseStage>
  );
}
