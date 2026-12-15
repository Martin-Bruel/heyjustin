import { z } from 'zod';
import { CheckConnectionLinkDto } from './check-connection-link.dto.js';

/** `POST /pennylane-connection`: the link's code and the pasted token. */
export const ConnectPennylaneDto = CheckConnectionLinkDto.extend({
  // pasted: surrounding spaces and line breaks are not part of it
  token: z.string().trim().min(1).max(500),
});
export type ConnectPennylaneDto = z.infer<typeof ConnectPennylaneDto>;
