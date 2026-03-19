/**
 * 관리자 대시보드 통합 테스트 뼈대.
 * 각 M 마일스톤 구현이 완료되면 해당 describe 블록을 활성화한다.
 */
import { describe, expect, it } from 'vitest'

// === M1: 인증/RBAC (T109) ===

describe('인증 흐름', () => {
  it('로그인 성공 시 대시보드로 이동해야 한다', () => {
    // TODO: T109 구현 후 활성화
    expect(true).toBe(true)
  })

  it.todo('refresh token 만료 시 로그인 페이지로 리다이렉트해야 한다')
  it.todo('로그아웃 시 인증 상태를 초기화해야 한다')
})

// === M1: 사용자/브랜드 관리 (T110) ===

describe('사용자 관리 페이지', () => {
  it('사용자 목록을 API에서 조회하여 테이블에 표시해야 한다', () => {
    // 별도 테스트 파일: tests/userManagement.test.ts
    expect(true).toBe(true)
  })

  it.todo('사용자 생성 모달에서 역할별 필수 필드를 검증해야 한다')
  it.todo('vendor 역할 선택 시 브랜드 선택 필드가 나타나야 한다')
  it.todo('사용자 수정 후 목록이 자동 갱신되어야 한다')
})

describe('브랜드 관리 페이지', () => {
  it('브랜드 목록을 API에서 조회하여 테이블에 표시해야 한다', () => {
    // 별도 테스트 파일: tests/brandManagement.test.ts
    expect(true).toBe(true)
  })

  it.todo('브랜드 생성 모달에서 브랜드명 필수 검증을 수행해야 한다')
  it.todo('브랜드 비활성화 시 확인 대화 상자를 표시해야 한다')
  it.todo('브랜드 수정 후 목록이 자동 갱신되어야 한다')
})

// === M2: 상품 카탈로그 (T213, T214) ===

describe.skip('상품 관리', () => {
  it.todo('상품 목록을 API에서 조회해야 한다')
  it.todo('상품 생성 시 필수 필드 검증을 수행해야 한다')
  it.todo('상품 상세에서 variant 목록을 API에서 조회해야 한다')
  it.todo('이미지 업로드 후 대표 이미지를 지정할 수 있어야 한다')
})

// === M3: 세션 (T311) ===

describe.skip('세션 관리', () => {
  it.todo('세션 목록을 실제 API에서 조회해야 한다')
  it.todo('fallback 데이터가 아닌 실제 데이터를 표시해야 한다')
  it.todo('세션 상세에서 측정/평가 정보를 표시해야 한다')
})

// === M8: 대시보드/통계 (T801-T810) ===

describe.skip('대시보드 통계', () => {
  it.todo('대시보드 수치가 실제 stats API와 연결되어야 한다')
  it.todo('기간별 세션 수 추세 차트를 표시해야 한다')
  it.todo('vendor 사용자는 자기 브랜드 데이터만 보여야 한다')
})
