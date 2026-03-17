import TopNavBar from "@/components/common/TopNavBar";

export default function TeamLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col min-h-screen w-full">
      <TopNavBar />
      <main className="flex-1 relative">
        {children}
      </main>
    </div>
  );
}
