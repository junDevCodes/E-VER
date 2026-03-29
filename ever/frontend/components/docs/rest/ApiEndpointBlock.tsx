"use client";

import React, { useMemo, useState } from "react";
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
  onExecute?: (resolvedPath: `/${string}`) => void;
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
  const pathParamKeys = useMemo(
    () => Array.from(path.matchAll(/\{([^}]+)\}/g), ([, key]) => key),
    [path],
  );
  const [pathParamValues, setPathParamValues] = useState<Record<string, string>>({});
  const [pathParamError, setPathParamError] = useState<string | null>(null);

  const resolvedPath = pathParamKeys.reduce((currentPath, key) => {
    const value = pathParamValues[key]?.trim();
    return currentPath.replace(`{${key}}`, value || `{${key}}`);
  }, path);

  const handlePathParamChange = (key: string, value: string) => {
    setPathParamValues((prev) => ({ ...prev, [key]: value }));
    setPathParamError(null);
  };

  const handleExecute = () => {
    const missingKey = pathParamKeys.find((key) => !pathParamValues[key]?.trim());
    if (missingKey) {
      setPathParamError(`${missingKey} 값을 입력하세요.`);
      return;
    }

    setPathParamError(null);
    onExecute?.(resolvedPath as `/${string}`);
  };

  return (
    <div className="w-full flex flex-col lg:flex-row items-stretch gap-8">
      {/* Left: API Information */}
      <div className="flex-1 flex flex-col gap-8">
        <EndpointHeader
          method={method}
          path={path}
          resolvedPath={resolvedPath}
          pathParamKeys={pathParamKeys}
          pathParamValues={pathParamValues}
          onPathParamChange={handlePathParamChange}
          loading={loading}
          onExecute={handleExecute}
        />

        <div className="text-ink-black font-sans font-semibold text-base leading-relaxed">
          {description}
        </div>

        <HeaderSection headers={headers} />

        {children}
      </div>

      {/* Right: Response Area */}
      <ResponsePanel loading={loading} response={response} error={error ?? pathParamError} />
    </div>
  );
}
