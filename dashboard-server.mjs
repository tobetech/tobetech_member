import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const root = process.cwd()
const envText = readFileSync(resolve(root, '.env.local'), 'utf8')
const env = Object.fromEntries(
  envText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && line.includes('='))
    .map((line) => {
      const index = line.indexOf('=')
      return [line.slice(0, index), line.slice(index + 1)]
    })
)

const supabaseUrl = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY
const machineIds = Array.from({ length: 30 }, (_, index) => `VM-${String(index + 1).padStart(2, '0')}`)

function send(res, status, body, type = 'text/html; charset=utf-8') {
  res.writeHead(status, {
    'content-type': type,
    'cache-control': 'no-store',
  })
  res.end(body)
}

function json(res, status, body) {
  return send(res, status, JSON.stringify(body), 'application/json; charset=utf-8')
}

async function readBody(req) {
  let body = ''
  for await (const chunk of req) body += chunk
  if (!body) return {}
  try {
    return JSON.parse(body)
  } catch {
    return {}
  }
}

function cleanPhone(value) {
  const thaiDigits = '๐๑๒๓๔๕๖๗๘๙'
  const raw = String(value || '').replace(/[๐-๙]/g, (digit) => String(thaiDigits.indexOf(digit)))
  let phone = raw.replace(/[^\d+]/g, '').trim()
  if (phone.startsWith('+66')) phone = `0${phone.slice(3)}`
  if (phone.startsWith('66') && phone.length === 11) phone = `0${phone.slice(2)}`
  return phone.replace(/\D/g, '').slice(0, 10)
}

async function table(path) {
  if (!supabaseUrl || !serviceKey) return []
  const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    headers: {
      apikey: serviceKey,
      authorization: `Bearer ${serviceKey}`,
    },
  })
  if (!response.ok) return []
  return response.json()
}

async function rest(path, options = {}) {
  if (!supabaseUrl || !serviceKey) throw new Error('Supabase env is missing')
  const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: serviceKey,
      authorization: `Bearer ${serviceKey}`,
      'content-type': 'application/json',
      prefer: 'return=representation',
      ...(options.headers || {}),
    },
  })
  const text = await response.text()
  const data = text ? JSON.parse(text) : null
  if (!response.ok) {
    const message = data?.message || data?.hint || response.statusText
    throw new Error(message)
  }
  return data
}

async function findMemberByPhone(phone) {
  const safePhone = encodeURIComponent(cleanPhone(phone))
  const rows = await table(`members?select=*&phone=eq.${safePhone}&limit=1`)
  return rows[0] || null
}

async function memberSnapshot(phone) {
  const member = await findMemberByPhone(phone)
  if (!member) return null

  const safePhone = encodeURIComponent(cleanPhone(member.phone || phone))
  const byPhone = await table(`transactions?select=*&phone=eq.${safePhone}&order=created_at.desc&limit=80`)
  const byMember = member.id
    ? await table(`transactions?select=*&member_id=eq.${encodeURIComponent(member.id)}&order=created_at.desc&limit=80`)
    : []
  const merged = new Map()
  for (const row of [...byPhone, ...byMember]) merged.set(row.id || `${row.created_at}-${row.amount}-${row.status}`, row)
  const history = Array.from(merged.values()).sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0))
  const refundTotal = history
    .filter((row) => row.status === 'refund')
    .reduce((sum, row) => sum + Number(row.amount || 0), 0)

  return {
    member: {
      id: member.id,
      name: member.name || '',
      phone: member.phone || '',
      email: member.email || '',
      uid: member.uid || member.rfid_uid || '',
      credit: Number(member.credit || 0),
      points: Number(member.points || 0),
      tier: member.tier || 'MEMBER',
      is_active: member.is_active !== false,
    },
    refund_total: refundTotal,
    history: history.slice(0, 30),
  }
}

