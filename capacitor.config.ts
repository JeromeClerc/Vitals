import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ch.vitals.app',
  appName: 'Vitals',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
