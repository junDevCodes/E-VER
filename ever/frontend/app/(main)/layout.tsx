import Sidebar from "@/components/common/Sidebar";
import FilmCameraTransition from "@/components/common/FilmCameraTransition";

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative h-screen w-full overflow-y-hidden flex bg-[#F0EBD8] dark:bg-[#DCD5C3]">
      <Sidebar />
      <main className="flex-1">{children}</main>
      <FilmCameraTransition />
    </div>
  );
}
