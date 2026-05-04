import { NextResponse } from 'next/server'
import { updateMemberProfile } from '@/lib/member-service'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}))
    const member = await updateMemberProfile({
      phone: body.phone,
      name: body.name,
      new_phone: body.new_phone,
      email: body.email,
    })

    if (!member) {
      return NextResponse.json({ success: false, message: 'ไม่พบข้อมูลสมาชิก' }, { status: 404 })
    }

    return NextResponse.json({ success: true, member })
  } catch (error) {
    return NextResponse.json(
      { success: false, message: error instanceof Error ? error.message : 'Update failed' },
      { status: 500 },
    )
  }
}
