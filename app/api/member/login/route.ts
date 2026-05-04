import { NextResponse } from 'next/server'
import { cleanPhone, getMemberSnapshot } from '@/lib/member-service'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}))
    const phone = cleanPhone(body.phone)
    if (!phone) {
      return NextResponse.json({ success: false, message: 'กรุณากรอกหมายเลขโทรศัพท์' }, { status: 400 })
    }

    const data = await getMemberSnapshot(phone)
    if (!data) {
      return NextResponse.json({ success: false, message: 'ไม่พบหมายเลขโทรศัพท์นี้ในระบบ' }, { status: 404 })
    }
    if (!data.member.is_active) {
      return NextResponse.json({ success: false, message: 'บัญชีนี้ถูกปิดการใช้งาน' }, { status: 403 })
    }

    return NextResponse.json({ success: true, ...data })
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : 'Login failed' },
      { status: 500 },
    )
  }
}
