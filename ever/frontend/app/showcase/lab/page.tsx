import { LabIntroDemo } from "@/components/showcase/ShowcaseSections";
import { ShowcaseStage } from "@/components/showcase/ShowcasePrimitives";

export default function ShowcaseLabPage() {
  return (
    <ShowcaseStage title="E-VER DEMO main homepage" pathLabel="/showcase/lab">
      <LabIntroDemo />
    </ShowcaseStage>
  );
}
