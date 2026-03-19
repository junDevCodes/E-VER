Feature: 핏 평가와 사이즈 추천
  garment_sizes와 body_measurements 비교, 적합도 산출, 추천을 검증한다.

  Scenario: 측정 데이터와 garment_sizes를 비교하여 fit 평가를 생성한다
    Given 신체 측정 데이터가 있다
    And 상품의 실측 사이즈 데이터가 있다
    When fit 평가 API를 호출한다
    Then suitability_pct가 0~100 범위여야 한다
    And shoulder_diff, chest_diff, waist_diff, hip_diff가 포함되어야 한다

  Scenario: fit_type별 허용 여유량이 다르게 적용된다
    Given 동일한 신체 측정 데이터가 있다
    When slim fit으로 평가한다
    And regular fit으로 평가한다
    Then slim fit의 suitability_pct가 regular fit과 달라야 한다

  Scenario: 가장 적합한 사이즈를 추천한다
    Given 신체 측정 데이터가 있다
    And S/M/L/XL 사이즈별 실측 데이터가 있다
    When 사이즈 추천 API를 호출한다
    Then recommended_size 필드가 반환되어야 한다
    And confidence가 0과 1 사이여야 한다

  Scenario: fit 평가 결과를 세션에 연결하여 저장한다
    Given 진행 중인 세션과 측정 데이터가 있다
    When fit 평가를 저장한다
    Then 세션 상세에서 fit 평가를 조회할 수 있어야 한다
