-- RHT Automation - Phase 2: Initial Supabase Postgres Schema
-- Run this first in Supabase Dashboard -> SQL Editor.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Shared trigger function to maintain updated_at timestamps
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. Registered physical RHT devices (seeded at manufacturing/provisioning time)
CREATE TABLE IF NOT EXISTS public.devices (
  device_id         TEXT PRIMARY KEY,
  product_key_hash  TEXT NOT NULL,
  owner_id          UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  name              TEXT NOT NULL DEFAULT 'RHT Smart Controller',
  hw_model          TEXT,
  fw_version        TEXT,
  status            TEXT NOT NULL DEFAULT 'offline' CHECK (status IN ('online', 'offline')),
  last_seen_at      TIMESTAMPTZ,
  claimed_at        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_devices_owner_id ON public.devices(owner_id);

DROP TRIGGER IF EXISTS trg_devices_updated_at ON public.devices;
CREATE TRIGGER trg_devices_updated_at
  BEFORE UPDATE ON public.devices
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 2. Latest device state (mirrors retained MQTT rht/<device_id>/state)
CREATE TABLE IF NOT EXISTS public.device_states (
  device_id      TEXT PRIMARY KEY REFERENCES public.devices(device_id) ON DELETE CASCADE,
  relays         SMALLINT[] NOT NULL DEFAULT '{0,0,0,0}' CHECK (cardinality(relays) = 4),
  tank_full      BOOLEAN NOT NULL DEFAULT false,
  gas_alert      BOOLEAN NOT NULL DEFAULT false,
  gas_ready      BOOLEAN NOT NULL DEFAULT false,
  muted          BOOLEAN NOT NULL DEFAULT false,
  gas_threshold  INTEGER NOT NULL DEFAULT 800,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_device_states_updated_at ON public.device_states;
CREATE TRIGGER trg_device_states_updated_at
  BEFORE UPDATE ON public.device_states
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 3. User-friendly labels for each of the 4 relay channels
CREATE TABLE IF NOT EXISTS public.device_channels (
  device_id   TEXT NOT NULL REFERENCES public.devices(device_id) ON DELETE CASCADE,
  channel     SMALLINT NOT NULL CHECK (channel BETWEEN 1 AND 4),
  label       TEXT NOT NULL,
  is_motor    BOOLEAN NOT NULL DEFAULT false,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (device_id, channel)
);

DROP TRIGGER IF EXISTS trg_device_channels_updated_at ON public.device_channels;
CREATE TRIGGER trg_device_channels_updated_at
  BEFORE UPDATE ON public.device_channels
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- 4. Time-series telemetry (mirrors MQTT rht/<device_id>/telemetry)
CREATE TABLE IF NOT EXISTS public.device_telemetry (
  id           BIGSERIAL PRIMARY KEY,
  device_id    TEXT NOT NULL REFERENCES public.devices(device_id) ON DELETE CASCADE,
  gas          INTEGER NOT NULL,
  rssi         INTEGER NOT NULL,
  uptime_s     BIGINT NOT NULL,
  heap         INTEGER NOT NULL,
  recorded_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_device_telemetry_device_time
  ON public.device_telemetry(device_id, recorded_at DESC);

-- 5. Safety & lifecycle events (mirrors MQTT rht/<device_id>/event)
CREATE TABLE IF NOT EXISTS public.device_events (
  id          BIGSERIAL PRIMARY KEY,
  device_id   TEXT NOT NULL REFERENCES public.devices(device_id) ON DELETE CASCADE,
  type        TEXT NOT NULL,
  gas         INTEGER,
  reason      TEXT,
  payload     JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_device_events_device_time
  ON public.device_events(device_id, created_at DESC);

-- 6. Expo push tokens per authenticated user
CREATE TABLE IF NOT EXISTS public.push_tokens (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  token       TEXT NOT NULL UNIQUE,
  platform    TEXT NOT NULL CHECK (platform IN ('android', 'ios', 'web')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_push_tokens_user_id ON public.push_tokens(user_id);

DROP TRIGGER IF EXISTS trg_push_tokens_updated_at ON public.push_tokens;
CREATE TRIGGER trg_push_tokens_updated_at
  BEFORE UPDATE ON public.push_tokens
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
