/**
 * Models by role, not by vendor: services ask for `AI_MODELS.extraction`, the
 * config decides which provider and model answer.
 */
export const AI_MODELS = {
  /** reads documents (images, PDF) into structured data */
  extraction: 'extraction',
} as const;

/**
 * The extraction model of the saas edition, fixed in code (decisions 015 and
 * 030): Mistral Small, 2 to 5 s per receipt, at its default reasoning.
 * Pinned, not `-latest`: a new version is measured with the bench first.
 */
export const SAAS_EXTRACTION_MODEL = {
  provider: 'mistral',
  modelId: 'mistral-small-2603',
} as const;
