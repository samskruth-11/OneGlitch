-- Step 29a: record_razorpay_event, how the Razorpay webhook changes the
-- database (SPEC §7, hard part 2: "marks the order paid exactly once").
--
-- The Edge Function razorpay-webhook checks Razorpay's signature, then calls
-- this with the event's id, type, Razorpay order id, payment id and amount.
-- In one transaction, in order:
--   1. Insert the event id into webhook_events. Already there → 'duplicate',
--      nothing else happens (Razorpay retries deliveries, so the same event
--      can arrive twice).
--   2. Find our payments row by its Razorpay order id. None → 'unknown_order'
--      (the event is kept, so it isn't retried forever).
--   3. payment.captured: the amount must equal the row's amount, else
--      'amount_mismatch' (kept for a person to look at; nothing changes).
--      Then the row becomes paid with the payment id → 'paid'. Already paid
--      → 'paid' too, unchanged.
--   4. payment.failed: a row still 'created' becomes 'failed' → 'failed'.
--      A later success on the same Razorpay order (a retry in the window)
--      still turns it paid; a late failure never undoes a payment
--      → 'unchanged'.
--   5. Any other event type → 'ignored' (kept, so it's not retried).
-- Because it's one transaction, an event is never marked handled unless its
-- change was saved: if the update fails, the insert of step 1 is undone too
-- and Razorpay's retry tries again.
--
-- security invoker: runs with the caller's rights. Only service_role may
-- call it; it already has insert on webhook_events and select and update on
-- payments (Step 26).

create function public.record_razorpay_event(
  event_id text,
  event_type text,
  razorpay_order_id text,
  razorpay_payment_id text,
  amount_paise integer
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_payment public.payments;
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
  if not found then
    return 'unknown_order';
  end if;

  if event_type = 'payment.captured' then
    if v_payment.status = 'paid' then
      return 'paid';
    end if;
    if record_razorpay_event.amount_paise is distinct from v_payment.amount_paise
    then
      return 'amount_mismatch';
    end if;
    update public.payments p
    set status = 'paid',
        razorpay_payment_id = record_razorpay_event.razorpay_payment_id
    where p.id = v_payment.id;
    return 'paid';
  end if;

  -- payment.failed
  if v_payment.status <> 'created' then
    return 'unchanged';
  end if;
  update public.payments p set status = 'failed' where p.id = v_payment.id;
  return 'failed';
end;
$$;

-- Only the server side may record events: the public API roles can't call it.
revoke all on function
  public.record_razorpay_event(text, text, text, text, integer)
  from public, anon, authenticated;
grant execute on function
  public.record_razorpay_event(text, text, text, text, integer)
  to service_role;
