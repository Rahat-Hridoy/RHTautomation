import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.setGlobalPrefix('api');

  const rawCors = config.get<string>('CORS_ORIGINS') || '*';
  const corsOrigins =
    rawCors.trim() === '*'
      ? true
      : rawCors
          .split(',')
          .map((o) => o.trim())
          .filter(Boolean);

  app.enableCors({ origin: corsOrigins });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.enableShutdownHooks();

  const port = Number(config.get<string>('PORT') || 3000);
  await app.listen(port);
  Logger.log(`RHT Automation backend listening on http://localhost:${port}/api`, 'Bootstrap');
}

void bootstrap();