async function snapshot() {
  const start = new Date()
  start.setHours(0, 0, 0, 0)

  const [membersPlural, membersSingular, transactions, todayTransactions, statuses] = await Promise.all([
    table('members?select=*&order=created_at.desc&limit=500'),
    table('member?select=*&limit=500'),
    table('transactions?select=id,machine_id,member_id,phone,amount,status,transaction_ref,created_at&order=created_at.desc&limit=80'),
    table(`transactions?select=id,amount,status,created_at&created_at=gte.${encodeURIComponent(start.toISOString())}&order=created_at.desc&limit=1000`),
    table('machines?select=*&order=machine_id.asc'),
  ])

  const members = membersPlural.length ? membersPlural : membersSingular.map((member) => ({
    ...member,
    phone: member.phone || member.tel_no || null,
  }))
  const spentByMemberId = new Map()
  const spentByPhone = new Map()
  for (const row of transactions) {
    if (!['success', 'play', 'topup', 'buycard', 'refund'].includes(row.status)) continue
    const amount = Number(row.amount || 0)
    if (row.member_id) spentByMemberId.set(row.member_id, (spentByMemberId.get(row.member_id) || 0) + amount)
    if (row.phone) spentByPhone.set(row.phone, (spentByPhone.get(row.phone) || 0) + amount)
  }
  for (const member of members) {
    member.uid = member.uid || member.rfid_uid || null
    member.total_spent = member.total_spent ?? spentByMemberId.get(member.id) ?? spentByPhone.get(member.phone) ?? 0
  }
  members.sort((a, b) => Number(b.total_spent || 0) - Number(a.total_spent || 0))
  const memberById = new Map(members.map((member) => [member.id, member]))
  const statusById = new Map(statuses.map((status) => [status.machine_id, status]))

  const machines = machineIds.map((id) => {
    const item = statusById.get(id)
    const seen = item?.last_seen || item?.updated_at
    const age = seen ? Date.now() - new Date(seen).getTime() : Number.POSITIVE_INFINITY
    const online = item?.status === 'online' && age < 90_000
    return {
      machine_id: id,
      zone: item?.zone || (Number(id.slice(3)) <= 15 ? 'A' : 'B'),
      status: online ? 'online' : 'offline',
      rssi: item?.rssi ?? null,
      ip: item?.ip ?? null,
      last_seen: seen || null,
    }
  })

  const rows = transactions.map((item) => {
    const member = item.member_id ? memberById.get(item.member_id) : null
    return {
      ...item,
      member_name: member?.name || 'ไม่ระบุชื่อ',
      phone: item.phone || member?.phone || null,
    }
  })

  const todaySales = todayTransactions
    .filter((row) => ['success', 'play', 'topup', 'buycard', 'refund'].includes(row.status))
    .reduce((sum, row) => sum + Number(row.amount || 0), 0)

  return {
    generated_at: new Date().toISOString(),
    metrics: {
      today_sales: todaySales,
      today_transactions: todayTransactions.length,
      online_machines: machines.filter((machine) => machine.status === 'online').length,
      total_members: members.length,
    },
    machines,
    transactions: rows,
    members,
  }
}

const css = readFileSync(resolve(root, 'app/globals.css'), 'utf8')

const memberHtml = `<!doctype html>
<html lang="th">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>TobeTech Member</title>
  <link rel="stylesheet" href="/style.css" />
</head>
<body class="member-page">
  <main class="member-phone">
    <section class="member-frame">
      <header class="member-header"><h1>TobeTech Member</h1></header>
      <div class="member-screen" id="memberApp"></div>
    </section>
  </main>
  <script src="/member.js?v=20260504-7"></script>
</body>
</html>`

