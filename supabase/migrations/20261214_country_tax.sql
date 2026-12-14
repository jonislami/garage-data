-- Per-business tax country (Kosovo stays the default) and French invoice details.
-- Additive only: existing garages, clients and invoices keep working exactly as before.
-- Run once in Supabase: Dashboard -> SQL Editor -> paste -> Run. Safe to run again.

alter table public.workshops
  add column if not exists tax_country    text    not null default 'XK',
  add column if not exists vat_franchise  boolean not null default false, -- France: "franchise en base de TVA"
  add column if not exists siren          text,
  add column if not exists siret          text,
  add column if not exists legal_mentions text;                          -- France: legal form, capital, RCS/RM

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'workshops_tax_country_check') then
    alter table public.workshops add constraint workshops_tax_country_check check (tax_country in ('XK', 'FR'));
  end if;
end $$;

-- French business clients: SIREN on the invoice
alter table public.clients add column if not exists siren text;

-- Tax rules an invoice was created under. NULL = created before this change (Kosovo layout),
-- so switching a garage to France never changes its existing invoices.
alter table public.services add column if not exists tax_regime text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'services_tax_regime_check') then
    alter table public.services add constraint services_tax_regime_check check (tax_regime in ('XK', 'FR', 'FR_FRANCHISE'));
  end if;
end $$;
