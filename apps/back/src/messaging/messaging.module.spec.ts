/**
 * Builds the real MessagingModule with the given env (DI only: no lifecycle
 * hooks, no Discord login).
 *
 * ConditionalModule decides once per import of the module, when the env is
 * loaded: the module is re-imported for each scenario so the decision is
 * taken again with that scenario's env.
 */
async function compileWith(env: Record<string, string | undefined>) {
  const previous = Object.entries(env).map(
    ([name]) => [name, process.env[name]] as const,
  );
  for (const [name, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  try {
    vi.resetModules();
    const { ConfigModule } = await import('@nestjs/config');
    const { Test } = await import('@nestjs/testing');
    const { MessagingModule } = await import('./messaging.module.js');
    const { MessagingGateway } = await import('./messaging.gateway.js');

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        MessagingModule,
      ],
    }).compile();
    return moduleRef.get(MessagingGateway);
  } finally {
    // in place: process.env is a special object, never replace it
    for (const [name, value] of previous) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

/** No channel configured, whatever the developer's own env holds. */
const NO_CHANNEL = {
  DISCORD_BOT_TOKEN: undefined,
  WHATSAPP_ACCESS_TOKEN: undefined,
};

const WHATSAPP_ENV = {
  WHATSAPP_ACCESS_TOKEN: 'a-token',
  WHATSAPP_PHONE_NUMBER_ID: '1234',
  WHATSAPP_APP_SECRET: 'a-secret',
  WHATSAPP_VERIFY_TOKEN: 'a-verify-token',
};

describe('MessagingModule', () => {
  it('loads only the channels that are configured', async () => {
    const gateway = await compileWith({
      ...NO_CHANNEL,
      DISCORD_BOT_TOKEN: 'a-token',
    });
    expect(gateway.enabledChannels).toEqual(['DISCORD']);
  });

  it('loads WhatsApp when its token is set', async () => {
    const gateway = await compileWith({ ...NO_CHANNEL, ...WHATSAPP_ENV });
    expect(gateway.enabledChannels).toEqual(['WHATSAPP']);
  });

  it('refuses to start without any channel', async () => {
    await expect(compileWith(NO_CHANNEL)).rejects.toThrow(
      /No messaging channel configured/,
    );
  });

  it('treats an empty variable as not configured', async () => {
    await expect(
      compileWith({ ...NO_CHANNEL, DISCORD_BOT_TOKEN: '  ' }),
    ).rejects.toThrow(/No messaging channel configured/);
  });
});
