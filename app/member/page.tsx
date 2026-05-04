'use client'

import { FormEvent, useEffect, useMemo, useState } from 'react'

type Member = {
  id: string
  name: string
  phone: string
  email: string
  uid: string
  credit: number
  points: number
  tier: string
  is_active: boolean
}

type Transaction = {
  id: string
  machine_id?: string | null
  amount?: number | null
  status?: string | null
  created_at?: string | null
}

type MemberData = {
  success: boolean
  member: Member
  refund_total: number
  history: Transaction[]
  message?: string
}

const thaiDigits = '๐๑๒๓๔๕๖๗๘๙'

function normalizePhone(value: unknown) {
  let phone = String(value || '').replace(/[๐-๙]/g, (digit) => String(thaiDigits.indexOf(digit)))
  phone = phone.replace(/[^\d+]/g, '')
  if (phone.startsWith('+66')) phone = `0${phone.slice(3)}`
  if (phone.startsWith('66') && phone.length === 11) phone = `0${phone.slice(2)}`
  return phone.replace(/\D/g, '').slice(0, 10)
}

function statusText(status?: string | null) {
  return status === 'success' ? 'play' : status || '—'
}

export default function MemberPage() {
  const [phone, setPhone] = useState('')
  const [data, setData] = useState<MemberData | null>(null)
  const [view, setView] = useState('home')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const baht = useMemo(
    () => new Intl.NumberFormat('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    [],
  )
  const points = useMemo(() => new Intl.NumberFormat('th-TH', { maximumFractionDigits: 0 }), [])
  const dateTime = useMemo(() => new Intl.DateTimeFormat('th-TH', { dateStyle: 'short', timeStyle: 'short' }), [])

  const money = (value: unknown) => `฿${baht.format(Number(value || 0))}`

  useEffect(() => {
    try {
      const savedPhone = localStorage.getItem('member_phone') || ''
      if (savedPhone) {
        setPhone(savedPhone)
        loadMember(savedPhone)
      }
    } catch {
      // Ignore private browsing storage restrictions.
    }
  }, [])

  async function loadMember(nextPhone: string) {
    const clean = normalizePhone(nextPhone)
    if (!clean) return
    const result = await fetch(`/api/member/snapshot?phone=${encodeURIComponent(clean)}`, { cache: 'no-store' }).then(
      (res) => res.json(),
    )
    if (!result.success) throw new Error(result.message || 'ไม่พบข้อมูลสมาชิก')
    setData(result)
    setPhone(result.member.phone)
    setView('home')
    try {
      localStorage.setItem('member_phone', result.member.phone)
    } catch {
      // Ignore private browsing storage restrictions.
    }
  }

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const clean = normalizePhone(form.get('phone'))
    setPhone(clean)
    setMessage('')

    if (!clean) {
      setMessage('กรุณากรอกหมายเลขโทรศัพท์')
      return
    }

    setBusy(true)
    try {
      const result = await fetch('/api/member/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ phone: clean }),
      }).then((res) => res.json())
      if (!result.success) throw new Error(result.message || 'เข้าสู่ระบบไม่สำเร็จ')
      setData(result)
      setPhone(result.member.phone)
      setView('home')
      try {
        localStorage.setItem('member_phone', result.member.phone)
      } catch {
        // Ignore private browsing storage restrictions.
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'เข้าสู่ระบบไม่สำเร็จ')
    } finally {
      setBusy(false)
    }
  }

  function logout() {
    try {
      localStorage.removeItem('member_phone')
    } catch {
      // Ignore private browsing storage restrictions.
    }
    setData(null)
    setPhone('')
    setView('home')
    setMessage('')
  }

  async function updateProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!data) return
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setMessage('กำลังบันทึก...')
    try {
      const result = await fetch('/api/member/update', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          phone: data.member.phone,
          name: form.get('name'),
          new_phone: normalizePhone(form.get('new_phone')),
          email: form.get('email'),
        }),
      }).then((res) => res.json())
      if (!result.success) throw new Error(result.message || 'บันทึกไม่สำเร็จ')
      await loadMember(result.member.phone)
      setView('edit')
      setMessage('บันทึกข้อมูลแล้ว')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'บันทึกไม่สำเร็จ')
    } finally {
      setBusy(false)
    }
  }

  async function deactivate() {
    if (!data || !confirm('ยืนยันปิดการใช้งานบัญชีนี้?')) return
    setBusy(true)
    setMessage('กำลังบันทึก...')
    try {
      const result = await fetch('/api/member/deactivate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ phone: data.member.phone }),
      }).then((res) => res.json())
      if (!result.success) throw new Error(result.message || 'ปิดการใช้งานไม่สำเร็จ')
      logout()
      setMessage('บัญชีถูกปิดการใช้งานแล้ว')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'ปิดการใช้งานไม่สำเร็จ')
    } finally {
      setBusy(false)
    }
  }

  function panel() {
    if (!data) return null
    const member = data.member

    if (view === 'balance') {
      return (
        <section className="member-panel">
          <h3>ยอดเงินคงเหลือ</h3>
          <p className="member-big">{money(member.credit)}</p>
          <p>ยอด refund รวม {money(data.refund_total)}</p>
        </section>
      )
    }

    if (view === 'points') {
      return (
        <section className="member-panel">
          <h3>คะแนนสะสม</h3>
          <p className="member-big">{points.format(member.points)} แต้ม</p>
          <p>ใช้คะแนนเพื่อแลกของรางวัลในเมนูถัดไป</p>
        </section>
      )
    }

    if (view === 'rewards') {
      return (
        <section className="member-panel">
          <h3>แลกของรางวัล</h3>
          {rewardRow('คูปองส่วนลด 10 บาท', 100, member.points)}
          {rewardRow('เครื่องดื่มฟรี 1 รายการ', 300, member.points)}
          {rewardRow('ของรางวัลพิเศษ', 1000, member.points)}
        </section>
      )
    }

    if (view === 'history') {
      return (
        <section className="member-panel">
          <h3>ประวัติการใช้งาน</h3>
          {data.history.length ? (
            data.history.map((row) => (
              <div className="member-history-row" key={row.id}>
                <span>
                  <strong>{statusText(row.status)}</strong>
                  <small>
                    {row.machine_id || '—'} · {row.created_at ? dateTime.format(new Date(row.created_at)) : '—'}
                  </small>
                </span>
                <b>{money(row.amount)}</b>
              </div>
            ))
          ) : (
            <p>ยังไม่มีประวัติการใช้งาน</p>
          )}
        </section>
      )
    }

    if (view === 'edit') {
      return (
        <section className="member-panel">
          <h3>แก้ไขข้อมูลส่วนตัว</h3>
          <form className="member-form" onSubmit={updateProfile}>
            <label>ชื่อ</label>
            <input name="name" defaultValue={member.name} />
            <label>หมายเลขโทรศัพท์</label>
            <input
              name="new_phone"
              type="text"
              inputMode="tel"
              pattern="[0-9]*"
              autoComplete="off"
              autoCorrect="off"
              defaultValue={member.phone}
            />
            <label>อีเมล</label>
            <input name="email" type="email" defaultValue={member.email} />
            <button className="member-primary" type="submit" disabled={busy}>
              บันทึกข้อมูล
            </button>
            {message && <p className={message.includes('แล้ว') ? 'member-message' : 'member-message danger'}>{message}</p>}
          </form>
        </section>
      )
    }

    if (view === 'deactivate') {
      return (
        <section className="member-panel">
          <h3>ปิดการใช้งาน</h3>
          <p>เมื่อต้องการกลับมาใช้งานอีกครั้ง กรุณาติดต่อผู้ดูแลระบบ</p>
          <button className="member-danger-button" type="button" onClick={deactivate} disabled={busy}>
            ยืนยันปิดการใช้งาน
          </button>
          {message && <p className="member-message danger">{message}</p>}
        </section>
      )
    }

    return null
  }

  function rewardRow(title: string, need: number, current: number) {
    const ok = current >= need
    return (
      <div className="member-reward-row" key={title}>
        <span>
          <strong>{title}</strong>
          <small>ใช้ {points.format(need)} แต้ม</small>
        </span>
        <button type="button" disabled={!ok}>
          {ok ? 'แลก' : 'แต้มไม่พอ'}
        </button>
      </div>
    )
  }

  function menuItem(nextView: string, icon: string, title: string, subtitle: string) {
    return (
      <button
        className="member-menu-item"
        type="button"
        onClick={() => (nextView === 'logout' ? logout() : setView(nextView))}
      >
        <span className="member-icon">{icon}</span>
        <span>
          <strong>{title}</strong>
          <small>{subtitle}</small>
        </span>
        <b>›</b>
      </button>
    )
  }

  return (
    <main className="member-page">
      <section className="member-phone">
        <div className="member-frame">
          <header className="member-header">
            <h1>TobeTech Member</h1>
          </header>
          <div className="member-screen">
            {!data ? (
              <section className="member-login-card">
                <p className="member-kicker">เข้าสู่ระบบสมาชิก</p>
                <h2>ดูเครดิต คะแนน และยอด refund</h2>
                <form onSubmit={login}>
                  <label className="member-label">หมายเลขโทรศัพท์</label>
                  <input
                    className="member-input"
                    name="phone"
                    type="text"
                    inputMode="tel"
                    pattern="[0-9]*"
                    autoComplete="off"
                    autoCorrect="off"
                    placeholder="เช่น 0812345678"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                  />
                  <button className="member-primary" type="submit" disabled={busy}>
                    {busy ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}
                  </button>
                  {message && <p className="member-message danger">{message}</p>}
                </form>
              </section>
            ) : (
              <>
                <section className="member-profile-card">
                  <span>ชื่อสมาชิก</span>
                  <strong>{data.member.name || 'ไม่ระบุชื่อ'}</strong>
                  <small>{data.member.phone}</small>
                </section>
                <section className="member-balance-card">
                  <div className="member-pattern" />
                  <div className="member-coin">฿</div>
                  <div className="member-balance-copy">
                    <span>ยอดเงินคงเหลือ</span>
                    <strong>{money(data.member.credit)}</strong>
                    <em>คะแนนสะสม {points.format(data.member.points)} แต้ม</em>
                  </div>
                </section>
                <section className="member-refund-row">
                  <span>ยอด refund รวม</span>
                  <strong>{money(data.refund_total)}</strong>
                </section>
                <h2 className="member-menu-title">เมนู</h2>
                <section className="member-menu">
                  {menuItem('balance', '฿', 'ยอดเงินคงเหลือ', 'ดูเครดิตปัจจุบัน')}
                  {menuItem('points', 'P', 'คะแนนสะสม', 'ดูแต้มและสิทธิ์แลกของรางวัล')}
                  {menuItem('rewards', '+', 'แลกคะแนนสะสมเป็นของรางวัล', 'เลือกของรางวัลจากคะแนนที่มี')}
                  {menuItem('history', '#', 'ประวัติการใช้งาน', 'รายการล่าสุดของสมาชิก')}
                  {menuItem('edit', 'i', 'แก้ไขข้อมูลส่วนตัว', 'ชื่อ เบอร์โทร และอีเมล')}
                  {menuItem('deactivate', '!', 'ปิดการใช้งาน', 'ระงับบัญชีสมาชิกนี้')}
                  {menuItem('logout', '↗', 'ออกจากระบบ (Log out)', 'กลับไปหน้า login')}
                </section>
                {panel()}
              </>
            )}
          </div>
        </div>
      </section>
    </main>
  )
}
