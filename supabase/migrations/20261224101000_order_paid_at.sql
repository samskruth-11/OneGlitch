-- Paid time from Razorpay's capture, on the order itself.
--
-- What changes:
--   1. payments.paid_at was stamped with now() when the webhook ran: a late
--      or retried delivery moved it. It now comes from the payment.captured
--      event's own created_at (Unix seconds; Razorpay's payment entity has
--      no capture time of its own, only when the payment was created, so the
--      event's time is the capture's). The webhook passes it as captured_at.
--      Missing (an event without it) → now(). Later than now() (a clock
--      ahead) → now().
--   2. orders.paid_at: a copy of the payment's, so the orders board can list
--      a shop's paid orders by when they were paid with one index
--      (shop_id, paid_at desc, id desc). payments has no shop_id. The copy is
--      made by a trigger on payments, so every way a payment gets its paid
--      time (the webhook, the demo seed) fills it; nothing else writes it.
--   3. Once set, a paid time never changes (a trigger on both tables): a
--      redelivered or second capture can't move it. A paid payment must
--      have one (a check on payments).
--   4. Backfill: orders get their payment's paid time. Two paid payments on
--      the live database had none (paid on 11 Dec 2026, before paid_at
--      existed); each gets the time of the one payment.captured event
--      received within two minutes after its row was made, and the row's own
--      time if there isn't exactly one.
--
-- record_razorpay_event: everything from 20261224100000_unmatched_payment_events
-- plus captured_at. A new parameter changes the function's signature, so the
-- old one is dropped and the grants made again. captured_at has a default,
-- so a caller with the old five arguments still works.

-- 3. One paid time per row, for good.
create function public.keep_paid_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if old.paid_at is not null and new.paid_at is distinct from old.paid_at then
    raise exception 'A paid time can''t change once it is set.'
      using errcode = 'P0001', hint = 'paid_at_is_final';
  end if;
  return new;
end;
$$;

create trigger payments_keep_paid_at
  before update of paid_at on public.payments
  for each row execute function public.keep_paid_at();

-- 4a. The two payments paid before paid_at existed.
update public.payments p
set paid_at = coalesce(
  (select min(e.received_at)
   from public.webhook_events e
   where e.type = 'payment.captured'
     and e.received_at between p.created_at and p.created_at + interval '2 minutes'
   having count(*) = 1),
  p.created_at)
where p.status = 'paid' and p.paid_at is null;

-- From now on the table holds it too: a paid row always has its paid time
-- (the board sorts by it, the receipt shows it).
alter table public.payments
  add constraint payments_paid_has_paid_at
    check (status <> 'paid' or paid_at is not null);

-- 2. The order's copy.
alter table public.orders add column paid_at timestamptz;

-- 4b. Backfill before the trigger below exists.
update public.orders o
set paid_at = p.paid_at
from public.payments p
where p.order_id = o.id and p.status = 'paid';

create trigger orders_keep_paid_at
  before update of paid_at on public.orders
  for each row execute function public.keep_paid_at();

-- A shop's paid orders, newest paid first, id as the tie-breaker: the
-- board's keyset paging. Partial: only paid orders have a paid time, so the
-- query says `paid_at is not null` (which is what "paid" means) to use it.
create index orders_shop_id_paid_at_id_idx
  on public.orders (shop_id, paid_at desc, id desc)
  where paid_at is not null;

-- security definer: service_role may insert orders but not update them
-- (orders are records), and this trigger is the only writer of paid_at. It
-- fills an empty paid_at on one order and does nothing else.
create function public.copy_paid_at_to_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.orders o
  set paid_at = new.paid_at
  where o.id = new.order_id and o.paid_at is null;
  return null;
end;
$$;

create trigger payments_copy_paid_at_to_order
  after insert or update of paid_at on public.payments
  for each row
  when (new.paid_at is not null)
  execute function public.copy_paid_at_to_order();

revoke all on function public.keep_paid_at(), public.copy_paid_at_to_order()
  from public, anon, authenticated, service_role;

-- Shop members read it with the board's other order columns.
grant select (paid_at) on public.orders to authenticated;

-- 1. record_razorpay_event with the capture time.
drop function public.record_razorpay_event(text, text, text, text, integer);

create function public.record_razorpay_event(
  event_id text,
  event_type text,
  razorpay_order_id text,
  razorpay_payment_id text,
  amount_paise integer,
  captured_at timestamptz default null
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_payment public.payments;
  v_reason text;
begin
  insert into public.webhook_events (event_id, type)
  values (record_razorpay_event.event_id, event_type)
  on conflict do nothing;
  if not found then
    return 'duplicate';
  end if;

  if event_type not in ('payment.captured', 'payment.failed') then
    return 'ignored';
  end if;

  select p.* into v_payment
  from public.payments p
  where p.razorpay_order_id = record_razorpay_event.razorpay_order_id
  for update;

  if event_type = 'payment.captured' then
    v_reason := case
      when v_payment.id is null then 'unknown_order'
      when v_payment.status = 'paid'
        and v_payment.razorpay_payment_id
            is distinct from record_razorpay_event.razorpay_payment_id
        then 'second_payment'
      when v_payment.status = 'paid' then null
      when record_razorpay_event.amount_paise
           is distinct from v_payment.amount_paise
        then 'amount_mismatch'
    end;
    if v_reason is not null then
      insert into public.unmatched_payment_events
        (event_id, event_type, reason, razorpay_order_id, razorpay_payment_id,
         amount_paise, payment_id, expected_paise)
      values
        (record_razorpay_event.event_id, event_type, v_reason,
         record_razorpay_event.razorpay_order_id,
         record_razorpay_event.razorpay_payment_id,
         record_razorpay_event.amount_paise, v_payment.id,
         v_payment.amount_paise)
      on conflict do nothing;
      return v_reason;
    end if;
    if v_payment.status = 'paid' then
      return 'paid';
    end if;
    -- The order's copy follows (copy_paid_at_to_order).
    update public.payments p
    set status = 'paid',
        razorpay_payment_id = record_razorpay_event.razorpay_payment_id,
        paid_at = coalesce(p.paid_at,
                           least(coalesce(record_razorpay_event.captured_at,
                                          now()),
                                 now()))
    where p.id = v_payment.id;
    return 'paid';
  end if;

  -- payment.failed
  if v_payment.id is null then
    return 'unknown_order';
  end if;
  if v_payment.status <> 'created' then
    return 'unchanged';
  end if;
  update public.payments p set status = 'failed' where p.id = v_payment.id;
  return 'failed';
end;
$$;

revoke all on function
  public.record_razorpay_event(text, text, text, text, integer, timestamptz)
  from public, anon, authenticated;
grant execute on function
  public.record_razorpay_event(text, text, text, text, integer, timestamptz)
  to service_role;
