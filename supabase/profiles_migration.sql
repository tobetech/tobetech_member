-- ตารางโปรไฟล์สมาชิก: ยอดเงินคงเหลือ และคะแนนสะสม
-- รันใน Supabase SQL Editor หลัง vending_migrations.sql

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  balance numeric not null default 0,
  points integer not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can read own profile"
  on public.profiles for select
  using (auth.uid() = user_id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = user_id);

-- สร้างแถวโปรไฟล์อัตโนมัติเมื่อสมัครสมาชิกใหม่
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (user_id)
  values (new.id);
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- สำหรับ user ที่มีอยู่แล้ว: สร้าง profile ให้ถ้ายังไม่มี (รันครั้งเดียว)
insert into public.profiles (user_id)
select id from auth.users
where not exists (select 1 from public.profiles p where p.user_id = auth.users.id);
