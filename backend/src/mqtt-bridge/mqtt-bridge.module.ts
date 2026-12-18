import { Global, Module } from '@nestjs/common';
import { PushModule } from '../push/push.module';
import { MqttBridgeService } from './mqtt-bridge.service';

@Global()
@Module({
  imports: [PushModule],
  providers: [MqttBridgeService],
  exports: [MqttBridgeService],
})
export class MqttBridgeModule {}
