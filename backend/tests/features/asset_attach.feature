Feature: 의류 에셋 연결
  의류(garment)와 변형(variant) 리소스에 GLB 에셋을 연결/교체/해제한다.
  T211: garment와 variant에 asset attach/update 로직을 연결한다.

  Background:
    Given 브랜드와 의류가 생성된 상태

  # ── garment 에셋 연결 ──

  Scenario: 의류 리소스에 GLB 에셋을 연결한다
    When 의류 리소스에 GLB 파일을 업로드한다
    Then 의류의 model_url이 업로드된 에셋 URL로 갱신된다
    And 의류의 asset_status가 rigging_pending으로 전환된다

  Scenario: 의류 에셋을 교체하면 이전 파일이 정리된다
    Given 의류에 에셋이 이미 연결된 상태
    When 의류 리소스에 새 GLB 파일을 업로드한다
    Then 의류의 model_url이 새 에셋 URL로 갱신된다
    And 이전 에셋 파일이 디스크에서 삭제된다

  Scenario: 의류 에셋을 해제한다
    Given 의류에 에셋이 이미 연결된 상태
    When 의류 에셋 해제를 요청한다
    Then 의류의 model_url이 null이 된다
    And 의류의 asset_status가 uploaded로 변경된다

  # ── variant 에셋 연결 ──

  Scenario: 변형 리소스에 GLB 에셋을 연결한다
    Given 의류에 변형이 존재하는 상태
    When 변형 리소스에 GLB 파일을 업로드한다
    Then 변형의 model_url이 업로드된 에셋 URL로 갱신된다

  Scenario: 변형 에셋을 교체하면 이전 파일이 정리된다
    Given 의류에 변형이 존재하는 상태
    And 변형에 에셋이 이미 연결된 상태
    When 변형 리소스에 새 GLB 파일을 업로드한다
    Then 변형의 model_url이 새 에셋 URL로 갱신된다
    And 이전 변형 에셋 파일이 디스크에서 삭제된다

  Scenario: 변형 에셋을 해제한다
    Given 의류에 변형이 존재하는 상태
    And 변형에 에셋이 이미 연결된 상태
    When 변형 에셋 해제를 요청한다
    Then 변형의 model_url이 null이 된다

  # ── 권한 검증 ──

  Scenario: vendor는 자기 브랜드 의류에만 에셋을 연결할 수 있다
    When vendor가 다른 브랜드 의류에 에셋 연결을 시도한다
    Then 403 Forbidden이 반환된다

  Scenario: 일반 사용자는 에셋을 연결할 수 없다
    When 일반 사용자가 의류 에셋 연결을 시도한다
    Then 403 Forbidden이 반환된다
