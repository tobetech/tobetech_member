'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { FiLock, FiMail } from 'react-icons/fi'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const signIn = async () => {
    setLoading(true)
    setError('')
    router.push('/kiosk-dashboard')
  }

  return (
    <main className="min-h-screen bg-[#f6f5f1] px-6 py-10 text-[#191916]">
      <div className="mx-auto max-w-[1180px] overflow-hidden rounded-2xl border border-[#dedbd4] bg-white shadow-sm">
        <div className="grid min-h-[680px] grid-cols-1 lg:grid-cols-[1.15fr_0.85fr]">
          <section className="bg-[#f6f5f1] p-10">
            <div className="flex items-center justify-between">
              <h1 className="text-2xl font-black">TobeTech Vending</h1>
              <span className="rounded-full border border-green-200 bg-green-50 px-4 py-2 text-sm font-black text-green-700">● Live Ready</span>
            </div>

            <div className="mt-12 grid grid-cols-2 gap-5">
              <PreviewCard title="ยอดขายวันนี้" value="฿53,310" helper="+12.4%" />
              <PreviewCard title="เครื่อง Online" value="28" helper="28/30" />
              <PreviewWide />
            </div>
          </section>

          <section className="flex items-center justify-center p-10">
            <div className="w-full max-w-md">
              <p className="text-sm font-black uppercase tracking-[0.18em] text-[#68665f]">Operations Dashboard</p>
              <h2 className="mt-3 text-4xl font-black">เข้าสู่ระบบ</h2>
              <p className="mt-3 font-semibold text-[#68665f]">สำหรับดูรายงานเครื่องตู้, สมาชิก, เติมเงิน และรายการล่าสุด</p>

              <div className="mt-9 space-y-5">
                <label className="block">
                  <span className="text-sm font-black text-[#68665f]">อีเมล</span>
                  <div className="mt-2 flex items-center gap-3 rounded-xl border border-[#dedbd4] bg-white px-4 py-4">
                    <FiMail className="text-[#68665f]" />
                    <input
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      className="w-full bg-transparent font-semibold outline-none"
                      autoComplete="email"
                    />
                  </div>
                </label>

                <label className="block">
                  <span className="text-sm font-black text-[#68665f]">รหัสผ่าน</span>
                  <div className="mt-2 flex items-center gap-3 rounded-xl border border-[#dedbd4] bg-white px-4 py-4">
                    <FiLock className="text-[#68665f]" />
                    <input
                      type="password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') signIn()
                      }}
                      className="w-full bg-transparent font-semibold outline-none"
                      autoComplete="current-password"
                    />
                  </div>
                </label>

                {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-600">{error}</div>}

                <button
                  onClick={signIn}
                  disabled={loading}
                  className="w-full rounded-xl bg-[#191916] px-5 py-4 text-lg font-black text-white transition hover:bg-black disabled:opacity-60"
                >
                  {loading ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ Dashboard'}
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>
    </main>
  )
}

function PreviewCard({ title, value, helper }: { title: string; value: string; helper: string }) {
  return (
    <div className="rounded-2xl border border-[#dedbd4] bg-white p-6 shadow-sm">
      <div className="text-sm font-black text-green-600">{helper}</div>
      <div className="mt-8 text-4xl font-black">{value}</div>
      <div className="mt-2 font-bold text-[#68665f]">{title}</div>
    </div>
  )
}

function PreviewWide() {
  const cells = Array.from({ length: 30 }, (_, index) => index + 1)
  return (
    <div className="col-span-2 rounded-2xl border border-[#dedbd4] bg-white shadow-sm">
      <div className="border-b border-[#dedbd4] px-6 py-5 text-lg font-black">สถานะเครื่องทั้งหมด</div>
      <div className="grid grid-cols-6">
        {cells.map((cell) => (
          <div key={cell} className="border-b border-r border-[#dedbd4] p-4 text-center text-xs font-black text-[#68665f]">
            VM-{String(cell).padStart(2, '0')}
            <span className={`mx-auto mt-2 block h-3 w-3 rounded-full ${cell === 7 || cell === 15 || cell === 22 ? 'bg-orange-500' : 'bg-green-500'}`} />
          </div>
        ))}
      </div>
    </div>
  )
}
