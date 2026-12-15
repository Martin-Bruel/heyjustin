import type { ConfigType } from '@nestjs/config';
import { z } from 'zod';
import { validatedConfig } from '../config/index.js';

/** Only loaded in the saas edition, with OnboardingModule (see AppModule). */
export const onboardingConfig = validatedConfig(
  'onboarding',
  z.object({ WEB_URL: z.url() }),
  (env) => ({
    /** the website (apps/web): the connection links lead to its page */
    webUrl: env.WEB_URL.replace(/\/+$/, ''),
  }),
);

export type OnboardingConfig = ConfigType<typeof onboardingConfig>;
