import type { NextConfig } from 'next';
import { PHASE_PRODUCTION_BUILD } from 'next/constants';

/**
 * A static site (decision 033): `next build` writes plain files to `out/`,
 * served by any static host, without a Node server.
 */
export default function nextConfig(phase: string): NextConfig {
  // written into the pages by the build (.env.example): without them every
  // WhatsApp link, or every call to the API, would be broken
  if (phase === PHASE_PRODUCTION_BUILD) {
    const { NEXT_PUBLIC_API_URL, NEXT_PUBLIC_WHATSAPP_NUMBER } = process.env;
    if (!NEXT_PUBLIC_API_URL) {
      throw new Error('NEXT_PUBLIC_API_URL is not set: see .env.example');
    }
    if (!/^\d+$/.test(NEXT_PUBLIC_WHATSAPP_NUMBER ?? '')) {
      throw new Error(
        'NEXT_PUBLIC_WHATSAPP_NUMBER must be the number, digits only: see .env.example',
      );
    }
  }
  return {
    output: 'export',
    // this app, not the repository's root (its package-lock.json is husky's)
    turbopack: { root: import.meta.dirname },
  };
}
