import { NextResponse } from 'next/server'
import { createServerSupabase } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'

const machineIds = Array.from({ length: 30 }, (_, index) => `VM-${String(index + 1).padStart(2, '0')}`)

function todayStartIso() {
  const now = new Date()
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  return start.toISOString()
}

async function safeQuery<T>(query: PromiseLike<{ data: T | null; error: unknown }>, fallback: T): Promise<T> {
  try {
    const { data, error } = await query
    if (error || data == null) return fallback
    return data
  } catch {
    return fallback
  }
}

export async function GET() {
  const supabase = createServerSupabase()
  const start = todayStartIso()

  const [members, transactions, todayTransactions, machineStatus] = await Promise.all([
    safeQuery(
      supabase
        .from('members')
        .select('id, name, phone, uid, tier, credit, points, total_spent')
        .order('total_spent', { ascending: false })
        .limit(50),
      []
    ),
    safeQuery(
      supabase
        .from('transactions')
        .select('id, machine_id, member_id, phone, amount, status, transaction_ref, created_at')
        .order('created_at', { ascending: false })
        .limit(80),
      []
    ),
    safeQuery(
      supabase
        .from('transactions')
        .select('id, amount, status, created_at')
        .gte('created_at', start)
        .order('created_at', { ascending: false })
        .limit(1000),
      []
    ),
    safeQuery(
      supabase
        .from('machine_status')
        .select('machine_id, zone, status, ip, rssi, updated_at, last_seen')
        .order('machine_id', { ascending: true }),
      []
    ),
  ])

  const memberById = new Map((members as any[]).map((member) => [member.id, member]))
  const latestTransactions = (transactions as any[]).map((item) => {
    const member = item.member_id ? memberById.get(item.member_id) : null
    return {
      ...item,
      member_name: member?.name ?? 'ไม่ระบุชื่อ',
      phone: item.phone ?? member?.phone ?? null,
    }
  })

  const statusById = new Map((machineStatus as any[]).map((item) => [item.machine_id, item]))
  const machines = machineIds.map((id) => {
    const status = statusById.get(id)
    const seen = status?.last_seen || status?.updated_at
    const ageMs = seen ? Date.now() - new Date(seen).getTime() : Number.POSITIVE_INFINITY
    const online = status?.status === 'online' && ageMs < 90_000
    return {
      machine_id: id,
      zone: status?.zone ?? (Number(id.slice(3)) <= 15 ? 'A' : 'B'),
      status: online ? 'online' : 'offline',
      rssi: status?.rssi ?? null,
      ip: status?.ip ?? null,
      last_seen: seen ?? null,
    }
  })

  const todayRows = todayTransactions as any[]
  const successfulToday = todayRows.filter((row) => row.status === 'success' || row.status === 'topup' || row.status === 'buycard')
  const todaySales = successfulToday.reduce((sum, row) => sum + Number(row.amount || 0), 0)

  return NextResponse.json({
    generated_at: new Date().toISOString(),
    metrics: {
      today_sales: todaySales,
      today_transactions: todayRows.length,
      online_machines: machines.filter((machine) => machine.status === 'online').length,
      total_members: (members as any[]).length,
    },
    machines,
    transactions: latestTransactions,
    members,
  })
}
