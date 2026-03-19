Feature: 관리자 사용자 관리
  관리자는 사용자 목록을 조회하고, 새 사용자를 생성하고, 사용자 정보를 수정할 수 있다.

  Background:
    Given 관리자 사용자가 존재한다

  Scenario: 사용자 목록 조회
    Given 일반 사용자 3명이 등록되어 있다
    When 관리자가 사용자 목록을 조회한다
    Then 사용자 목록이 반환되어야 한다
    And 페이지네이션 정보가 포함되어야 한다

  Scenario: 역할로 사용자 필터링
    Given vendor 역할의 사용자가 등록되어 있다
    When 관리자가 role=vendor로 필터링하여 조회한다
    Then vendor 역할의 사용자만 반환되어야 한다

  Scenario: 검색어로 사용자 필터링
    Given "테스트유저"라는 이름의 사용자가 등록되어 있다
    When 관리자가 search=테스트로 검색한다
    Then "테스트유저"가 포함된 결과가 반환되어야 한다

  Scenario: 관리자가 새 사용자를 생성
    When 관리자가 새 일반 사용자를 생성한다
    Then 201 상태코드와 생성된 사용자가 반환되어야 한다

  Scenario: vendor 역할 사용자 생성 시 brand_id 필수
    When 관리자가 brand_id 없이 vendor 역할 사용자를 생성한다
    Then 422 검증 에러가 반환되어야 한다

  Scenario: 사용자 정보 수정
    Given 일반 사용자가 존재한다
    When 관리자가 해당 사용자의 역할을 manager로 변경한다
    Then 200 상태코드와 수정된 사용자가 반환되어야 한다
    And 사용자 역할이 manager이어야 한다

  Scenario: 사용자 비활성화
    Given 일반 사용자가 존재한다
    When 관리자가 해당 사용자를 비활성화한다
    Then 사용자의 is_active가 false이어야 한다

  Scenario: 일반 사용자의 관리 API 접근 거부
    Given 인증된 일반 사용자가 존재한다
    When 일반 사용자가 사용자 목록을 조회한다
    Then 403 권한 에러가 반환되어야 한다

  Scenario: manager는 사용자 목록 조회 가능
    Given manager 역할의 사용자가 인증되어 있다
    When manager가 사용자 목록을 조회한다
    Then 사용자 목록이 반환되어야 한다

  Scenario: manager는 사용자 생성 불가
    Given manager 역할의 사용자가 인증되어 있다
    When manager가 새 사용자를 생성 시도한다
    Then 403 권한 에러가 반환되어야 한다
