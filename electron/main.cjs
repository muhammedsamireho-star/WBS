const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
};

let server = null;
let mainWindow = null;

const PREFERRED_PORT = 48273;

function startStaticServer(distDir) {
  const rootDir = path.resolve(distDir);
  const rootPrefix = rootDir.endsWith(path.sep) ? rootDir : rootDir + path.sep;

  return new Promise((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      const rawUrlPath = (req.url || '/').split('?')[0];
      let relPath;
      try {
        relPath = decodeURIComponent(rawUrlPath === '/' ? '/index.html' : rawUrlPath);
      } catch {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Bad Request');
        return;
      }

      if (relPath.includes('\0')) {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Bad Request');
        return;
      }

      const normalizedRel = relPath.startsWith('/') ? '.' + relPath : './' + relPath;
      let filePath = path.resolve(rootDir, normalizedRel);

      if (filePath !== rootDir && !filePath.startsWith(rootPrefix)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(rootDir, 'index.html');
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      const stream = fs.createReadStream(filePath);
      stream.on('error', () => {
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        }
        res.end('Internal Server Error');
      });
      stream.pipe(res);
    });

    const onListening = () => {
      const address = srv.address();
      resolve({ server: srv, port: address.port });
    };

    srv.once('error', (err) => {
      if (err && (err.code === 'EADDRINUSE' || err.code === 'EACCES')) {
        srv.once('error', reject);
        srv.listen(0, '127.0.0.1', onListening);
      } else {
        reject(err);
      }
    });

    srv.listen(PREFERRED_PORT, '127.0.0.1', onListening);
  });
}

async function createWindow() {
  const distDir = path.join(__dirname, '..', 'dist');
  const indexHtml = path.join(distDir, 'index.html');
  const iconPath = path.join(distDir, 'pwa-512x512.png');

  let started = null;
  try {
    started = await startStaticServer(distDir);
    server = started.server;
  } catch (err) {
    console.warn('Loopback server binding failed; falling back to loadFile:', err);
  }

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'WellCraft — Wellbore & Completion Engineering Suite',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    backgroundColor: '#F8FAFC',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    const localOrigin = started ? `http://127.0.0.1:${started.port}` : null;
    if (/^https?:/i.test(url) && (!localOrigin || !url.startsWith(localOrigin))) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  mainWindow.webContents.on('context-menu', (_event, params) => {
    const hasSelection = Boolean(params.selectionText && params.selectionText.trim().length > 0);
    if (!params.isEditable && !hasSelection) return;

    const template = params.isEditable
      ? [
          { role: 'undo', enabled: Boolean(params.editFlags && params.editFlags.canUndo) },
          { role: 'redo', enabled: Boolean(params.editFlags && params.editFlags.canRedo) },
          { type: 'separator' },
          { role: 'cut', enabled: Boolean(params.editFlags && params.editFlags.canCut) },
          { role: 'copy', enabled: Boolean(params.editFlags && params.editFlags.canCopy) },
          { role: 'paste', enabled: Boolean(params.editFlags && params.editFlags.canPaste) },
          { type: 'separator' },
          { role: 'selectAll', enabled: Boolean(params.editFlags && params.editFlags.canSelectAll) },
        ]
      : [
          { role: 'copy', enabled: Boolean(params.editFlags && params.editFlags.canCopy) },
          { type: 'separator' },
          { role: 'selectAll', enabled: Boolean(params.editFlags && params.editFlags.canSelectAll) },
        ];

    const menu = Menu.buildFromTemplate(template);
    if (mainWindow && !mainWindow.isDestroyed()) {
      menu.popup({ window: mainWindow });
    }
  });

  mainWindow.webContents.on('did-finish-load', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.webContents
      .insertCSS(
        'button[title*="Install WellCraft"], button[title*="Install WBS Design"] { display: none !important; }'
      )
      .catch(() => {});
  });

  if (started) {
    await mainWindow.loadURL(`http://127.0.0.1:${started.port}`);
  } else {
    await mainWindow.loadFile(indexHtml);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function showStartupErrorAndQuit(err) {
  console.error('Failed to launch WellCraft:', err);
  const message = err && err.stack ? err.stack : String(err || 'Unknown startup error');
  dialog.showErrorBox(
    'WellCraft — Startup Error',
    `Unable to start WellCraft.\n\n${message}`
  );
  app.quit();
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    createWindow().catch(showStartupErrorAndQuit);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow().catch(showStartupErrorAndQuit);
      }
    });
  });
}

app.on('window-all-closed', () => {
  if (server) {
    server.close();
    server = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
