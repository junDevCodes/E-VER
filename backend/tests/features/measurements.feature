Feature: 신체 측정과 body profile
  신체 측정 데이터의 저장, 조회, 정확도 등급을 검증한다.

  Scenario: 유효한 측정 데이터를 저장한다
    Given 로그인된 사용자의 동의된 세션이 있다
    When 11개 치수가 포함된 측정 데이터를 저장한다
    Then 상태 코드 201을 반환해야 한다
    And 측정 ID가 반환되어야 한다

  Scenario: 측정 데이터에 accuracy_grade와 confidence_score가 포함된다
    Given 저장된 측정 데이터가 있다
    When 측정 데이터를 조회한다
    Then accuracy_grade 필드가 존재해야 한다
    And confidence_score가 0과 1 사이여야 한다

  Scenario: 세션별 측정 이력을 조회한다
    Given 세션에 측정 데이터가 3건 있다
    When 세션별 측정 이력 API를 호출한다
    Then 3건의 측정 결과가 반환되어야 한다

  Scenario: body preset 목록을 조회한다
    Given body preset 시드 데이터가 존재한다
    When /body-presets 목록 API를 조회한다
    Then S/M/L/XL 프리셋이 포함되어야 한다
