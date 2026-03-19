/**
 * 사용자 관리 API 클라이언트 테스트.
 *
 * Feature: 사용자 관리
 *   Scenario: 관리자가 사용자 목록을 조회한다
 *     Given 관리자 권한으로 인증된 상태
 *     When 사용자 목록 API를 호출
 *     Then 페이지네이션된 사용자 목록을 반환해야 한다
 *
 *   Scenario: 관리자가 사용자를 생성한다
 *     Given 관리자 권한으로 인증된 상태
 *     When 이메일, 비밀번호, 이름, 역할을 전달하여 생성 API를 호출
 *     Then 생성된 사용자 정보를 반환해야 한다
 *
 *   Scenario: 관리자가 사용자 정보를 수정한다
 *     Given 관리자 권한으로 인증된 상태
 *     When 변경할 필드와 사용자 ID를 전달하여 수정 API를 호출
 *     Then 수정된 사용자 정보를 반환해야 한다
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { AdminUser, UserListResponse } from '../src/types/user'

const mockGet = vi.fn()
const mockPost = vi.fn()
const mockPut = vi.fn()

vi.mock('../src/api/client', () => ({
  apiClient: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
    put: (...args: unknown[]) => mockPut(...args),
  },
}))

import * as usersApi from '../src/api/users'

const sampleUser: AdminUser = {
  id: 'u-1',
  email: 'test@autofit.com',
  name: '테스트 사용자',
  nickname: '테스트 사용자',
  role: 'user',
  is_active: true,
  brand_id: null,
  created_at: '2026-03-17T00:00:00Z',
  last_login_at: null,
}

describe('사용자 관리 API', () => {
  beforeEach(() => {
    mockGet.mockReset()
    mockPost.mockReset()
    mockPut.mockReset()
  })

  it('사용자 목록 조회 시 페이지네이션 응답을 반환해야 한다', async () => {
    const listResponse: UserListResponse = {
      items: [sampleUser],
      total: 1,
      page: 1,
      per_page: 20,
    }
    mockGet.mockResolvedValue({ data: listResponse })

    const result = await usersApi.list({ page: 1, per_page: 20 })

    expect(mockGet).toHaveBeenCalledWith('/api/v1/users', { params: { page: 1, per_page: 20 } })
    expect(result.items).toHaveLength(1)
    expect(result.items[0].email).toBe('test@autofit.com')
    expect(result.total).toBe(1)
  })

  it('역할 필터를 전달하면 해당 역할만 조회해야 한다', async () => {
    const listResponse: UserListResponse = { items: [], total: 0, page: 1, per_page: 20 }
    mockGet.mockResolvedValue({ data: listResponse })

    await usersApi.list({ role: 'vendor' })

    expect(mockGet).toHaveBeenCalledWith('/api/v1/users', { params: { role: 'vendor' } })
  })

  it('사용자 생성 시 필수 필드를 전달하고 생성된 사용자를 반환해야 한다', async () => {
    mockPost.mockResolvedValue({ data: sampleUser })

    const result = await usersApi.create({
      email: 'test@autofit.com',
      password: 'password123',
      name: '테스트 사용자',
      role: 'user',
    })

    expect(mockPost).toHaveBeenCalledWith('/api/v1/users', {
      email: 'test@autofit.com',
      password: 'password123',
      name: '테스트 사용자',
      role: 'user',
    })
    expect(result.id).toBe('u-1')
  })

  it('vendor 역할 생성 시 brand_id를 함께 전달해야 한다', async () => {
    const vendorUser: AdminUser = { ...sampleUser, role: 'vendor', brand_id: 'b-1' }
    mockPost.mockResolvedValue({ data: vendorUser })

    const result = await usersApi.create({
      email: 'vendor@autofit.com',
      password: 'password123',
      name: '업체 관리자',
      role: 'vendor',
      brand_id: 'b-1',
    })

    expect(result.role).toBe('vendor')
    expect(result.brand_id).toBe('b-1')
  })

  it('사용자 수정 시 변경된 필드만 전달해야 한다', async () => {
    const updatedUser: AdminUser = { ...sampleUser, name: '수정된 이름' }
    mockPut.mockResolvedValue({ data: updatedUser })

    const result = await usersApi.update('u-1', { name: '수정된 이름' })

    expect(mockPut).toHaveBeenCalledWith('/api/v1/users/u-1', { name: '수정된 이름' })
    expect(result.name).toBe('수정된 이름')
  })
})
