import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Client,
  Events,
  GatewayIntentBits,
  Partials,
  type Message,
} from 'discord.js';
import { MESSAGING_LOG_EVENTS } from '../messaging-log-events.js';
import { type DiscordConfig, discordConfig } from './discord.config.js';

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

const BUTTON_STYLES: Record<DiscordButton['style'], ButtonStyle> = {
  primary: ButtonStyle.Primary,
  secondary: ButtonStyle.Secondary,
  success: ButtonStyle.Success,
  danger: ButtonStyle.Danger,
};

/** Discord shows "is typing…" for 10 s: sent again before it expires. */
const TYPING_REFRESH_MS = 8_000;
/** Longest typing shown, in case `signal` is never aborted. */
const TYPING_MAX_MS = 120_000;

/**
 * Discord bot connection: thin wrapper over discord.js, used by DiscordStrategy.
 *
 * Discord has no webhook for messages: the bot stays connected to the Gateway
 * (websocket) and receives direct messages as events. DMs do not need the
 * privileged Message Content intent.
 */
@Injectable()
export class DiscordClient
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(DiscordClient.name);
  private readonly client = new Client({
    intents: [GatewayIntentBits.DirectMessages],
    // DM channels are not cached: without this, their messages are not emitted
    partials: [Partials.Channel],
  });

  constructor(
    @Inject(discordConfig.KEY) private readonly discordConfig: DiscordConfig,
  ) {}

  /** After every module registered its handlers, so no message is missed. */
  async onApplicationBootstrap() {
    this.listenToConnectionEvents();
    await this.client.login(this.discordConfig.botToken);
  }

  async onApplicationShutdown() {
    await this.client.destroy();
  }

  /**
   * Calls `handler` for every DM sent to the bot by a human. The handler must
   * not reject: MessagingGateway catches and logs errors for every channel.
   */
  onDirectMessage(
    handler: (message: DiscordDirectMessage) => Promise<void>,
  ): void {
    this.client.on(Events.MessageCreate, (message) => {
      if (message.author.bot || message.inGuild()) return;
      void handler(toDirectMessage(message));
    });
  }

  /**
   * Calls `handler` for every click on a button of the bot's DMs. Discord
   * wants an answer within 3 s: the click is acknowledged first (the message
   * is then edited by `editDirectMessage`), the handler may take longer.
   */
  onButtonClick(handler: (click: DiscordButtonClick) => Promise<void>): void {
    this.client.on(Events.InteractionCreate, (interaction) => {
      if (!interaction.isButton() || interaction.inGuild()) return;
      const click: DiscordButtonClick = {
        userId: interaction.user.id,
        messageId: interaction.message.id,
        customId: interaction.customId,
      };
      void interaction
        .deferUpdate()
        .catch((error: unknown) =>
          this.logger.warn('Discord click not acknowledged', {
            event: MESSAGING_LOG_EVENTS.channelError,
            channel: 'DISCORD',
            error: error instanceof Error ? error.message : String(error),
          }),
        )
        .then(() => handler(click));
    });
  }

  /**
   * Shows "is typing…" in the user's DM until `signal` aborts (Discord also
   * removes it when the bot sends a message). Resolves once first shown;
   * later refreshes are best-effort.
   */
  async keepTyping(userId: string, signal: AbortSignal): Promise<void> {
    if (signal.aborted) return;
    const user = await this.client.users.fetch(userId);
    const dmChannel = await user.createDM();
    await dmChannel.sendTyping();
    const refreshTimer = setInterval(() => {
      dmChannel.sendTyping().catch((error: unknown) =>
        this.logger.debug('Discord typing not refreshed', {
          event: MESSAGING_LOG_EVENTS.channelError,
          channel: 'DISCORD',
          error: error instanceof Error ? error.message : String(error),
        }),
      );
    }, TYPING_REFRESH_MS);
    const stopTyping = () => {
      clearInterval(refreshTimer);
      clearTimeout(maxDurationTimer);
    };
    const maxDurationTimer = setTimeout(stopTyping, TYPING_MAX_MS);
    signal.addEventListener('abort', stopTyping, { once: true });
  }

  /** Replaces the text and buttons of one of the bot's DMs. */
  async editDirectMessage(params: {
    userId: string;
    messageId: string;
    content: string;
    buttons?: DiscordButton[];
  }): Promise<void> {
    const message = await this.fetchDirectMessage(
      params.userId,
      params.messageId,
    );
    await message.edit({
      content: params.content,
      components: params.buttons?.length ? [toButtonRow(params.buttons)] : [],
    });
  }

  async download(url: string): Promise<Buffer> {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Discord download failed: HTTP ${response.status}`);
    }
    return Buffer.from(await response.arrayBuffer());
  }

  /**
   * Replaces the bot's reaction on a DM. Discord keeps every reaction added,
   * so the previous one is removed first. `null` only removes.
   */
  async replaceOwnReaction(
    userId: string,
    messageId: string,
    emoji: string | null,
  ): Promise<void> {
    const message = await this.fetchDirectMessage(userId, messageId);
    const botId = this.client.user?.id;
    if (botId) {
      const ownReactions = message.reactions.cache.filter(
        (reaction) => reaction.me,
      );
      await Promise.all(
        ownReactions.map((reaction) => reaction.users.remove(botId)),
      );
    }
    if (emoji) await message.react(emoji);
  }

  async sendDirectMessage(params: {
    userId: string;
    content: string;
    replyToMessageId?: string;
    buttons?: DiscordButton[];
  }): Promise<string> {
    const user = await this.client.users.fetch(params.userId);
    const dmChannel = await user.createDM();
    const message = await dmChannel.send({
      content: params.content,
      reply: params.replyToMessageId
        ? { messageReference: params.replyToMessageId }
        : undefined,
      components: params.buttons?.length ? [toButtonRow(params.buttons)] : [],
    });
    return message.id;
  }

  /** The Gateway reconnects by itself: these logs show its state in Grafana. */
  private listenToConnectionEvents(): void {
    const channel = 'DISCORD';
    this.client.on(Events.ClientReady, () =>
      this.logger.log('Discord connected', {
        event: MESSAGING_LOG_EVENTS.channelConnected,
        channel,
      }),
    );
    this.client.on(Events.ShardDisconnect, (closeEvent) =>
      this.logger.warn('Discord disconnected', {
        event: MESSAGING_LOG_EVENTS.channelDisconnected,
        channel,
        closeCode: closeEvent.code,
      }),
    );
    this.client.on(Events.ShardResume, () =>
      this.logger.log('Discord reconnected', {
        event: MESSAGING_LOG_EVENTS.channelConnected,
        channel,
      }),
    );
    this.client.on(Events.Error, (error) =>
      this.logger.error('Discord client error', error, {
        event: MESSAGING_LOG_EVENTS.channelError,
        channel,
      }),
    );
  }

  private async fetchDirectMessage(
    userId: string,
    messageId: string,
  ): Promise<Message> {
    const user = await this.client.users.fetch(userId);
    const dmChannel = await user.createDM();
    return dmChannel.messages.fetch(messageId);
  }
}

function toDirectMessage(message: Message): DiscordDirectMessage {
  return {
    messageId: message.id,
    authorId: message.author.id,
    content: message.content,
    attachments: message.attachments.map((attachment) => ({
      url: attachment.url,
      contentType: attachment.contentType,
      name: attachment.name,
    })),
  };
}

function toButtonRow(buttons: DiscordButton[]) {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    buttons.map((button) =>
      new ButtonBuilder()
        .setCustomId(button.id)
        .setLabel(button.label)
        .setStyle(BUTTON_STYLES[button.style]),
    ),
  );
}
