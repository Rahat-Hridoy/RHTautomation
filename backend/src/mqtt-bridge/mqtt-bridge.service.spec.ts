import { ConfigService } from '@nestjs/config';
import { MqttBridgeService, parseRhtTopic } from './mqtt-bridge.service';
import { PushService } from '../push/push.service';
import { SupabaseService } from '../supabase/supabase.service';

describe('parseRhtTopic', () => {
  it('parses valid inbound device topics', () => {
    expect(parseRhtTopic('rht/rht-dev-001/status')).toEqual({
      deviceId: 'rht-dev-001',
      channel: 'status',
    });
    expect(parseRhtTopic('rht/rht-dev-001/state')).toEqual({
      deviceId: 'rht-dev-001',
      channel: 'state',
    });
    expect(parseRhtTopic('rht/rht-dev-001/telemetry')).toEqual({
      deviceId: 'rht-dev-001',
      channel: 'telemetry',
    });
    expect(parseRhtTopic('rht/rht-dev-001/event')).toEqual({
      deviceId: 'rht-dev-001',
      channel: 'event',
    });
  });

  it('rejects outbound or malformed topics', () => {
    expect(parseRhtTopic('rht/rht-dev-001/cmd')).toBeNull();
    expect(parseRhtTopic('rht/rht-dev-001/cfg')).toBeNull();
    expect(parseRhtTopic('other/rht-dev-001/state')).toBeNull();
    expect(parseRhtTopic('rht//state')).toBeNull();
    expect(parseRhtTopic('rht/a/b/state')).toBeNull();
  });
});

describe('MqttBridgeService.handleMessage', () => {
  function makeMockSupabase(registered = true) {
    const ops: Array<{ table: string; op: string; payload?: unknown }> = [];

    const admin = {
      from: (table: string) => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: registered ? { device_id: 'rht-dev-001' } : null,
              error: null,
            }),
          }),
        }),
        update: (payload: unknown) => {
          ops.push({ table, op: 'update', payload });
          return {
            eq: async () => ({ error: null }),
          };
        },
        upsert: async (payload: unknown) => {
          ops.push({ table, op: 'upsert', payload });
          return { error: null };
        },
        insert: async (payload: unknown) => {
          ops.push({ table, op: 'insert', payload });
          return { error: null };
        },
      }),
    };

    return {
      service: { admin } as unknown as SupabaseService,
      ops,
    };
  }

  it('ignores messages from unregistered devices', async () => {
    const { service, ops } = makeMockSupabase(false);
    const pushService = { notifyDeviceEvent: jest.fn() } as unknown as PushService;
    const bridge = new MqttBridgeService({} as ConfigService, service, pushService);

    await bridge.handleMessage('rht/unknown-dev/status', 'online');
    expect(ops).toHaveLength(0);
    expect(pushService.notifyDeviceEvent).not.toHaveBeenCalled();
  });

  it('persists state and device metadata on valid state payload', async () => {
    const { service, ops } = makeMockSupabase(true);
    const pushService = { notifyDeviceEvent: jest.fn() } as unknown as PushService;
    const bridge = new MqttBridgeService({} as ConfigService, service, pushService);

    await bridge.handleMessage(
      'rht/rht-dev-001/state',
      JSON.stringify({
        v: 1,
        relays: [1, 0, 0, 0],
        tank_full: false,
        gas_alert: false,
        gas_ready: true,
        muted: false,
        gas_threshold: 800,
        fw: '0.1.0',
        hw: 'esp8266-nodemcu-v1',
      }),
    );

    const stateUpsert = ops.find((o) => o.table === 'device_states' && o.op === 'upsert');
    expect(stateUpsert).toBeDefined();
    expect(stateUpsert?.payload).toMatchObject({
      device_id: 'rht-dev-001',
      relays: [1, 0, 0, 0],
      gas_threshold: 800,
    });
  });

  it('inserts gas_alert event and triggers push notification', async () => {
    const { service, ops } = makeMockSupabase(true);
    const pushService = { notifyDeviceEvent: jest.fn().mockResolvedValue(undefined) } as unknown as PushService;
    const bridge = new MqttBridgeService({} as ConfigService, service, pushService);

    await bridge.handleMessage(
      'rht/rht-dev-001/event',
      JSON.stringify({ v: 1, type: 'gas_alert', gas: 860 }),
    );

    const eventInsert = ops.find((o) => o.table === 'device_events' && o.op === 'insert');
    expect(eventInsert).toBeDefined();
    expect(pushService.notifyDeviceEvent).toHaveBeenCalledWith('rht-dev-001', 'gas_alert', 860);
  });
});
