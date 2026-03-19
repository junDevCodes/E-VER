Feature: 상품 업로드 전체 흐름
  관리자가 상품을 업로드하고, 이미지를 추가하고, 변형을 등록하고,
  에셋을 연결하는 전체 흐름을 검증한다.

  Scenario: 업로드 엔드포인트에서 material, price, external_url을 받는다
    Given admin 계정으로 인증된 상태
    When material="면 100%", price="59000", external_url="https://shop.example.com"으로 상품을 업로드한다
    Then 상품이 생성되어야 한다
    And 상세 조회 시 material이 "면 100%"이어야 한다
    And price가 "59000"이어야 한다
    And external_url이 "https://shop.example.com"이어야 한다

  Scenario: 업로드 시 material, price, external_url은 선택 필드다
    Given admin 계정으로 인증된 상태
    When material, price, external_url 없이 상품을 업로드한다
    Then 상품이 생성되어야 한다
    And 상세 조회 시 material이 null이어야 한다

  Scenario: 업로드 시 유효하지 않은 가격이면 400을 반환한다
    Given admin 계정으로 인증된 상태
    When price="abc"로 상품을 업로드한다
    Then 400 에러가 반환되어야 한다

  Scenario: 상품 생성 → 이미지 업로드 → 변형 등록 전체 흐름
    Given admin 계정으로 인증된 상태
    When 기본 정보로 상품을 생성한다
    And 정면 이미지 2장을 업로드한다
    And "M" 사이즈 "화이트" 변형을 등록한다
    And "L" 사이즈 "화이트" 변형을 등록한다
    Then 상품 상세에 이미지 2장이 포함되어야 한다
    And 변형 2개가 포함되어야 한다
    And 첫 번째 이미지가 대표 이미지여야 한다
