-- One row per Stripe payment in the money list. Run before deploying the
-- stripe-webhook change that writes to finance_payments (it relies on this index).
create unique index if not exists finance_payments_ref_key on public.finance_payments (ref);
