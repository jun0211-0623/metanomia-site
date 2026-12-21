-- Offline lecture registration: seat-limited, paid through Toss.
-- Seats are held for 15 minutes while the buyer is in the payment window.

create table if not exists public.events (
  id text primary key,
  title text not null,
  price integer not null check (price > 0),
  capacity integer not null check (capacity > 0),
  starts_at timestamptz,
  sales_open boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.registrations (
  id uuid primary key default gen_random_uuid(),
  event_id text not null references public.events(id),
  user_id uuid not null references auth.users(id),
  order_id text not null unique,
  amount integer not null,
  status text not null default 'pending' check (status in ('pending','paid','cancelled','expired')),
  hold_until timestamptz not null,
  buyer_email text,
  buyer_name text,
  payment_key text,
  method text,
  paid_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists registrations_one_paid_per_user
  on public.registrations(event_id, user_id) where status = 'paid';

alter table public.events enable row level security;
alter table public.registrations enable row level security;
create policy "events are public" on public.events for select using (true);
create policy "see own registrations" on public.registrations
  for select to authenticated using (auth.uid() = user_id);

-- Seats taken = paid + unexpired holds.
create or replace function public.event_seats(p_event text)
returns table(capacity integer, taken integer, sales_open boolean)
language sql stable security definer set search_path = public as $$
  select e.capacity,
         (select count(*)::int from registrations r
           where r.event_id = e.id
             and (r.status = 'paid' or (r.status = 'pending' and r.hold_until > now()))),
         e.sales_open
  from events e where e.id = p_event;
$$;

-- Server only: hold a seat for this user before opening the payment window.
create or replace function public.reserve_seat(p_event text, p_user uuid, p_order text, p_email text, p_name text)
returns json language plpgsql security definer set search_path = public as $$
declare e events; used int;
begin
  select * into e from events where id = p_event for update;
  if not found then return json_build_object('ok', false, 'error', 'no_event'); end if;
  if not e.sales_open then return json_build_object('ok', false, 'error', 'closed'); end if;
  if exists (select 1 from registrations where event_id = p_event and user_id = p_user and status = 'paid') then
    return json_build_object('ok', false, 'error', 'already_registered');
  end if;
  update registrations set status = 'expired'
   where event_id = p_event and status = 'pending' and (hold_until <= now() or user_id = p_user);
  select count(*) into used from registrations
   where event_id = p_event and (status = 'paid' or (status = 'pending' and hold_until > now()));
  if used >= e.capacity then return json_build_object('ok', false, 'error', 'sold_out'); end if;
  insert into registrations(event_id, user_id, order_id, amount, hold_until, buyer_email, buyer_name)
  values (p_event, p_user, p_order, e.price, now() + interval '15 minutes', p_email, p_name);
  return json_build_object('ok', true, 'orderId', p_order, 'amount', e.price, 'title', e.title);
end $$;

-- Server only: right before charging, make sure the hold is still valid
-- (or a seat is still free if it lapsed) and extend it for the confirm call.
create or replace function public.claim_seat(p_order text, p_user uuid)
returns json language plpgsql security definer set search_path = public as $$
declare r registrations; e events; used int;
begin
  select * into r from registrations where order_id = p_order and user_id = p_user;
  if not found then return json_build_object('ok', false, 'error', 'no_order'); end if;
  if r.status = 'paid' then return json_build_object('ok', false, 'error', 'already_paid'); end if;
  -- A refunded order stays closed; reopening it would erase the refund record.
  if r.status = 'cancelled' then return json_build_object('ok', false, 'error', 'cancelled'); end if;
  select * into e from events where id = r.event_id for update;
  if r.status <> 'pending' or r.hold_until <= now() then
    if exists (select 1 from registrations where event_id = r.event_id and user_id = p_user and status = 'paid') then
      return json_build_object('ok', false, 'error', 'already_registered');
    end if;
    select count(*) into used from registrations
     where event_id = r.event_id and order_id <> p_order
       and (status = 'paid' or (status = 'pending' and hold_until > now()));
    if used >= e.capacity then
      update registrations set status = 'expired' where order_id = p_order;
      return json_build_object('ok', false, 'error', 'sold_out');
    end if;
  end if;
  update registrations set status = 'pending', hold_until = now() + interval '5 minutes' where order_id = p_order;
  return json_build_object('ok', true, 'amount', r.amount, 'title', e.title);
end $$;

create or replace function public.mark_paid(p_order text, p_key text, p_method text, p_paid_at timestamptz)
returns json language plpgsql security definer set search_path = public as $$
begin
  update registrations set status = 'paid', payment_key = p_key, method = p_method, paid_at = p_paid_at
   where order_id = p_order and status = 'pending';
  if not found then
    -- The Toss webhook may have recorded this same payment first; that is a success, not a reason to cancel.
    if exists (select 1 from registrations where order_id = p_order and status = 'paid' and payment_key = p_key) then
      return json_build_object('ok', true, 'already', true);
    end if;
    return json_build_object('ok', false, 'error', 'not_pending');
  end if;
  return json_build_object('ok', true);
end $$;

revoke all on function public.reserve_seat(text, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.claim_seat(text, uuid) from public, anon, authenticated;
revoke all on function public.mark_paid(text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.event_seats(text) to anon, authenticated;
grant execute on function public.reserve_seat(text, uuid, text, text, text), public.claim_seat(text, uuid), public.mark_paid(text, text, text, timestamptz) to service_role;
grant select on public.events to anon, authenticated; grant select on public.registrations to authenticated; grant select, insert, update on public.events, public.registrations to service_role;

-- Refunds (done by staff from the admin page).
alter table public.registrations add column if not exists refunded_amount integer not null default 0;
alter table public.registrations add column if not exists cancel_reason text;

-- Venue shown on the page and in the confirmation email.
alter table public.events add column if not exists venue text;

-- Server only (Toss webhook): Toss reports a completed payment that we have not
-- recorded, e.g. the server stopped between charging and recording. Record it if
-- the hold lapsed but a seat is still free; otherwise the caller cancels the charge.
create or replace function public.settle_paid(p_order text, p_key text, p_method text, p_paid_at timestamptz)
returns json language plpgsql security definer set search_path = public as $$
declare r registrations; e events; used int;
begin
  select * into r from registrations where order_id = p_order;
  if not found then return json_build_object('ok', false, 'error', 'no_order'); end if;
  select * into e from events where id = r.event_id for update;
  select * into r from registrations where order_id = p_order;
  if r.status = 'paid' then
    return json_build_object('ok', r.payment_key = p_key, 'already', true, 'error', case when r.payment_key = p_key then null else 'other_payment' end);
  end if;
  if r.status = 'cancelled' then return json_build_object('ok', false, 'error', 'cancelled'); end if;
  if exists (select 1 from registrations where event_id = r.event_id and user_id = r.user_id and status = 'paid') then
    return json_build_object('ok', false, 'error', 'already_registered');
  end if;
  select count(*) into used from registrations
   where event_id = r.event_id and order_id <> p_order
     and (status = 'paid' or (status = 'pending' and hold_until > now()));
  if used >= e.capacity then return json_build_object('ok', false, 'error', 'sold_out'); end if;
  update registrations set status = 'paid', payment_key = p_key, method = p_method, paid_at = p_paid_at where order_id = p_order;
  return json_build_object('ok', true, 'settled', true);
end $$;
revoke all on function public.settle_paid(text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.settle_paid(text, text, text, timestamptz) to service_role;

-- Day-before reminder email (api/events/remind.js): set once it is sent.
alter table public.registrations add column if not exists reminded_at timestamptz;

-- Toss receipt (card slip) page for the payment, shown in emails and on the lecture page.
alter table public.registrations add column if not exists receipt_url text;
