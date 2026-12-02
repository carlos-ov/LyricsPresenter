// Lyrics Presenter - main.js

const { app, BrowserWindow, ipcMain, screen, Menu, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const Store = require('./store');

// Sandbox para todos los renderers: el preload solo expone la API mínima.
app.enableSandbox();

let controlWindow = null;
let projectionWindow = null;
let isQuitting = false;
const store = new Store(app.getPath('userData'), 'library.json');

const CONTROL_PAGE = pathToFileURL(path.join(__dirname, 'control.html')).toString();
const PROJECTION_PAGE = pathToFileURL(path.join(__dirname, 'projection.html')).toString();

// Comprueba que una llamada IPC venga del frame principal y de la ventana
// esperada, para que un contenido no confiable no pueda invocar privilegios.
function isTrustedSender(event, win, expectedUrl) {
    if (!win || win.isDestroyed()) return false;
    if (event.sender !== win.webContents) return false;
    const frame = event.senderFrame;
    if (!frame || frame.parent !== null) return false;
    try {
        return frame.url === expectedUrl;
    } catch (e) {
        return false;
    }
}

function assertTrustedSender(event, win, expectedUrl) {
    if (!isTrustedSender(event, win, expectedUrl)) {
        throw new Error('Origen no autorizado para la llamada IPC.');
    }
}

// Bloquea navegaciones, ventanas nuevas y webviews dentro de la app.
function applySecurityHardening(win) {
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    win.webContents.on('will-attach-webview', (event) => event.preventDefault());
}

function createControlWindow() {
    controlWindow = new BrowserWindow({
        width: 1200,
        height: 800,
        minWidth: 900,
        minHeight: 600,
        backgroundColor: '#0b1222',
        title: 'Lyrics Presenter — Control',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webviewTag: false,
            spellcheck: false
        }
    });

    applySecurityHardening(controlWindow);
    controlWindow.loadFile(path.join(__dirname, 'control.html'));

    controlWindow.on('closed', () => {
        try {
            if (projectionWindow && !projectionWindow.isDestroyed()) projectionWindow.close();
        } catch (e) { }
        controlWindow = null;
        if (!isQuitting) {
            isQuitting = true;
            app.quit();
        }
    });
}

function createProjectionWindow(displayId = null, options = {}) {
    if (projectionWindow && !projectionWindow.isDestroyed()) {
        projectionWindow.focus();
        return;
    }

    const displays = screen.getAllDisplays();
    let targetDisplay = displayId
        ? displays.find(d => d.id === displayId)
        : screen.getPrimaryDisplay();
    if (!targetDisplay) targetDisplay = screen.getPrimaryDisplay();

    const width = targetDisplay.bounds.width;
    const height = targetDisplay.bounds.height;
    const x = targetDisplay.bounds.x;
    const y = targetDisplay.bounds.y;

    projectionWindow = new BrowserWindow({
        x,
        y,
        width,
        height,
        frame: false,
        resizable: false,
        movable: false,
        transparent: false,
        backgroundColor: '#000000',
        fullscreenable: false,
        alwaysOnTop: true,
        title: 'Proyección',
        webPreferences: {
            preload: path.join(__dirname, 'preload-projection.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webviewTag: false
        }
    });

    applySecurityHardening(projectionWindow);
    projectionWindow.loadFile(path.join(__dirname, 'projection.html'));

    projectionWindow.on('closed', () => {
        projectionWindow = null;
        controlWindow?.webContents.send('projection-closed');
    });
}

app.on('web-contents-created', (event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-attach-webview', (e) => e.preventDefault());
});

app.whenReady().then(() => {
    createControlWindow();
    Menu.setApplicationMenu(null);
    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createControlWindow();
    });
});

// Limpieza antes de salir: cerrar ventanas y eliminar listeners para evitar handles abiertos
app.on('before-quit', () => {
    isQuitting = true;
    try { if (projectionWindow && !projectionWindow.isDestroyed()) projectionWindow.close(); } catch (e) { }
    try { if (controlWindow && !controlWindow.isDestroyed()) controlWindow.close(); } catch (e) { }
    // eliminar listeners IPC que puedan mantener el event loop vivo
    try { ipcMain.removeAllListeners(); } catch (e) { }
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        // forzar cierre en Windows si algo queda colgado
        app.quit();
        setTimeout(() => {
            try { process.exit(0); } catch (e) { }
        }, 250);
    }
});

ipcMain.on('open-projection', (event, displayId) => {
    if (!isTrustedSender(event, controlWindow, CONTROL_PAGE)) return;
    createProjectionWindow(displayId);
});

ipcMain.on('close-projection', (event) => {
    if (!isTrustedSender(event, controlWindow, CONTROL_PAGE)) return;
    if (projectionWindow && !projectionWindow.isDestroyed()) projectionWindow.close();
});

ipcMain.on('to-projection', (event, msg) => {
    if (!isTrustedSender(event, controlWindow, CONTROL_PAGE)) return;
    if (projectionWindow && !projectionWindow.isDestroyed()) {
        projectionWindow.webContents.send('to-projection', msg);
    }
});

ipcMain.on('projection-request-toggle', (event) => {
    if (!isTrustedSender(event, projectionWindow, PROJECTION_PAGE)) return;
    if (controlWindow && !controlWindow.isDestroyed()) {
        controlWindow.webContents.send('projection-request-toggle');
    }
});

ipcMain.handle('list-displays', (event) => {
    assertTrustedSender(event, controlWindow, CONTROL_PAGE);
    return screen.getAllDisplays().map(d => ({
        id: d.id,
        bounds: d.bounds,
        size: d.size,
        isPrimary: d.id === screen.getPrimaryDisplay().id
    }));
});

ipcMain.handle('get-projection-source', (event) => {
    assertTrustedSender(event, controlWindow, CONTROL_PAGE);
    if (!projectionWindow || projectionWindow.isDestroyed()) return null;
    return projectionWindow.getMediaSourceId();
});

ipcMain.handle('store-get', (event) => {
    assertTrustedSender(event, controlWindow, CONTROL_PAGE);
    return store.get();
});

ipcMain.handle('store-set', (event, data) => {
    assertTrustedSender(event, controlWindow, CONTROL_PAGE);
    if (!Array.isArray(data)) throw new Error('Datos de biblioteca inválidos.');
    return store.set(data);
});

ipcMain.handle('save-file', async (event, payload) => {
    assertTrustedSender(event, controlWindow, CONTROL_PAGE);
    const { defaultName, content, title } = payload || {};
    if (typeof content !== 'string') throw new Error('Contenido inválido.');
    const safeName = typeof defaultName === 'string' && defaultName
        ? path.basename(defaultName)
        : 'Biblioteca.json';
    try {
        const res = await dialog.showSaveDialog({
            title: typeof title === 'string' && title ? title : 'Exportar biblioteca',
            defaultPath: safeName,
            filters: [{ name: 'JSON', extensions: ['json'] }]
        });
        if (res.canceled) return null;
        const filePath = res.filePath;
        fs.writeFileSync(filePath, content, 'utf8');
        return filePath;
    } catch (err) {
        console.error("save-file error:", err);
        throw err;
    }
});