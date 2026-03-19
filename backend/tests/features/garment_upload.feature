Feature: 의류 업로드 및 파이프라인
  Scenario: 관리자가 의류를 업로드하면 리깅 파이프라인이 시작된다
    Given 관리자 계정으로 로그인한 상태
    And 업로드 대상 브랜드가 준비되어 있다
    When 의류 이미지를 업로드한다
    Then 업로드된 의류의 파이프라인 상태가 "RIGGING_PENDING"이다
    And 일정 시간 후 상태가 "READY"로 변경된다

  Scenario: 인증 없이 의류를 업로드하면 거부된다
    Given 인증 정보가 없는 상태
    When 인증 없이 의류 이미지를 업로드한다
    Then 업로드 요청은 401이어야 한다

  Scenario: 관리자가 brand_id 없이 의류를 업로드하면 거부된다
    Given 관리자 계정으로 로그인한 상태
    When brand_id 없이 의류 이미지를 업로드한다
    Then 업로드 요청은 400이어야 한다
