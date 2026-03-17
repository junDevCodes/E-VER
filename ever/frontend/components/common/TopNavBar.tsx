import Link from "next/link";
import { LINKS } from "./constants";

export default function TopNavBar() {
  return (
    <nav className="w-full h-16 border-b border-gray-200 flex items-center px-8 gap-6 bg-white shrink-0">
      <div className="text-2xl font-bold mr-auto">E-ver</div>
      {LINKS.map((item) => (
        <Link key={item.label} href={item.href} className="px-4 py-2 border border-gray-300">{item.label}</Link>
      ))}
    </nav>
  );
}
