import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { setupApp } from './app/app.config.js';
import { AppModule } from './app/app.module.js';
import { ObserveInstrument } from './app/app.observability.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    instrument: ObserveInstrument,
    bufferLogs: true,
  });
  app.useLogger(app.get(Logger));
  // Em produção o NGINX é o único proxy; confiar um hop preserva o IP real.
  app.set(
    'trust proxy',
    process.env.NODE_ENV === 'production' ? 1 : 'loopback',
  );
  setupApp(app);
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
