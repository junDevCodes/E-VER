export default function PanelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <div className="h-full w-full overflow-y-auto">{children}</div>;
}
