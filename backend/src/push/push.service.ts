import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '../supabase/supabase.service';
import { RegisterPushTokenDto } from './dto/register-push-token.dto';

interface ExpoPushTicket {
  status: 'ok' | 'error';
  details?: { error?: string };
  message?: string;
}

interface ExpoPushMessage {
  to: string;
  sound: 'default';
  title: string;
  body: string;
  priority: 'default' | 'high';
  channelId?: string;
  data: Record<string, unknown>;
}

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly config: ConfigService,
  ) {}

  async registerToken(userId: string, dto: RegisterPushTokenDto): Promise<{ ok: true }> {
    const { error } = await this.supabase.admin
      .from('push_tokens')
      .upsert(
        {
          user_id: userId,
          token: dto.token.trim(),
          platform: dto.platform,
        },
        { onConflict: 'token' },
      );

    if (error) {
      throw new InternalServerErrorException(`Failed to register push token: ${error.message}`);
    }
    return { ok: true };
  }

  async unregisterToken(userId: string, token: string): Promise<{ ok: true }> {
    const { error } = await this.supabase.admin
      .from('push_tokens')
      .delete()
      .eq('user_id', userId)
      .eq('token', token.trim());

    if (error) {
      throw new InternalServerErrorException(`Failed to unregister push token: ${error.message}`);
    }
    return { ok: true };
  }

  async notifyDeviceEvent(
    deviceId: string,
    eventType: string,
    gasValue?: number | null,
  ): Promise<void> {
    const alertCopy = this.buildEventNotification(eventType, gasValue);
    if (!alertCopy) {
      return;
    }

    const { data: device, error: devErr } = await this.supabase.admin
      .from('devices')
      .select('owner_id, name')
      .eq('device_id', deviceId)
      .maybeSingle();

    if (devErr || !device?.owner_id) {
      return;
    }

    const { data: tokenRows, error: tokErr } = await this.supabase.admin
      .from('push_tokens')
      .select('token')
      .eq('user_id', device.owner_id);

    if (tokErr || !tokenRows || tokenRows.length === 0) {
      return;
    }

    const deviceName = device.name || deviceId;
    const messages: ExpoPushMessage[] = tokenRows.map((row: { token: string }) => ({
      to: row.token,
      sound: 'default',
      title: `${deviceName}: ${alertCopy.title}`,
      body: alertCopy.body,
      priority: alertCopy.urgent ? 'high' : 'default',
      channelId: alertCopy.urgent ? 'gas-alerts' : 'device-events',
      data: {
        deviceId,
        type: eventType,
        gas: gasValue ?? null,
      },
    }));

    await this.sendExpoMessages(messages);
  }

  private buildEventNotification(
    eventType: string,
    gasValue?: number | null,
  ): { title: string; body: string; urgent: boolean } | null {
    switch (eventType) {
      case 'gas_alert':
        return {
          title: 'GAS LEAKAGE ALERT',
          body:
            gasValue !== undefined && gasValue !== null
              ? `Dangerous gas level detected (reading: ${gasValue}). Check immediately!`
              : 'Dangerous gas level detected. Check immediately!',
          urgent: true,
        };
      case 'gas_clear':
        return {
          title: 'Gas Level Cleared',
          body: 'Gas reading has returned below the safe hysteresis threshold.',
          urgent: false,
        };
      case 'motor_off_full':
        return {
          title: 'Water Motor Stopped',
          body: 'Tank is FULL. Water motor was turned OFF automatically.',
          urgent: false,
        };
      case 'motor_off_timeout':
        return {
          title: 'Motor Failsafe Timeout',
          body: 'Water motor reached max continuous runtime and was turned OFF automatically.',
          urgent: true,
        };
      default:
        return null;
    }
  }

  private async sendExpoMessages(messages: ExpoPushMessage[]): Promise<void> {
    const expoToken = this.config.get<string>('EXPO_ACCESS_TOKEN');
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
    if (expoToken && expoToken.trim().length > 0) {
      headers.Authorization = `Bearer ${expoToken.trim()}`;
    }

    try {
      const response = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify(messages),
      });

      if (!response.ok) {
        this.logger.warn(`Expo Push API returned HTTP ${response.status}`);
        return;
      }

      const json = (await response.json()) as { data?: ExpoPushTicket[] };
      const tickets = Array.isArray(json.data) ? json.data : [];

      for (let i = 0; i < tickets.length; i += 1) {
        const ticket = tickets[i];
        if (ticket?.status === 'error') {
          const errCode = ticket.details?.error;
          this.logger.warn(
            `Expo push ticket error for token ${messages[i]?.to}: ${errCode ?? ticket.message}`,
          );
          if (errCode === 'DeviceNotRegistered' && messages[i]?.to) {
            await this.supabase.admin
              .from('push_tokens')
              .delete()
              .eq('token', messages[i].to);
          }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Failed to dispatch Expo push notification: ${msg}`);
    }
  }
}
