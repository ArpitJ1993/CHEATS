const { contextBridge, ipcRenderer } = require('electron');

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('electronAPI', {
  takeScreenshot: () => ipcRenderer.invoke('take-screenshot'),
  saveFile: (content, filename) => ipcRenderer.invoke('save-file', content, filename),
  getDownloadsFolder: () => ipcRenderer.invoke('get-downloads-folder'),
  manualHideApp: () => ipcRenderer.invoke('manual-hide-app'),
  manualShowApp: () => ipcRenderer.invoke('manual-show-app'),
  toggleAppVisibility: () => ipcRenderer.invoke('toggle-app-visibility'),
  getAppVisibilityStatus: () => ipcRenderer.invoke('get-app-visibility-status'),
  onScreenshotTrigger: (callback) => {
    ipcRenderer.on('trigger-screenshot', callback);
  },
  removeScreenshotListener: () => {
    ipcRenderer.removeAllListeners('trigger-screenshot');
  },
  // Audio functionality
  startAudioRecording: () => ipcRenderer.invoke('start-audio-recording'),
  stopAudioRecording: () => ipcRenderer.invoke('stop-audio-recording'),
  cancelAudioRecording: () => ipcRenderer.invoke('cancel-audio-recording'),
  getAudioServiceStatus: () => ipcRenderer.invoke('get-audio-service-status')
});
