import Sidebar from "@/components/common/Sidebar";

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative h-screen w-full overflow-hidden">
      <div className="absolute top-0 left-0 z-50 h-full">
        <Sidebar />
      </div>
      <main className="absolute inset-0 z-0 overflow-y-auto">
        {children}
      </main>
    </div>
  );
}
