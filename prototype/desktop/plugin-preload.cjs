// Only the trusted plugin presentation shell sees this bridge.
const {ipcRenderer,contextBridge}=require('electron');
if(!process.sandboxed||!process.contextIsolated)throw Error('Plugin renderer isolation required');
contextBridge.exposeInMainWorld('pluginTransport',{
 init:()=>ipcRenderer.invoke('plugin:init'),ready:()=>ipcRenderer.send('plugin:ready'),
 call:(method,value)=>ipcRenderer.invoke('plugin:call',method,value),
 fault:reason=>ipcRenderer.send('plugin:fault',reason),
 listen:fn=>ipcRenderer.on('plugin:event',(_event,data)=>fn(data))
});
