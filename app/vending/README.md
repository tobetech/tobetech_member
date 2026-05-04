# แอปซื้อจากตู้กด (QR ประจำตัว)

## การทำงาน

1. **ผู้ใช้** Login ด้วย Supabase (อีเมล/รหัสผ่าน) แล้วเข้าไปที่หน้า **ซื้อจากตู้กด** (`/vending`)
2. หน้าแสดง **QR Code ประจำตัว** (มี `userId` ใน QR)
3. **ตู้กด** อ่าน QR → ได้ข้อมูล `userId` → เรียก API ยืนยันผู้ใช้
4. ถ้าถูกต้อง ตู้จ่ายสินค้า แล้วเรียก **Webhook** ส่งข้อมูลการซื้อกลับมา
5. แอปบันทึกลง Supabase และแสดงใน **ประวัติการซื้อ** (อัปเดตแบบ realtime)

## ตั้งค่า

### 1. Supabase

- รัน SQL ใน `supabase/vending_migrations.sql` ผ่าน Supabase Dashboard → SQL Editor

### 2. Environment

ใน `.env.local` ต้องมี:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` — ใช้ใน API สำหรับ validate user และรับ webhook (หาจาก Supabase → Settings → API)

## API สำหรับตู้กด

### ยืนยันผู้ใช้ (หลังสแกน QR)

```http
POST /api/vending/validate
Content-Type: application/json

{ "userId": "<uuid จาก QR>" }
```

ตอบกลับถ้าถูกต้อง: `{ "success": true, "userId", "email?" }`

### ส่ง Webhook (หลังจ่ายสินค้า)

```http
POST /api/webhook/vending
Content-Type: application/json

{
  "userId": "<uuid>",
  "machineId": "ตู้หมายเลข 1",
  "productId": "A01",
  "productName": "น้ำอัดลม",
  "amount": 15
}
```

ตอบกลับ: `{ "ok": true, "transactionId", "createdAt" }`

## หน้าแอป

- `/login` — เข้าสู่ระบบ / สมัครสมาชิก
- `/vending` — แสดง QR ประจำตัว + ประวัติการซื้อจากตู้กด
- `/dashboard` — Dashboard ยอดขาย (เดิม)
