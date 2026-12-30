const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('labaMinutes', {
  savePdf: title => ipcRenderer.invoke('minutes:export-pdf', title),
})
