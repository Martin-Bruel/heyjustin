/**
 * Names of the log events of this module (the `event` field). Stable: Grafana
 * queries and dashboards filter on them, a rename breaks them silently.
 */
export const MESSAGING_LOG_EVENTS = {
  channelConnected: 'messaging.channel.connected',
  channelDisconnected: 'messaging.channel.disconnected',
  channelError: 'messaging.channel.error',
  messageReceived: 'messaging.message.received',
  buttonClicked: 'messaging.button.clicked',
  handlerFailed: 'messaging.message.handler_failed',
  /** accepted by the app, then not delivered (WhatsApp's `failed` status) */
  deliveryFailed: 'messaging.message.delivery_failed',
  /** a webhook call not signed by the app: refused */
  webhookRejected: 'messaging.webhook.rejected',
  /** a signed notification we cannot read: ignored */
  webhookUnreadable: 'messaging.webhook.unreadable',
} as const;
