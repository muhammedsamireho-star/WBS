const { app, BrowserWindow, Menu, shell, dialog, ipcMain } = require('electron');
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
let pendingProjectFile = null;

const PREFERRED_PORT = 48273;
const MAX_PROJECT_FILE_BYTES = 20 * 1024 * 1024;
const PROJECT_EXTENSIONS = new Set(['.wellcraft', '.json']);

function extractProjectFileFromArgv(argv) {
  if (!Array.isArray(argv)) return null;
  const startIdx = process.defaultApp ? 2 : 1;
  for (let i = startIdx; i < argv.length; i += 1) {
    const rawArg = argv[i];
    if (typeof rawArg !== 'string') continue;
    const trimmed = rawArg.trim();
    if (!trimmed || trimmed.startsWith('-')) continue;
    const ext = path.extname(trimmed).toLowerCase();
    if (!PROJECT_EXTENSIONS.has(ext)) continue;
    try {
      const resolved = path.resolve(trimmed);
      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        return resolved;
      }
    } catch {
      // Ignore invalid paths in argv
    }
  }
  return null;
}

function readProjectFilePayload(filePath) {
  try {
    const resolved = path.resolve(filePath);
    const stat = fs.statSync(resolved);
    if (!stat.isFile()) return null;
    if (stat.size > MAX_PROJECT_FILE_BYTES) {
      console.warn(`Project file exceeds 20 MB guard: ${resolved}`);
      return null;
    }
    const content = fs.readFileSync(resolved, 'utf8');
    return {
      filePath: resolved,
      fileName: path.basename(resolved),
      content,
    };
  } catch (err) {
    console.warn('Failed to read project file:', err);
    return null;
  }
}

function registerProjectIpcHandlers() {
  ipcMain.handle('wellcraft:get-pending-file', () => {
    const payload = pendingProjectFile;
    pendingProjectFile = null;
    return payload;
  });

  ipcMain.handle('wellcraft:save-file', async (_event, opts) => {
    const {
      defaultFileName = 'Untitled.wellcraft',
      content = '',
      currentFilePath = null,
      forceSaveAs = false,
    } = opts || {};

    if (typeof content !== 'string' || Buffer.byteLength(content, 'utf8') > MAX_PROJECT_FILE_BYTES) {
      return { canceled: true, error: 'Invalid or oversized project content.' };
    }

    try {
      if (currentFilePath && typeof currentFilePath === 'string' && !forceSaveAs) {
        fs.writeFileSync(currentFilePath, content, 'utf8');
        return {
          canceled: false,
          filePath: currentFilePath,
          fileName: path.basename(currentFilePath),
        };
      }

      const targetWin = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
      const result = await dialog.showSaveDialog(targetWin, {
        title: 'Save WellCraft Project',
        defaultPath: defaultFileName,
        filters: [
          { name: 'WellCraft Project', extensions: ['wellcraft'] },
          { name: 'JSON File', extensions: ['json'] },
        ],
      });

      if (result.canceled || !result.filePath) {
        return { canceled: true };
      }

      let targetPath = result.filePath;
      if (!path.extname(targetPath)) {
        targetPath = `${targetPath}.wellcraft`;
      }

      fs.writeFileSync(targetPath, content, 'utf8');
      return {
        canceled: false,
        filePath: targetPath,
        fileName: path.basename(targetPath),
      };
    } catch (err) {
      console.error('Failed to save project file:', err);
      return {
        canceled: true,
        error: err && err.message ? err.message : 'Unable to save project file.',
      };
    }
  });

  ipcMain.handle('wellcraft:open-file', async () => {
    try {
      const targetWin = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
      const result = await dialog.showOpenDialog(targetWin, {
        title: 'Open WellCraft Project',
        properties: ['openFile'],
        filters: [{ name: 'WellCraft Project', extensions: ['wellcraft', 'json'] }],
      });

      if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
        return { canceled: true };
      }

      const payload = readProjectFilePayload(result.filePaths[0]);
      if (!payload) {
        return {
          canceled: true,
          error: 'Could not read the selected file (must be a readable file under 20 MB).',
        };
      }

      return {
        canceled: false,
        filePath: payload.filePath,
        fileName: payload.fileName,
        content: payload.content,
      };
    } catch (err) {
      console.error('Failed to open project file:', err);
      return {
        canceled: true,
        error: err && err.message ? err.message : 'Unable to open project file.',
      };
    }
  });

  ipcMain.on('wellcraft:set-title', (_event, title) => {
    if (mainWindow && !mainWindow.isDestroyed() && typeof title === 'string' && title.trim()) {
      mainWindow.setTitle(title.trim().slice(0, 180));
    }
  });
}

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
      preload: path.join(__dirname, 'preload.cjs'),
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

const initialProjectPath = extractProjectFileFromArgv(process.argv);
if (initialProjectPath) {
  pendingProjectFile = readProjectFilePayload(initialProjectPath);
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    const incomingPath = extractProjectFileFromArgv(commandLine);
    const payload = incomingPath ? readProjectFilePayload(incomingPath) : null;

    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();

      if (payload) {
        if (mainWindow.webContents.isLoadingMainFrame()) {
          pendingProjectFile = payload;
        } else {
          mainWindow.webContents.send('wellcraft:open-project-file', payload);
        }
      }
    } else if (payload) {
      pendingProjectFile = payload;
    }
  });

  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    const payload = readProjectFilePayload(filePath);
    if (!payload) return;
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isLoadingMainFrame()) {
      mainWindow.webContents.send('wellcraft:open-project-file', payload);
    } else {
      pendingProjectFile = payload;
    }
  });

  app.whenReady().then(() => {
    registerProjectIpcHandlers();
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
