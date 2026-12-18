-- Example: Provision a physical device so it can be claimed with its product key.
-- Replace 'CHANGE-ME-DEV-PRODUCT-KEY' with your own strong product key before running.
-- Note: pgcrypto is installed in the `extensions` schema on Supabase by default.

INSERT INTO public.devices (device_id, product_key_hash, name)
VALUES (
  'rht-dev-001',
  encode(extensions.digest('CHANGE-ME-DEV-PRODUCT-KEY', 'sha256'), 'hex'),
  'Home Controller 01'
)
ON CONFLICT (device_id) DO NOTHING;

INSERT INTO public.device_states (device_id)
VALUES ('rht-dev-001')
ON CONFLICT (device_id) DO NOTHING;

INSERT INTO public.device_channels (device_id, channel, label, is_motor)
VALUES
  ('rht-dev-001', 1, 'Light', false),
  ('rht-dev-001', 2, 'Fan', false),
  ('rht-dev-001', 3, 'Water Motor', true),
  ('rht-dev-001', 4, 'Socket', false)
ON CONFLICT (device_id, channel) DO NOTHING;
