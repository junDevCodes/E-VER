Feature: 인증과 RBAC
  사용자 인증, 토큰 관리, 역할 기반 접근 제어를 검증한다.

  Scenario: 유효한 자격 증명으로 로그인하면 access token을 발급한다
    Given 등록된 사용자가 존재한다
    When 올바른 이메일과 비밀번호로 로그인한다
    Then 응답에 access_token이 포함되어야 한다
    And 응답에 refresh_token이 포함되어야 한다

  Scenario: 잘못된 비밀번호로 로그인하면 401을 반환한다
    Given 등록된 사용자가 존재한다
    When 잘못된 비밀번호로 로그인한다
    Then 상태 코드 401을 반환해야 한다
    And 에러 응답에 trace_id가 포함되어야 한다

  Scenario: refresh token으로 새 access token을 발급받는다
    Given 유효한 refresh token이 있다
    When /auth/refresh 엔드포인트를 호출한다
    Then 새로운 access_token을 반환해야 한다

  Scenario: 로그아웃하면 refresh token이 무효화된다
    Given 로그인된 사용자가 있다
    When /auth/logout 엔드포인트를 호출한다
    Then 기존 refresh token은 더 이상 사용할 수 없어야 한다

  Scenario: vendor는 자기 브랜드 범위만 접근할 수 있다
    Given vendor 역할의 사용자가 브랜드 A에 소속되어 있다
    When 브랜드 B의 상품을 수정하려 한다
    Then 상태 코드 403을 반환해야 한다

  Scenario: admin은 모든 리소스에 접근할 수 있다
    Given admin 역할의 사용자가 있다
    When 임의 브랜드의 상품 목록을 조회한다
    Then 상태 코드 200을 반환해야 한다
