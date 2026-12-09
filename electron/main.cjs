const { app, BrowserWindow, shell, dialog, ipcMain, session } = require('electron');
const path = require('path');
const http = require('http');
const { pathToFileURL } = require('url');

let mainWindow = null;
let activeServer = null;

// Only the app's own pages may talk to privileged IPC handlers.
function isTrustedSender(event) {
  try {
    const url = new URL(event.senderFrame ? event.senderFrame.url : event.sender.getURL());
    const allowed = new Set([`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`, new URL(DEV_URL).origin]);
    return allowed.has(url.origin);
  } catch (e) {
    return false;
  }
}

// -------------------------------------------------------------
// Native Dialog IPC Handlers
// -------------------------------------------------------------
ipcMain.handle('dialog:openDirectory', async (event) => {
  if (!isTrustedSender(event)) return null;
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory', 'createDirectory'],
    title: 'Pilih Folder Project untuk Dibuka di Nemesis IDE'
  });
  if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
    return null;
  }
  return result.filePaths[0];
});

ipcMain.on('window:minimize', (event) => {
  if (!isTrustedSender(event)) return;
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
});

ipcMain.on('window:maximize', (event) => {
  if (!isTrustedSender(event)) return;
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  }
});

ipcMain.on('window:close', (event) => {
  if (!isTrustedSender(event)) return;
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
});

ipcMain.on('window:setTitleBarOverlay', (event, options) => {
  if (!isTrustedSender(event)) return;
  if (mainWindow && !mainWindow.isDestroyed() && typeof mainWindow.setTitleBarOverlay === 'function') {
    try {
      mainWindow.setTitleBarOverlay(options);
    } catch (err) {
      console.warn('[Electron] Could not set titleBarOverlay:', err);
    }
  }
});

const PORT = process.env.PORT || 3001;
const DEV_URL = process.env.ELECTRON_DEV_URL || 'http://localhost:5173';
const IS_DEV = process.env.NODE_ENV === 'development';

// -------------------------------------------------------------
// Auto-Updater Configuration (GitHub Releases)
// -------------------------------------------------------------
function setupAutoUpdater() {
  if (IS_DEV || !app.isPackaged) {
    return;
  }

  try {
    const { autoUpdater } = require('electron-updater');
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('update-downloaded', (info) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      dialog.showMessageBox(mainWindow, {
        type: 'info',
        buttons: ['Restart & Terapkan', 'Nanti Saja'],
        defaultId: 0,
        cancelId: 1,
        title: 'Pembaruan Siap Dipasang ⚡',
        message: `Versi baru Nemesis IDE (v${info.version}) berhasil diunduh!`,
        detail: 'Apakah Anda ingin me-restart Nemesis IDE sekarang untuk memasang pembaruan otomatis?'
      }).then((result) => {
        if (result.response === 0) {
          autoUpdater.quitAndInstall();
        }
      });
    }
  });

  setTimeout(() => {
    autoUpdater.checkForUpdatesAndNotify().catch(() => {});
  }, 4000);
  } catch (err) {
    console.warn('[AutoUpdater] Failed to initialize:', err);
  }
}

// -------------------------------------------------------------
// Backend Express Server Management (In-Process)
// -------------------------------------------------------------
function checkServerResponding(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://localhost:${port}/api/tree`, (res) => {
      resolve(true);
    });
    req.on('error', () => {
      resolve(false);
    });
    req.setTimeout(400, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function ensureBackendServer() {
  const isAlreadyRunning = await checkServerResponding(PORT);
  if (isAlreadyRunning) {
    console.log(`[Electron] Backend server already responsive on port ${PORT}`);
    return;
  }

  console.log(`[Electron] Initializing in-process backend server on port ${PORT}...`);
  try {
    const serverPath = path.join(__dirname, '..', 'server', 'index.js');
    const serverModule = await import(pathToFileURL(serverPath).href);
    if (typeof serverModule.startServer === 'function') {
      activeServer = await serverModule.startServer(PORT);
      console.log(`[Electron] In-process backend server started.`);
    }
  } catch (err) {
    console.error('[Electron] Error loading backend server:', err);
  }
}

// -------------------------------------------------------------
// Main Window Lifecycle
// -------------------------------------------------------------
function createWindow() {
  const iconPath = path.join(__dirname, 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 850,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#141416',
    title: 'Nemesis IDE',
    icon: iconPath,
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#141416',
      symbolColor: '#a1a1aa',
      height: 32
    },
    show: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      spellcheck: false,
      preload: path.join(__dirname, 'preload.cjs')
    }
  });

  const targetURL = IS_DEV ? DEV_URL : `http://localhost:${PORT}`;

  // Retry on load failure if server had slight startup delay
  mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
    console.warn(`[Electron] Load failed: ${errorDescription} (${errorCode}). Retrying...`);
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.loadURL(targetURL);
      }
    }, 800);
  });

  // F12 toggles DevTools, but only in development (or when NEMESIS_DEVTOOLS=1)
  const devToolsEnabled = IS_DEV || !app.isPackaged || process.env.NEMESIS_DEVTOOLS === '1';
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (devToolsEnabled && input.key === 'F12' && input.type === 'keyDown') {
      mainWindow.webContents.toggleDevTools();
      event.preventDefault();
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    setupAutoUpdater();
  });

  mainWindow.loadURL(targetURL);

  // Never navigate the privileged window away from the app; send web links to the OS browser
  const appOrigin = new URL(targetURL).origin;
  mainWindow.webContents.on('will-navigate', (event, url) => {
    let origin = '';
    try { origin = new URL(url).origin; } catch (e) {}
    if (origin !== appOrigin) {
      event.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });

  // External links open in default OS browser; no other new windows are allowed
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  // The IDE needs no camera/mic/geolocation/etc. Deny every permission request.
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => callback(false));
  await ensureBackendServer();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('will-quit', () => {
  if (activeServer && typeof activeServer.close === 'function') {
    activeServer.close();
  }
});
