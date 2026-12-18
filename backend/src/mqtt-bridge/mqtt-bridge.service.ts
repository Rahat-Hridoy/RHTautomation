import { randomBytes } from 'node:crypto';
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import mqtt, { MqttClient } from 'mqtt';
import { PushService } from '../push/push.service';
import { SupabaseService } from '../supabase/supabase.service';

export type RhtTopicChannel = 'status' | 'state' | 'telemetry' | 'event';

export interface ParsedRhtTopic {
  deviceId: string;
  channel: RhtTopicChannel;
}

const VALID_INBOUND_CHANNELS = new Set<RhtTopicChannel>([
  'status',
  'state',
  'telemetry',
  'event',
]);

/**
 * Parses `rht/<device_id>/<channel>` topics strictly.
 */
export function parseRhtTopic(topic: string): ParsedRhtTopic | null {
  const parts = topic.split('/');
  if (parts.length !== 3 || parts[0] !== 'rht') {
    return null;
  }
  const deviceId = parts[1].trim();
  const channel = parts[2] as RhtTopicChannel;
  if (!deviceId || !VALID_INBOUND_CHANNELS.has(channel)) {
    return null;
  }
  return { deviceId, channel };
}

@Injectable()
export class MqttBridgeService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MqttBridgeService.name);
  private client: MqttClient | null = null;
  private connected = false;

  constructor(
    private readonly config: ConfigService,
    private readonly supabase: SupabaseService,
    private readonly pushService: PushService,
  ) {}

  onModuleInit(): void {
    const url = this.config.getOrThrow<string>('MQTT_URL');
    const username = this.config.getOrThrow<string>('MQTT_USER');
    const password = this.config.getOrThrow<string>('MQTT_PASS');
    const prefix = this.config.get<string>('MQTT_CLIENT_ID_PREFIX') || 'rht-backend';
    const clientId = `${prefix}-${randomBytes(4).toString('hex')}`;

    this.logger.log(`Connecting MQTT bridge to ${url} as ${clientId}`);
    this.client = mqtt.connect(url, {
      clientId,
      username,
      password,
      clean: true,
      connectTimeout: 30000,
      reconnectPeriod: 5000,
    });

    this.client.on('connect', () => {
      this.connected = true;
      this.logger.log('MQTT bridge connected');
      this.client?.subscribe(
        ['rht/+/status', 'rht/+/state', 'rht/+/telemetry', 'rht/+/event'],
        { qos: 1 },
        (err) => {
          if (err) {
            this.logger.error(`MQTT subscribe failed: ${err.message}`);
          } else {
            this.logger.log('Subscribed to rht/+/{status,state,telemetry,event}');
          }
        },
      );
    });

    this.client.on('close', () => {
      if (this.connected) {
        this.logger.warn('MQTT bridge connection closed');
      }
      this.connected = false;
    });

    this.client.on('error', (err) => {
      this.logger.error(`MQTT bridge error: ${err.message}`);
    });

    this.client.on('message', (topic, payload) => {
      void this.handleMessage(topic, payload.toString('utf8'));
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.client) {
      return;
    }
    const c = this.client;
    this.client = null;
    this.connected = false;
    await new Promise<void>((resolve) => {
      c.end(false, {}, () => resolve());
    });
  }

  isConnected(): boolean {
    return this.connected && Boolean(this.client?.connected);
  }

  async publishCmd(deviceId: string, payload: Record<string, unknown>): Promise<void> {
    await this.publishNonRetained(`rht/${deviceId}/cmd`, { v: 1, ...payload });
  }

  async publishCfg(deviceId: string, payload: Record<string, unknown>): Promise<void> {
    await this.publishNonRetained(`rht/${deviceId}/cfg`, { v: 1, ...payload });
  }

  private publishNonRetained(topic: string, payload: Record<string, unknown>): Promise<void> {
    if (!this.client || !this.client.connected) {
      throw new ServiceUnavailableException('MQTT bridge is currently disconnected');
    }

    const body = JSON.stringify(payload);
    return new Promise((resolve, reject) => {
      // SAFETY: Commands and config MUST NEVER be retained (retained cmds replay on reboot)
      this.client!.publish(topic, body, { qos: 1, retain: false }, (err) => {
        if (err) {
          reject(new ServiceUnavailableException(`MQTT publish failed: ${err.message}`));
        } else {
          resolve();
        }
      });
    });
  }

  async handleMessage(topic: string, rawPayload: string): Promise<void> {
    const parsedTopic = parseRhtTopic(topic);
    if (!parsedTopic) {
      return;
    }

    const { deviceId, channel } = parsedTopic;

    try {
      const registered = await this.isDeviceRegistered(deviceId);
      if (!registered) {
        this.logger.warn(`Ignoring ${channel} from unregistered device "${deviceId}"`);
        return;
      }

      if (channel === 'status') {
        await this.handleStatus(deviceId, rawPayload.trim());
        return;
      }

      let data: Record<string, unknown>;
      try {
        data = JSON.parse(rawPayload) as Record<string, unknown>;
      } catch {
        this.logger.warn(`Malformed JSON on ${topic}`);
        return;
      }

      if (data?.v !== 1) {
        this.logger.warn(`Unsupported schema version on ${topic}`);
        return;
      }

      if (channel === 'state') {
        await this.handleState(deviceId, data);
      } else if (channel === 'telemetry') {
        await this.handleTelemetry(deviceId, data);
      } else if (channel === 'event') {
        await this.handleEvent(deviceId, data);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(`Error handling ${topic}: ${msg}`);
    }
  }

  private async isDeviceRegistered(deviceId: string): Promise<boolean> {
    const { data, error } = await this.supabase.admin
      .from('devices')
      .select('device_id')
      .eq('device_id', deviceId)
      .maybeSingle();

    if (error) {
      this.logger.error(`Device lookup failed for ${deviceId}: ${error.message}`);
      return false;
    }
    return Boolean(data);
  }

  private async handleStatus(deviceId: string, statusText: string): Promise<void> {
    if (statusText !== 'online' && statusText !== 'offline') {
      this.logger.warn(`Unexpected status "${statusText}" for ${deviceId}`);
      return;
    }

    const updateFields: Record<string, unknown> = { status: statusText };
    if (statusText === 'online') {
      updateFields.last_seen_at = new Date().toISOString();
    }

    const { error } = await this.supabase.admin
      .from('devices')
      .update(updateFields)
      .eq('device_id', deviceId);

    if (error) {
      this.logger.error(`Failed to update status for ${deviceId}: ${error.message}`);
    }
  }

  private async handleState(deviceId: string, data: Record<string, unknown>): Promise<void> {
    const relays = data.relays;
    if (
      !Array.isArray(relays) ||
      relays.length !== 4 ||
      !relays.every((n) => n === 0 || n === 1)
    ) {
      this.logger.warn(`Invalid relays array in state for ${deviceId}`);
      return;
    }

    const { error: stateErr } = await this.supabase.admin.from('device_states').upsert(
      {
        device_id: deviceId,
        relays,
        tank_full: Boolean(data.tank_full),
        gas_alert: Boolean(data.gas_alert),
        gas_ready: Boolean(data.gas_ready),
        muted: Boolean(data.muted),
        gas_threshold: Number.isInteger(data.gas_threshold) ? data.gas_threshold : 800,
      },
      { onConflict: 'device_id' },
    );

    if (stateErr) {
      this.logger.error(`Failed to upsert device_states for ${deviceId}: ${stateErr.message}`);
    }

    const deviceUpdates: Record<string, unknown> = {
      status: 'online',
      last_seen_at: new Date().toISOString(),
    };
    if (typeof data.fw === 'string') {
      deviceUpdates.fw_version = data.fw;
    }
    if (typeof data.hw === 'string') {
      deviceUpdates.hw_model = data.hw;
    }

    await this.supabase.admin.from('devices').update(deviceUpdates).eq('device_id', deviceId);
  }

  private async handleTelemetry(deviceId: string, data: Record<string, unknown>): Promise<void> {
    if (
      typeof data.gas !== 'number' ||
      typeof data.rssi !== 'number' ||
      typeof data.uptime_s !== 'number' ||
      typeof data.heap !== 'number'
    ) {
      this.logger.warn(`Invalid telemetry fields for ${deviceId}`);
      return;
    }

    const { error } = await this.supabase.admin.from('device_telemetry').insert({
      device_id: deviceId,
      gas: Math.round(data.gas),
      rssi: Math.round(data.rssi),
      uptime_s: Math.max(0, Math.trunc(data.uptime_s)),
      heap: Math.round(data.heap),
    });

    if (error) {
      this.logger.error(`Failed to insert telemetry for ${deviceId}: ${error.message}`);
    }

    await this.supabase.admin
      .from('devices')
      .update({ last_seen_at: new Date().toISOString() })
      .eq('device_id', deviceId);
  }

  private async handleEvent(deviceId: string, data: Record<string, unknown>): Promise<void> {
    if (typeof data.type !== 'string' || !data.type.trim()) {
      this.logger.warn(`Invalid event type for ${deviceId}`);
      return;
    }

    const eventType = data.type.trim();
    const gasVal = typeof data.gas === 'number' ? Math.round(data.gas) : null;
    const reason = typeof data.reason === 'string' ? data.reason : null;

    const { error } = await this.supabase.admin.from('device_events').insert({
      device_id: deviceId,
      type: eventType,
      gas: gasVal,
      reason,
      payload: data,
    });

    if (error) {
      this.logger.error(`Failed to insert event for ${deviceId}: ${error.message}`);
    }

    await this.pushService.notifyDeviceEvent(deviceId, eventType, gasVal);
  }
}
