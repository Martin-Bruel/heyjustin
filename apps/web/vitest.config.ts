import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    // components render in a simulated browser
    environment: 'jsdom',
    include: ['src/**/*.spec.{ts,tsx}'],
    setupFiles: ['./vitest.setup.ts'],
    // what `next build` writes into the pages (.env.example)
    env: {
      NEXT_PUBLIC_API_URL: 'https://api.heyjustin.test',
      NEXT_PUBLIC_WHATSAPP_NUMBER: '33600000000',
    },
  },
});
