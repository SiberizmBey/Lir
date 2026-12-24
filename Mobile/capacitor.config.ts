import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.anticvalley.lirremote',
  appName: 'Lir Remote',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
    webContentsDebuggingEnabled: true,
  },
  // Yerel ağdaki masaüstü bilgisayara düz http ile bağlanıyoruz.
  // Sayfa da http://localhost üzerinden açılır; böylece WebView
  // "karışık içerik" engeli hiç devreye girmez.
  server: {
    androidScheme: 'http',
    cleartext: true,
  },
};

export default config;
