import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { MqttBridgeService } from '../mqtt-bridge/mqtt-bridge.service';
import { SupabaseService } from '../supabase/supabase.service';
import { DevicesService, hashProductKey, timingSafeHashEquals } from './devices.service';

describe('DevicesService', () => {
  it('verifies product key hashes in timing-safe manner', () => {
    const h = hashProductKey('RHT-ABC123-XYZ789');
    expect(timingSafeHashEquals(h, h.toUpperCase())).toBe(true);
    expect(timingSafeHashEquals(h, hashProductKey('WRONG-KEY'))).toBe(false);
  });

  it('rejects claim when device does not exist', async () => {
    const supabase = {
      admin: {
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
        }),
      },
    } as unknown as SupabaseService;

    const service = new DevicesService(supabase, {} as MqttBridgeService);
    await expect(
      service.claimDevice('user-1', { deviceId: 'missing', productKey: 'RHT-123456' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('rejects claim when device is already claimed', async () => {
    const supabase = {
      admin: {
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  device_id: 'rht-dev-001',
                  product_key_hash: hashProductKey('RHT-123456'),
                  owner_id: 'other-user',
                },
                error: null,
              }),
            }),
          }),
        }),
      },
    } as unknown as SupabaseService;

    const service = new DevicesService(supabase, {} as MqttBridgeService);
    await expect(
      service.claimDevice('user-1', { deviceId: 'rht-dev-001', productKey: 'RHT-123456' }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects claim with wrong product key', async () => {
    const supabase = {
      admin: {
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  device_id: 'rht-dev-001',
                  product_key_hash: hashProductKey('CORRECT-KEY-123'),
                  owner_id: null,
                },
                error: null,
              }),
            }),
          }),
        }),
      },
    } as unknown as SupabaseService;

    const service = new DevicesService(supabase, {} as MqttBridgeService);
    await expect(
      service.claimDevice('user-1', { deviceId: 'rht-dev-001', productKey: 'WRONG-KEY-123' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('validates command payloads before publishing to MQTT', async () => {
    const supabase = {
      admin: {
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { device_id: 'rht-dev-001', owner_id: 'user-1' },
                error: null,
              }),
            }),
          }),
        }),
      },
    } as unknown as SupabaseService;

    const mqttBridge = {
      publishCmd: jest.fn().mockResolvedValue(undefined),
    } as unknown as MqttBridgeService;

    const service = new DevicesService(supabase, mqttBridge);

    await expect(
      service.sendCommand('user-1', 'rht-dev-001', { ch: 1, on: true, mute_s: 60 }),
    ).rejects.toThrow(BadRequestException);

    await expect(service.sendCommand('user-1', 'rht-dev-001', { ch: 1 })).rejects.toThrow(
      BadRequestException,
    );

    const res = await service.sendCommand('user-1', 'rht-dev-001', { ch: 2, on: true });
    expect(mqttBridge.publishCmd).toHaveBeenCalledWith('rht-dev-001', { ch: 2, on: true });
    expect(res).toEqual({
      ok: true,
      topic: 'rht/rht-dev-001/cmd',
      payload: { v: 1, ch: 2, on: true },
    });
  });
});
