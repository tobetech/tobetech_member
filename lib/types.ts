export type MachineStatus = {
  machine_id: string
  zone?: string | null
  status?: string | null
  ip?: string | null
  rssi?: number | null
  updated_at?: string | null
  last_seen?: string | null
}

export type DashboardTransaction = {
  id: string
  machine_id: string | null
  member_id: string | null
  phone: string | null
  amount: number | null
  status: string | null
  transaction_ref: string | null
  created_at: string | null
}

export type Member = {
  id: string
  name: string | null
  phone: string | null
  uid: string | null
  tier: string | null
  credit: number | null
  points: number | null
  total_spent: number | null
}
