import type { ConfigType } from '@nestjs/config';
import { z } from 'zod';
import { validatedConfig } from '../../config/index.js';

/** Only loaded when the WhatsApp channel is enabled (see MessagingModule). */
export const whatsAppConfig = validatedConfig(
  'whatsapp',
  z.object({
    WHATSAPP_ACCESS_TOKEN: z.string().min(1),
    WHATSAPP_PHONE_NUMBER_ID: z.string().min(1),
    WHATSAPP_APP_SECRET: z.string().min(1),
    WHATSAPP_VERIFY_TOKEN: z.string().min(1),
  }),
  (env) => ({
    accessToken: env.WHATSAPP_ACCESS_TOKEN,
    /** the number we answer from: notifications for another one are ignored */
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
    /** signs the webhook notifications (X-Hub-Signature-256) */
    appSecret: env.WHATSAPP_APP_SECRET,
    /** chosen by us, given to Meta with the webhook URL */
    verifyToken: env.WHATSAPP_VERIFY_TOKEN,
  }),
);

export type WhatsAppConfig = ConfigType<typeof whatsAppConfig>;
