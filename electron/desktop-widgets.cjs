const fs=require('node:fs');
const path=require('node:path');
const {atomicWrite}=require('./windows-icon.cjs');
const {pluginTheme,themeUpdate}=require('./plugin-theme.cjs');
const {clampBounds}=require('./companion-state.cjs');
const {lowerDesktopWidget}=require('./desktop-widget-z-order.cjs');
const {resizedWidgetBounds,ids,isPluginId,modes,normalizeWidgetLayout,availableWidgetBounds,edgeSide,edgeWidgetBounds,desktopWidgetItems,desktopMailItems,widgetAppearance,widgetTheme,widgetAccents,widgetTransparency,widgetSurfaceOpacity,widgetImageColors}=require('./desktop-widget-state.cjs');

const titles={
 upcoming:'Upcoming tasks',reminders:'Reminders',agenda:'Agenda',deadlines:'Tasks & deadlines',
 email:'Recent emails',shortcuts:'Study shortcuts','quick-chat':'Quick chat',encouragement:'Encouragement',music:'Music',
};
function createDesktopWidgets({BrowserWindow,Menu,screen,ipcMain,home,getAppearance,getEvents,getMail=()=>null,
 getPlugin=()=>null,attachPlugin,nativeImage,validateMain,getMainWindow,openCalendar,openPage,getEncouragement=()=>'',isQuitting}){
 const file=path.join(home,'config','desktop-widgets.json'),windows=new Map(),pendingBounds=new Map();
 const expanded=new Set(),pluginViews=new Map(),lowering=new Map(),gestures=new Map();
 let lastImage,themeGlints=[],music=null;
 let saved,items=desktopWidgetItems([]),loaded=false,failed=false,timer,refreshing=false,disposed=false;
 try{saved=normalizeWidgetLayout(JSON.parse(fs.readFileSync(file,'utf8')));}
 catch{saved=normalizeWidgetLayout();}
 const persist=()=>{
  fs.mkdirSync(path.dirname(file),{recursive:true});
  atomicWrite(file,Buffer.from(JSON.stringify(saved)));
 };
 const appearance=id=>{
  const value=getAppearance(),local=saved[id]?.appearance??{};
  const raw=widgetTheme(value,local),theme=pluginTheme(raw);
  const transparency=local.transparency??18,customOpacity=local.transparency!==undefined;
  const image=!local.scheme&&!local.accent?value?.image:undefined;
  return {raw,theme,transparency,customOpacity,glints:pictureGlints(image),locale:value?.locale==='en'?'en':'zh-CN'};
 };
 function pictureGlints(image){
  if(!image||!nativeImage)return [];
  if(image===lastImage)return themeGlints;
  lastImage=image;
  themeGlints=[];
  try{
   const sample=nativeImage.createFromDataURL(image).resize({width:32,height:32,quality:'good'});
   const {width,height}=sample.getSize();
   themeGlints=widgetImageColors(sample.toBitmap(),width,height);
  }catch{}
  return themeGlints;
 }
 function refreshWindowAppearance(id){
  const {raw}=appearance(id);
  const view=pluginViews.get(id);
  if(view&&!view.isDestroyed())void view.webContents.executeJavaScript(themeUpdate(raw)).catch(()=>{});
 }
 const snapshot=id=>{
  const mail=id==='email'?getMail():null;
  const {theme,transparency,customOpacity,glints,locale}=appearance(id);
  const config=saved[id],collapsed=config.placement==='edge'&&!expanded.has(id);
  const bounds=config.bounds??windows.get(id)?.getBounds();
  const side=collapsed&&bounds?edgeSide(bounds,screen.getDisplayMatching(bounds).workArea):undefined;
  return {id,pluginName:isPluginId(id)?getPlugin(id)?.manifest.name:undefined,
   pinned:config.pinned,placement:config.placement,collapsed,side,
   rows:id==='email'?desktopMailItems(mail?.messages):items[id]??[],
   loaded:mail?true:loaded,failed:mail?!!mail.error:failed,mailConfigured:mail?.configured===true,theme,transparency,opacity:widgetSurfaceOpacity[transparency],customOpacity,glints,locale,
   ...(id==='music'?{music}:{}),
   ...(id==='encouragement'?{message:getEncouragement(locale)}:{})};
 };
 const emitSettings=()=>{
  const main=getMainWindow();
  if(main&&!main.isDestroyed())main.webContents.send('scoreler-desktop-widget-settings',saved);
 };
 const emit=()=>{
  for(const [id,win] of windows)if(!win.isDestroyed())win.webContents.send('scoreler-desktop-widget-state',snapshot(id));
 };
 function remember(id,win){
  if(win.isDestroyed()||saved[id].placement==='edge'&&!expanded.has(id))return;
  saved=normalizeWidgetLayout({...saved,[id]:{...saved[id],bounds:win.getBounds()}});
  persist();
 }
 function updatePluginBounds(id,win){
  const view=pluginViews.get(id);
  if(!view||view.isDestroyed()||win.isDestroyed())return;
  const [width,height]=win.getContentSize();
  const collapsed=saved[id].placement==='edge'&&!expanded.has(id);
  view.setBounds({x:1,y:25,width:collapsed?0:width-2,height:collapsed?0:height-26});
 }
 function lower(id,win){
  lowering.get(id)?.abort();
  const controller=new AbortController();
  lowering.set(id,controller);
  void lowerDesktopWidget(win,controller.signal).finally(()=>{
   if(lowering.get(id)===controller)lowering.delete(id);
  });
 }
 function arrange(id,win){
  const config=saved[id],current=win.getBounds();
  const area=screen.getDisplayMatching(config.bounds??current).workArea;
  const bounds=availableWidgetBounds(id,config,area);
  const collapsed=config.placement==='edge'&&!expanded.has(id);
  if(config.placement!=='desktop')lowering.get(id)?.abort();
  let target=bounds;
  if(collapsed){
   const side=edgeSide(bounds,area);
   const peers=Object.keys(saved).filter(other=>{
    const props=saved[other],original=props.bounds;
    if(other===id)return true;
    if(!props.visible||props.placement!=='edge'||!original||expanded.has(other)||!windows.has(other))return false;
    const display=screen.getDisplayMatching(original).workArea;
    return display.x===area.x&&display.y===area.y&&edgeSide(original,display)===side;
   });
   target=edgeWidgetBounds({bounds},area,peers.indexOf(id),peers.length);
  }
  win.setBounds(target);
  win.setAlwaysOnTop(config.pinned);
  updatePluginBounds(id,win);
 }
 function arrangeEdges(){
  for(const [id,win] of windows){
   if(!win.isDestroyed()&&saved[id].placement==='edge'&&!expanded.has(id))arrange(id,win);
  }
 }
 function showMenu(id,win){
  if(!Menu||win.isDestroyed())return;
  const en=appearance().locale==='en';
  const layoutLabels=en?['Always on top','Hide at screen edge','Behind windows']:['始终置顶','隐藏到屏幕边缘','置于窗口后方'];
  const shapes=[
   ...(id==='music'?[{label:en?'Compact':'紧凑',width:248,height:195}]:[]),
   {label:en?'Wide':'宽版',width:520,height:230},
   {label:en?'Tall':'竖版',width:310,height:420},
  ];
  const resize=({width,height})=>{
   const bounds=saved[id].bounds??win.getBounds();
   update(id,{}, {...bounds,width,height});
  };
  const local=saved[id].appearance??{};
  const customize=(key,value)=>{
   const next={...saved[id].appearance};
   if(value===undefined)delete next[key];else next[key]=value;
   update(id,{appearance:next});
  };
  const choice=(text,key,values,current)=>({label:text,submenu:values.map(([label,value])=>({
   label,type:'radio',checked:value===current,click:()=>customize(key,value),
  }))});
  const accentLabels=en?['Sage','Ocean','Lavender','Amber','Rose']:['鼠尾草','海洋蓝','薰衣草','暖琥珀','玫瑰'];
  const glassLabels=en?['Solid','Frosted','Glass','Clear']:['不透明','磨砂','玻璃','通透'];
  Menu.buildFromTemplate([
   ...modes.map((placement,index)=>({label:layoutLabels[index],type:'radio',checked:saved[id].placement===placement,
    click:()=>update(id,{placement})})),
   {type:'separator'},
   {label:en?'Shape':'形状',submenu:shapes.map(shape=>({label:shape.label,click:()=>resize(shape)}))},
   choice(en?'Theme':'主题','scheme',[[en?'Follow Scoreler':'跟随 Scoreler',undefined],
    [en?'Light':'浅色','light'],[en?'Dark':'深色','dark']],local.scheme),
   choice(en?'Accent':'强调色','accent',[[en?'Scoreler accent':'跟随 Scoreler',undefined],
    ...Object.values(widgetAccents).map((value,index)=>[accentLabels[index],value])],local.accent),
   choice(en?'Transparency':'透明度','transparency',widgetTransparency.map((value,index)=>[glassLabels[index],value]),local.transparency??18),
   {type:'separator'},
   {label:en?'Close widget':'关闭小组件',click:()=>win.close()},
  ]).popup({window:win});
 }
 function reposition(){
  for(const [id,win] of windows){
   if(!win.isDestroyed())arrange(id,win);
  }
 }
 async function refresh(){
  if(!windows.size||refreshing||disposed)return;
  refreshing=true;
  try{
   items=desktopWidgetItems(await getEvents());
   loaded=true;failed=false;
  }catch{failed=true;}
  finally{refreshing=false;if(!disposed)emit();}
 }
 function open(id){
  if(windows.has(id)||disposed||isPluginId(id)&&!getPlugin(id))return;
  const config=saved[id],area=config.bounds?screen.getDisplayMatching(config.bounds).workArea:screen.getPrimaryDisplay().workArea;
  const win=new BrowserWindow({...availableWidgetBounds(id,config,area),
    title:'Scoreler · '+(titles[id]??getPlugin(id)?.manifest.name??'Widget'),
    frame:false,show:false,skipTaskbar:true,maximizable:false,minimizable:false,alwaysOnTop:config.pinned,
    transparent:true,resizable:false,backgroundColor:'#00000000',
    webPreferences:{preload:path.join(__dirname,'desktop-widget-preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}
  });
  windows.set(id,win);
  win.webContents.on('context-menu',()=>showMenu(id,win));
  win.on('page-title-updated',event=>event.preventDefault());
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',event=>event.preventDefault());
  win.webContents.once('did-finish-load',()=>{
   emit();
   if(isPluginId(id)&&attachPlugin)void attachPlugin(id,win,appearance(id).locale,appearance(id).raw).then(view=>{
    if(win.isDestroyed()){view.close();return;}
    pluginViews.set(id,view);updatePluginBounds(id,win);refreshWindowAppearance(id);
    view.webContents.on('context-menu',()=>showMenu(id,win));
   }).catch(()=>{if(!win.isDestroyed())win.webContents.send('scoreler-desktop-widget-error');});
  });
  win.once('ready-to-show',()=>{
   if(win.isDestroyed()||!saved[id].visible)return;
   arrange(id,win);win.showInactive();win.setAlwaysOnTop(saved[id].pinned);arrangeEdges();
   if(saved[id].placement==='desktop')lower(id,win);
  });
  const changed=()=>{
   setImmediate(()=>updatePluginBounds(id,win));
   clearTimeout(pendingBounds.get(id));
   pendingBounds.set(id,setTimeout(()=>{pendingBounds.delete(id);remember(id,win);},200));
  };
  win.on('resize',changed);
  win.on('move',changed);
  win.on('blur',()=>{
   if(gestures.has(id))return;
   if(saved[id].placement==='desktop'){lower(id,win);return;}
   if(saved[id].placement!=='edge'||!expanded.has(id))return;
   remember(id,win);expanded.delete(id);arrangeEdges();emit();
  });
  win.on('close',()=>{
   if(disposed||isQuitting())return;
   remember(id,win);
   saved={...saved,[id]:{...saved[id],visible:false}};
   persist();emitSettings();
  });
  win.on('closed',()=>{
   clearTimeout(pendingBounds.get(id));pendingBounds.delete(id);
   expanded.delete(id);pluginViews.delete(id);gestures.delete(id);
   lowering.get(id)?.abort();lowering.delete(id);
   if(windows.get(id)===win)windows.delete(id);
   if(!disposed)arrangeEdges();
  });
  void win.loadFile(path.join(__dirname,'desktop-widget.html')).catch(()=>{
   if(!win.isDestroyed())win.close();
  });
  void refresh();
 }
 function update(id,patch,position){
  const validAppearance=value=>value&&typeof value==='object'&&!Array.isArray(value)&&
   Object.keys(value).length===Object.keys(widgetAppearance(value)).length;
  if((!ids.includes(id)&&!(isPluginId(id)&&getPlugin(id)))||!patch||typeof patch!=='object'||Array.isArray(patch)||
    Object.keys(patch).some(key=>key==='placement'?!modes.includes(patch[key]):key==='appearance'?!validAppearance(patch[key]):
      !['visible','pinned','resetPosition'].includes(key)||typeof patch[key]!=='boolean'))throw Error('Invalid desktop widget setting');
  const win=windows.get(id);
  const {resetPosition,pinned,...options}=patch;
  const previous=saved[id]??{visible:false,placement:'top'};
  const shown=win&&!win.isDestroyed()&&(previous.placement!=='edge'||expanded.has(id));
  const config={...previous,...(shown?{bounds:win.getBounds()}:{}),...options};
  if(pinned!==undefined)config.placement=pinned?'top':'desktop';
  if(position)config.bounds=position;
  if(resetPosition)delete config.bounds;
  saved=normalizeWidgetLayout({...saved,[id]:config});
  persist();
  if(saved[id].visible){
   if(!win)open(id);
   else{
    if(patch.placement!==undefined||pinned!==undefined)expanded.delete(id);
    if(resetPosition||position||patch.placement!==undefined||pinned!==undefined)arrange(id,win);
    if(patch.appearance!==undefined)refreshWindowAppearance(id);
    if(!win.isVisible())win.showInactive();
    if(saved[id].placement==='desktop')lower(id,win);
   }
  }else if(win&&!win.isDestroyed())win.destroy();
  arrangeEdges();emit();emitSettings();return saved;
 }
 function handleGesture(id,value){
  const win=windows.get(id);
  const {phase,kind}=value??{};
  const current=gestures.get(id);
  if(phase==='finish'){
   if(!current)return false;
   gestures.delete(id);
   if(!current.changed)return false;
   const bounds=win.getBounds();
   win.setBounds(clampBounds(bounds,screen.getDisplayMatching(bounds).workArea));
   remember(id,win);
   if(saved[id].placement==='desktop')lower(id,win);
   return true;
  }
  if(saved[id].placement==='edge'&&!expanded.has(id))return false;
  const point=screen.getCursorScreenPoint();
  if(phase==='start'&&['move','resize'].includes(kind)){
   lowering.get(id)?.abort();
   gestures.set(id,{kind,point,bounds:win.getBounds(),changed:false});
   return true;
  }
  if(phase!=='track'||!current)return false;
  const dx=point.x-current.point.x,dy=point.y-current.point.y;
  if(!current.changed&&Math.hypot(dx,dy)<4)return false;
  const bounds=current.bounds;
  current.changed=true;
  if(current.kind==='move')win.setPosition(bounds.x+dx,bounds.y+dy);
  else{
   const area=screen.getDisplayMatching(bounds).workArea;
   win.setBounds(resizedWidgetBounds(id,bounds,area,dx,dy));
  }
  return true;
 }
 function senderWidget(event){
  for(const [id,win] of windows)if(!win.isDestroyed()&&event.sender===win.webContents&&event.senderFrame===win.webContents.mainFrame)return id;
  throw Error('Invalid desktop widget caller');
 }
 ipcMain.handle('scoreler-desktop-widgets',(event,action,value)=>{
  validateMain(event);
  if(action==='state')return saved;
  if(action==='set')return update(value?.id,value?.patch);
  if(action==='detach'){
   const point=screen.getCursorScreenPoint(),main=getMainWindow();
   if(!['drag','button'].includes(value?.origin))throw Error('Invalid desktop widget gesture');
   const bounds=main.getBounds();
   if(value.origin==='drag'&&point.x>=bounds.x&&point.x<bounds.x+bounds.width&&point.y>=bounds.y&&point.y<bounds.y+bounds.height)return saved;
   const old=saved[value.id]?.bounds;
   const position=value.origin==='drag'?{x:point.x-110,y:point.y-18,width:old?.width??326,height:old?.height??310}:undefined;
   return update(value.id,{visible:true},position);
  }
  throw Error('Invalid desktop widgets action');
 });
 ipcMain.handle('scoreler-desktop-widget-action',(event,action,value)=>{
  const id=senderWidget(event);
  if(action==='state')return snapshot(id);
  if(action==='gesture')return handleGesture(id,value);
  if(action==='peek'&&saved[id].placement==='edge'){
   expanded.add(id);const win=windows.get(id);arrange(id,win);arrangeEdges();win.focus();emit();return snapshot(id);
  }
  if(action==='music'&&id==='music'){
   const command=['toggle','next','previous','mode'].includes(value)?value:
    Number.isFinite(value?.seek)?{seek:Math.max(0,value.seek)}:null;
   if(!command)throw Error('Invalid music action');
   getMainWindow()?.webContents.send('scoreler-music-command',command);
   return true;
  }
  if(action==='calendar'){
   if(isPluginId(id)){openPage?.('toolbox',undefined,id);return true;}
   let target=id==='music'?'music':id==='encouragement'?'home':id==='email'?'email':id==='quick-chat'?'assistant':id==='shortcuts'?'toolbox':'calendar';
   let prompt;
   if(id==='quick-chat'&&typeof value==='string')prompt=value.trim().slice(0,4000);
   if(id==='shortcuts'){
    if(value==='calendar'||value==='library')target=value;
    else if(value==='practice'){
     target='assistant';
     prompt=appearance().locale==='en'?'Help me create a practice test.':'帮我生成一份练习测试。';
    }
   }
   if(openPage)openPage(target,prompt);else openCalendar?.();
   return true;
  }
  throw Error('Invalid widget action');
 });
 ipcMain.handle('scoreler-music-snapshot',(event,value)=>{
  validateMain(event);
  if(!value||typeof value.title!=='string'||typeof value.lyric!=='string'||
   !Number.isFinite(value.time)||!Number.isFinite(value.duration)||!['order','shuffle','repeat'].includes(value.mode))throw Error('Invalid music state');
  music={title:value.title.slice(0,255),lyric:value.lyric.slice(0,500),time:value.time,duration:value.duration,playing:value.playing===true,mode:value.mode,
   levels:Array.isArray(value.levels)?value.levels.slice(0,18).map(n=>Number.isFinite(n)?Math.max(0,Math.min(1,n)):0):[]};
  const win=windows.get('music');
  if(win&&!win.isDestroyed())win.webContents.send('scoreler-desktop-widget-music',music);
 });
 return {refreshAppearance(){
   for(const [id,win] of windows)if(!win.isDestroyed())refreshWindowAppearance(id);
   emit();
  },toggle:id=>update(id,{visible:!saved[id].visible}),hasWindows:()=>windows.size>0,
  start(){
   if(timer)return;
   for(const id of Object.keys(saved))if(saved[id].visible)open(id);
   timer=setInterval(()=>void refresh(),15000);
   screen.on('display-removed',reposition);
   screen.on('display-metrics-changed',reposition);
  },
  dispose(){
   disposed=true;clearInterval(timer);
   screen.removeListener('display-removed',reposition);
   screen.removeListener('display-metrics-changed',reposition);
   for(const [id,win] of windows){
    clearTimeout(pendingBounds.get(id));pendingBounds.delete(id);
    if(!win.isDestroyed()){remember(id,win);win.destroy();}
   }
   windows.clear();
  }
 };
}
module.exports={createDesktopWidgets};
