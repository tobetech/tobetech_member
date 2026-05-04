import { NextResponse } from 'next/server'
import { deactivateMember } from '@/lib/member-service'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}))
    const ok = await deactivateMember(body.phone)
    if (!ok) {
      return NextResponse.json({ success: false, message: 'ไม่พบข้อมูลสมาชิก' }, { status: 404 })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : 'Deactivate failed' },
      { status: 500 },
    )
  }
}
