Feature: 피팅 세션과 동의 관리
  시착 세션 생성, 업데이트, 동의 정책, 즐겨찾기를 검증한다.

  # ── 세션 생성 (T302) ──────────────────────────────────────

  Scenario: 로그인 사용자가 시착 세션을 생성한다
    Given 로그인된 사용자가 있다
    And 유효한 상품이 존재한다
    When garment_id를 포함하여 시착 세션 생성 API를 호출한다
    Then 상태 코드 201을 반환해야 한다
    And 세션 ID가 반환되어야 한다
    And user_id가 현재 사용자와 일치해야 한다

  Scenario: 게스트 사용자가 시착 세션을 생성한다
    Given 유효한 상품이 존재한다
    When 인증 없이 시착 세션 생성 API를 호출한다
    Then 상태 코드 201을 반환해야 한다
    And user_id가 null이어야 한다
    And body_data_consent가 false여야 한다

  Scenario: 로그인 사용자가 variant와 body_preset을 포함하여 세션을 생성한다
    Given 로그인된 사용자가 있다
    And 유효한 상품과 variant가 존재한다
    And 유효한 바디 프리셋이 존재한다
    When variant_id와 body_preset_id를 포함하여 시착 세션 생성 API를 호출한다
    Then 상태 코드 201을 반환해야 한다
    And variant_id가 요청값과 일치해야 한다
    And body_preset_id가 요청값과 일치해야 한다

  Scenario: 로그인 사용자가 body_data_consent를 true로 세션을 생성한다
    Given 로그인된 사용자가 있다
    And 유효한 상품이 존재한다
    When body_data_consent를 true로 시착 세션 생성 API를 호출한다
    Then 상태 코드 201을 반환해야 한다
    And body_data_consent가 true여야 한다
    And body_data_consented_at이 설정되어야 한다

  Scenario: 게스트 사용자가 body_data_consent를 true로 시도하면 거부된다
    Given 유효한 상품이 존재한다
    When 인증 없이 body_data_consent를 true로 시착 세션 생성 API를 호출한다
    Then 상태 코드 403을 반환해야 한다

  Scenario: 존재하지 않는 garment_id로 세션 생성 시 404를 반환한다
    Given 로그인된 사용자가 있다
    When 존재하지 않는 garment_id로 시착 세션 생성 API를 호출한다
    Then 상태 코드 404를 반환해야 한다

  Scenario: 게스트 사용자가 body_profile_id를 사용하면 거부된다
    Given 유효한 상품이 존재한다
    When 인증 없이 body_profile_id를 포함하여 시착 세션 생성 API를 호출한다
    Then 상태 코드 403을 반환해야 한다

  Scenario: 다른 사용자의 body_profile_id를 사용하면 404를 반환한다
    Given 로그인된 사용자가 있다
    And 유효한 상품이 존재한다
    And 다른 사용자의 바디 프로필이 존재한다
    When 다른 사용자의 body_profile_id로 시착 세션 생성 API를 호출한다
    Then 상태 코드 404를 반환해야 한다

  # ── 세션 업데이트 (T303) ──────────────────────────────────

  Scenario: 로그인 사용자가 자신의 세션을 업데이트한다
    Given 로그인된 사용자가 있다
    And 해당 사용자의 진행 중인 시착 세션이 있다
    When duration_seconds를 포함하여 세션 업데이트 API를 호출한다
    Then 상태 코드 200을 반환해야 한다
    And duration_seconds가 요청값과 일치해야 한다

  Scenario: 세션 업데이트 시 consent를 true로 변경하면 consented_at이 기록된다
    Given 로그인된 사용자가 있다
    And body_data_consent가 false인 세션이 있다
    When body_data_consent를 true로 세션 업데이트 API를 호출한다
    Then body_data_consent가 true여야 한다
    And body_data_consented_at이 설정되어야 한다

  Scenario: 다른 사용자의 세션은 업데이트할 수 없다
    Given 로그인된 사용자가 있다
    And 다른 사용자의 시착 세션이 있다
    When 해당 세션을 업데이트하려 한다
    Then 상태 코드 404를 반환해야 한다

  Scenario: 게스트 세션은 업데이트할 수 없다
    Given 게스트 사용자의 시착 세션이 있다
    When 인증 없이 해당 세션을 업데이트하려 한다
    Then 상태 코드 401을 반환해야 한다

  Scenario: 존재하지 않는 세션 업데이트 시 404를 반환한다
    Given 로그인된 사용자가 있다
    When 존재하지 않는 세션 ID로 업데이트 API를 호출한다
    Then 상태 코드 404를 반환해야 한다

  Scenario: 여러 필드를 동시에 업데이트한다
    Given 로그인된 사용자가 있다
    And 해당 사용자의 진행 중인 시착 세션이 있다
    And 유효한 variant가 존재한다
    When duration_seconds, depth_distance_m, variant_id를 동시에 업데이트한다
    Then 상태 코드 200을 반환해야 한다
    And 모든 변경 필드가 요청값과 일치해야 한다

  Scenario: screenshot_url을 업데이트한다
    Given 로그인된 사용자가 있다
    And 해당 사용자의 진행 중인 시착 세션이 있다
    When screenshot_url을 포함하여 세션 업데이트 API를 호출한다
    Then 상태 코드 200을 반환해야 한다
    And DB에 screenshot_url이 저장되어야 한다

  # ── 세션 이력 조회 (T304) ──────────────────────────────────

  Scenario: 로그인 사용자가 자신의 세션 이력을 조회한다
    Given 로그인된 사용자가 있다
    And 해당 사용자의 시착 세션이 여러 개 있다
    When 세션 이력 조회 API를 호출한다
    Then 상태 코드 200을 반환해야 한다
    And 본인의 세션만 포함되어야 한다

  Scenario: 인증 없이 세션 이력 조회 시 401을 반환한다
    When 인증 없이 세션 이력 조회 API를 호출한다
    Then 상태 코드 401을 반환해야 한다

  # ── 관리자 세션 조회 (T311) ──────────────────────────────────

  Scenario: 관리자가 세션 페이지네이션을 사용한다
    Given 관리자 계정이 있다
    And 피팅 세션이 3개 이상 존재한다
    When per_page=2로 관리자 세션 조회 API를 호출한다
    Then 상태 코드 200을 반환해야 한다
    And items 개수가 2개여야 한다
    And total이 3 이상이어야 한다

  # ── 복합 생성 시나리오 ──────────────────────────────────────

  Scenario: body_profile_id와 consent를 동시에 설정하여 세션을 생성한다
    Given 로그인된 사용자가 있다
    And 유효한 상품이 존재한다
    And 해당 사용자의 바디 프로필이 존재한다
    When body_profile_id와 body_data_consent=true를 포함하여 시착 세션 생성 API를 호출한다
    Then 상태 코드 201을 반환해야 한다
    And body_profile_id가 요청값과 일치해야 한다
    And body_data_consent가 true여야 한다
    And body_data_consented_at이 설정되어야 한다

  # ── 저장 정책 (T305/T306) ──────────────────────────────────

  Scenario: 게스트 세션에는 신체 데이터를 저장할 수 없다
    Given 게스트 사용자의 시착 세션이 있다
    When 해당 세션에 신체 측정 데이터 저장을 시도한다
    Then 저장이 거부되어야 한다
    And 사유는 "게스트 세션" 때문이어야 한다

  Scenario: 동의하지 않은 세션에는 신체 데이터를 저장할 수 없다
    Given 로그인 사용자의 세션이 있다
    And body_data_consent가 false이다
    When 해당 세션에 신체 측정 데이터 저장을 시도한다
    Then 저장이 거부되어야 한다
    And 사유는 "미동의" 때문이어야 한다

  Scenario: 동의한 로그인 사용자의 세션에는 신체 데이터를 저장할 수 있다
    Given 로그인 사용자의 세션이 있다
    And body_data_consent가 true이다
    When 해당 세션에 신체 측정 데이터 저장을 시도한다
    Then 저장이 허용되어야 한다

  Scenario: 다른 사용자의 세션에는 신체 데이터를 저장할 수 없다
    Given 다른 사용자의 시착 세션이 있다
    When 해당 세션에 신체 측정 데이터 저장을 시도한다
    Then 세션을 찾을 수 없다는 응답이어야 한다

  # ── 즐겨찾기 (T307) ────────────────────────────────────────

  Scenario: 로그인 사용자가 즐겨찾기를 추가한다
    Given 로그인된 사용자가 있다
    And 상품이 존재한다
    When 즐겨찾기 추가 API를 호출한다
    Then 상태 코드 201을 반환해야 한다
    And garment_id가 요청값과 일치해야 한다

  Scenario: 이미 즐겨찾기된 상품을 다시 추가하면 409를 반환한다
    Given 로그인된 사용자가 있다
    And 이미 즐겨찾기한 상품이 있다
    When 같은 상품을 즐겨찾기 추가한다
    Then 상태 코드 409를 반환해야 한다

  Scenario: 즐겨찾기 목록에서 본인의 즐겨찾기만 조회된다
    Given 로그인된 사용자가 있다
    And 즐겨찾기한 상품이 있다
    When 즐겨찾기 목록 API를 호출한다
    Then 본인의 즐겨찾기만 포함되어야 한다

  Scenario: 즐겨찾기를 삭제한다
    Given 로그인된 사용자가 있다
    And 즐겨찾기한 상품이 있다
    When 즐겨찾기 삭제 API를 호출한다
    Then 상태 코드 204를 반환해야 한다

  Scenario: 인증 없이 즐겨찾기 API 호출 시 401을 반환한다
    When 인증 없이 즐겨찾기 API를 호출한다
    Then 상태 코드 401을 반환해야 한다
