/** The conversation with Justin: wa.me opens WhatsApp, or WhatsApp Web. */
export const WHATSAPP_URL = `https://wa.me/${process.env.NEXT_PUBLIC_WHATSAPP_NUMBER}`;

/**
 * The same conversation, its first message prefilled: any first message
 * from an unknown number starts a trial (decision 033).
 */
export const TRIAL_URL = `${WHATSAPP_URL}?text=${encodeURIComponent('Bonjour Justin !')}`;
