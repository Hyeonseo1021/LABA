const { app, BrowserWindow, dialog, ipcMain, net, protocol, screen, shell } = require('electron')
const { createMinutesExporter } = require('./minutes-export.cjs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

const APP_URL = 'golab://bundle/index.html'

protocol.registerSchemesAsPrivileged([
  { scheme: 'golab', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

function createWindow() {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  const area = display.workArea
  const window = new BrowserWindow({
    title: 'LABA · 랩 어시스턴트',
    x: area.x,
    y: area.y,
    width: Math.min(1440, area.width),
    height: Math.min(900, area.height),
    minWidth: 680,
    minHeight: 520,
    backgroundColor: '#2b2b2b',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'minutes-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  window.webContents.setZoomMode('isolated')
  const fitInterface = () => {
    const { width, height } = window.getContentBounds()
    // A wide but shallow window still needs enough vertical space for the controls.
    const factor = Math.max(1, Math.min(1.6, width / 1500 + 0.12, height / 520))
    if (Math.abs(window.webContents.getZoomFactor() - factor) > 0.02) {
      window.webContents.setZoomFactor(factor)
    }
  }
  window.on('resize', fitInterface)
  window.once('ready-to-show', () => {
    window.maximize()
    fitInterface()
    window.show()
  })
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  window.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('golab://bundle/')) event.preventDefault()
  })
  void window.loadURL(APP_URL)
}

const hasLock = app.requestSingleInstanceLock()
if (!hasLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const window = BrowserWindow.getAllWindows()[0]
    if (window) {
      if (window.isMinimized()) window.restore()
      window.focus()
    }
  })

  app.whenReady().then(() => {
    ipcMain.handle('minutes:export-pdf', createMinutesExporter({
      appUrl: APP_URL,
      documents: app.getPath('documents'),
      choose: (sender, options) => dialog.showSaveDialog(BrowserWindow.fromWebContents(sender), options),
    }))
    const root = path.join(app.getAppPath(), 'dist')
    protocol.handle('golab', request => {
      try {
        const url = new URL(request.url)
        if (url.host !== 'bundle') return new Response('Not found', { status: 404 })

        const relative = decodeURIComponent(url.pathname).replace(/^\/+/, '')
        const filePath = path.resolve(root, relative)
        const contained = filePath === root || filePath.startsWith(root + path.sep)
        if (!contained) return new Response('Forbidden', { status: 403 })

        return net.fetch(pathToFileURL(filePath).toString())
      } catch {
        return new Response('Bad request', { status: 400 })
      }
    })

    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
