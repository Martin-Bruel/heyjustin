import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { type AppConfig, appConfig } from '../config/index.js';
import { ClsModule } from 'nestjs-cls';
import { AppLogger } from './app-logger.js';
import { HttpLogContextInterceptor } from './http-log-context.interceptor.js';

/**
 * Logging: stdout logger (readable or JSON), per-flow log context
 * (nestjs-cls).
 * Technical, knows no business concept. Global: logging is used everywhere.
 *
 * The logger is set in main.ts (`app.useLogger(app.get(AppLogger))`).
 */
@Global()
@Module({
  // contexts are opened at entry points: by HttpLogContextInterceptor for
  // HTTP requests, with runInLogContext() for the others (messages, jobs)
  imports: [ClsModule.forRoot({ global: true })],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: HttpLogContextInterceptor },
    {
      provide: AppLogger,
      // JSON for Loki in production, Nest's readable format elsewhere
      useFactory: (appConfig: AppConfig) =>
        new AppLogger(appConfig.isProduction ? 'json' : 'pretty'),
      inject: [appConfig.KEY],
    },
  ],
  exports: [AppLogger],
})
export class LoggingModule {}
