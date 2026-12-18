const fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto');
const {PluginStore}=require('./plugin-store.cjs');
const {themeBootstrap,themeUpdate}=require('./plugin-theme.cjs');
const {buildGeneratedWidget,currentGeneratedWidget,exportGeneratedWidget,creatorName}=require('./generated-widget.cjs');
const SCHEME='scoreler-tool';
function registerScheme(protocol){protocol.registerSchemesAsPrivileged([{scheme:SCHEME,privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,allowServiceWorkers:false}}]);}
async function openSandbox({BrowserWindow,WebContentsView,session,store,id,locale='en',show=true,parent,bounds,onCreated,theme={}}){
 const pkg=await currentGeneratedWidget(store.read(id)),url=SCHEME+'://'+id+'/index.html',connection=session.fromPartition('scoreler-tool-'+crypto.randomUUID(),{cache:false});
 connection.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false));connection.setPermissionCheckHandler(()=>false);connection.setSpellCheckerEnabled(false);
 connection.webRequest.onBeforeRequest((details,callback)=>callback({cancel:details.url!==url&&!(pkg.manifest.apiVersion===2&&details.url.startsWith(SCHEME+'://'+id+'/asset-')&&/^asset-[a-zA-Z0-9_.-]+\.(?:json|js|wasm|onnx|txt)$/.test(details.url.slice((SCHEME+'://'+id+'/').length)))}));connection.on('will-download',event=>event.preventDefault());
 const context=JSON.stringify({apiVersion:pkg.manifest.apiVersion,locale:locale==='zh-CN'?'zh-CN':'en'});
 const boot=`<script>${themeBootstrap(theme,Boolean(parent))}Object.defineProperty(window,'ScorelerPlugin',{value:Object.freeze({...${context},get theme(){return window.__scorelerPluginTheme;}}),writable:false,configurable:false});for(const key of ['RTCPeerConnection','webkitRTCPeerConnection','WebTransport'])Object.defineProperty(window,key,{value:undefined,writable:false,configurable:false});</script>`;
 const csp=`default-src 'none'; script-src 'unsafe-inline' ${pkg.manifest.apiVersion===2?"'self' 'wasm-unsafe-eval'":''}; style-src 'unsafe-inline'; img-src data:; connect-src ${pkg.manifest.apiVersion===2?"'self'":"'none'"}; frame-src 'none'; object-src 'none'; worker-src 'none'; form-action 'none'; base-uri 'none'; sandbox allow-scripts`;
 connection.protocol.handle(SCHEME,request=>{let data,status=200,type='text/html; charset=utf-8';try{if(request.url===url)data=boot+pkg.html;else if(pkg.manifest.apiVersion===2&&request.url.startsWith(SCHEME+'://'+id+'/')){const name=request.url.slice((SCHEME+'://'+id+'/').length);data=store.readAsset(id,name);type=name.endsWith('.wasm')?'application/wasm':name.endsWith('.js')?'text/javascript':name.endsWith('.json')?'application/json':'application/octet-stream';}else throw Error();}catch{status=404;data='Not found';}return new Response(data,{status,headers:{'content-type':type,'content-security-policy':csp,'access-control-allow-origin':'*','x-content-type-options':'nosniff','permissions-policy':'camera=(), microphone=(), geolocation=(), clipboard-read=(), clipboard-write=()'}});});
 const options={title:pkg.manifest.name+' · Scoreler',width:1050,height:780,minWidth:540,minHeight:460,show,autoHideMenuBar:true,webPreferences:{session:connection,contextIsolation:true,nodeIntegration:false,nodeIntegrationInSubFrames:false,sandbox:true,webSecurity:true,devTools:false,spellcheck:false,allowRunningInsecureContent:false}};
 let window;
 if(parent){
  const {EventEmitter}=require('node:events'),view=new WebContentsView({webPreferences:options.webPreferences}),parentContents=parent.webContents;
  view.setBackgroundColor('#00000000');
  parent.contentView.addChildView(view);view.setVisible(false);
  window=new EventEmitter();window.webContents=view.webContents;window.view=view;window.isDestroyed=()=>view.webContents.isDestroyed();
  let closing=false;
  window.close=()=>{if(closing||window.isDestroyed())return;closing=true;if(!parent.isDestroyed())parent.contentView.removeChildView(view);if(!view.webContents.isDestroyed())view.webContents.close();};
  window.setBounds=rect=>{if(closing||window.isDestroyed()||parent.isDestroyed())return;const [width,height]=parent.getContentSize(),zoom=parentContents.getZoomFactor();
   if(!rect||['x','y','width','height'].some(key=>!Number.isFinite(rect[key])))throw Error('Invalid plugin bounds');
   const x=Math.max(0,Math.min(width,Math.round(rect.x*zoom))),y=Math.max(0,Math.min(height,Math.round(rect.y*zoom)));
   const w=Math.max(0,Math.min(width-x,Math.floor(rect.width*zoom))),h=Math.max(0,Math.min(height-y,Math.floor(rect.height*zoom)));
   view.setBounds({x,y,width:w,height:h});view.setVisible(w>0&&h>0);};
  const hide=()=>{if(!window.isDestroyed())view.setVisible(false);},close=()=>window.close();parent.on('resize',hide);parentContents.on('will-navigate',close);parent.once('closed',close);
  view.webContents.once('destroyed',()=>{parent.removeListener('resize',hide);parentContents.removeListener('will-navigate',close);parent.removeListener('closed',close);window.emit('closed');});
  window.show=()=>{};window.setBounds(bounds);
 }else window=new BrowserWindow(options);
 window.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp');window.webContents.setWindowOpenHandler(()=>({action:'deny'}));window.webContents.on('will-navigate',event=>event.preventDefault());window.webContents.on('will-frame-navigate',event=>event.preventDefault());window.webContents.on('will-redirect',event=>event.preventDefault());window.on('closed',()=>{void connection.closeAllConnections();});onCreated?.(window);try{await window.webContents.loadURL(url);}catch(error){window.close();throw error;}return window;
}
function createPlugins({app,BrowserWindow,WebContentsView,session,dialog,getWindow,fetcher=fetch,getTheme=()=>({})}){
 const store=new PluginStore({home:app.getPath('userData'),catalogFile:p.join(app.getAppPath(),'plugins.json'),appVersion:JSON.parse(fs.readFileSync(p.join(app.getAppPath(),'package.json'),'utf8')).version,fetcher});const pending=new Map(),windows=new Map(),widgetViews=new Map();
 const stage=async(bytes,options)=>{for(const [id,v]of pending)if(v.expires<Date.now())pending.delete(id);if(pending.size>=2)throw Error('Finish or cancel the current plugin review first');const review=await store.inspect(bytes);if(options.expected&&(review.manifest.id!==options.expected.id||review.manifest.owner!==options.expected.owner||review.manifest.version!==options.expected.version||review.sha256!==options.expected.sha256))throw Error('Downloaded plugin identity or checksum does not match the catalogue');const token=crypto.randomUUID();pending.set(token,{bytes,options,expires:Date.now()+300000});return {...review,token,origin:options.origin,source:options.source||'Local ZIP',update:options.update||false};};
 async function action(name,value={}){
  if(name==='list')return store.list();
  if(name==='save-widget'){
   const pkg=await buildGeneratedWidget(app.getAppPath(),value.definitionJson);
   const id=pkg.manifest.id,existing=store.state()[id];
   if(existing&&existing.origin!=='generated')throw Error('This plugin ID is already in use');
   const next=existing?store.list():await store.install(pkg.bytes,{origin:'generated'});
   return {...next,id};
  }
  if(name==='export-widget'){
   const owner=creatorName(value.owner);
   if(store.state()[value.id]?.origin!=='generated')throw Error('Generated plugin is unavailable');
   const pkg=await currentGeneratedWidget(store.read(value.id,{allowDisabled:true}));
   const bytes=exportGeneratedWidget(pkg,owner);
   const {canceled,filePath}=await dialog.showSaveDialog(getWindow(),{title:'Export Scoreler plugin ZIP',defaultPath:pkg.manifest.id+'-v'+pkg.manifest.version+'.zip',
    filters:[{name:'Scoreler plugin ZIP',extensions:['zip']}]});
   if(canceled||!filePath)return {exported:false};
   await fs.promises.writeFile(filePath,bytes);
   return {exported:true,sha256:crypto.createHash('sha256').update(bytes).digest('hex')};
  }
  if(name==='refresh')return store.refreshCatalog();
  if(name==='review'){const result=await store.download(value.id,value.version,progress=>getWindow()?.webContents?.send?.('scoreler-plugin-progress',{id:value.id,...progress}));return stage(result.bytes,{origin:'catalogue',expected:result.expected,source:store.catalogue().plugins.find(e=>e.id===value.id).repository,update:!!value.update});}
  if(name==='import'){const result=await dialog.showOpenDialog(getWindow(),{title:'Import toolbox plugin',properties:['openFile'],filters:[{name:'Plugin ZIP',extensions:['zip']}]});if(result.canceled)return null;const path=result.filePaths[0],stat=fs.statSync(path);if(!stat.isFile()||stat.size>256*1024*1024)throw Error('Plugin ZIP must be at most 256 MB');return stage(fs.readFileSync(path),{origin:'local'});}
  if(name==='cancel'){pending.delete(value.token);return {cancelled:true};}
  if(name==='install'){const review=pending.get(value.token);if(!review||review.expires<Date.now()){pending.delete(value.token);throw Error('Plugin review expired. Review the package again.');}const {manifest}=await store.inspect(review.bytes);const result=await dialog.showMessageBox(getWindow(),{type:'question',title:'Scoreler · Install plugin',message:(review.options.update?'Update ':'Install ')+manifest.name+' '+manifest.version+'?',detail:'Author: '+manifest.owner+'\nSource: '+(review.options.source||'Local ZIP (untrusted)')+'\nPermissions: none. No network or Scoreler data API.\nA checksum verifies integrity, not that a plugin is safe.',buttons:['Cancel',review.options.update?'Update':'Install'],defaultId:0,cancelId:0,noLink:true});if(result.response!==1){pending.delete(value.token);return store.list();}const next=await store.install(review.bytes,review.options);pending.delete(value.token);windows.get(manifest.id)?.close();widgetViews.get(manifest.id)?.close();return next;}
  if(name==='enable'){const next=store.enable(value.id,value.enabled);if(!value.enabled){windows.get(value.id)?.close();widgetViews.get(value.id)?.close();}return next;}
  if(name==='uninstall'){const installed=store.state()[value.id];if(!installed)throw Error('Plugin not installed');const result=await dialog.showMessageBox(getWindow(),{type:'question',title:'Scoreler · Uninstall plugin',message:'Uninstall '+installed.manifest.name+'?',detail:'Only this plugin package is removed. Plugins in this initial version have no host-saved settings. Your study records and other plugins are kept.',buttons:['Cancel','Uninstall'],defaultId:0,cancelId:0,noLink:true});if(result.response!==1)return store.list();windows.get(value.id)?.close();widgetViews.get(value.id)?.close();return store.uninstall(value.id);}
  if(name==='resize'||name==='close'){const current=windows.get(value.id);if(!current||current.viewId!==value.viewId)return {closed:true};if(name==='close')current.close();else current.setBounds(value.bounds);return {updated:true};}
  if(name==='open'){if(value.embedded){if(typeof value.viewId!=='string'||value.viewId.length>80)throw Error('Invalid plugin view');windows.get(value.id)?.close();const parent=getWindow();if(!parent||parent.isDestroyed())throw Error('Scoreler window unavailable');const holder=await openSandbox({WebContentsView,session,store,id:value.id,locale:value.locale,theme:getTheme(),parent,bounds:value.bounds,onCreated:holder=>{holder.viewId=value.viewId;windows.set(value.id,holder);
    if(value.display==='widget'){
     holder.webContents.on('context-menu',(_event,point)=>{
      if(parent.isDestroyed())return;
      const bounds=holder.view.getBounds(),zoom=parent.webContents.getZoomFactor();
      parent.webContents.send('scoreler-widget-context-menu',{id:'plugin:'+value.id,x:bounds.x/zoom+point.x,y:bounds.y/zoom+point.y});
     });
    }
    holder.once('closed',()=>{if(windows.get(value.id)===holder)windows.delete(value.id);});}});return {opened:true};}if(windows.get(value.id)&&!windows.get(value.id).isDestroyed()){windows.get(value.id).show();return {opened:true};}const window=await openSandbox({BrowserWindow,session,store,id:value.id,locale:value.locale,theme:getTheme()});windows.set(value.id,window);window.once('closed',()=>windows.delete(value.id));return {opened:true};}
  throw Error('Unsupported plugin action');
 }
 async function embedWidget(id,parent,locale,theme=getTheme()){
  const entry=store.state()[id];
  if(!entry?.enabled||entry.manifest.widget!==true&&entry.origin!=='generated')throw Error('Widget plugin is unavailable');
  return openSandbox({WebContentsView,session,store,id,locale,parent,theme,bounds:{x:0,y:0,width:0,height:0},onCreated:holder=>{
   widgetViews.set(id,holder);
   holder.once('closed',()=>{if(widgetViews.get(id)===holder)widgetViews.delete(id);});
  }});
 }
 return {action,store,embedWidget,refreshTheme(){for(const window of windows.values())if(!window.isDestroyed())void window.webContents.executeJavaScript(themeUpdate(getTheme(),Boolean(window.view))).catch(()=>{});}};
}
module.exports={registerScheme,openSandbox,createPlugins};
