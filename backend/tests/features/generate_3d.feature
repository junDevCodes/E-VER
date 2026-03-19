Feature: 내부 generate-3d 요청 흐름
  Post-Launch/internal generate-3d 요청은 feature flag로 제어되고,
  상태는 기존 pipeline 조회 API로 추적한다.

  Scenario: feature flag가 비활성화되면 generate-3d 요청이 차단된다
    Given 정면/후면 이미지가 모두 준비된 의류가 있다
    And generate-3d feature flag가 비활성화되어 있다
    When generate-3d API를 호출한다
    Then 상태 코드는 404여야 한다

  Scenario: 정면/후면 이미지가 모두 있으면 generate-3d 요청이 시작된다
    Given 정면/후면 이미지가 모두 준비된 의류가 있다
    And generate-3d feature flag가 활성화되어 있다
    When generate-3d API를 호출한다
    Then 상태 코드는 202여야 한다
    And asset_status는 "trellis_pending"이어야 한다
    And pipeline 상태 조회 시 "trellis_pending"이어야 한다

  Scenario: 후면 이미지가 없으면 generate-3d 요청이 거부된다
    Given 정면 이미지만 준비된 의류가 있다
    And generate-3d feature flag가 활성화되어 있다
    When generate-3d API를 호출한다
    Then 상태 코드는 400여야 한다

  Scenario: 처리 중인 의류에 다시 generate-3d를 요청하면 409를 반환한다
    Given 처리 중인 generate-3d 의류가 있다
    And generate-3d feature flag가 활성화되어 있다
    When generate-3d API를 호출한다
    Then 상태 코드는 409여야 한다
