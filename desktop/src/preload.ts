import { contextBridge, ipcRenderer } from "electron";

/** The only things the page can ask of the app: read and save the
 *  connection. Everything else goes through the ordinary /api. */
contextBridge.exposeInMainWorld("desktop", {
  info: () => ipcRenderer.invoke("setup:info"),
  test: (input: unknown) => ipcRenderer.invoke("setup:test", input),
  save: (input: unknown) => ipcRenderer.invoke("setup:save", input),
});
