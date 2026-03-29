import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

export default function AssetLabRoot() {
  redirect('/internal/asset-lab/garments')
}