const html = `<!doctype html>
<html lang="th">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>TobeTech Vending Dashboard</title>
  <link rel="stylesheet" href="/style.css" />
</head>
<body>
  <main class="dashboard-shell">
    <header class="topbar">
      <h1>Dashboard Overview</h1>
      <div class="actions">
        <span class="pill">● Live</span>
        <button class="action-button">⬇ Export CSV</button>
        <button class="action-button">+ เพิ่มสมาชิก</button>
      </div>
    </header>
    <section class="grid metrics" id="metrics"></section>
    <section class="grid main-grid">
      <div class="card">
        <div class="section-header"><h2 class="section-title">สถานะเครื่องทั้งหมด — Real-time</h2><span class="link">ดูแผนที่</span></div>
        <div class="machine-grid" id="machines"></div>
      </div>
      <div class="card">
        <div class="section-header"><h2 class="section-title">ธุรกรรมล่าสุด</h2><span class="link">ดูทั้งหมด</span></div>
        <div id="transactions"></div>
      </div>
    </section>
    <section class="grid lower-grid">
      <div class="card"><div class="section-header"><h2 class="section-title">ยอดขายรายวัน (7 วัน)</h2></div><div class="bars" id="bars"></div></div>
      <div class="card"><div class="section-header"><h2 class="section-title">สัดส่วนสินค้า</h2></div><div class="donut-wrap"><div class="donut"></div><div class="legend" id="legend"></div></div></div>
      <div class="card alerts"><div class="section-header"><h2 class="section-title">การแจ้งเตือน</h2><span class="link">ทั้งหมด</span></div><div id="alerts"></div></div>
    </section>
    <section class="card table-card">
      <div class="section-header"><h2 class="section-title">สมาชิก Top Spenders</h2><span class="link">จัดการสมาชิก →</span></div>
      <table class="member-table"><thead><tr><th>ชื่อ</th><th>Phone</th><th>RFID UID</th><th>Tier</th><th>เครดิต (฿)</th><th>แต้ม</th><th>ซื้อสะสม (฿)</th><th>สถานะ</th></tr></thead><tbody id="members"></tbody></table>
    </section>
  </main>
  <script src="/dashboard.js"></script>
</body>
</html>`

const js = `
const baht = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 0 })
const timeFormat = new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit' })
const money = (value) => '฿' + baht.format(Number(value || 0))
const time = (value) => value ? timeFormat.format(new Date(value)) : '—'
const dailyBars = [['จ.',42300,''],['อ.',53800,''],['พ.',37100,''],['พฤ.',69500,'green'],['ศ.',60200,'green'],['ส.',34900,'orange'],['อา.',23100,'orange']]
const legend = [['น้ำดื่ม','38%','#171715'],['กาแฟ','28%','#3e82f4'],['ขนม','20%','#4daf59'],['อื่นๆ','14%','#d78228']]
const alerts = [['⚠️','VM-07 สินค้าใกล้หมด','STOCK'],['🔴','VM-22 Offline','NETWORK'],['ℹ️','สมาชิกใหม่ 23 คน','MEMBERS']]

function metric(icon, value, label, badge) {
  return '<div class="card metric-card"><div class="metric-head"><span class="icon-box">'+icon+'</span><span class="metric-badge">'+badge+'</span></div><p class="metric-value">'+value+'</p><p class="metric-label">'+label+'</p></div>'
}

async function load() {
  const data = await fetch('/api/dashboard/snapshot', { cache: 'no-store' }).then((res) => res.json())
  document.querySelector('#metrics').innerHTML = [
    metric('💰', money(data.metrics.today_sales), 'ยอดขายวันนี้', '+12.4%'),
    metric('🛒', baht.format(data.metrics.today_transactions), 'Transaction วันนี้', '+8.1%'),
    metric('▫', data.metrics.online_machines, 'เครื่อง Online', data.metrics.online_machines + '/30'),
    metric('👥', baht.format(data.metrics.total_members), 'สมาชิกทั้งหมด', '+23')
  ].join('')
  document.querySelector('#machines').innerHTML = data.machines.map((m) => '<div class="machine-cell"><div>'+m.machine_id+'</div><span class="dot '+m.status+'"></span><div class="dbm">'+(m.rssi ? m.rssi + 'dB' : '—')+'</div></div>').join('')
  const statusLabel = (status) => status === 'success' ? 'play' : (status || '—')
  document.querySelector('#transactions').innerHTML = data.transactions.slice(0, 8).map((t) => '<div class="tx-row"><span class="muted">'+(t.machine_id || '—')+'</span><strong>'+t.member_name+'</strong><span class="muted hide-small">'+(t.phone || '—')+'</span><span class="status-badge '+statusLabel(t.status)+'">'+statusLabel(t.status)+'</span><span class="muted">'+time(t.created_at)+'</span><span class="amount-plus">+'+money(t.amount)+'</span></div>').join('')
  document.querySelector('#members').innerHTML = data.members.slice(0, 8).map((m) => '<tr><td><strong>'+(m.name || 'ไม่ระบุชื่อ')+'</strong></td><td>'+(m.phone || '—')+'</td><td class="muted">'+(m.uid || '—')+'</td><td><span class="tier">'+(m.tier || 'MEMBER')+'</span></td><td>'+money(m.credit)+'</td><td>'+baht.format(Number(m.points || 0))+'</td><td class="good">'+money(m.total_spent)+'</td><td>● Active</td></tr>').join('')
}

document.querySelector('#bars').innerHTML = dailyBars.map(([label, amount, color]) => '<div class="bar-row"><span>'+label+'</span><span class="bar-track"><span class="bar-fill '+color+'" style="width:'+Math.max(28, amount / 69500 * 100)+'%"></span></span><span>'+money(amount)+'</span></div>').join('')
document.querySelector('#legend').innerHTML = legend.map(([label, value, color]) => '<div class="legend-row"><span class="square" style="background:'+color+'"></span><span>'+label+'</span><strong>'+value+'</strong></div>').join('')
document.querySelector('#alerts').innerHTML = alerts.map(([icon, title, tag]) => '<div class="alert-row"><span>'+icon+'</span><div><strong>'+title+'</strong><br><span class="tag">'+tag+'</span></div></div>').join('')
load()
setInterval(load, 15000)
`

