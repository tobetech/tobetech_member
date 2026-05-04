'use client'

import { useEffect, useMemo, useState } from 'react'

type Machine = {
  machine_id: string
  zone: string
  status: 'online' | 'offline'
  rssi: number | null
  ip: string | null
}

type Transaction = {
  id: string
  machine_id: string | null
  member_name: string
  phone: string | null
  amount: number | null
  status: string | null
  created_at: string | null
}

type Member = {
  id: string
  name: string | null
  phone: string | null
  uid: string | null
  tier: string | null
  credit: number | null
  points: number | null
  total_spent: number | null
}

type Snapshot = {
  generated_at: string
  metrics: {
    today_sales: number
    today_transactions: number
    online_machines: number
    total_members: number
  }
  machines: Machine[]
  transactions: Transaction[]
  members: Member[]
}

const baht = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 0 })
const timeFormat = new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit' })

function money(value: number | null | undefined) {
  return `฿${baht.format(Number(value || 0))}`
}

function time(value: string | null) {
  return value ? timeFormat.format(new Date(value)) : '—'
}

export default function KioskDashboard() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    async function load() {
      try {
        const response = await fetch('/api/dashboard/snapshot', { cache: 'no-store' })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const data = (await response.json()) as Snapshot
        if (active) {
          setSnapshot(data)
          setError('')
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Dashboard load failed')
      }
    }

    load()
    const timer = window.setInterval(load, 15000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [])

  const machines = snapshot?.machines ?? []
  const transactions = snapshot?.transactions ?? []
  const members = snapshot?.members ?? []
  const metrics = snapshot?.metrics ?? {
    today_sales: 0,
    today_transactions: 0,
    online_machines: 0,
    total_members: 0,
  }

  const dailyBars = useMemo(() => {
    const labels = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.']
    return labels.map((label, index) => ({
      label,
      amount: [42300, 53800, 37100, 69500, 60200, 34900, 23100][index],
      color: index >= 3 && index <= 4 ? 'green' : index >= 5 ? 'orange' : '',
    }))
  }, [])

  return (
    <main className="dashboard-shell">
      <header className="topbar">
        <h1>Dashboard Overview</h1>
        <div className="actions">
          <span className="pill">● Live</span>
          <button className="action-button">⬇ Export CSV</button>
          <button className="action-button">+ เพิ่มสมาชิก</button>
        </div>
      </header>

      {error ? <p className="tag">Dashboard API: {error}</p> : null}

      <section className="grid metrics">
        <Metric icon="💰" value={money(metrics.today_sales)} label="ยอดขายวันนี้" badge="+12.4%" />
        <Metric icon="🛒" value={baht.format(metrics.today_transactions)} label="Transaction วันนี้" badge="+8.1%" />
        <Metric icon="▫" value={String(metrics.online_machines)} label="เครื่อง Online" badge={`${metrics.online_machines}/30`} />
        <Metric icon="👥" value={baht.format(metrics.total_members)} label="สมาชิกทั้งหมด" badge="+23" />
      </section>

      <section className="grid main-grid">
        <div className="card">
          <div className="section-header">
            <h2 className="section-title">สถานะเครื่องทั้งหมด — Real-time</h2>
            <span className="link">ดูแผนที่</span>
          </div>
          <div className="machine-grid">
            {machines.map((machine) => (
              <div className="machine-cell" key={machine.machine_id}>
                <div>{machine.machine_id}</div>
                <span className={`dot ${machine.status}`} />
                <div className="dbm">{machine.rssi ? `${machine.rssi}dB` : '—'}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="section-header">
            <h2 className="section-title">ธุรกรรมล่าสุด</h2>
            <span className="link">ดูทั้งหมด</span>
          </div>
          {transactions.slice(0, 8).map((item) => (
            <div className="tx-row" key={item.id}>
              <span className="muted">{item.machine_id ?? '—'}</span>
              <strong>{item.member_name}</strong>
              <span className="muted hide-small">{item.phone ?? '—'}</span>
              <span className="muted">{time(item.created_at)}</span>
              <span className="amount-plus">+{money(item.amount)}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="grid lower-grid">
        <div className="card">
          <div className="section-header">
            <h2 className="section-title">ยอดขายรายวัน (7 วัน)</h2>
          </div>
          <div className="bars">
            {dailyBars.map((bar) => (
              <div className="bar-row" key={bar.label}>
                <span>{bar.label}</span>
                <span className="bar-track">
                  <span className={`bar-fill ${bar.color}`} style={{ width: `${Math.max(28, (bar.amount / 69500) * 100)}%` }} />
                </span>
                <span>{money(bar.amount)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="section-header">
            <h2 className="section-title">สัดส่วนสินค้า</h2>
          </div>
          <div className="donut-wrap">
            <div className="donut" />
            <div className="legend">
              {[
                ['น้ำดื่ม', '38%', '#171715'],
                ['กาแฟ', '28%', '#3e82f4'],
                ['ขนม', '20%', '#4daf59'],
                ['อื่นๆ', '14%', '#d78228'],
              ].map(([label, value, color]) => (
                <div className="legend-row" key={label}>
                  <span className="square" style={{ background: color }} />
                  <span>{label}</span>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="card alerts">
          <div className="section-header">
            <h2 className="section-title">การแจ้งเตือน</h2>
            <span className="link">ทั้งหมด</span>
          </div>
          <Alert icon="⚠️" title="VM-07 สินค้าใกล้หมด" tag="STOCK" />
          <Alert icon="🔴" title="VM-22 Offline" tag="NETWORK" />
          <Alert icon="ℹ️" title="สมาชิกใหม่ 23 คน" tag="MEMBERS" />
        </div>
      </section>

      <section className="card table-card">
        <div className="section-header">
          <h2 className="section-title">สมาชิก Top Spenders</h2>
          <span className="link">จัดการสมาชิก →</span>
        </div>
        <table className="member-table">
          <thead>
            <tr>
              <th>ชื่อ</th>
              <th>Phone</th>
              <th>RFID UID</th>
              <th>Tier</th>
              <th>เครดิต (฿)</th>
              <th>แต้ม</th>
              <th>ซื้อสะสม (฿)</th>
              <th>สถานะ</th>
            </tr>
          </thead>
          <tbody>
            {members.slice(0, 8).map((member) => (
              <tr key={member.id}>
                <td><strong>{member.name ?? 'ไม่ระบุชื่อ'}</strong></td>
                <td>{member.phone ?? '—'}</td>
                <td className="muted">{member.uid ?? '—'}</td>
                <td><span className="tier">{member.tier ?? 'MEMBER'}</span></td>
                <td>{money(member.credit)}</td>
                <td>{baht.format(Number(member.points || 0))}</td>
                <td className="good">{money(member.total_spent)}</td>
                <td>● Active</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  )
}

function Metric({ icon, value, label, badge }: { icon: string; value: string; label: string; badge: string }) {
  return (
    <div className="card metric-card">
      <div className="metric-head">
        <span className="icon-box">{icon}</span>
        <span className="metric-badge">{badge}</span>
      </div>
      <p className="metric-value">{value}</p>
      <p className="metric-label">{label}</p>
    </div>
  )
}

function Alert({ icon, title, tag }: { icon: string; title: string; tag: string }) {
  return (
    <div className="alert-row">
      <span>{icon}</span>
      <div>
        <strong>{title}</strong>
        <br />
        <span className="tag">{tag}</span>
      </div>
    </div>
  )
}
