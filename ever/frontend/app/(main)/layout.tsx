import Sidebar from "@/components/common/Sidebar";

export default function MainLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative h-screen w-full overflow-y-hidden flex">
      <Sidebar />
      <main className="flex-1 min-w-0 h-full">{children}</main>
    </div>
  );
}
