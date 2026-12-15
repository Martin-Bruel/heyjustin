import { z } from 'zod';

/** `POST /pennylane-connection/check`: the code of the page's link. */
export const CheckConnectionLinkDto = z.object({
  code: z.string().min(1).max(100),
});
export type CheckConnectionLinkDto = z.infer<typeof CheckConnectionLinkDto>;
