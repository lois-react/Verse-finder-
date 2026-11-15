'use strict';
// Bridge between the windows and the main process. Exposes only what the pages need.
const { contextBridge, ipcRenderer } = require('electron');

const on = channel => fn => {
  const handler = (_e, payload) => fn(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld('verseApp', {
  platform: process.platform,
  // operator window
  getBible: code => ipcRenderer.invoke('bible:get', code),
  getVersions: () => ipcRenderer.invoke('bible:versions'),
  getHymns: () => ipcRenderer.invoke('hymns:get'),
  online: {
    status: () => ipcRenderer.invoke('online:status'),
    setKey: key => ipcRenderer.invoke('online:setKey', key),
    bibles: () => ipcRenderer.invoke('online:bibles'),
    setVersions: list => ipcRenderer.invoke('online:setVersions', list),
    removeKey: () => ipcRenderer.invoke('online:removeKey'),
    chapter: (bibleId, chapterId) => ipcRenderer.invoke('online:chapter', bibleId, chapterId),
  },
  storeGet: key => ipcRenderer.invoke('store:get', key),
  storeSet: (key, value) => ipcRenderer.invoke('store:set', key, value),
  canSaveFile: true,
  saveFile: (name, text) => ipcRenderer.invoke('file:save', { name, text }),
  canBrowse: true,
  openLyricsSearch: query => ipcRenderer.invoke('lyrics:open', query),
  getLyricsSelection: () => ipcRenderer.invoke('lyrics:selection'),
  openProjector: () => ipcRenderer.invoke('projector:open'),
  closeProjector: () => ipcRenderer.send('projector:close'),
  sendSlide: payload => ipcRenderer.send('slide', payload),
  setFullScreen: on => ipcRenderer.send('operator:fullscreen', !!on),
  onLeftFullScreen: on('left-fullscreen'),
  getScreens: () => ipcRenderer.invoke('screens:get'),
  onScreens: on('screens'),
  onDisplayAdded: on('display-added'),
  onCommand: on('command'),
  onRemoteKey: on('remote-key'),
  onToast: on('toast'),
  // projector window
  onSlide: on('slide'),
  sendKey: key => ipcRenderer.send('projector:key', key),
});
