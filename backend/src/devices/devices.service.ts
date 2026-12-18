import { createHash, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { MqttBridgeService } from '../mqtt-bridge/mqtt-bridge.service';
import { SupabaseService } from '../supabase/supabase.service';
import { ClaimDeviceDto } from './dto/claim-device.dto';
import { DeviceCfgDto } from './dto/device-cfg.dto';
import { DeviceCmdDto } from './dto/device-cmd.dto';

const DEVICE_PUBLIC_COLUMNS =
  'device_id, owner_id, name, hw_model, fw_version, status, last_seen_at, claimed_at, created_at, updated_at';

const DEFAULT_CHANNELS = [
  { channel: 1, label: 'Light', is_motor: false },
  { channel: 2, label: 'Fan', is_motor: false },
  { channel: 3, label: 'Water Motor', is_motor: true },
  { channel: 4, label: 'Socket', is_motor: false },
];

export function hashProductKey(productKey: string): string {
  return createHash('sha256').update(productKey.trim(), 'utf8').digest('hex');
}

export function timingSafeHashEquals(aHex: string, bHex: string): boolean {
  const aBuf = Buffer.from(aHex.toLowerCase(), 'utf8');
  const bBuf = Buffer.from(bHex.toLowerCase(), 'utf8');
  if (aBuf.length !== bBuf.length) {
    return false;
  }
  return timingSafeEqual(aBuf, bBuf);
}

@Injectable()
export class DevicesService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly mqttBridge: MqttBridgeService,
  ) {}

  async claimDevice(userId: string, dto: ClaimDeviceDto) {
    const deviceId = dto.deviceId.trim();
    const { data: existing, error: fetchErr } = await this.supabase.admin
      .from('devices')
      .select('device_id, product_key_hash, owner_id')
      .eq('device_id', deviceId)
      .maybeSingle();

    if (fetchErr) {
      throw new InternalServerErrorException(fetchErr.message);
    }
    if (!existing) {
      throw new NotFoundException(`Device "${deviceId}" not found`);
    }
    if (existing.owner_id !== null) {
      throw new ConflictException(`Device "${deviceId}" is already claimed`);
    }

    const incomingHash = hashProductKey(dto.productKey);
    if (!timingSafeHashEquals(incomingHash, existing.product_key_hash)) {
      throw new ForbiddenException('Invalid product key');
    }

    const updateBody: Record<string, unknown> = {
      owner_id: userId,
      claimed_at: new Date().toISOString(),
    };
    if (dto.name?.trim()) {
      updateBody.name = dto.name.trim();
    }

    const { data: claimed, error: updateErr } = await this.supabase.admin
      .from('devices')
      .update(updateBody)
      .eq('device_id', deviceId)
      .is('owner_id', null)
      .select(DEVICE_PUBLIC_COLUMNS)
      .maybeSingle();

    if (updateErr) {
      throw new InternalServerErrorException(updateErr.message);
    }
    if (!claimed) {
      throw new ConflictException(`Device "${deviceId}" was claimed by another user`);
    }

    // Ensure state & default 4 channel labels exist
    await this.supabase.admin
      .from('device_states')
      .upsert({ device_id: deviceId }, { onConflict: 'device_id', ignoreDuplicates: true });

    await this.supabase.admin.from('device_channels').upsert(
      DEFAULT_CHANNELS.map((ch) => ({ device_id: deviceId, ...ch })),
      { onConflict: 'device_id,channel', ignoreDuplicates: true },
    );

    return this.getOwnedDevice(userId, deviceId);
  }

  async unclaimDevice(userId: string, deviceId: string): Promise<{ ok: true }> {
    await this.assertOwnedDevice(userId, deviceId);

    const { error } = await this.supabase.admin
      .from('devices')
      .update({ owner_id: null, claimed_at: null })
      .eq('device_id', deviceId)
      .eq('owner_id', userId);

    if (error) {
      throw new InternalServerErrorException(error.message);
    }
    return { ok: true };
  }

  async listOwnedDevices(userId: string) {
    const { data, error } = await this.supabase.admin
      .from('devices')
      .select(
        `${DEVICE_PUBLIC_COLUMNS}, device_states(*), device_channels(channel, label, is_motor, updated_at)`,
      )
      .eq('owner_id', userId)
      .order('created_at', { ascending: true });

    if (error) {
      throw new InternalServerErrorException(error.message);
    }

    return (data ?? []).map((row) => this.normalizeDeviceRow(row));
  }

  async getOwnedDevice(userId: string, deviceId: string) {
    const { data, error } = await this.supabase.admin
      .from('devices')
      .select(
        `${DEVICE_PUBLIC_COLUMNS}, device_states(*), device_channels(channel, label, is_motor, updated_at)`,
      )
      .eq('device_id', deviceId)
      .eq('owner_id', userId)
      .maybeSingle();

    if (error) {
      throw new InternalServerErrorException(error.message);
    }
    if (!data) {
      throw new NotFoundException(`Device "${deviceId}" not found`);
    }
    return this.normalizeDeviceRow(data);
  }

  async renameDevice(userId: string, deviceId: string, name: string) {
    await this.assertOwnedDevice(userId, deviceId);

    const { error } = await this.supabase.admin
      .from('devices')
      .update({ name: name.trim() })
      .eq('device_id', deviceId)
      .eq('owner_id', userId);

    if (error) {
      throw new InternalServerErrorException(error.message);
    }
    return this.getOwnedDevice(userId, deviceId);
  }

  async renameChannel(userId: string, deviceId: string, channel: number, label: string) {
    if (!Number.isInteger(channel) || channel < 1 || channel > 4) {
      throw new BadRequestException('Channel must be an integer between 1 and 4');
    }
    await this.assertOwnedDevice(userId, deviceId);

    const { data, error } = await this.supabase.admin
      .from('device_channels')
      .upsert(
        {
          device_id: deviceId,
          channel,
          label: label.trim(),
          is_motor: channel === 3,
        },
        { onConflict: 'device_id,channel' },
      )
      .select('device_id, channel, label, is_motor, updated_at')
      .single();

    if (error) {
      throw new InternalServerErrorException(error.message);
    }
    return data;
  }

  async sendCommand(userId: string, deviceId: string, dto: DeviceCmdDto) {
    await this.assertOwnedDevice(userId, deviceId);

    const hasRelayFields = dto.ch !== undefined || dto.on !== undefined;
    const hasMuteField = dto.mute_s !== undefined;

    if (hasRelayFields && hasMuteField) {
      throw new BadRequestException('Send either relay control (ch + on) OR mute_s, not both');
    }

    if (hasRelayFields) {
      if (dto.ch === undefined || dto.on === undefined) {
        throw new BadRequestException('Relay command requires both "ch" (1-4) and "on" (boolean)');
      }
      const payload = { ch: dto.ch, on: dto.on };
      await this.mqttBridge.publishCmd(deviceId, payload);
      return { ok: true, topic: `rht/${deviceId}/cmd`, payload: { v: 1, ...payload } };
    }

    if (hasMuteField) {
      const payload = { mute_s: dto.mute_s! };
      await this.mqttBridge.publishCmd(deviceId, payload);
      return { ok: true, topic: `rht/${deviceId}/cmd`, payload: { v: 1, ...payload } };
    }

    throw new BadRequestException('Command must include (ch and on) or mute_s');
  }

  async sendConfig(userId: string, deviceId: string, dto: DeviceCfgDto) {
    await this.assertOwnedDevice(userId, deviceId);

    const payload: Record<string, unknown> = {};
    if (dto.gas_threshold !== undefined) {
      payload.gas_threshold = dto.gas_threshold;
    }
    if (dto.gas_calibrate !== undefined) {
      payload.gas_calibrate = dto.gas_calibrate;
    }

    if (Object.keys(payload).length === 0) {
      throw new BadRequestException('Config must include gas_threshold and/or gas_calibrate');
    }

    await this.mqttBridge.publishCfg(deviceId, payload);
    return { ok: true, topic: `rht/${deviceId}/cfg`, payload: { v: 1, ...payload } };
  }

  async listEvents(userId: string, deviceId: string, limit = 50) {
    await this.assertOwnedDevice(userId, deviceId);
    const safeLimit = Math.min(Math.max(1, limit), 200);

    const { data, error } = await this.supabase.admin
      .from('device_events')
      .select('id, device_id, type, gas, reason, payload, created_at')
      .eq('device_id', deviceId)
      .order('created_at', { ascending: false })
      .limit(safeLimit);

    if (error) {
      throw new InternalServerErrorException(error.message);
    }
    return data ?? [];
  }

  async listTelemetry(userId: string, deviceId: string, limit = 50) {
    await this.assertOwnedDevice(userId, deviceId);
    const safeLimit = Math.min(Math.max(1, limit), 200);

    const { data, error } = await this.supabase.admin
      .from('device_telemetry')
      .select('id, device_id, gas, rssi, uptime_s, heap, recorded_at')
      .eq('device_id', deviceId)
      .order('recorded_at', { ascending: false })
      .limit(safeLimit);

    if (error) {
      throw new InternalServerErrorException(error.message);
    }
    return data ?? [];
  }

  private async assertOwnedDevice(userId: string, deviceId: string): Promise<void> {
    const { data, error } = await this.supabase.admin
      .from('devices')
      .select('device_id, owner_id')
      .eq('device_id', deviceId)
      .maybeSingle();

    if (error) {
      throw new InternalServerErrorException(error.message);
    }
    if (!data || data.owner_id !== userId) {
      throw new NotFoundException(`Device "${deviceId}" not found`);
    }
  }

  private normalizeDeviceRow(row: Record<string, unknown>) {
    const rawStates = row.device_states;
    const state = Array.isArray(rawStates) ? rawStates[0] ?? null : rawStates ?? null;
    const rawChannels = Array.isArray(row.device_channels) ? row.device_channels : [];
    const channels = [...rawChannels].sort(
      (a: { channel: number }, b: { channel: number }) => a.channel - b.channel,
    );

    const { device_states: _ds, device_channels: _dc, ...device } = row;
    return {
      ...device,
      state,
      channels,
    };
  }
}
