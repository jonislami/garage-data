-- Quick appointments: book with only a name or a vehicle, without creating a client or a vehicle.
-- What was said on the phone stays on the appointment until it is linked to real profiles.
-- Only adds optional columns; existing appointments and the security rules are unchanged.
alter table public.appointments
  add column if not exists guest_name    text,
  add column if not exists guest_phone   text,
  add column if not exists guest_vehicle text,
  add column if not exists guest_plate   text,
  add column if not exists guest_vin     text,
  add column if not exists guest_engine  text;

notify pgrst, 'reload schema';
