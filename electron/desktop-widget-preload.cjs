const {contextBridge,ipcRenderer}=require('electron');
const invoke=(action,value)=>ipcRenderer.invoke('scoreler-desktop-widget-action',action,value);
contextBridge.exposeInMainWorld('desktopWidget',{
 gesture:(phase,kind)=>invoke('gesture',{phase,kind}),
 music:value=>invoke('music',value),
 state:()=>invoke('state'),calendar:value=>invoke('calendar',value),peek:()=>invoke('peek'),
 onError:callback=>{const listener=()=>callback();ipcRenderer.on('scoreler-desktop-widget-error',listener);},
 onMusic:callback=>{ipcRenderer.on('scoreler-desktop-widget-music',(_event,value)=>callback(value));},
 subscribe:callback=>{
  const listener=(_event,value)=>callback(value);
  ipcRenderer.on('scoreler-desktop-widget-state',listener);
  return ()=>ipcRenderer.removeListener('scoreler-desktop-widget-state',listener);
 }
});
