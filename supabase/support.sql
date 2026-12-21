-- Customer inquiries from the support page. Server-only table: the API writes
-- with the secret key, staff read it through api/support/admin.js.
-- Kept 3 years (소비자의 불만 또는 분쟁처리에 관한 기록, 전자상거래법 시행령 제6조).

create table if not exists public.inquiries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  email text not null,
  name text,
  category text not null check (category in ('payment','refund','receipt','transfer','account','other')),
  order_id text,
  message text not null check (char_length(message) between 5 and 3000),
  status text not null default 'open' check (status in ('open','answered','closed')),
  staff_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists inquiries_created on public.inquiries(created_at desc);
create index if not exists inquiries_user on public.inquiries(user_id, created_at desc);

alter table public.inquiries enable row level security;
-- No policies: the publishable key cannot read or write this table.
-- New tables get no grants in this project, so give the server role what the API needs.
grant select, insert, update on public.inquiries to service_role;
