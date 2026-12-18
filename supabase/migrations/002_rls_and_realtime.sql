-- RHT Automation - Phase 2: Row-Level Security (RLS) & Realtime Publication
-- Run this right after 001_initial_schema.sql in Supabase SQL Editor.

-- Enable RLS on every table
ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_telemetry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.device_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;

-- Explicit table & column grants (required when tables are created via SQL)
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Backend (service_role / sb_secret_*) needs full table & sequence access
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- Authenticated app users get only RLS-protected safe columns (never product_key_hash)
REVOKE ALL ON public.devices FROM anon, authenticated;
GRANT SELECT (
  device_id,
  owner_id,
  name,
  hw_model,
  fw_version,
  status,
  last_seen_at,
  claimed_at,
  created_at,
  updated_at
) ON public.devices TO authenticated;
GRANT UPDATE (name) ON public.devices TO authenticated;

GRANT SELECT ON public.device_states TO authenticated;
GRANT SELECT ON public.device_channels TO authenticated;
GRANT UPDATE (label) ON public.device_channels TO authenticated;
GRANT SELECT ON public.device_telemetry TO authenticated;
GRANT SELECT ON public.device_events TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_tokens TO authenticated;

-- 1. devices: owners can view and rename their own devices
DROP POLICY IF EXISTS "devices_select_own" ON public.devices;
CREATE POLICY "devices_select_own"
  ON public.devices
  FOR SELECT
  TO authenticated
  USING (owner_id = auth.uid());

DROP POLICY IF EXISTS "devices_update_own" ON public.devices;
CREATE POLICY "devices_update_own"
  ON public.devices
  FOR UPDATE
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

-- 2. device_states: owners can read live state of their devices
DROP POLICY IF EXISTS "device_states_select_own" ON public.device_states;
CREATE POLICY "device_states_select_own"
  ON public.device_states
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.devices d
      WHERE d.device_id = device_states.device_id
        AND d.owner_id = auth.uid()
    )
  );

-- 3. device_channels: owners can read and rename channel labels
DROP POLICY IF EXISTS "device_channels_select_own" ON public.device_channels;
CREATE POLICY "device_channels_select_own"
  ON public.device_channels
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.devices d
      WHERE d.device_id = device_channels.device_id
        AND d.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "device_channels_update_own" ON public.device_channels;
CREATE POLICY "device_channels_update_own"
  ON public.device_channels
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.devices d
      WHERE d.device_id = device_channels.device_id
        AND d.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.devices d
      WHERE d.device_id = device_channels.device_id
        AND d.owner_id = auth.uid()
    )
  );

-- 4. device_telemetry: owners can read telemetry history
DROP POLICY IF EXISTS "device_telemetry_select_own" ON public.device_telemetry;
CREATE POLICY "device_telemetry_select_own"
  ON public.device_telemetry
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.devices d
      WHERE d.device_id = device_telemetry.device_id
        AND d.owner_id = auth.uid()
    )
  );

-- 5. device_events: owners can read safety & lifecycle events
DROP POLICY IF EXISTS "device_events_select_own" ON public.device_events;
CREATE POLICY "device_events_select_own"
  ON public.device_events
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.devices d
      WHERE d.device_id = device_events.device_id
        AND d.owner_id = auth.uid()
    )
  );

-- 6. push_tokens: users manage only their own push tokens
DROP POLICY IF EXISTS "push_tokens_select_own" ON public.push_tokens;
CREATE POLICY "push_tokens_select_own"
  ON public.push_tokens
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "push_tokens_insert_own" ON public.push_tokens;
CREATE POLICY "push_tokens_insert_own"
  ON public.push_tokens
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "push_tokens_update_own" ON public.push_tokens;
CREATE POLICY "push_tokens_update_own"
  ON public.push_tokens
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "push_tokens_delete_own" ON public.push_tokens;
CREATE POLICY "push_tokens_delete_own"
  ON public.push_tokens
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

-- Enable Supabase Realtime on tables the mobile app subscribes to
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'devices'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.devices;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'device_states'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.device_states;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'device_channels'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.device_channels;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'device_events'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.device_events;
  END IF;
END;
$$;
