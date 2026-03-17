import Sidebar from "@/components/common/Sidebar";

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative h-screen w-full overflow-hidden flex">
      <Sidebar />
      <main className="z-0 overflow-y-auto flex-1">
        {children}
      </main>
    </div>
  );
}
