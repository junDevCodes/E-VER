import type { ReactNode } from 'react'

interface DataTableColumn<T> {
  key: string
  header: string
  className?: string
  render: (item: T) => ReactNode
}

interface DataTableProps<T> {
  columns: DataTableColumn<T>[]
  data: T[]
  getRowKey: (item: T) => string
  emptyTitle: string
  emptyDescription: string
}

export function DataTable<T>({
  columns,
  data,
  getRowKey,
  emptyTitle,
  emptyDescription,
}: DataTableProps<T>) {
  return (
    <div className="overflow-hidden rounded-[28px] border border-[var(--line)] bg-[var(--surface-strong)] shadow-[0_16px_40px_rgba(28,43,55,0.08)]">
      <div className="overflow-x-auto">
        <table className="min-w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-[var(--line)] bg-white/60 text-xs uppercase tracking-[0.24em] text-[var(--muted)]">
              {columns.map((column) => (
                <th key={column.key} className={`px-5 py-4 font-medium ${column.className ?? ''}`}>
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td className="px-5 py-16 text-center" colSpan={columns.length}>
                  <p className="text-lg font-semibold text-[var(--ink)]">{emptyTitle}</p>
                  <p className="mt-2 text-sm text-[var(--muted)]">{emptyDescription}</p>
                </td>
              </tr>
            ) : (
              data.map((item) => (
                <tr key={getRowKey(item)} className="border-b border-[var(--line)] text-sm text-[var(--ink)] last:border-b-0 hover:bg-white/50">
                  {columns.map((column) => (
                    <td key={column.key} className={`px-5 py-4 align-top ${column.className ?? ''}`}>
                      {column.render(item)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
