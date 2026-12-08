import { z } from 'zod';

/**
 * WhatsApp's data as the Cloud API sends it, before WhatsAppStrategy turns
 * it into the module's provider-neutral types. Only the fields we read.
 */

/** An image, a document, a video… */
const mediaSchema = z.object({
  id: z.string(),
  mime_type: z.string().optional(),
  /** documents only */
  filename: z.string().optional(),
  caption: z.string().optional(),
});

const messageSchema = z.object({
  /** the sender's phone number, e.g. `33612345678` */
  from: z.string(),
  /** `wamid.…` */
  id: z.string(),
  /** text, image, document, interactive, reaction, location… */
  type: z.string(),
  /** the message this one answers: our recap, for a button click */
  context: z.object({ id: z.string() }).optional(),
  text: z.object({ body: z.string() }).optional(),
  image: mediaSchema.optional(),
  document: mediaSchema.optional(),
  video: mediaSchema.optional(),
  audio: mediaSchema.optional(),
  sticker: mediaSchema.optional(),
  interactive: z
    .object({
      type: z.string(),
      button_reply: z.object({ id: z.string() }).optional(),
    })
    .optional(),
});

export type WhatsAppMessage = z.infer<typeof messageSchema>;

/** What became of a message we sent: sent, delivered, read, failed. */
const statusSchema = z.object({
  status: z.string(),
  errors: z
    .array(z.object({ code: z.number(), title: z.string().optional() }))
    .optional(),
});

/** The value of a `messages` change: what was received, or became of ours. */
export const messagesChangeSchema = z.object({
  metadata: z.object({ phone_number_id: z.string() }),
  messages: z.array(messageSchema).optional(),
  statuses: z.array(statusSchema).optional(),
});

/**
 * A webhook notification. Each change is read by its `field`: only
 * `messages` is subscribed to, its value is read by messagesChangeSchema.
 */
export const notificationSchema = z.object({
  object: z.literal('whatsapp_business_account'),
  entry: z.array(
    z.object({
      changes: z.array(z.object({ field: z.string(), value: z.unknown() })),
    }),
  ),
});

export type WhatsAppButton = { id: string; label: string };

export type WhatsAppOutgoingMessage = {
  to: string;
  text: string;
  replyToMessageId?: string;
  buttons?: WhatsAppButton[];
};

/** The answer to a sent message. */
export type WhatsAppSendResponse = { messages: { id: string }[] };

/** The answer to `GET /{media-id}`: where to download the file. */
export type WhatsAppMediaResponse = { url: string };
