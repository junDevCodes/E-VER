import Sidebar from "@/components/common/Sidebar";
import FilmCameraTransition from "@/components/common/FilmCameraTransition";
import UserMenu from "@/components/common/UserMenu";

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative h-screen w-full overflow-y-hidden flex">
      <Sidebar />
      <main className="relative flex-1">
        <UserMenu />
        {children}
      </main>
      <FilmCameraTransition />
    </div>
  );
}
