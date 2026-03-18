import Sidebar from "@/components/common/Sidebar";

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative h-screen w-full flex">
      <Sidebar />
      <main className="z-0 flex-1">{children}</main>
    </div>
  );
}
