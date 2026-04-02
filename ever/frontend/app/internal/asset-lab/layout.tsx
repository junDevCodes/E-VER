import type { Metadata } from "next";
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createNoIndexMetadata } from "@/lib/seo";

export const dynamic = 'force-dynamic'
export const revalidate = 0
export const metadata: Metadata = createNoIndexMetadata({
  title: "Asset Lab",
  description: "E-VER 내부 에셋 실험실",
});

export default function AssetLabLayout({ children }: { children: React.ReactNode }) {
  if (process.env.INTERNAL_ASSET_LAB_ENABLED !== 'true') {
    notFound()
  }

  return (
    <div style={{ minHeight: '100vh', background: '#eef1ec', color: '#1c2c3d' }}>
      <nav style={{
        display: 'flex', alignItems: 'center', gap: 24, padding: '12px 24px',
        background: 'rgba(255,255,255,0.88)', borderBottom: '1px solid rgba(28,44,61,0.12)',
      }}>
        <span style={{ fontWeight: 700, fontSize: 16 }}>Asset Lab</span>
        <span style={{ color: '#617182', fontSize: 11, background: '#d4edda', padding: '2px 8px', borderRadius: 4 }}>dev 전용</span>
        <Link href="/internal/asset-lab/garments" style={{ fontSize: 14, color: '#226f70', textDecoration: 'none' }}>
          의류 에셋
        </Link>
        <Link href="/internal/asset-lab/avatars" style={{ fontSize: 14, color: '#226f70', textDecoration: 'none' }}>
          Body Avatar
        </Link>
      </nav>
      <div style={{ padding: 24, maxWidth: 1400, margin: '0 auto' }}>
        {children}
      </div>
    </div>
  )
}
