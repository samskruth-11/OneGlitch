-- The receipt email links to the order's live status page (Step 30): the
-- receipt now carries `orderPath`, '/store/<shop slug>/order/<view_token>'.
-- The webhook adds the site's address in front (site.url in
-- supabase/functions/_shared/site.ts). Everything else is unchanged from
-- 20261211134500_receipt_sent. A function deployed before this change just
-- ignores the extra key, so the order of migration and deploy doesn't matter.
create or replace function public.receipt_for(razorpay_order_id text)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'to', o.customer_email,
    'shop', jsonb_build_object('name', s.name, 'city', s.city),
    'orderId', o.id,
    'orderPath', '/store/' || s.slug || '/order/' || o.view_token,
    'paidAt', p.paid_at,
    'razorpayPaymentId', p.razorpay_payment_id,
    'customer', jsonb_build_object('name', o.customer_name,
                                   'address', d.address),
    'lines', (
      select jsonb_agg(
        jsonb_build_object('name', i.product_name ->> 'en',
                           'quantity', i.qty,
                           'unitPricePaise', i.unit_price_paise)
        order by i.product_name ->> 'en', i.id)
      from public.order_items i
      where i.order_id = o.id
    ),
    'totalPaise', o.total_paise
  )
  from public.payments p
  join public.orders o on o.id = p.order_id
  join public.shops s on s.id = o.shop_id
  join public.deliveries d on d.order_id = o.id
  where p.razorpay_order_id = receipt_for.razorpay_order_id
    and p.status = 'paid'
    and p.paid_at is not null
    and p.receipt_sent_at is null
    and o.customer_email is not null;
$$;
