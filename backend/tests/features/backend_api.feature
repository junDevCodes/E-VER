Feature: 백엔드 API 기본 동작
  Scenario: 헬스 체크가 상태 정보를 반환한다
    Given API 애플리케이션이 준비된 상태
    When 클라이언트가 "/health" 엔드포인트를 호출하면
    Then 응답 상태는 200이어야 한다
    And 응답 본문은 status, version, timestamp 필드를 포함해야 한다

  Scenario: 샘플 의류 목록을 조회한다
    Given 샘플 GLB 파일이 준비된 상태
    When 클라이언트가 "/api/v1/garment/" 엔드포인트를 호출하면
    Then 응답 목록에는 "sample-001" 의류가 포함되어야 한다

  Scenario: 신체 측정 결과를 계산한다
    Given 사용자가 키와 몸무게를 입력한 상태
    When 클라이언트가 "/api/v1/measurement/process" 엔드포인트를 호출하면
    Then 어깨 너비와 추천 사이즈를 포함한 측정 결과를 반환해야 한다

  Scenario: 의류를 업로드하고 리깅 상태를 조회한다
    Given 사용자가 새 의류 정보를 업로드한 상태
    When 클라이언트가 업로드된 의류의 리깅을 요청하면
    Then 리깅 결과 URL 또는 오류 상태를 반환해야 한다
