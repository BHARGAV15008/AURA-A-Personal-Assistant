import { MakerSquirrel } from '@electron-forge/maker-squirrel';
import { MakerDMG } from '@electron-forge/maker-dmg';
import { MakerDeb } from '@electron-forge/maker-deb';

const config = {
  packagerConfig: {
    asar: {
      // Native modules (onnxruntime-node) cannot be loaded from inside an asar archive.
      unpack: '**/*.node',
    },
    icon: './public/icon',
    executableName: 'aura',
    appBundleId: 'com.aura.assistant',
    appCategoryType: 'public.app-category.productivity',
    // The Next.js standalone server + its static assets ship as extra resources;
    // electron/main.ts spawns it with the host Node.js runtime in packaged builds.
    extraResource: ['./.next/standalone', './public/icon.png', './scripts/arsenal'],
    // Ship only the packaged Electron entrypoint (+ native onnxruntime). The
    // Next.js app runs from .next/standalone and is not needed in app.asar.
    ignore: (filePath: string) => {
      if (!filePath) return false;
      const allowed = [
        '/package.json',
        '/dist-electron',
        '/node_modules/onnxruntime-node',
        '/node_modules/onnxruntime-common',
      ];
      return !allowed.some((prefix) => filePath === prefix || filePath.startsWith(`${prefix}/`));
    },
    win32metadata: {
      CompanyName: 'AURA Assistant',
      FileDescription: 'Autonomous Universal Reasoning Assistant',
      OriginalFilename: 'aura.exe',
      ProductName: 'AURA Assistant',
      InternalName: 'aura',
    },
  },
  rebuildConfig: {},
  makers: [
    new MakerSquirrel({
      name: 'AURA Assistant',
      setupIcon: './public/icon.ico',
      loadingGif: './public/installer.gif',
    }),
    new MakerDMG({
      name: 'AURA Assistant',
      icon: './public/icon.icns',
      background: './public/dmg-background.png',
      format: 'ULFO',
    }),
    new MakerDeb({
      options: {
        icon: './public/icon.png',
        categories: ['Utility'],
        maintainer: 'AURA Team',
        homepage: 'https://aura-assistant.dev',
      },
    }),
  ],
};

export default config;
