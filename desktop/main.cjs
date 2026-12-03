// Propertymaster for Windows. Starts the Propertymaster server inside the app on
// this computer only (127.0.0.1, a free port), with the member's data kept in
// their own Windows profile, and shows the website in a locked-down window.
// Nothing here sends data anywhere: no telemetry, no crash reporting, no updates.

const { app, BrowserWindow, Menu, shell, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let server = null;
let win = null;

let ctx = null;

function paths() {
  if (app.isPackaged) {
    return {
      src: path.join(process.resourcesPath, 'app-src', 'src'),
      web: path.join(process.resourcesPath, 'app-web'),
      hpi: path.join(process.resourcesPath, 'app-data', 'hpi'),
      boundaries: path.join(process.resourcesPath, 'app-data', 'boundaries', 'boundaries.json'),
      crime: path.join(process.resourcesPath, 'app-data', 'crime', 'crime.json'),
    };
  }
  return { src: path.join(__dirname, '..', 'src'), web: path.join(__dirname, '..', 'web', 'dist'), hpi: path.join(__dirname, 'data', 'hpi'), boundaries: path.join(__dirname, 'data', 'boundaries', 'boundaries.json'), crime: path.join(__dirname, 'data', 'crime', 'crime.json') };
}

// The UK House Price Index file shipped with the app is loaded into the member's
// own database the first time, and again only when a newer file ships. It runs
// after the window has opened, and a failure leaves the example charts in place.
async function loadBundledHpi() {
  const p = paths();
  const metaPath = path.join(p.hpi, 'hpi.json');
  if (!fs.existsSync(metaPath)) return;
  const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  const { hpiStatus, importHpi } = await import(pathToFileURL(path.join(p.src, 'area', 'hpi-store.js')).href);
  const now = hpiStatus(ctx);
  if (now.loaded && now.fileName === meta.fileName) return;
  importHpi(ctx, {
    text: fs.readFileSync(path.join(p.hpi, meta.fileName), 'utf8'),
    fileName: meta.fileName,
    sourceUrl: meta.sourceUrl,
    published: meta.published,
    importedBy: 'Propertymaster for Windows',
  });
}

async function startServer() {
  const p = paths();
  const { createContext } = await import(pathToFileURL(path.join(p.src, 'core', 'context.js')).href);
  const { createApiServer } = await import(pathToFileURL(path.join(p.src, 'server', 'api.js')).href);
  ctx = createContext({ dbPath: path.join(app.getPath('userData'), 'propertymaster.db'), config: { boundariesPath: p.boundaries, crimePath: p.crime } });
  server = createApiServer(ctx, { staticDir: p.web });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return `http://127.0.0.1:${server.address().port}/`;
}

async function createWindow() {
  const url = await startServer();
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 380,
    title: 'Propertymaster',
    backgroundColor: '#14213D',
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true },
  });
  const origin = new URL(url).origin;
  // Links to other sites open in the computer's own browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:\/\//.test(target) && !target.startsWith(origin)) shell.openExternal(target);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, target) => {
    if (!target.startsWith(origin)) {
      event.preventDefault();
      if (/^https?:\/\//.test(target)) shell.openExternal(target);
    }
  });
  await win.loadURL(url);
  setTimeout(() => {
    loadBundledHpi().catch((err) => console.error('House price figures not loaded:', err.message));
  }, 1500);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    // Camera, microphone, location, notifications and the rest: refused.
    session.defaultSession.setPermissionRequestHandler((_wc, _perm, done) => done(false));
    createWindow().catch((err) => {
      console.error(err);
      app.quit();
    });
  });

  app.on('window-all-closed', () => {
    if (server) server.close();
    app.quit();
  });
}
