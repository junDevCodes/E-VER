"use client";

import { useState, useCallback } from "react";

export type JsonValue =
  | string
  | number
  | boolean
  | { [key: string]: JsonValue }
  | JsonValue[];

export type MultipartValue = File | string | number | null;

export type ApiResponse =
  | {
      type: "image";
      data: string;
      status: number;
    }
  | {
      type: "json";
      data: unknown;
      status: number;
    }
  | {
      type: "text";
      data: string;
      status: number;
    };

interface UseApiTesterOptions {
  initialJsonBody?: JsonValue;
  initialMultipartBody?: Record<string, MultipartValue>;
}

interface UseApiTesterReturn {
  multipartBody: Record<string, MultipartValue>;
  jsonBody: JsonValue;
  loading: boolean;
  response: ApiResponse | null;
  error: string | null;
  setMultipartValue: (key: string, value: MultipartValue) => void;
  setJsonBody: (value: JsonValue) => void;
  execute: (
    method: string,
    path: `/${string}`,
    headers: Record<string, string | number | boolean>,
    bodyType: "multipart" | "json",
  ) => Promise<void>;
  reset: () => void;
}

export function useApiTester(
  options?: UseApiTesterOptions,
): UseApiTesterReturn {
  const [multipartBody, setMultipartBody] = useState<Record<string, MultipartValue>>(
    options?.initialMultipartBody ?? {},
  );
  const [jsonBody, setJsonBody] = useState<JsonValue>(
    options?.initialJsonBody ?? {},
  );
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<ApiResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const setMultipartValue = useCallback((key: string, value: MultipartValue) => {
    setMultipartBody((prev) => ({ ...prev, [key]: value }));
  }, []);

  const reset = useCallback(() => {
    setResponse(null);
    setError(null);
  }, []);

  const execute = useCallback(
    async (
      method: string,
      path: string,
      headers: Record<string, string | number | boolean>,
      bodyType: "multipart" | "json",
    ) => {
      setLoading(true);
      setResponse(null);
      setError(null);
      try {
        let body: FormData | string | undefined;
        const fetchHeaders: Record<string, string> = {};
        for (const [key, val] of Object.entries(headers)) {
          if (bodyType === "multipart" && key.toLowerCase() === "content-type")
            continue;
          fetchHeaders[key] = String(val);
        }
        if (bodyType === "multipart") {
          const fd = new FormData();
          for (const [key, value] of Object.entries(multipartBody)) {
            if (value === null || value === "") {
              continue;
            }

            if (value instanceof File) {
              fd.append(key, value);
              continue;
            }

            fd.append(key, String(value));
          }
          body = fd;
        } else {
          fetchHeaders["Content-Type"] = "application/json";
          body = JSON.stringify(jsonBody);
        }

        const baseUrl = process.env.NEXT_PUBLIC_TEST_API_HOST || (typeof window !== "undefined" ? window.location.origin : "");
        const url = new URL(
          `/api${path}`,
          baseUrl,
        );


        const res = await fetch(url.toString(), {
          method,
          headers: fetchHeaders,
          body: method === "GET" ? undefined : body,
        });
        const ct = res.headers.get("Content-Type") ?? "";
        if (ct.startsWith("image/")) {
          const blob = await res.blob();
          setResponse({
            type: "image",
            data: URL.createObjectURL(blob),
            status: res.status,
          });
        } else if (ct.includes("application/json")) {
          setResponse({
            type: "json",
            data: await res.json(),
            status: res.status,
          });
        } else {
          setResponse({
            type: "text",
            data: await res.text(),
            status: res.status,
          });
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "요청 중 오류가 발생했습니다.",
        );
      } finally {
        setLoading(false);
      }
    },
    [multipartBody, jsonBody],
  );

  return {
    multipartBody,
    jsonBody,
    loading,
    response,
    error,
    setMultipartValue,
    setJsonBody,
    execute,
    reset,
  };
}
