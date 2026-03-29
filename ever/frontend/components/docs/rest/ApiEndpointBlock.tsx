import React from "react";
import EndpointHeader from "./EndpointHeader";
import HeaderSection from "./HeaderSection";
import ResponsePanel from "./ResponsePanel";
import type { ApiResponse } from "@/hooks/useApiTester";

interface ApiEndpointBlockProps {
  method: string;
  path: string;
  description: React.ReactNode;
  headers: Record<string, string | number | boolean>;
  children: React.ReactNode;
  loading?: boolean;
  response?: ApiResponse | null;
  error?: string | null;
  onExecute?: () => void;
}

export default function ApiEndpointBlock({
  method,
  path,
  description,
  headers,
  children,
  loading = false,
  response = null,
  error = null,
  onExecute,
}: ApiEndpointBlockProps) {
  return (
    <div className="w-full flex flex-col lg:flex-row items-stretch gap-8">
      {/* Left: API Information */}
      <div className="flex-1 flex flex-col gap-8">
        <EndpointHeader
          method={method}
          path={path}
          loading={loading}
          onExecute={onExecute}
        />

        <div className="text-ink-black dark:text-[var(--text-primary)] font-sans font-semibold text-base leading-relaxed">
          {description}
        </div>

        <HeaderSection headers={headers} />

        {children}
      </div>

      {/* Right: Response Area */}
      <ResponsePanel loading={loading} response={response} error={error} />
    </div>
  );
}
