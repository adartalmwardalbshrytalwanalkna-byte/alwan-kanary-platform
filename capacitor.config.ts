import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.alwancanary.admin',
  appName: 'إدارة ألوان الكناري',
  webDir: 'dist',
  server: {
    url: 'https://alwan-kanary-platform.vercel.app/admin',
    cleartext: false,
    allowNavigation: ['alwan-kanary-platform.vercel.app'],
  },
  android: {
    allowMixedContent: false,
  },
}

export default config
