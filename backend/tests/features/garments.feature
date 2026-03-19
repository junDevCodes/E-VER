Feature: 상품 카탈로그 관리
  상품 CRUD, 검색, 이미지, 변형(variant) 운영을 검증한다.

  Scenario: 카테고리로 상품 목록을 필터링한다
    Given 카테고리 "top"과 "bottom"에 각각 상품이 존재한다
    When 카테고리 "top"으로 필터링하여 목록을 조회한다
    Then "top" 카테고리 상품만 반환되어야 한다

  Scenario: 페이지네이션으로 상품 목록을 조회한다
    Given 상품이 15개 존재한다
    When page=2, size=10으로 목록을 조회한다
    Then 5개 상품이 반환되어야 한다
    And total 필드가 15여야 한다

  Scenario: 상품 상세에 brand, images, variants가 포함된다
    Given 이미지와 변형이 있는 상품이 존재한다
    When 상품 상세를 조회한다
    Then 응답에 brand 객체가 포함되어야 한다
    And brand에 id, name이 포함되어야 한다
    And 응답에 images 배열이 포함되어야 한다
    And 이미지에 image_url, image_type, sort_order가 포함되어야 한다
    And 응답에 variants 배열이 포함되어야 한다
    And 변형에 color, size, fit_type, 실측 치수가 포함되어야 한다

  Scenario: 이미지/변형 없는 상품 상세 조회
    Given 이미지와 변형이 없는 상품이 존재한다
    When 상품 상세를 조회한다
    Then images와 variants가 빈 배열로 반환되어야 한다

  Scenario: admin이 JSON으로 상품을 생성한다
    Given admin 역할의 사용자가 인증되어 있다
    And 브랜드가 존재한다
    When brand_id, name, category를 포함한 JSON으로 생성 API를 호출한다
    Then 상태 코드 201을 반환해야 한다
    And 전체 GarmentResponse가 반환되어야 한다
    And asset_status가 "uploaded"여야 한다

  Scenario: vendor가 자기 브랜드 상품을 생성한다
    Given vendor 역할의 사용자가 자기 브랜드와 함께 인증되어 있다
    When 상품 생성 API를 호출한다
    Then 상태 코드 201을 반환해야 한다
    And brand_id가 vendor의 브랜드 ID와 일치해야 한다

  Scenario: vendor가 다른 브랜드 상품을 생성하면 403을 반환한다
    Given vendor 역할의 사용자가 자기 브랜드와 함께 인증되어 있다
    When 다른 브랜드의 brand_id로 생성 API를 호출한다
    Then 상태 코드 403을 반환해야 한다

  Scenario: 일반 사용자가 상품을 생성하면 403을 반환한다
    Given user 역할의 사용자가 인증되어 있다
    When 상품 생성 API를 호출한다
    Then 상태 코드 403을 반환해야 한다

  Scenario: 인증 없이 상품을 생성하면 401을 반환한다
    Given 인증 토큰이 없다
    When 상품 생성 API를 호출한다
    Then 상태 코드 401을 반환해야 한다

  Scenario: 필수 필드 누락 시 422를 반환한다
    Given admin 역할의 사용자가 인증되어 있다
    When name 없이 생성 API를 호출한다
    Then 상태 코드 422를 반환해야 한다

  Scenario: 존재하지 않는 brand_id로 생성하면 404를 반환한다
    Given admin 역할의 사용자가 인증되어 있다
    When 존재하지 않는 brand_id로 생성 API를 호출한다
    Then 상태 코드 404를 반환해야 한다

  Scenario: variant 생성 시 garment_sizes가 자동 생성된다
    Given 상품이 존재한다
    When size "M"의 variant를 생성한다
    Then garment_sizes에 "M" 사이즈 레코드가 생성되어야 한다

  # ── 상품 수정 ────────────────────────────────────────────────────

  Scenario: admin이 상품 정보를 수정한다
    Given admin 역할의 사용자가 인증되어 있다
    And 브랜드에 속한 상품이 존재한다
    When 상품 이름과 설명을 변경하는 수정 API를 호출한다
    Then 상태 코드 200을 반환해야 한다
    And 변경된 이름과 설명이 응답에 포함되어야 한다

  Scenario: vendor가 자기 브랜드 상품을 수정한다
    Given vendor 역할의 사용자가 자기 브랜드와 함께 인증되어 있다
    And 자기 브랜드에 속한 상품이 존재한다
    When 상품 수정 API를 호출한다
    Then 상태 코드 200을 반환해야 한다

  Scenario: vendor가 다른 브랜드 상품을 수정하면 403을 반환한다
    Given vendor 역할의 사용자가 자기 브랜드와 함께 인증되어 있다
    And 다른 브랜드에 속한 상품이 존재한다
    When 다른 브랜드 상품의 수정 API를 호출한다
    Then 상태 코드 403을 반환해야 한다

  Scenario: 일반 사용자가 상품을 수정하면 403을 반환한다
    Given user 역할의 사용자가 인증되어 있다
    When 상품 수정 API를 호출한다
    Then 상태 코드 403을 반환해야 한다

  Scenario: 존재하지 않는 상품을 수정하면 404를 반환한다
    Given admin 역할의 사용자가 인증되어 있다
    When 존재하지 않는 garment_id로 수정 API를 호출한다
    Then 상태 코드 404를 반환해야 한다

  Scenario: 수정 시 잘못된 카테고리를 지정하면 422를 반환한다
    Given admin 역할의 사용자가 인증되어 있다
    And 브랜드에 속한 상품이 존재한다
    When 잘못된 카테고리로 수정 API를 호출한다
    Then 상태 코드 422를 반환해야 한다

  Scenario: 수정 시 전송하지 않은 필드는 기존 값을 유지한다
    Given admin 역할의 사용자가 인증되어 있다
    And 설명이 있는 상품이 존재한다
    When 이름만 변경하는 수정 API를 호출한다
    Then 기존 설명이 그대로 유지되어야 한다

  # ── 상품 삭제 ────────────────────────────────────────────────────

  Scenario: admin이 상품을 삭제한다
    Given admin 역할의 사용자가 인증되어 있다
    And 브랜드에 속한 상품이 존재한다
    When 상품 삭제 API를 호출한다
    Then 상태 코드 204를 반환해야 한다
    And 해당 상품이 DB에서 제거되어야 한다

  Scenario: vendor가 자기 브랜드 상품을 삭제한다
    Given vendor 역할의 사용자가 자기 브랜드와 함께 인증되어 있다
    And 자기 브랜드에 속한 상품이 존재한다
    When 상품 삭제 API를 호출한다
    Then 상태 코드 204를 반환해야 한다

  Scenario: vendor가 다른 브랜드 상품을 삭제하면 403을 반환한다
    Given vendor 역할의 사용자가 자기 브랜드와 함께 인증되어 있다
    And 다른 브랜드에 속한 상품이 존재한다
    When 다른 브랜드 상품의 삭제 API를 호출한다
    Then 상태 코드 403을 반환해야 한다

  Scenario: 일반 사용자가 상품을 삭제하면 403을 반환한다
    Given user 역할의 사용자가 인증되어 있다
    When 상품 삭제 API를 호출한다
    Then 상태 코드 403을 반환해야 한다

  Scenario: 존재하지 않는 상품을 삭제하면 404를 반환한다
    Given admin 역할의 사용자가 인증되어 있다
    When 존재하지 않는 garment_id로 삭제 API를 호출한다
    Then 상태 코드 404를 반환해야 한다

  # ── 변형(variant) 목록/생성 ──────────────────────────────────────

  Scenario: 상품의 변형 목록을 조회한다
    Given 변형이 있는 상품이 존재한다
    When 변형 목록 API를 조회한다
    Then 변형 목록이 반환되어야 한다
    And 각 변형에 color, size, fit_type이 포함되어야 한다

  Scenario: 변형이 없는 상품의 변형 목록을 조회한다
    Given 변형이 없는 상품이 존재한다
    When 변형 목록 API를 조회한다
    Then 빈 배열이 반환되어야 한다

  Scenario: 인증 없이 변형 목록을 조회할 수 있다
    Given 변형이 있는 상품이 존재한다
    When 인증 없이 변형 목록 API를 조회한다
    Then 변형 목록이 반환되어야 한다

  Scenario: admin이 변형을 생성한다
    Given admin 역할의 사용자가 인증되어 있다
    And 브랜드에 속한 상품이 존재한다
    When color "navy", size "M"으로 변형 생성 API를 호출한다
    Then 상태 코드 201을 반환해야 한다
    And 변형 응답에 color, size, fit_type이 포함되어야 한다

  Scenario: variant 생성 시 garment_sizes가 자동 upsert된다
    Given admin 역할의 사용자가 인증되어 있다
    And 브랜드에 속한 상품이 존재한다
    When size "L", fit_type "slim"으로 변형을 생성한다
    Then garment_sizes에 해당 사이즈 레코드가 존재해야 한다

  Scenario: 동일 사이즈로 다른 색상의 변형을 생성하면 기존 사이즈를 재사용한다
    Given admin 역할의 사용자가 인증되어 있다
    And 브랜드에 속한 상품이 존재한다
    And size "M"의 변형이 이미 존재한다
    When 같은 size "M"이지만 다른 color로 변형을 생성한다
    Then 새 변형이 기존 garment_size를 공유해야 한다

  Scenario: 중복 변형 생성 시 409를 반환한다
    Given admin 역할의 사용자가 인증되어 있다
    And 브랜드에 속한 상품이 존재한다
    And color "navy", size "M", pattern "solid"의 변형이 이미 존재한다
    When 동일한 color, size, pattern으로 변형을 생성한다
    Then 상태 코드 409를 반환해야 한다

  Scenario: vendor가 자기 브랜드 상품에 변형을 생성한다
    Given vendor 역할의 사용자가 자기 브랜드와 함께 인증되어 있다
    And 자기 브랜드에 속한 상품이 존재한다
    When 변형 생성 API를 호출한다
    Then 상태 코드 201을 반환해야 한다

  Scenario: vendor가 다른 브랜드 상품에 변형을 생성하면 403을 반환한다
    Given vendor 역할의 사용자가 자기 브랜드와 함께 인증되어 있다
    And 다른 브랜드에 속한 상품이 존재한다
    When 다른 브랜드 상품에 변형 생성 API를 호출한다
    Then 상태 코드 403을 반환해야 한다

  Scenario: 일반 사용자가 변형을 생성하면 403을 반환한다
    Given user 역할의 사용자가 인증되어 있다
    When 변형 생성 API를 호출한다
    Then 상태 코드 403을 반환해야 한다

  Scenario: 존재하지 않는 상품에 변형을 생성하면 404를 반환한다
    Given admin 역할의 사용자가 인증되어 있다
    When 존재하지 않는 garment_id로 변형 생성 API를 호출한다
    Then 상태 코드 404를 반환해야 한다

  Scenario: 변형 생성 시 실측 치수를 함께 전달한다
    Given admin 역할의 사용자가 인증되어 있다
    And 브랜드에 속한 상품이 존재한다
    When 실측 치수를 포함하여 변형 생성 API를 호출한다
    Then 응답에 실측 치수가 포함되어야 한다

  # ── 변형(variant) 수정 ──────────────────────────────────────────

  Scenario: admin이 변형의 색상을 수정한다
    Given admin 역할의 사용자가 인증되어 있다
    And 브랜드에 속한 상품에 변형이 존재한다
    When 변형의 color를 "red"로 수정 API를 호출한다
    Then 상태 코드 200을 반환해야 한다
    And 응답의 color가 "red"여야 한다

  Scenario: 변형 수정 시 전송하지 않은 필드는 기존 값을 유지한다
    Given admin 역할의 사용자가 인증되어 있다
    And 브랜드에 속한 상품에 color "navy", pattern "stripe" 변형이 존재한다
    When 변형의 color만 "black"으로 수정한다
    Then pattern은 "stripe"가 유지되어야 한다

  Scenario: 변형 수정 시 사이즈를 변경하면 garment_size가 upsert된다
    Given admin 역할의 사용자가 인증되어 있다
    And 브랜드에 속한 상품에 size "M" 변형이 존재한다
    When 변형의 size를 "L"로 변경한다
    Then garment_sizes에 "L" 사이즈 레코드가 존재해야 한다
    And 응답의 size가 "L"이어야 한다

  Scenario: 변형 수정 시 실측 치수를 갱신한다
    Given admin 역할의 사용자가 인증되어 있다
    And 브랜드에 속한 상품에 변형이 존재한다
    When 변형의 shoulder_width_cm을 50.0으로 수정한다
    Then 응답의 shoulder_width_cm이 50.0이어야 한다

  Scenario: 변형 수정으로 중복 조합이 되면 409를 반환한다
    Given admin 역할의 사용자가 인증되어 있다
    And 브랜드에 속한 상품에 (navy, M, solid)와 (black, M, solid) 변형이 존재한다
    When (black, M, solid) 변형의 color를 "navy"로 수정한다
    Then 상태 코드 409를 반환해야 한다

  Scenario: vendor가 자기 브랜드 상품의 변형을 수정한다
    Given vendor 역할의 사용자가 자기 브랜드와 함께 인증되어 있다
    And 자기 브랜드에 속한 상품에 변형이 존재한다
    When 변형 수정 API를 호출한다
    Then 상태 코드 200을 반환해야 한다

  Scenario: vendor가 다른 브랜드 상품의 변형을 수정하면 403을 반환한다
    Given vendor 역할의 사용자가 자기 브랜드와 함께 인증되어 있다
    And 다른 브랜드에 속한 상품에 변형이 존재한다
    When 다른 브랜드 상품의 변형 수정 API를 호출한다
    Then 상태 코드 403을 반환해야 한다

  Scenario: 일반 사용자가 변형을 수정하면 403을 반환한다
    Given user 역할의 사용자가 인증되어 있다
    When 변형 수정 API를 호출한다
    Then 상태 코드 403을 반환해야 한다

  Scenario: 존재하지 않는 변형을 수정하면 404를 반환한다
    Given admin 역할의 사용자가 인증되어 있다
    And 브랜드에 속한 상품이 존재한다
    When 존재하지 않는 variant_id로 수정 API를 호출한다
    Then 상태 코드 404를 반환해야 한다

  Scenario: 존재하지 않는 상품의 변형을 수정하면 404를 반환한다
    Given admin 역할의 사용자가 인증되어 있다
    When 존재하지 않는 garment_id로 변형 수정 API를 호출한다
    Then 상태 코드 404를 반환해야 한다

  # ── 변형(variant) 삭제 ──────────────────────────────────────────

  Scenario: admin이 변형을 삭제한다
    Given admin 역할의 사용자가 인증되어 있다
    And 브랜드에 속한 상품에 변형이 존재한다
    When 변형 삭제 API를 호출한다
    Then 상태 코드 204를 반환해야 한다
    And 해당 변형이 DB에서 제거되어야 한다

  Scenario: vendor가 자기 브랜드 상품의 변형을 삭제한다
    Given vendor 역할의 사용자가 자기 브랜드와 함께 인증되어 있다
    And 자기 브랜드에 속한 상품에 변형이 존재한다
    When 변형 삭제 API를 호출한다
    Then 상태 코드 204를 반환해야 한다

  Scenario: vendor가 다른 브랜드 상품의 변형을 삭제하면 403을 반환한다
    Given vendor 역할의 사용자가 자기 브랜드와 함께 인증되어 있다
    And 다른 브랜드에 속한 상품에 변형이 존재한다
    When 다른 브랜드 상품의 변형 삭제 API를 호출한다
    Then 상태 코드 403을 반환해야 한다

  Scenario: 일반 사용자가 변형을 삭제하면 403을 반환한다
    Given user 역할의 사용자가 인증되어 있다
    When 변형 삭제 API를 호출한다
    Then 상태 코드 403을 반환해야 한다

  Scenario: 존재하지 않는 변형을 삭제하면 404를 반환한다
    Given admin 역할의 사용자가 인증되어 있다
    And 브랜드에 속한 상품이 존재한다
    When 존재하지 않는 variant_id로 삭제 API를 호출한다
    Then 상태 코드 404를 반환해야 한다

  Scenario: 존재하지 않는 상품의 변형을 삭제하면 404를 반환한다
    Given admin 역할의 사용자가 인증되어 있다
    When 존재하지 않는 garment_id로 변형 삭제 API를 호출한다
    Then 상태 코드 404를 반환해야 한다
