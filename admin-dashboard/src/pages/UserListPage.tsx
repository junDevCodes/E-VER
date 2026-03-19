import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import * as brandsApi from '../api/brands'
import * as usersApi from '../api/users'
import { DataTable } from '../components/DataTable'
import { toErrorMessage } from '../lib/errors'
import { formatDateTime } from '../lib/format'
import type { Brand } from '../types/brand'
import type { AdminUser, UserCreatePayload, UserUpdatePayload } from '../types/user'
import { USER_ROLE_OPTIONS } from '../types/user'

const PAGE_SIZE = 8

// 역할 레이블을 반환한다
function getRoleLabel(role: string): string {
  return USER_ROLE_OPTIONS.find((option) => option.value === role)?.label ?? role
}

// 활성 상태 배지를 렌더링한다
function ActiveBadge({ isActive }: { isActive: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
        isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${isActive ? 'bg-emerald-500' : 'bg-red-400'}`} />
      {isActive ? '활성' : '비활성'}
    </span>
  )
}

// 사용자 생성/수정 모달 컴포넌트
function UserFormModal({
  brands,
  editingUser,
  onClose,
  onSubmit,
  submitError,
  isSubmitting,
}: {
  brands: Brand[]
  editingUser: AdminUser | null
  onClose: () => void
  onSubmit: (data: UserCreatePayload | (UserUpdatePayload & { _userId: string })) => void
  submitError: string | null
  isSubmitting: boolean
}) {
  const isEditing = editingUser !== null
  const [email, setEmail] = useState(editingUser?.email ?? '')
  const [password, setPassword] = useState('')
  const [name, setName] = useState(editingUser?.name ?? '')
  const [role, setRole] = useState(editingUser?.role ?? 'user')
  const [brandId, setBrandId] = useState(editingUser?.brand_id ?? '')
  const [isActive, setIsActive] = useState(editingUser?.is_active ?? true)

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault()

    if (isEditing && editingUser) {
      const payload: UserUpdatePayload & { _userId: string } = { _userId: editingUser.id }
      if (name !== editingUser.name) payload.name = name
      if (role !== editingUser.role) payload.role = role
      if (isActive !== editingUser.is_active) payload.is_active = isActive
      // vendor 역할인 경우 brand_id 전달
      if (role === 'vendor') {
        payload.brand_id = brandId || null
      } else if (editingUser.brand_id !== null) {
        payload.brand_id = null
      }
      onSubmit(payload)
    } else {
      onSubmit({
        email,
        password,
        name,
        role,
        brand_id: role === 'vendor' ? brandId || null : undefined,
        is_active: isActive,
      })
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-[28px] border border-[var(--line)] bg-[var(--surface)] p-8 shadow-2xl">
        <h3 className="text-xl font-semibold text-[var(--ink)]">{isEditing ? '사용자 수정' : '사용자 생성'}</h3>
        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          {!isEditing && (
            <>
              <div>
                <label className="mb-1 block text-sm font-medium text-[var(--ink)]" htmlFor="user-email">
                  이메일
                </label>
                <input
                  className="w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
                  id="user-email"
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="user@example.com"
                  required
                  type="email"
                  value={email}
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-[var(--ink)]" htmlFor="user-password">
                  비밀번호
                </label>
                <input
                  className="w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
                  id="user-password"
                  minLength={8}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="8자 이상"
                  required
                  type="password"
                  value={password}
                />
              </div>
            </>
          )}

          <div>
            <label className="mb-1 block text-sm font-medium text-[var(--ink)]" htmlFor="user-name">
              이름
            </label>
            <input
              className="w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
              id="user-name"
              onChange={(event) => setName(event.target.value)}
              placeholder="홍길동"
              required
              value={name}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-[var(--ink)]" htmlFor="user-role">
                역할
              </label>
              <select
                className="w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
                id="user-role"
                onChange={(event) => setRole(event.target.value as AdminUser['role'])}
                value={role}
              >
                {USER_ROLE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-[var(--ink)]" htmlFor="user-active">
                상태
              </label>
              <select
                className="w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
                id="user-active"
                onChange={(event) => setIsActive(event.target.value === 'true')}
                value={String(isActive)}
              >
                <option value="true">활성</option>
                <option value="false">비활성</option>
              </select>
            </div>
          </div>

          {role === 'vendor' && (
            <div>
              <label className="mb-1 block text-sm font-medium text-[var(--ink)]" htmlFor="user-brand">
                소속 브랜드
              </label>
              <select
                className="w-full rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
                id="user-brand"
                onChange={(event) => setBrandId(event.target.value)}
                required
                value={brandId}
              >
                <option value="">브랜드를 선택하세요</option>
                {brands.map((brand) => (
                  <option key={brand.id} value={brand.id}>
                    {brand.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {submitError !== null && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">{submitError}</p>}

          <div className="flex justify-end gap-3 pt-2">
            <button
              className="rounded-2xl border border-[var(--line)] px-5 py-3 text-sm font-medium text-[var(--muted)] transition hover:bg-gray-50"
              disabled={isSubmitting}
              onClick={onClose}
              type="button"
            >
              취소
            </button>
            <button
              className="rounded-2xl bg-[var(--brand)] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#0c3f4b] disabled:opacity-50"
              disabled={isSubmitting}
              type="submit"
            >
              {isSubmitting ? '처리 중...' : isEditing ? '수정' : '생성'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export function UserListPage() {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [showModal, setShowModal] = useState(false)
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const usersQuery = useQuery({
    queryKey: ['users'],
    queryFn: () => usersApi.list({ per_page: 200 }),
  })

  // 사용자 생성 시 브랜드 목록이 필요하다 (vendor 역할 할당용)
  const brandsQuery = useQuery({
    queryKey: ['brands'],
    queryFn: () => brandsApi.list({ per_page: 200 }),
  })

  const createMutation = useMutation({
    mutationFn: (payload: UserCreatePayload) => usersApi.create(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] })
      setShowModal(false)
      setSubmitError(null)
    },
    onError: (error: unknown) => setSubmitError(toErrorMessage(error)),
  })

  const updateMutation = useMutation({
    mutationFn: ({ userId, payload }: { userId: string; payload: UserUpdatePayload }) => usersApi.update(userId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] })
      setShowModal(false)
      setEditingUser(null)
      setSubmitError(null)
    },
    onError: (error: unknown) => setSubmitError(toErrorMessage(error)),
  })

  const filteredItems = useMemo(() => {
    const items = usersQuery.data?.items ?? []
    return items.filter((item) => {
      const matchesSearch =
        item.name.toLowerCase().includes(search.toLowerCase()) || item.email.toLowerCase().includes(search.toLowerCase())
      const matchesRole = roleFilter === 'all' || item.role === roleFilter
      return matchesSearch && matchesRole
    })
  }, [roleFilter, search, usersQuery.data?.items])

  const pagedItems = filteredItems.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE))

  function handleOpenCreate() {
    setEditingUser(null)
    setSubmitError(null)
    setShowModal(true)
  }

  function handleOpenEdit(user: AdminUser) {
    setEditingUser(user)
    setSubmitError(null)
    setShowModal(true)
  }

  function handleSubmit(data: UserCreatePayload | (UserUpdatePayload & { _userId: string })) {
    if ('_userId' in data) {
      const { _userId, ...payload } = data
      updateMutation.mutate({ userId: _userId, payload })
    } else {
      createMutation.mutate(data)
    }
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-4 rounded-[28px] border border-[var(--line)] bg-[var(--surface-strong)] p-5 shadow-[0_16px_40px_rgba(24,49,65,0.08)] xl:flex-row xl:items-center xl:justify-between">
        <div className="grid flex-1 gap-4 md:grid-cols-[1fr_180px]">
          <input
            className="rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(1)
            }}
            placeholder="이름 또는 이메일로 검색"
            value={search}
          />
          <select
            className="rounded-2xl border border-[var(--line)] bg-white px-4 py-3 outline-none transition focus:border-[var(--brand)]"
            onChange={(event) => {
              setRoleFilter(event.target.value)
              setPage(1)
            }}
            value={roleFilter}
          >
            <option value="all">전체 역할</option>
            {USER_ROLE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <button
          className="rounded-2xl bg-[var(--brand)] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#0c3f4b]"
          onClick={handleOpenCreate}
          type="button"
        >
          사용자 생성
        </button>
      </section>

      <DataTable
        columns={[
          { key: 'name', header: '이름', render: (item: AdminUser) => <span className="font-semibold">{item.name}</span> },
          { key: 'email', header: '이메일', render: (item: AdminUser) => item.email },
          {
            key: 'role',
            header: '역할',
            render: (item: AdminUser) => (
              <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">{getRoleLabel(item.role)}</span>
            ),
          },
          { key: 'active', header: '상태', render: (item: AdminUser) => <ActiveBadge isActive={item.is_active} /> },
          {
            key: 'lastLogin',
            header: '최근 로그인',
            render: (item: AdminUser) => (item.last_login_at ? formatDateTime(item.last_login_at) : '-'),
          },
          { key: 'created', header: '생성일', render: (item: AdminUser) => formatDateTime(item.created_at) },
          {
            key: 'actions',
            header: '',
            render: (item: AdminUser) => (
              <button
                className="rounded-xl border border-[var(--line)] px-3 py-1.5 text-xs text-[var(--muted)] transition hover:border-[var(--brand)] hover:text-[var(--brand)]"
                onClick={() => handleOpenEdit(item)}
                type="button"
              >
                수정
              </button>
            ),
          },
        ]}
        data={pagedItems}
        emptyDescription="조건에 맞는 사용자가 없습니다. 검색어를 변경하거나 새 사용자를 생성해 보세요."
        emptyTitle="표시할 사용자가 없습니다"
        getRowKey={(item: AdminUser) => item.id}
      />

      <section className="flex items-center justify-between rounded-[24px] border border-[var(--line)] bg-[var(--surface-strong)] px-5 py-4 text-sm text-[var(--muted)]">
        <p>
          총 <strong className="text-[var(--ink)]">{filteredItems.length}</strong>명 중 {pagedItems.length}명을 보고 있습니다.
        </p>
        <div className="flex items-center gap-2">
          <button
            className="rounded-xl border border-[var(--line)] px-3 py-2 disabled:opacity-40"
            disabled={page === 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            type="button"
          >
            이전
          </button>
          <span className="min-w-20 text-center">
            {page} / {totalPages}
          </span>
          <button
            className="rounded-xl border border-[var(--line)] px-3 py-2 disabled:opacity-40"
            disabled={page >= totalPages}
            onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
            type="button"
          >
            다음
          </button>
        </div>
      </section>

      {showModal && (
        <UserFormModal
          brands={brandsQuery.data?.items ?? []}
          editingUser={editingUser}
          isSubmitting={createMutation.isPending || updateMutation.isPending}
          onClose={() => {
            setShowModal(false)
            setEditingUser(null)
            setSubmitError(null)
          }}
          onSubmit={handleSubmit}
          submitError={submitError}
        />
      )}
    </div>
  )
}
