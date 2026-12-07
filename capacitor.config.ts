import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.betwise.ai',
  appName: 'BetWise AI',
  webDir: 'www',
  server: {
    // The APK loads the live BetWise AI app, so API routes and live data remain online.
    url: 'https://betwise-ai-bryan-85774.vercel.app',
    cleartext: false,
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
  },
};

export default config;
