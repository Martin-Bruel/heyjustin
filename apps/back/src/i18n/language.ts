/**
 * A language we talk to users in: its ISO 639-1 code, as Intl takes it.
 * To support a new one: add it here and in the Prisma `Language` enum.
 */
export type Language = 'en' | 'fr';

/** One value per language: a language left out does not compile. */
export type Localized<T> = Record<Language, T>;
