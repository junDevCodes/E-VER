'use client'

import { useState, useEffect } from 'react'

export default function Home() {
  const [health, setHealth] = useState(null)

  useEffect(() => {
    fetch('/api/v1/health')
      .then((res) => res.json())
      .then((data) => setHealth(data))
      .catch(() => setHealth({ status: 'error' }))
  }, [])

  return (
    <main style={{ maxWidth: 1280, margin: '0 auto', padding: '2rem', textAlign: 'center' }}>
      <h1>AutoFit v2</h1>
      <p style={{ color: '#888' }}>
        API: {health ? health.status : 'loading...'}
      </p>
    </main>
  )
}
