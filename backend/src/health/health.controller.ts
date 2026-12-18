import { Controller, Get } from '@nestjs/common';
import { MqttBridgeService } from '../mqtt-bridge/mqtt-bridge.service';

@Controller('health')
export class HealthController {
  constructor(private readonly mqttBridge: MqttBridgeService) {}

  @Get()
  getHealth() {
    return {
      ok: true,
      mqttConnected: this.mqttBridge.isConnected(),
      timestamp: new Date().toISOString(),
    };
  }
}
