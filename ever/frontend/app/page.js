'use client'

import { useState, useEffect } from 'react'

export default function Home() {
  const [health, setHealth] = useState(null)
  const [clock, setClock] = useState('')
  const [activeTab, setActiveTab] = useState('dashboard')

  useEffect(() => {
    fetch('/api/v1/health')
      .then((res) => res.json())
      .then((data) => setHealth(data))
      .catch(() => setHealth({ status: 'error' }))
  }, [])

  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString('ko-KR'))
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [])

  const statusColor = health?.status === 'ok' ? '#4caf50' : health?.status === 'error' ? '#f44336' : '#ff9800'

  const tabs = [
    { key: 'dashboard', label: 'Dashboard' },
    { key: 'services', label: 'Services' },
    { key: 'logs', label: 'Logs' },
  ]

  const services = [
    { name: 'Frontend (Next.js)', status: 'running', port: 3000 },
    { name: 'Backend (FastAPI)', status: health?.status === 'ok' ? 'running' : 'unknown', port: 8000 },
    { name: 'Nginx (Reverse Proxy)', status: 'running', port: 80 },
    { name: 'Jenkins (CI/CD)', status: 'running', port: 9090 },
    { name: 'Prometheus', status: 'running', port: 9091 },
    { name: 'Grafana', status: 'running', port: 3001 },
  ]

  const fakeLogs = [
    { time: '12:00:01', level: 'INFO', msg: 'Frontend container started' },
    { time: '12:00:02', level: 'INFO', msg: 'Backend health check passed' },
    { time: '12:00:03', level: 'WARN', msg: 'Nginx reload triggered' },
    { time: '12:00:05', level: 'INFO', msg: 'Jenkins pipeline #42 completed' },
    { time: '12:00:07', level: 'INFO', msg: 'Prometheus scraping metrics' },
    { time: '12:00:10', level: 'INFO', msg: 'All systems operational' },
  ]

  return (
    <main style={styles.main}>
      {/* Header */}
      <header style={styles.header}>
        <div style={styles.headerLeft}>
          <h1 style={styles.title}>E-VER v2</h1>
          <span style={styles.badge}>DEV</span>
        </div>
        <div style={styles.headerRight}>
          <span style={styles.clock}>{clock}</span>
          <span style={{ ...styles.dot, backgroundColor: statusColor }} />
          <span style={styles.statusText}>
            API: {health ? health.status : 'loading...'}
          </span>
        </div>
      </header>

      {/* Tab Navigation */}
      <nav style={styles.nav}>
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key)}
            style={{
              ...styles.tab,
              ...(activeTab === t.key ? styles.tabActive : {}),
            }}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {/* Content */}
      <div style={styles.content}>
        {activeTab === 'dashboard' && (
          <>
            {/* Stat Cards */}
            <div style={styles.cardGrid}>
              <div style={{ ...styles.card, borderLeft: '4px solid #4caf50' }}>
                <div style={styles.cardLabel}>Status</div>
                <div style={styles.cardValue}>Operational</div>
              </div>
              <div style={{ ...styles.card, borderLeft: '4px solid #2196f3' }}>
                <div style={styles.cardLabel}>Services</div>
                <div style={styles.cardValue}>{services.length}</div>
              </div>
              <div style={{ ...styles.card, borderLeft: '4px solid #ff9800' }}>
                <div style={styles.cardLabel}>Pipeline</div>
                <div style={styles.cardValue}>#42</div>
              </div>
              <div style={{ ...styles.card, borderLeft: '4px solid #9c27b0' }}>
                <div style={styles.cardLabel}>Uptime</div>
                <div style={styles.cardValue}>99.9%</div>
              </div>
            </div>

            {/* Info Section */}
            <div style={styles.infoBox}>
              <h3 style={styles.infoTitle}>Pipeline Test Environment</h3>
              <p style={styles.infoText}>
                CI/CD 파이프라인 테스트를 위한 개발 환경입니다.
                프론트엔드 변경 사항을 커밋하면 Jenkins가 자동으로 빌드 및 배포합니다.
              </p>
              <div style={styles.techStack}>
                {['Next.js 14', 'FastAPI', 'Docker', 'Jenkins', 'Nginx', 'Prometheus'].map((t) => (
                  <span key={t} style={styles.techBadge}>{t}</span>
                ))}
              </div>
            </div>
          </>
        )}

        {activeTab === 'services' && (
          <div style={styles.table}>
            <div style={styles.tableHeader}>
              <span style={styles.colName}>Service</span>
              <span style={styles.colStatus}>Status</span>
              <span style={styles.colPort}>Port</span>
            </div>
            {services.map((s) => (
              <div key={s.name} style={styles.tableRow}>
                <span style={styles.colName}>{s.name}</span>
                <span style={styles.colStatus}>
                  <span
                    style={{
                      ...styles.statusBadge,
                      backgroundColor: s.status === 'running' ? '#e8f5e9' : '#fff3e0',
                      color: s.status === 'running' ? '#2e7d32' : '#e65100',
                    }}
                  >
                    {s.status}
                  </span>
                </span>
                <span style={styles.colPort}>{s.port}</span>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'logs' && (
          <div style={styles.logBox}>
            {fakeLogs.map((l, i) => (
              <div key={i} style={styles.logLine}>
                <span style={styles.logTime}>{l.time}</span>
                <span
                  style={{
                    ...styles.logLevel,
                    color: l.level === 'WARN' ? '#ff9800' : l.level === 'ERROR' ? '#f44336' : '#4caf50',
                  }}
                >
                  [{l.level}]
                </span>
                <span>{l.msg}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer */}
      <footer style={styles.footer}>
        E-VER v2 &middot; Pipeline Test &middot; Dev Environment
      </footer>
    </main>
  )
}

const styles = {
  main: {
    maxWidth: 960,
    margin: '0 auto',
    padding: '0 1.5rem 2rem',
    minHeight: '100vh',
    display: 'flex',
    flexDirection: 'column',
    color: '#1a1a2e',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '1.5rem 0',
    borderBottom: '1px solid #e0e0e0',
  },
  headerLeft: { display: 'flex', alignItems: 'center', gap: '0.75rem' },
  headerRight: { display: 'flex', alignItems: 'center', gap: '0.75rem' },
  title: { fontSize: '1.5rem', fontWeight: 700 },
  badge: {
    fontSize: '0.7rem',
    fontWeight: 600,
    padding: '2px 8px',
    borderRadius: 4,
    backgroundColor: '#fff3e0',
    color: '#e65100',
  },
  clock: { fontSize: '0.9rem', color: '#666' },
  dot: { width: 10, height: 10, borderRadius: '50%', display: 'inline-block' },
  statusText: { fontSize: '0.9rem', fontWeight: 500 },

  nav: {
    display: 'flex',
    gap: '0.25rem',
    marginTop: '1.5rem',
    borderBottom: '2px solid #e0e0e0',
  },
  tab: {
    padding: '0.6rem 1.2rem',
    border: 'none',
    background: 'none',
    cursor: 'pointer',
    fontSize: '0.9rem',
    fontWeight: 500,
    color: '#666',
    borderBottom: '2px solid transparent',
    marginBottom: -2,
    transition: 'color 0.2s',
  },
  tabActive: {
    color: '#1a1a2e',
    borderBottomColor: '#1a1a2e',
  },

  content: { flex: 1, marginTop: '1.5rem' },

  cardGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
    gap: '1rem',
    marginBottom: '1.5rem',
  },
  card: {
    background: '#fff',
    borderRadius: 8,
    padding: '1.25rem',
    boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
  },
  cardLabel: { fontSize: '0.8rem', color: '#888', marginBottom: '0.4rem' },
  cardValue: { fontSize: '1.4rem', fontWeight: 700 },

  infoBox: {
    background: '#f8f9fa',
    borderRadius: 8,
    padding: '1.5rem',
  },
  infoTitle: { fontSize: '1.1rem', fontWeight: 600, marginBottom: '0.5rem' },
  infoText: { color: '#555', lineHeight: 1.6, marginBottom: '1rem' },
  techStack: { display: 'flex', flexWrap: 'wrap', gap: '0.5rem' },
  techBadge: {
    fontSize: '0.75rem',
    padding: '4px 10px',
    borderRadius: 20,
    backgroundColor: '#e3f2fd',
    color: '#1565c0',
    fontWeight: 500,
  },

  table: { background: '#fff', borderRadius: 8, boxShadow: '0 1px 3px rgba(0,0,0,0.08)', overflow: 'hidden' },
  tableHeader: {
    display: 'flex',
    padding: '0.75rem 1.25rem',
    fontSize: '0.8rem',
    fontWeight: 600,
    color: '#888',
    textTransform: 'uppercase',
    borderBottom: '1px solid #eee',
  },
  tableRow: {
    display: 'flex',
    padding: '0.75rem 1.25rem',
    borderBottom: '1px solid #f5f5f5',
    alignItems: 'center',
    fontSize: '0.9rem',
  },
  colName: { flex: 2 },
  colStatus: { flex: 1 },
  colPort: { flex: 1, textAlign: 'right' },
  statusBadge: {
    fontSize: '0.75rem',
    padding: '2px 10px',
    borderRadius: 20,
    fontWeight: 500,
  },

  logBox: {
    background: '#1a1a2e',
    borderRadius: 8,
    padding: '1.25rem',
    fontFamily: '"Fira Code", "Cascadia Code", monospace',
    fontSize: '0.82rem',
    lineHeight: 1.8,
    color: '#ddd',
    overflow: 'auto',
  },
  logLine: { display: 'flex', gap: '0.75rem' },
  logTime: { color: '#666' },
  logLevel: { fontWeight: 600, minWidth: 50 },

  footer: {
    textAlign: 'center',
    padding: '1.5rem 0',
    fontSize: '0.8rem',
    color: '#aaa',
    borderTop: '1px solid #e0e0e0',
    marginTop: '2rem',
  },
}
