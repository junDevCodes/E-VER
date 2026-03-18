import ApiEndpointBlock from "@/components/docs/rest/ApiEndpointBlock";
import BodyTable from "@/components/docs/rest/BodyTable";
import JsonBody from "@/components/docs/rest/JsonBody";
import "../sdk/scrollbar.css";

export default function RestDocsPage() {
  return (
    <div className="flex w-full h-full overflow-hidden">
      <div
        id="docs-scroll-container"
        className="flex-1 w-full px-10 py-[40px] overflow-y-auto flex flex-col items-center gap-12 relative z-10 h-full scrollbar-docs"
      >
        <div className="flex flex-col gap-20 w-full max-w-[1400px]">

          {/* POST /everfit/fittings */}
          <ApiEndpointBlock
            method="POST"
            path="/everfit/fittings"
            description={
              <>
                가상 피팅(VTON)을 요청하는 API입니다.<br />
                옷(clothe) 이미지와 사용자 체형(body_shape) 이미지를 전송하여<br />
                합성된 피팅 결과를 생성합니다.
              </>
            }
            headers={[
              "Access-Control-Origin-Allow: true",
              "Content-Type: multipart/form-data",
            ]}
          >
            <BodyTable
              rows={[
                { key: "clothe", description: "(옷 사진)", valueLabel: "클릭하여 옷 이미지 삽입" },
                { key: "body_shape", description: "(몸 사진)", valueLabel: "클릭하여 옷 이미지 삽입" },
              ]}
            />
          </ApiEndpointBlock>

          {/* DELETE /everfit/clothes */}
          <ApiEndpointBlock
            method="DELETE"
            path="/everfit/clothes"
            description={
              <>
                등록된 의류 리소스를 일괄 삭제하는 API입니다.<br />
                삭제하려는 의류의 ID 정보 목록을 JSON 형태로<br />
                요청 본문에 포함하여 호출합니다.
              </>
            }
            headers={[
              "Access-Control-Origin-Allow: true",
              "Content-Type: application/json",
            ]}
          >
            <JsonBody
              fields={[
                { key: "id", value: "23" },
                { key: "name", value: "abc" },
              ]}
            />
          </ApiEndpointBlock>

        </div>
      </div>
    </div>
  );
}
