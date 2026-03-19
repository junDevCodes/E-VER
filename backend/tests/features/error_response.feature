Feature: 공통 에러 응답 형식
  모든 API 에러 응답이 통일된 형식(detail, code, trace_id, fields)을 따라야 한다.

  Scenario: 존재하지 않는 리소스 요청 시 표준 에러 응답을 반환한다
    Given API 서버가 실행 중이다
    When 존재하지 않는 의류 ID로 상세 조회를 요청한다
    Then 응답 상태 코드는 404이다
    And 응답에 "detail" 필드가 존재한다
    And 응답에 "code" 필드가 "NOT_FOUND" 값으로 존재한다
    And 응답에 "trace_id" 필드가 존재한다

  Scenario: 인증 없이 보호된 엔드포인트 요청 시 표준 에러 응답을 반환한다
    Given API 서버가 실행 중이다
    When 인증 토큰 없이 의류 업로드를 요청한다
    Then 응답 상태 코드는 401이다
    And 응답에 "code" 필드가 "UNAUTHORIZED" 값으로 존재한다
    And 응답에 "trace_id" 필드가 존재한다

  Scenario: 검증 실패 시 표준 에러 응답과 fields를 반환한다
    Given API 서버가 실행 중이다
    When 잘못된 이메일 형식으로 회원가입을 요청한다
    Then 응답 상태 코드는 422이다
    And 응답에 "code" 필드가 "UNPROCESSABLE_ENTITY" 값으로 존재한다
    And 응답에 "trace_id" 필드가 존재한다
    And 응답에 "fields" 필드가 존재한다

  Scenario: 중복 리소스 생성 시 표준 에러 응답을 반환한다
    Given API 서버가 실행 중이다
    And 이메일 "dup-err@example.com"으로 회원가입이 완료된 상태이다
    When 동일 이메일 "dup-err@example.com"으로 회원가입을 요청한다
    Then 응답 상태 코드는 409이다
    And 응답에 "code" 필드가 "CONFLICT" 값으로 존재한다
    And 응답에 "trace_id" 필드가 존재한다

  Scenario: 권한 부족 시 표준 에러 응답을 반환한다
    Given API 서버가 실행 중이다
    And 일반 사용자로 로그인한 상태이다
    When 일반 사용자 토큰으로 의류 업로드를 요청한다
    Then 응답 상태 코드는 403이다
    And 응답에 "code" 필드가 "FORBIDDEN" 값으로 존재한다
    And 응답에 "trace_id" 필드가 존재한다

  Scenario: 모든 응답에 trace_id 헤더가 포함된다
    Given API 서버가 실행 중이다
    When 헬스 체크 엔드포인트를 요청한다
    Then 응답 상태 코드는 200이다
    And 응답 헤더에 "X-Trace-Id" 필드가 존재한다
