"use client";

import ApiEndpointBlock from "@/components/docs/rest/ApiEndpointBlock";
import JsonBody from "@/components/docs/rest/JsonBody";
import BodyTable from "@/components/docs/rest/BodyTable";
import { useApiTester } from "@/hooks/useApiTester";
import "../sdk/scrollbar.css";

export default function RestDocsPage() {
  /* ── Auth ──────────────────────────────────────────────── */
  const registerApi = useApiTester({
    initialJsonBody: {
      email: "user@example.com",
      password: "Password1!",
      name: "홍길동",
    },
  });

  const loginApi = useApiTester({
    initialJsonBody: {
      email: "user@example.com",
      password: "Password1!",
    },
  });

  const refreshApi = useApiTester();

  /* ── Garment ───────────────────────────────────────────── */
  const garmentListApi = useApiTester();

  const garmentCreateApi = useApiTester({
    initialJsonBody: {
      name: "오버핏 맨투맨",
      category: "top",
      description: "편안한 오버핏 디자인",
      material: "cotton",
      price: 39000,
    },
  });

  const garmentImageApi = useApiTester();

  const generate3dApi = useApiTester({
    initialJsonBody: {
      include_measurements: true,
      target_fit_types: ["regular"],
    },
  });

  /* ── SDK Config ────────────────────────────────────────── */
  const sdkCreateApi = useApiTester({
    initialJsonBody: {
      client_name: "My Web App",
      permissions: ["garment_catalog", "body_measurement"],
      rate_limit: 1000,
      allowed_origins: ["https://myapp.com"],
    },
  });

  const sdkListApi = useApiTester();

  const sdkGetApi = useApiTester();

  const sdkRegenerateApi = useApiTester();

  const sdkDeactivateApi = useApiTester();

  /* ── Brand ─────────────────────────────────────────────── */
  const brandListApi = useApiTester();

  return (
    <div className="flex w-full h-full overflow-hidden">
      <div
        id="docs-scroll-container"
        className="flex-1 w-full px-10 py-[40px] overflow-y-auto flex flex-col items-center gap-12 relative z-10 h-full scrollbar-docs"
      >
        <div className="flex flex-col gap-20 w-full max-w-[1400px] pb-36">
          {/* ─────────── Auth ─────────── */}
          <h2 className="text-2xl font-bold text-ink-black border-b pb-2">
            Auth
          </h2>

          <ApiEndpointBlock
            method="POST"
            path="/v1/auth/register"
            description="이메일/비밀번호 회원가입 후 인증 메일을 발송합니다."
            headers={{ "Content-Type": "application/json" }}
            loading={registerApi.loading}
            response={registerApi.response}
            error={registerApi.error}
            onExecute={(resolvedPath) =>
              registerApi.execute(
                "POST",
                resolvedPath,
                { "Content-Type": "application/json" },
                "json",
              )
            }
          >
            <JsonBody
              value={registerApi.jsonBody}
              onChange={registerApi.setJsonBody}
            />
          </ApiEndpointBlock>

          <ApiEndpointBlock
            method="POST"
            path="/v1/auth/login"
            description="이메일/비밀번호 로그인 후 access token을 반환하고 refresh cookie를 설정합니다."
            headers={{ "Content-Type": "application/json" }}
            loading={loginApi.loading}
            response={loginApi.response}
            error={loginApi.error}
            onExecute={(resolvedPath) =>
              loginApi.execute(
                "POST",
                resolvedPath,
                { "Content-Type": "application/json" },
                "json",
              )
            }
          >
            <JsonBody
              value={loginApi.jsonBody}
              onChange={loginApi.setJsonBody}
            />
          </ApiEndpointBlock>

          <ApiEndpointBlock
            method="POST"
            path="/v1/auth/refresh"
            description="Refresh cookie를 회전시키며 새 access token을 발급합니다. 요청 본문 없이 쿠키만으로 동작합니다."
            headers={{ "Content-Type": "application/json" }}
            loading={refreshApi.loading}
            response={refreshApi.response}
            error={refreshApi.error}
            onExecute={(resolvedPath) =>
              refreshApi.execute(
                "POST",
                resolvedPath,
                { "Content-Type": "application/json" },
                "json",
              )
            }
          >
            <JsonBody
              value={refreshApi.jsonBody}
              onChange={refreshApi.setJsonBody}
            />
          </ApiEndpointBlock>

          {/* ─────────── Garment ─────────── */}
          <h2 className="text-2xl font-bold text-ink-black border-b pb-2">
            Garment
          </h2>

          <ApiEndpointBlock
            method="GET"
            path="/v1/garment/"
            description="의류 목록을 페이지네이션으로 조회합니다. category, search, page, size 쿼리 파라미터를 지원합니다."
            headers={{ Authorization: "Bearer {access_token}" }}
            loading={garmentListApi.loading}
            response={garmentListApi.response}
            error={garmentListApi.error}
            onExecute={(resolvedPath) =>
              garmentListApi.execute(
                "GET",
                resolvedPath,
                { Authorization: "Bearer {access_token}" },
                "json",
              )
            }
          >
            <JsonBody
              value={garmentListApi.jsonBody}
              onChange={garmentListApi.setJsonBody}
            />
          </ApiEndpointBlock>

          <ApiEndpointBlock
            method="POST"
            path="/v1/garment/"
            description="새 의류를 등록합니다. vendor 이상 권한이 필요합니다."
            headers={{
              Authorization: "Bearer {access_token}",
              "Content-Type": "application/json",
            }}
            loading={garmentCreateApi.loading}
            response={garmentCreateApi.response}
            error={garmentCreateApi.error}
            onExecute={(resolvedPath) =>
              garmentCreateApi.execute(
                "POST",
                resolvedPath,
                {
                  Authorization: "Bearer {access_token}",
                  "Content-Type": "application/json",
                },
                "json",
              )
            }
          >
            <JsonBody
              value={garmentCreateApi.jsonBody}
              onChange={garmentCreateApi.setJsonBody}
            />
          </ApiEndpointBlock>

          <ApiEndpointBlock
            method="POST"
            path="/v1/garment/{garment_id}/images"
            description="의류 이미지를 업로드합니다. front/back 유형별 이미지를 multipart로 전송합니다."
            headers={{
              Authorization: "Bearer {access_token}",
              "Content-Type": "multipart/form-data",
            }}
            loading={garmentImageApi.loading}
            response={garmentImageApi.response}
            error={garmentImageApi.error}
            onExecute={(resolvedPath) =>
              garmentImageApi.execute(
                "POST",
                resolvedPath,
                {
                  Authorization: "Bearer {access_token}",
                  "Content-Type": "multipart/form-data",
                },
                "multipart",
              )
            }
          >
            <BodyTable
              rows={[
                {
                  key: "files",
                  description: "(의류 이미지)",
                  valueLabel: "클릭하여 이미지 삽입",
                },
                {
                  key: "image_type",
                  description: "(front 또는 back)",
                  valueLabel: "front",
                },
              ]}
              files={garmentImageApi.files}
              onFileChange={garmentImageApi.setFile}
            />
          </ApiEndpointBlock>

          <ApiEndpointBlock
            method="POST"
            path="/v1/garment/{garment_id}/generate-3d"
            description="의류 3D 모델 생성을 요청합니다. 비동기 파이프라인으로 처리되며, status_url로 진행 상황을 폴링할 수 있습니다."
            headers={{
              Authorization: "Bearer {access_token}",
              "Content-Type": "application/json",
            }}
            loading={generate3dApi.loading}
            response={generate3dApi.response}
            error={generate3dApi.error}
            onExecute={(resolvedPath) =>
              generate3dApi.execute(
                "POST",
                resolvedPath,
                {
                  Authorization: "Bearer {access_token}",
                  "Content-Type": "application/json",
                },
                "json",
              )
            }
          >
            <JsonBody
              value={generate3dApi.jsonBody}
              onChange={generate3dApi.setJsonBody}
            />
          </ApiEndpointBlock>

          {/* ─────────── SDK Config ─────────── */}
          <h2 className="text-2xl font-bold text-ink-black border-b pb-2">
            SDK Config
          </h2>

          <ApiEndpointBlock
            method="POST"
            path="/v1/sdk/configs"
            description="SDK 설정을 생성하고 API 키를 1회 반환합니다. vendor 이상 권한이 필요합니다."
            headers={{
              Authorization: "Bearer {access_token}",
              "Content-Type": "application/json",
            }}
            loading={sdkCreateApi.loading}
            response={sdkCreateApi.response}
            error={sdkCreateApi.error}
            onExecute={(resolvedPath) =>
              sdkCreateApi.execute(
                "POST",
                resolvedPath,
                {
                  Authorization: "Bearer {access_token}",
                  "Content-Type": "application/json",
                },
                "json",
              )
            }
          >
            <JsonBody
              value={sdkCreateApi.jsonBody}
              onChange={sdkCreateApi.setJsonBody}
            />
          </ApiEndpointBlock>

          <ApiEndpointBlock
            method="GET"
            path="/v1/sdk/configs"
            description="SDK 설정 목록을 조회합니다. vendor는 자기 브랜드만, manager/admin은 전체를 조회합니다."
            headers={{ Authorization: "Bearer {access_token}" }}
            loading={sdkListApi.loading}
            response={sdkListApi.response}
            error={sdkListApi.error}
            onExecute={(resolvedPath) =>
              sdkListApi.execute(
                "GET",
                resolvedPath,
                { Authorization: "Bearer {access_token}" },
                "json",
              )
            }
          >
            <JsonBody
              value={sdkListApi.jsonBody}
              onChange={sdkListApi.setJsonBody}
            />
          </ApiEndpointBlock>

          <ApiEndpointBlock
            method="GET"
            path="/v1/sdk/configs/{config_id}"
            description="SDK 설정 단건을 조회합니다. vendor는 자기 브랜드의 설정만 조회 가능합니다."
            headers={{ Authorization: "Bearer {access_token}" }}
            loading={sdkGetApi.loading}
            response={sdkGetApi.response}
            error={sdkGetApi.error}
            onExecute={(resolvedPath) =>
              sdkGetApi.execute(
                "GET",
                resolvedPath,
                { Authorization: "Bearer {access_token}" },
                "json",
              )
            }
          >
            <JsonBody
              value={sdkGetApi.jsonBody}
              onChange={sdkGetApi.setJsonBody}
            />
          </ApiEndpointBlock>

          <ApiEndpointBlock
            method="POST"
            path="/v1/sdk/configs/{config_id}/regenerate-key"
            description="API 키를 재생성합니다. 기존 키는 즉시 무효화됩니다."
            headers={{ Authorization: "Bearer {access_token}" }}
            loading={sdkRegenerateApi.loading}
            response={sdkRegenerateApi.response}
            error={sdkRegenerateApi.error}
            onExecute={(resolvedPath) =>
              sdkRegenerateApi.execute(
                "POST",
                resolvedPath,
                { Authorization: "Bearer {access_token}" },
                "json",
              )
            }
          >
            <JsonBody
              value={sdkRegenerateApi.jsonBody}
              onChange={sdkRegenerateApi.setJsonBody}
            />
          </ApiEndpointBlock>

          <ApiEndpointBlock
            method="DELETE"
            path="/v1/sdk/configs/{config_id}"
            description="SDK 설정을 비활성화합니다 (소프트 삭제). 해당 API 키는 더 이상 사용할 수 없습니다."
            headers={{ Authorization: "Bearer {access_token}" }}
            loading={sdkDeactivateApi.loading}
            response={sdkDeactivateApi.response}
            error={sdkDeactivateApi.error}
            onExecute={(resolvedPath) =>
              sdkDeactivateApi.execute(
                "DELETE",
                resolvedPath,
                { Authorization: "Bearer {access_token}" },
                "json",
              )
            }
          >
            <JsonBody
              value={sdkDeactivateApi.jsonBody}
              onChange={sdkDeactivateApi.setJsonBody}
            />
          </ApiEndpointBlock>

          {/* ─────────── Brand ─────────── */}
          <h2 className="text-2xl font-bold text-ink-black border-b pb-2">
            Brand
          </h2>

          <ApiEndpointBlock
            method="GET"
            path="/v1/brands"
            description="등록된 브랜드 목록을 조회합니다. 인증 없이 접근 가능합니다. search, page, per_page 쿼리 파라미터를 지원합니다."
            headers={{}}
            loading={brandListApi.loading}
            response={brandListApi.response}
            error={brandListApi.error}
            onExecute={(resolvedPath) =>
              brandListApi.execute("GET", resolvedPath, {}, "json")
            }
          >
            <JsonBody
              value={brandListApi.jsonBody}
              onChange={brandListApi.setJsonBody}
            />
          </ApiEndpointBlock>
        </div>
      </div>
    </div>
  );
}
