import React from "react";
import EndpointHeader from "./EndpointHeader";
import HeaderSection from "./HeaderSection";

interface ApiEndpointBlockProps {
  method: string;
  path: string;
  description: React.ReactNode;
  headers: string[];
  children: React.ReactNode;
}

export default function ApiEndpointBlock({
  method,
  path,
  description,
  headers,
  children,
}: ApiEndpointBlockProps) {
  return (
    <div className="w-full flex flex-col lg:flex-row items-stretch gap-8">
      {/* Left: API Information */}
      <div className="flex-1 flex flex-col gap-8">
        <EndpointHeader method={method} path={path} />

        <div className="text-ink-black font-sans font-semibold text-base leading-relaxed">
          {description}
        </div>

        <HeaderSection headers={headers} />

        {children}
      </div>

      {/* Right: Response / Example Area (reserved) */}
      <div className="w-full lg:w-[350px] xl:w-[450px] p-8 bg-eggshell-white/30 rounded-lg shrink-0" />
    </div>
  );
}