const memberJs = `
const app = document.querySelector('#memberApp')
const bahtMember = new Intl.NumberFormat('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const pointMember = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 0 })
const dateMember = new Intl.DateTimeFormat('th-TH', { dateStyle: 'short', timeStyle: 'short' })
function safeGetPhone() {
  try {
    return localStorage.getItem('member_phone') || ''
  } catch {
    return ''
  }
}

function safeSetPhone(phone) {
  try {
    localStorage.setItem('member_phone', phone)
  } catch {
  }
}

function safeClearPhone() {
  try {
    localStorage.removeItem('member_phone')
  } catch {
  }
}

let lastTypedPhone = ''
const state = { phone: safeGetPhone(), data: null, view: 'home' }
window.__memberPhone = state.phone

function amount(value) {
  return '฿' + bahtMember.format(Number(value || 0))
}

function statusText(status) {
  if (status === 'success') return 'play'
  return status || '—'
}

function normalizePhone(value) {
  const thaiDigits = '๐๑๒๓๔๕๖๗๘๙'
  let phone = String(value || '').replace(/[๐-๙]/g, (digit) => String(thaiDigits.indexOf(digit)))
  phone = phone.replace(/[^\\d+]/g, '')
  if (phone.startsWith('+66')) phone = '0' + phone.slice(3)
  if (phone.startsWith('66') && phone.length === 11) phone = '0' + phone.slice(2)
  return phone.replace(/\\D/g, '').slice(0, 10)
}

function setMessage(text, danger = false) {
  const box = document.querySelector('[data-message]')
  if (box) {
    box.textContent = text || ''
    box.className = danger ? 'member-message danger' : 'member-message'
  }
}

function renderLogin(message = '') {
  app.innerHTML = '<section class="member-login-card">' +
    '<p class="member-kicker">เข้าสู่ระบบสมาชิก</p>' +
    '<h2>ดูเครดิต คะแนน และยอด refund</h2>' +
    '<form data-login-form>' +
    '<label class="member-label">หมายเลขโทรศัพท์</label>' +
    '<input class="member-input" name="phone" type="text" inputmode="tel" pattern="[0-9]*" autocomplete="off" autocorrect="off" oninput="window.__memberPhone=this.value" onchange="window.__memberPhone=this.value" placeholder="เช่น 0812345678" value="'+(state.phone || '')+'" />' +
    '<button class="member-primary" type="submit" data-login>เข้าสู่ระบบ</button>' +
    '<p class="member-message '+(message ? 'danger' : '')+'" data-message>'+message+'</p>' +
    '</form>' +
    '</section>'
}

function renderHome() {
  const data = state.data
  const member = data.member
  app.innerHTML = '<section class="member-profile-card">' +
      '<span>ชื่อสมาชิก</span><strong>'+(member.name || 'ไม่ระบุชื่อ')+'</strong><small>'+member.phone+'</small>' +
    '</section>' +
    '<section class="member-balance-card">' +
      '<div class="member-pattern"></div>' +
      '<div class="member-coin">฿</div>' +
      '<div class="member-balance-copy"><span>ยอดเงินคงเหลือ</span><strong>'+amount(member.credit)+'</strong><em>คะแนนสะสม '+pointMember.format(member.points)+' แต้ม</em></div>' +
    '</section>' +
    '<section class="member-refund-row"><span>ยอด refund รวม</span><strong>'+amount(data.refund_total)+'</strong></section>' +
    '<h2 class="member-menu-title">เมนู</h2>' +
    '<section class="member-menu">' +
      menuItem('balance', '฿', 'ยอดเงินคงเหลือ', 'ดูเครดิตปัจจุบัน') +
      menuItem('points', 'P', 'คะแนนสะสม', 'ดูแต้มและสิทธิ์แลกของรางวัล') +
      menuItem('rewards', '+', 'แลกคะแนนสะสมเป็นของรางวัล', 'เลือกของรางวัลจากคะแนนที่มี') +
      menuItem('history', '#', 'ประวัติการใช้งาน', 'รายการล่าสุดของสมาชิก') +
      menuItem('edit', 'i', 'แก้ไขข้อมูลส่วนตัว', 'ชื่อ เบอร์โทร และอีเมล') +
      menuItem('deactivate', '!', 'ปิดการใช้งาน', 'ระงับบัญชีสมาชิกนี้') +
      menuItem('logout', '↗', 'ออกจากระบบ (Log out)', 'กลับไปหน้า login') +
    '</section>' +
    '<section class="member-panel" id="memberPanel"></section>'
  renderPanel(state.view)
}

function menuItem(view, icon, title, subtitle) {
  return '<button class="member-menu-item" data-view="'+view+'"><span class="member-icon">'+icon+'</span><span><strong>'+title+'</strong><small>'+subtitle+'</small></span><b>›</b></button>'
}

function renderPanel(view) {
  state.view = view
  const panel = document.querySelector('#memberPanel')
  if (!panel || !state.data) return
  const member = state.data.member
  if (view === 'balance') {
    panel.innerHTML = '<h3>ยอดเงินคงเหลือ</h3><p class="member-big">'+amount(member.credit)+'</p><p>ยอด refund รวม '+amount(state.data.refund_total)+'</p>'
  } else if (view === 'points') {
    panel.innerHTML = '<h3>คะแนนสะสม</h3><p class="member-big">'+pointMember.format(member.points)+' แต้ม</p><p>ใช้คะแนนเพื่อแลกของรางวัลในเมนูถัดไป</p>'
  } else if (view === 'rewards') {
    panel.innerHTML = '<h3>แลกของรางวัล</h3>' +
      rewardRow('คูปองส่วนลด 10 บาท', 100, member.points) +
      rewardRow('เครื่องดื่มฟรี 1 รายการ', 300, member.points) +
      rewardRow('ของรางวัลพิเศษ', 1000, member.points)
  } else if (view === 'history') {
    panel.innerHTML = '<h3>ประวัติการใช้งาน</h3>' + (state.data.history.length ? state.data.history.map((row) =>
      '<div class="member-history-row"><span><strong>'+statusText(row.status)+'</strong><small>'+(row.machine_id || '—')+' · '+(row.created_at ? dateMember.format(new Date(row.created_at)) : '—')+'</small></span><b>'+amount(row.amount)+'</b></div>'
    ).join('') : '<p>ยังไม่มีประวัติการใช้งาน</p>')
  } else if (view === 'edit') {
    panel.innerHTML = '<h3>แก้ไขข้อมูลส่วนตัว</h3><form class="member-form" data-edit-form>' +
      '<label>ชื่อ</label><input name="name" value="'+(member.name || '')+'" />' +
      '<label>หมายเลขโทรศัพท์</label><input name="new_phone" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" autocorrect="off" value="'+(member.phone || '')+'" />' +
      '<label>อีเมล</label><input name="email" type="email" value="'+(member.email || '')+'" />' +
      '<button class="member-primary" type="submit">บันทึกข้อมูล</button><p class="member-message" data-message></p></form>'
  } else if (view === 'deactivate') {
    panel.innerHTML = '<h3>ปิดการใช้งาน</h3><p>เมื่อต้องการกลับมาใช้งานอีกครั้ง กรุณาติดต่อผู้ดูแลระบบ</p><button class="member-danger-button" data-deactivate>ยืนยันปิดการใช้งาน</button><p class="member-message" data-message></p>'
  } else if (view === 'logout') {
    safeClearPhone()
    state.phone = ''
    state.data = null
    state.view = 'home'
    renderLogin()
  } else {
    panel.innerHTML = ''
  }
}

function rewardRow(title, need, current) {
  const ok = current >= need
  return '<div class="member-reward-row"><span><strong>'+title+'</strong><small>ใช้ '+pointMember.format(need)+' แต้ม</small></span><button '+(ok ? '' : 'disabled')+'>'+(ok ? 'แลก' : 'แต้มไม่พอ')+'</button></div>'
}

async function loadMember(phone) {
  const data = await fetch('/api/member/snapshot?phone=' + encodeURIComponent(phone), { cache: 'no-store' }).then((res) => res.json())
  if (!data.success) throw new Error(data.message || 'ไม่พบข้อมูลสมาชิก')
  state.data = data
  state.phone = data.member.phone
  state.view = 'home'
  safeSetPhone(state.phone)
  renderHome()
}

function setMemberData(data) {
  state.data = data
  state.phone = data.member.phone
  state.view = 'home'
  safeSetPhone(state.phone)
  renderHome()
}

async function submitLogin(form) {
  const formData = new FormData(form)
  const input = form.querySelector('.member-input')
  const activeValue = document.activeElement && document.activeElement.matches && document.activeElement.matches('.member-input')
    ? document.activeElement.value
    : ''
  const rawPhone = formData.get('phone') || input?.value || window.__memberPhone || lastTypedPhone || activeValue || ''
  const phone = normalizePhone(rawPhone)
  if (input) input.value = phone
  if (!phone) {
    setMessage('กรุณากรอกหมายเลขโทรศัพท์', true)
    return
  }
  setMessage('กำลังเข้าสู่ระบบ...')
  try {
    const result = await fetch('/api/member/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ phone }),
    }).then((res) => res.json())
    if (!result.success) throw new Error(result.message || 'เข้าสู่ระบบไม่สำเร็จ')
    setMemberData(result)
  } catch (error) {
    setMessage(error.message, true)
  }
}

app.addEventListener('click', async (event) => {
  const login = event.target.closest('[data-login]')
  const view = event.target.closest('[data-view]')
  const deactivate = event.target.closest('[data-deactivate]')
  if (login) {
    event.preventDefault()
    const form = login.closest('[data-login-form]')
    if (form) await submitLogin(form)
  }
  if (view) renderPanel(view.dataset.view)
  if (deactivate && confirm('ยืนยันปิดการใช้งานบัญชีนี้?')) {
    setMessage('กำลังบันทึก...')
    try {
      const result = await fetch('/api/member/deactivate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ phone: state.phone }),
      }).then((res) => res.json())
      if (!result.success) throw new Error(result.message || 'ปิดการใช้งานไม่สำเร็จ')
      safeClearPhone()
      state.view = 'home'
      renderLogin('บัญชีถูกปิดการใช้งานแล้ว')
    } catch (error) {
      setMessage(error.message, true)
    }
  }
})

app.addEventListener('submit', async (event) => {
  const loginForm = event.target.closest('[data-login-form]')
  if (loginForm) {
    event.preventDefault()
    await submitLogin(loginForm)
    return
  }

  const form = event.target.closest('[data-edit-form]')
  if (!form) return
  event.preventDefault()
  const formData = new FormData(form)
  setMessage('กำลังบันทึก...')
  try {
    const result = await fetch('/api/member/update', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: state.phone,
        name: formData.get('name'),
        new_phone: normalizePhone(formData.get('new_phone')),
        email: formData.get('email'),
      }),
    }).then((res) => res.json())
    if (!result.success) throw new Error(result.message || 'บันทึกไม่สำเร็จ')
    await loadMember(result.member.phone)
    state.view = 'edit'
    renderPanel('edit')
    setMessage('บันทึกข้อมูลแล้ว')
  } catch (error) {
    setMessage(error.message, true)
  }
})

app.addEventListener('input', (event) => {
  if (event.target.matches('.member-input')) {
    lastTypedPhone = event.target.value
    window.__memberPhone = event.target.value
  }
})

app.addEventListener('keyup', (event) => {
  if (event.target.matches('.member-input')) {
    lastTypedPhone = event.target.value
    window.__memberPhone = event.target.value
  }
})

if (state.phone) {
  loadMember(state.phone).catch(() => renderLogin())
} else {
  renderLogin()
}
`

createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://localhost')
    if (url.pathname === '/' || url.pathname === '/kiosk-dashboard') return send(res, 200, html)
    if (url.pathname === '/member' || url.pathname === '/members') return send(res, 200, memberHtml)
    if (url.pathname === '/style.css') return send(res, 200, css, 'text/css; charset=utf-8')
    if (url.pathname === '/dashboard.js') return send(res, 200, js, 'text/javascript; charset=utf-8')
    if (url.pathname === '/member.js') return send(res, 200, memberJs, 'text/javascript; charset=utf-8')
    if (url.pathname === '/api/dashboard/snapshot') return json(res, 200, await snapshot())
    if (url.pathname === '/api/member/login' && req.method === 'POST') {
      const body = await readBody(req)
      const phone = cleanPhone(body.phone)
      if (!phone) return json(res, 400, { success: false, message: 'กรุณากรอกหมายเลขโทรศัพท์' })
      const data = await memberSnapshot(phone)
      if (!data) return json(res, 404, { success: false, message: 'ไม่พบหมายเลขโทรศัพท์นี้ในระบบ' })
      if (!data.member.is_active) return json(res, 403, { success: false, message: 'บัญชีนี้ถูกปิดการใช้งาน' })
      return json(res, 200, { success: true, ...data })
    }
    if (url.pathname === '/api/member/snapshot') {
      const phone = cleanPhone(url.searchParams.get('phone'))
      const data = await memberSnapshot(phone)
      if (!data) return json(res, 404, { success: false, message: 'ไม่พบข้อมูลสมาชิก' })
      if (!data.member.is_active) return json(res, 403, { success: false, message: 'บัญชีนี้ถูกปิดการใช้งาน' })
      return json(res, 200, { success: true, ...data })
    }
    if (url.pathname === '/api/member/update' && req.method === 'POST') {
      const body = await readBody(req)
      const member = await findMemberByPhone(body.phone)
      if (!member) return json(res, 404, { success: false, message: 'ไม่พบข้อมูลสมาชิก' })
      const payload = {
        name: String(body.name || '').trim(),
        phone: cleanPhone(body.new_phone || body.phone),
        email: String(body.email || '').trim(),
        updated_at: new Date().toISOString(),
      }
      const rows = await rest(`members?id=eq.${encodeURIComponent(member.id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      })
      return json(res, 200, { success: true, member: rows[0] || payload })
    }
    if (url.pathname === '/api/member/deactivate' && req.method === 'POST') {
      const body = await readBody(req)
      const member = await findMemberByPhone(body.phone)
      if (!member) return json(res, 404, { success: false, message: 'ไม่พบข้อมูลสมาชิก' })
      await rest(`members?id=eq.${encodeURIComponent(member.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: false, updated_at: new Date().toISOString() }),
      })
      return json(res, 200, { success: true })
    }
    return send(res, 404, 'Not found', 'text/plain; charset=utf-8')
  } catch (error) {
    return json(res, 500, { success: false, error: error.message, message: error.message })
  }
}).listen(3010, '0.0.0.0', () => {
  console.log('Dashboard ready: http://127.0.0.1:3010/kiosk-dashboard')
  console.log('Member app ready: http://127.0.0.1:3010/member')
  console.log('Mobile access: http://<mac-lan-ip>:3010/member')
})
