import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.validation';
import { DevicesModule } from './devices/devices.module';
import { HealthController } from './health/health.controller';
import { MqttBridgeModule } from './mqtt-bridge/mqtt-bridge.module';
import { PushModule } from './push/push.module';
import { SupabaseModule } from './supabase/supabase.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    SupabaseModule,
    PushModule,
    MqttBridgeModule,
    DevicesModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
