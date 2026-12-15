import { ConfigModule } from '@nestjs/config';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { PennylaneConnectionController } from './controllers/pennylane-connection.controller.js';
import { OnboardingMessageHandler } from './handlers/onboarding-message.handler.js';
import { OnboardingModule } from './onboarding.module.js';

/** A saas install, with one channel (the messaging module needs one). */
const SAAS_ENV = {
  HEYJUSTIN_EDITION: 'saas',
  DATABASE_URL: 'postgresql://x@localhost/x',
  DISCORD_BOT_TOKEN: 'a-token',
  AI_API_KEY: 'a-key',
  SECRETS_ENCRYPTION_KEY: '0'.repeat(64),
  WEB_URL: 'https://heyjustin.test',
};

describe('OnboardingModule', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('builds its dependency graph (DI only: no connection)', async () => {
    for (const [name, value] of Object.entries(SAAS_ENV)) {
      vi.stubEnv(name, value);
    }
    // whatever the developer's own env holds
    vi.stubEnv('AI_PROVIDER', undefined);
    vi.stubEnv('AI_EXTRACTION_MODEL', undefined);
    vi.stubEnv('PENNYLANE_API_TOKEN', undefined);

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        // as AppModule
        EventEmitterModule.forRoot(),
        OnboardingModule,
      ],
    }).compile();

    expect(moduleRef.get(OnboardingMessageHandler)).toBeInstanceOf(
      OnboardingMessageHandler,
    );
    expect(moduleRef.get(PennylaneConnectionController)).toBeInstanceOf(
      PennylaneConnectionController,
    );
  });
});
