import { NextResponse } from 'next/server'

export async function POST() {
  return NextResponse.json({
    ok: false,
    message: 'This standalone dashboard does not handle vending webhooks.',
  }, { status: 410 })
}
