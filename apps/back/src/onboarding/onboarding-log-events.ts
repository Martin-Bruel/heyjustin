/**
 * Names of the log events of this module (the `event` field). Stable: Grafana
 * queries and dashboards filter on them, a rename breaks them silently.
 */
export const ONBOARDING_LOG_EVENTS = {
  /** an unknown number got a company and a user (`withFile`: its first message carries a receipt) */
  trialStarted: 'onboarding.trial.started',
  /** the welcome could not be sent; the user can still send a receipt */
  welcomeNotSent: 'onboarding.welcome.not_sent',
} as const;
