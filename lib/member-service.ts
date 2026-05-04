import { createServerSupabase } from './supabase-server'

const THAI_DIGITS = '๐๑๒๓๔๕๖๗๘๙'

export function cleanPhone(value: unknown) {
  const raw = String(value || '').replace(/[๐-๙]/g, (digit) => String(THAI_DIGITS.indexOf(digit)))
  let phone = raw.replace(/[^\d+]/g, '').trim()
  if (phone.startsWith('+66')) phone = `0${phone.slice(3)}`
  if (phone.startsWith('66') && phone.length === 11) phone = `0${phone.slice(2)}`
  return phone.replace(/\D/g, '').slice(0, 10)
}

async function findMemberByPhone(phone: string) {
  const supabase = createServerSupabase()
  const { data, error } = await supabase
    .from('members')
    .select('*')
    .eq('phone', cleanPhone(phone))
    .limit(1)
    .maybeSingle()

  if (error) throw new Error(error.message)
  return data
}

export async function getMemberSnapshot(phone: string) {
  const supabase = createServerSupabase()
  const member = await findMemberByPhone(phone)
  if (!member) return null

  const memberPhone = cleanPhone(member.phone || phone)
  const [byPhone, byMember] = await Promise.all([
    supabase
      .from('transactions')
      .select('*')
      .eq('phone', memberPhone)
      .order('created_at', { ascending: false })
      .limit(80),
    supabase
      .from('transactions')
      .select('*')
      .eq('member_id', member.id)
      .order('created_at', { ascending: false })
      .limit(80),
  ])

  if (byPhone.error) throw new Error(byPhone.error.message)
  if (byMember.error) throw new Error(byMember.error.message)

  const merged = new Map<string, any>()
  for (const row of [...(byPhone.data || []), ...(byMember.data || [])]) {
    merged.set(row.id || `${row.created_at}-${row.amount}-${row.status}`, row)
  }

  const history = Array.from(merged.values()).sort(
    (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime(),
  )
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

export async function updateMemberProfile(params: {
  phone: string
  name?: string
  new_phone?: string
  email?: string
}) {
  const supabase = createServerSupabase()
  const member = await findMemberByPhone(params.phone)
  if (!member) return null

  const payload = {
    name: String(params.name || '').trim(),
    phone: cleanPhone(params.new_phone || params.phone),
    email: String(params.email || '').trim(),
    updated_at: new Date().toISOString(),
  }

  const { data, error } = await supabase
    .from('members')
    .update(payload)
    .eq('id', member.id)
    .select('*')
    .single()

  if (error) throw new Error(error.message)
  return data
}

export async function deactivateMember(phone: string) {
  const supabase = createServerSupabase()
  const member = await findMemberByPhone(phone)
  if (!member) return false

  const { error } = await supabase
    .from('members')
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq('id', member.id)

  if (error) throw new Error(error.message)
  return true
}
