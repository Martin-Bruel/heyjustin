import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { OnboardingMessageHandler } from './handlers/onboarding-message.handler.js';
import { OnboardingModule } from './onboarding.module.js';

describe('OnboardingModule', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('builds its dependency graph (DI only: no connection)', async () => {
    // one channel: the messaging module refuses to start without any
    vi.stubEnv('DISCORD_BOT_TOKEN', 'a-token');
    vi.stubEnv('DATABASE_URL', 'postgresql://x@localhost/x');

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        OnboardingModule,
      ],
    }).compile();

    expect(moduleRef.get(OnboardingMessageHandler)).toBeInstanceOf(
      OnboardingMessageHandler,
    );
  });
});
