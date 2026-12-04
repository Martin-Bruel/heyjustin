/**
 * Discord's data as the bot sees it, before DiscordStrategy turns it into
 * the module's provider-neutral types.
 */

export type DiscordAttachment = {
  url: string;
  contentType: string | null;
  name: string;
};

export type DiscordDirectMessage = {
  messageId: string;
  authorId: string;
  content: string;
  attachments: DiscordAttachment[];
};

export type DiscordButtonClick = {
  userId: string;
  /** the bot's message carrying the button */
  messageId: string;
  customId: string;
};

export type DiscordButton = {
  id: string;
  label: string;
  style: 'primary' | 'secondary' | 'success' | 'danger';
};
