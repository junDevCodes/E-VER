Feature: 상품 이미지 관리
  상품에 다각도 이미지를 업로드, 조회, 수정, 삭제할 수 있다.
  vendor/manager/admin만 쓰기 작업이 가능하고,
  vendor는 자기 브랜드 상품만 관리할 수 있다.

  Background:
    Given 테스트 브랜드가 존재한다
    And 해당 브랜드에 의류가 존재한다

  # ── 업로드 ──────────────────────────────────────────────

  Scenario: vendor가 자기 브랜드 상품에 이미지를 업로드한다
    Given vendor 사용자가 로그인되어 있다
    When "front" 타입으로 이미지 1장을 업로드한다
    Then 응답 상태 코드는 201이다
    And 응답에 이미지 1건이 포함된다
    And 이미지의 image_type은 "front"이다

  Scenario: 다중 이미지를 한 번에 업로드한다
    Given admin 사용자가 로그인되어 있다
    When "detail" 타입으로 이미지 3장을 업로드한다
    Then 응답 상태 코드는 201이다
    And 응답에 이미지 3건이 포함된다

  Scenario: vendor가 다른 브랜드 상품에 업로드하면 거부된다
    Given vendor 사용자가 로그인되어 있다
    And 다른 브랜드의 의류가 존재한다
    When 다른 브랜드 의류에 이미지를 업로드한다
    Then 응답 상태 코드는 403이다

  Scenario: 지원하지 않는 파일 형식은 거부된다
    Given admin 사용자가 로그인되어 있다
    When "front" 타입으로 txt 파일을 업로드한다
    Then 응답 상태 코드는 415이다

  Scenario: 존재하지 않는 의류에 업로드하면 404를 반환한다
    Given admin 사용자가 로그인되어 있다
    When 존재하지 않는 의류에 이미지를 업로드한다
    Then 응답 상태 코드는 404이다

  Scenario: 일반 사용자는 이미지를 업로드할 수 없다
    Given 일반 사용자가 로그인되어 있다
    When "front" 타입으로 이미지 1장을 업로드한다
    Then 응답 상태 코드는 403이다

  # ── 업로드 검증 (T206) ────────────────────────────────

  Scenario: 파일 크기가 10MB를 초과하면 거부된다
    Given admin 사용자가 로그인되어 있다
    When "front" 타입으로 11MB 크기의 이미지를 업로드한다
    Then 응답 상태 코드는 413이다

  Scenario: 빈 파일은 거부된다
    Given admin 사용자가 로그인되어 있다
    When "front" 타입으로 0바이트 파일을 업로드한다
    Then 응답 상태 코드는 400이다

  Scenario: 요청당 최대 파일 수를 초과하면 거부된다
    Given admin 사용자가 로그인되어 있다
    When "front" 타입으로 이미지 11장을 업로드한다
    Then 응답 상태 코드는 400이다

  Scenario: 의류당 최대 이미지 수를 초과하면 거부된다
    Given admin 사용자가 로그인되어 있다
    And 해당 의류에 이미지 20장이 등록되어 있다
    When "front" 타입으로 이미지 1장을 업로드한다
    Then 응답 상태 코드는 400이다

  Scenario: 확장자는 이미지이지만 실제 내용이 이미지가 아니면 거부된다
    Given admin 사용자가 로그인되어 있다
    When "front" 타입으로 확장자만 png인 텍스트 파일을 업로드한다
    Then 응답 상태 코드는 415이다

  Scenario: 허용하지 않는 MIME 타입은 거부된다
    Given admin 사용자가 로그인되어 있다
    When "front" 타입으로 application/octet-stream MIME 타입의 파일을 업로드한다
    Then 응답 상태 코드는 415이다

  # ── 조회 ──────────────────────────────────────────────

  Scenario: 의류 이미지 목록을 조회한다
    Given admin 사용자가 로그인되어 있다
    And 해당 의류에 이미지 2장이 등록되어 있다
    When 의류 이미지 목록을 조회한다
    Then 응답 상태 코드는 200이다
    And 응답에 이미지 2건이 포함된다

  Scenario: 대표 이미지가 우선 정렬된다
    Given admin 사용자가 로그인되어 있다
    And 해당 의류에 일반 이미지와 대표 이미지가 등록되어 있다
    When 의류 이미지 목록을 조회한다
    Then 첫 번째 이미지의 is_primary가 true이다

  # ── 수정 ──────────────────────────────────────────────

  Scenario: 이미지 정렬 순서를 수정한다
    Given admin 사용자가 로그인되어 있다
    And 해당 의류에 이미지 1장이 등록되어 있다
    When 이미지의 sort_order를 5로 수정한다
    Then 응답 상태 코드는 200이다
    And 이미지의 sort_order가 5이다

  Scenario: 이미지를 대표 이미지로 설정한다
    Given admin 사용자가 로그인되어 있다
    And 해당 의류에 이미지 2장이 등록되어 있다
    When 두 번째 이미지를 대표 이미지로 설정한다
    Then 응답 상태 코드는 200이다
    And 해당 이미지의 is_primary가 true이다
    And 기존 대표 이미지의 is_primary가 false로 변경된다

  # ── 삭제 ──────────────────────────────────────────────

  Scenario: 이미지를 삭제한다
    Given admin 사용자가 로그인되어 있다
    And 해당 의류에 이미지 1장이 등록되어 있다
    When 해당 이미지를 삭제한다
    Then 응답 상태 코드는 204이다
    And 의류 이미지 목록이 비어있다

  Scenario: 존재하지 않는 이미지를 삭제하면 404를 반환한다
    Given admin 사용자가 로그인되어 있다
    When 존재하지 않는 이미지를 삭제한다
    Then 응답 상태 코드는 404이다
