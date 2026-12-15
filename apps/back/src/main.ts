import { StandardSchemaValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { type AppConfig, appConfig } from './config/index.js';
import { AppLogger } from './logging/index.js';

async function bootstrap() {
  // logs emitted while the app starts are buffered, then printed by AppLogger
  // rawBody: the WhatsApp webhook signature is computed on the raw body
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
    rawBody: true,
  });
  app.useLogger(app.get(AppLogger));
  // validates each parameter declared with a schema, @Body({ schema: SomeDto }),
  // and gives the parsed value; 400 otherwise
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  // run onApplicationShutdown on SIGTERM/SIGINT (e.g. closes the Discord connection)
  app.enableShutdownHooks();
  const { port, webOrigin } = app.get<AppConfig>(appConfig.KEY);
  // the connection page of apps/web calls the API from the browser
  if (webOrigin) app.enableCors({ origin: webOrigin });
  await app.listen(port);
}
await bootstrap();
