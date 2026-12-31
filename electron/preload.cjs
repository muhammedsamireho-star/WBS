const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('wellcraftDesktop', {
  isDesktop: true,
  consumePendingProjectFile: () => ipcRenderer.invoke('wellcraft:get-pending-file'),
  onOpenProjectFile: (cb) => {
    const handler = (_event, payload) => {
      if (typeof cb === 'function') cb(payload);
    };
    ipcRenderer.on('wellcraft:open-project-file', handler);
    return () => ipcRenderer.removeListener('wellcraft:open-project-file', handler);
  },
  saveProjectFile: (opts) => ipcRenderer.invoke('wellcraft:save-file', opts),
  openProjectFileDialog: () => ipcRenderer.invoke('wellcraft:open-file'),
  setWindowTitle: (title) => ipcRenderer.send('wellcraft:set-title', title),
});
