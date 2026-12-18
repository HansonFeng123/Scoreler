const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {app,BrowserWindow,WebContentsView,session,protocol,ipcMain,screen,nativeImage}=require('electron');
const {createDesktopWidgets}=require('../electron/desktop-widgets.cjs');
const {lowerDesktopWidget}=require('../electron/desktop-widget-z-order.cjs');
const {createPlugins,registerScheme}=require('../electron/plugins.cjs');
const {zipFiles}=require('../electron/plugin-zip.cjs');
registerScheme(protocol);
const runtime=path.resolve(__dirname,'..','runtime');
fs.mkdirSync(runtime,{recursive:true});
const profile=fs.mkdtempSync(path.join(runtime,'desktop-windows-'));
app.setPath('userData',profile);
app.disableHardwareAcceleration();
app.on('window-all-closed',()=>{});
let manager,calendarOpen=0;
const now=Date.now();
const states=[];
const events=[
 {id:'upcoming',kind:'lesson',title:'Phy1 · A508',subject:'Phy1',start:new Date(now+300000).toISOString(),end:new Date(now+3600000).toISOString()},
 {id:'math',kind:'lesson',title:'Math · A505',subject:'Math',start:new Date(now+3900000).toISOString(),end:new Date(now+6300000).toISOString()},
 {id:'essay',kind:'assignment',title:'Read the essay outline',subject:'English',start:new Date(now+7200000).toISOString(),end:new Date(now+7300000).toISOString()},
 {id:'overdue',kind:'assignment',title:'Chemistry worksheet',start:new Date(now-3600000).toISOString(),end:new Date(now-1800000).toISOString()}
];
let appearance={locale:'en',theme:'light',palette:'ocean'};
let openedMenu;
const Menu={buildFromTemplate:items=>({popup:({window})=>{openedMenu={window,items};}})};
const options={BrowserWindow,Menu,screen,ipcMain,nativeImage,home:profile,getAppearance:()=>appearance,getEvents:async()=>events,
 getMail:()=>({configured:true,messages:[{subject:'Physics room moved',from:'School office',date:new Date(now).toISOString(),unread:true,text:'Body outside widget'}]}),
 validateMain:()=>{},getMainWindow:()=>({isDestroyed:()=>false,webContents:{send:(_channel,value)=>states.push(value)}}),
 getEncouragement:locale=>locale==='en'?'Rest is part of learning, too.':'休息也是学习的一部分。',
 openPage:page=>{if(page==='calendar')calendarOpen++;if(page==='home')states.push('home');},isQuitting:()=>false};
const filter=key=>BrowserWindow.getAllWindows().find(win=>win.getTitle().endsWith(key));
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function waitFor(condition,label){
 for(let i=0;i<80;i++){try{const result=await condition();if(result)return result;}catch{}await pause(80);}
 throw Error('Timed out waiting for '+label);
}
const text=(win,query)=>win.webContents.executeJavaScript('document.querySelector('+JSON.stringify(query)+')?.textContent');
function choose(win,label,submenu){
 openedMenu=null;
 win.webContents.emit('context-menu',{}, {});
 assert.equal(openedMenu?.window,win);
 const entries=submenu?openedMenu.items.find(item=>item.label===submenu).submenu:openedMenu.items;
 const item=entries.find(item=>item.label===label);
 assert.ok(item,'Expected widget action '+label);
 item.click();
}
async function probeWindowsWidget(win,action,first,second){
 const handle=win.getNativeWindowHandle().readBigInt64LE();
 const output=path.join(profile,'composited-clear.png');
 const source=`
 $ErrorActionPreference = 'Stop'
 Add-Type -AssemblyName System.Drawing
 Add-Type -TypeDefinition @'
 using System;
 using System.Runtime.InteropServices;
 using System.Threading;
 public static class ScorelerWidgetProbe {
  [StructLayout(LayoutKind.Sequential)]
  private struct Point { public int X,Y; }
  [DllImport("user32.dll")] private static extern bool GetCursorPos(out Point point);
  [DllImport("user32.dll")] private static extern bool SetCursorPos(int x,int y);
  [DllImport("user32.dll")] private static extern IntPtr WindowFromPhysicalPoint(Point point);
  [DllImport("user32.dll")] private static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr window,uint flags);
  [DllImport("user32.dll")] private static extern void mouse_event(uint flags,uint x,uint y,uint data,UIntPtr extra);
  public static bool Drag(long handle,int x,int y,int toX,int toY) {
   SetThreadDpiAwarenessContext(new IntPtr(-4));
   Point previous;
   GetCursorPos(out previous);
   var hovered=GetAncestor(WindowFromPhysicalPoint(new Point {X=x,Y=y}),2);
   if(hovered!=new IntPtr(handle)) {
    Console.WriteLine("Expected window "+handle+" at "+x+","+y+" but found "+hovered);
    return false;
   }
   SetCursorPos(x,y);
   try {
    mouse_event(2,0,0,0,UIntPtr.Zero);
    Thread.Sleep(125);
    for(int i=1;i<=12;i++){
     SetCursorPos(x+(toX-x)*i/12,y+(toY-y)*i/12);
     Thread.Sleep(20);
    }
   } finally {
    mouse_event(4,0,0,0,UIntPtr.Zero);
    Thread.Sleep(120);
    SetCursorPos(previous.X,previous.Y);
   }
   return true;
  }
 }
'@
 ${action==='drag'? `if(-not [ScorelerWidgetProbe]::Drag(${handle},${first.x},${first.y},${second.x},${second.y})){throw 'Test widget is occluded'}` : `
 $image = [Drawing.Bitmap]::new(${second.x-first.x},${second.y-first.y})
 $graphics = [Drawing.Graphics]::FromImage($image)
 try {
  $graphics.CopyFromScreen(${first.x},${first.y},0,0,$image.Size,[Drawing.CopyPixelOperation]::SourceCopy)
  $left = $image.GetPixel([int]($image.Width*0.32),[int]($image.Height*0.84))
  $right = $image.GetPixel([int]($image.Width*0.68),[int]($image.Height*0.84))
  @($left.R,$left.G,$left.B,$right.R,$right.G,$right.B) -join ','
  ${action==='capture'?`$image.Save('${output.replaceAll("'","''")}',[Drawing.Imaging.ImageFormat]::Png)`:''}
 } finally {$graphics.Dispose();$image.Dispose()}
 `}
 `;
 const shell=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
 try{
  const {stdout}=await promisify(execFile)(shell,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(source,'utf16le').toString('base64')],{windowsHide:true,timeout:10000});
  return stdout.trim().split(',').map(Number);
 }catch(error){throw Error('Windows widget probe failed ('+action+'): '+(error.stdout||'')+String(error.stderr).slice(-850));}
}

async function verifyWindowsGlassAndDrag(win){
 if(process.platform!=='win32')return;
 const area=screen.getPrimaryDisplay().workArea;
 const board=new BrowserWindow({x:area.x+Math.floor(area.width*.3),y:area.y+65,width:660,height:480,
  frame:false,show:false,alwaysOnTop:true});
 try{
  await board.loadURL('data:text/html,'+encodeURIComponent('<body style="margin:0;background:linear-gradient(90deg,#77bbeb 50%,#af8ae6 50%);height:100vh"></body>'));
  board.showInactive();
  const boardBounds=board.getBounds();
  win.setBounds({x:boardBounds.x+110,y:boardBounds.y+52,width:440,height:250});win.moveTop();
  const before=win.getBounds();
  const point=(x,y)=>screen.dipToScreenPoint({x,y});
  const crop=[point(before.x,before.y),point(before.x+before.width,before.y+before.height)];
  choose(win,'Clear','Transparency');
  await waitFor(()=>win.webContents.executeJavaScript("getComputedStyle(document.documentElement).getPropertyValue('--widget-alpha')==='18%'"),'clear material');
  await pause(240);
  const clear=await probeWindowsWidget(win,'capture',...crop);
  choose(win,'Solid','Transparency');
  await pause(300);
  const solid=await probeWindowsWidget(win,'sample',...crop);
  assert.ok(clear[3]-clear[0]>19&&clear[1]-clear[4]>18,JSON.stringify({clear,solid}));
  assert.ok(Math.abs(solid[3]-solid[0])<17&&Math.abs(solid[1]-solid[4])<17,JSON.stringify({clear,solid}));
  choose(win,'Clear','Transparency');
  win.focus();win.moveTop();
  await pause(250);
  await probeWindowsWidget(win,'drag',point(before.x+108,before.y+21),point(before.x+153,before.y+52));
  const moved=win.getBounds();
  assert.equal(moved.x,before.x+45);
  assert.equal(moved.y,before.y+31);
  await probeWindowsWidget(win,'drag',point(moved.x+moved.width-9,moved.y+moved.height-9),
   point(moved.x+moved.width+23,moved.y+moved.height+16));
  assert.equal(win.getBounds().width,moved.width+32);
  assert.equal(win.getBounds().height,moved.height+25);
  const enlarged=win.getBounds();
  await probeWindowsWidget(win,'drag',point(enlarged.x+enlarged.width-10,enlarged.y+enlarged.height-10),
   point(enlarged.x+enlarged.width-42,enlarged.y+enlarged.height-35));
  assert.equal(win.getBounds().width,moved.width);
  assert.equal(win.getBounds().height,moved.height);
 }finally{board.destroy();}
}

app.whenReady().then(async()=>{
 const plugins=createPlugins({app:{getPath:()=>profile,getAppPath:()=>path.resolve(__dirname,'..')},
  BrowserWindow,WebContentsView,session,dialog:{},getWindow:()=>null});
 const manifest={id:'unit-widget',name:'Unit widget',owner:'Fixture',description:'Convert length',
  version:'1.0.0',scoreler:{min:'1.4.0',max:'1.9.9'},permissions:[],entry:'index.html',apiVersion:1,widget:true};
 await plugins.store.install(zipFiles({'manifest.json':JSON.stringify(manifest),'index.html':'<main>1 metre = 100 centimetres</main>'}),{origin:'local'});
 options.getPlugin=id=>plugins.store.state()[id.slice(7)];
 options.attachPlugin=(id,win,locale,theme)=>plugins.embedWidget(id.slice(7),win,locale,theme);
 let source=new BrowserWindow({width:540,height:480,show:false,webPreferences:{
  preload:path.resolve(__dirname,'..','electron','preload.cjs'),sandbox:true,contextIsolation:true}});
 await source.loadURL('data:text/html,<title>Widget test host</title>');
 options.getMainWindow=()=>source;
 options.validateMain=event=>{assert.equal(event.sender,source.webContents);};
 source.webContents.send=(channel,value)=>states.push(value);
 manager=createDesktopWidgets(options);
 manager.start();manager.toggle('upcoming');manager.toggle('reminders');manager.toggle('email');manager.toggle('encouragement');
 await source.webContents.executeJavaScript("window.scorelerDesktop.desktopWidgets('detach',{id:'plugin:unit-widget',origin:'button'})");
 const plugin=await waitFor(()=>filter('Unit widget'),'desktop plugin widget');
 const sandbox=await waitFor(()=>plugin.contentView.children.find(child=>child.webContents?.getURL().startsWith('scoreler-tool:')),'plugin sandbox');
 await waitFor(()=>sandbox.webContents.executeJavaScript("document.body?.textContent.includes('100 centimetres')"),'external widget rendered');
 assert.equal(await sandbox.webContents.executeJavaScript("typeof desktopWidget"),'undefined');
 choose(plugin,'Dark','Theme');
 await waitFor(()=>sandbox.webContents.executeJavaScript("window.__scorelerPluginTheme?.mode==='dark'"),'plugin theme override');
 const encouragement=await waitFor(()=>filter('Encouragement'),'encouragement window');
 await waitFor(async()=>(await text(encouragement,'#status'))==='Rest is part of learning, too.','encouragement quote');
 await encouragement.webContents.executeJavaScript("document.querySelector('#status').click()");
 await waitFor(()=>states.includes('home'),'encouragement opens Today');
 const upcoming=await waitFor(()=>filter('Upcoming tasks'),'upcoming window'),reminders=await waitFor(()=>filter('Reminders'),'reminders window');
 await waitFor(async()=>(await text(upcoming,'#events'))?.includes('Phy1 · A508'),'upcoming items');
 assert.equal(await text(upcoming,'.schedule-kind'),'Class');
 assert.match(await text(upcoming,'.schedule-details'),/^Phy1 · .*\d{2}:\d{2}[– →]/);
 assert.ok(await upcoming.webContents.executeJavaScript("document.querySelector('.schedule-marker')?.getAttribute('aria-hidden')==='true'"));
 await waitFor(async()=>(await text(reminders,'#events'))?.includes('Chemistry worksheet'),'reminders');
 await waitFor(()=>reminders.isVisible()&&reminders.isAlwaysOnTop(),'reminders shown and pinned').catch(async error=>{
  const state=await reminders.webContents.executeJavaScript("window.desktopWidget.state()");
  throw Error(error.message+' '+JSON.stringify({visible:reminders.isVisible(),top:reminders.isAlwaysOnTop(),state}));
 });
 await waitFor(()=>upcoming.isVisible()&&upcoming.isAlwaysOnTop(),'upcoming tasks shown and pinned');
 assert.equal(await upcoming.webContents.executeJavaScript('typeof require'),'undefined');
 assert.equal(await upcoming.webContents.executeJavaScript('typeof scorelerDesktop'),'undefined');
 const email=await waitFor(()=>filter('Recent emails'),'email window');
 await waitFor(async()=>(await text(email,'#events'))?.includes('Physics room moved'),'recent emails');
 assert.doesNotMatch(await text(email,'#events'),/Body outside widget/);
 assert.equal(await email.webContents.executeJavaScript("!!document.querySelector('.schedule-row')"),false);
 assert.equal(await upcoming.webContents.executeJavaScript("!!document.querySelector('select')"),false);
 choose(upcoming,'Wide','Shape');
 await waitFor(()=>upcoming.getBounds().width>=500,'wide widget');
 await waitFor(()=>upcoming.webContents.executeJavaScript("getComputedStyle(document.querySelector('#events')).gridTemplateColumns.split(' ').length===2"),'two-column wide content');
 await pause(250);
 fs.writeFileSync(path.join(profile,'upcoming-wide.png'),(await upcoming.webContents.capturePage()).toPNG());
 choose(upcoming,'Dark','Theme');
 choose(upcoming,'Rose','Accent');
 choose(upcoming,'Glass','Transparency');
 await waitFor(()=>upcoming.webContents.executeJavaScript("document.documentElement.dataset.mode==='dark'"),'dark override');
 const customized=await upcoming.webContents.executeJavaScript("window.desktopWidget.state()");
 assert.equal(customized.theme.colors.accent,'#a25770');
 assert.equal(customized.transparency,32);
 assert.equal((await reminders.webContents.executeJavaScript("window.desktopWidget.state()")).theme.mode,'light');
 assert.equal(await upcoming.webContents.executeJavaScript("!!document.querySelector('#widget-icon svg')"),true);
 assert.equal(customized.opacity,37);
 assert.equal(await upcoming.webContents.executeJavaScript("getComputedStyle(document.documentElement).backgroundColor"),'rgba(0, 0, 0, 0)');
 await verifyWindowsGlassAndDrag(upcoming);
 assert.equal(calendarOpen,0,'Moving or resizing a widget does not open its destination');
 choose(upcoming,'Glass','Transparency');
 choose(upcoming,'Tall','Shape');
 await waitFor(()=>upcoming.getBounds().height>=400,'tall widget');
 await waitFor(()=>upcoming.webContents.executeJavaScript("getComputedStyle(document.querySelector('#events')).display==='block'"),'single-column tall content');
 await pause(250);
 fs.writeFileSync(path.join(profile,'upcoming-tall.png'),(await upcoming.webContents.capturePage()).toPNG());
 choose(upcoming,'Hide at screen edge');
 await pause(400);
 assert.ok(upcoming.getBounds().width<=32,JSON.stringify(upcoming.getBounds()));
 assert.ok(upcoming.isAlwaysOnTop());
 await waitFor(()=>upcoming.webContents.executeJavaScript("document.body.dataset.collapsed==='true'"),'slim edge tab');
 assert.equal(await text(upcoming,'#peek'),'');
 const dimensions=(win,selector)=>win.webContents.executeJavaScript(`(()=>{
  const {width,height}=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
  return {width,height};
 })()`);
 const widgetTab=await dimensions(upcoming,'#peek');
 assert.deepEqual(widgetTab,{width:8,height:58});
 const cursor=screen.getCursorScreenPoint();
 const workArea=screen.getDisplayNearestPoint(cursor).workArea;
 const dockEdge=cursor.x<workArea.x+workArea.width/2?'right':'left';
 fs.mkdirSync(path.join(profile,'config'),{recursive:true});
 fs.writeFileSync(path.join(profile,'config','companion.json'),JSON.stringify({
  enabled:true,edgeAutoHide:true,dockEdge,x:workArea.x+(dockEdge==='right'?workArea.width-270:0),y:workArea.y+workArea.height-150
 }));
 const {createCompanion}=await import('../electron/companion.js');
 const companion=createCompanion({home:profile,getMainWindow:()=>source,getPort:()=>0,isQuitting:()=>false});
 try{
  companion.start();
  const pet=await waitFor(()=>BrowserWindow.getAllWindows().find(win=>win.webContents.getURL().endsWith('/companion.html')),'desktop companion');
  await waitFor(()=>pet.webContents.executeJavaScript("document.documentElement.dataset.edgeHidden==='true'"),'companion edge tab');
  assert.deepEqual(await dimensions(pet,'#edge-tab'),widgetTab);
 }finally{companion.dispose();}
 choose(email,'Hide at screen edge');
 const first=upcoming.getBounds(),second=email.getBounds();
 assert.ok(first.y+first.height<=second.y||second.y+second.height<=first.y,'Edge widgets should have distinct tabs');
 choose(email,'Always on top');
 await upcoming.webContents.executeJavaScript("window.desktopWidget.peek()");
 await waitFor(()=>upcoming.getBounds().width>=260,'expanded screen edge widget');
 choose(upcoming,'Behind windows');
 await waitFor(()=>!upcoming.isAlwaysOnTop(),'upcoming unpinned');
 if(process.platform==='win32')assert.equal(await lowerDesktopWidget(upcoming),true);
 assert.ok(reminders.isAlwaysOnTop());
 await upcoming.webContents.executeJavaScript("document.querySelector('#title').click()");
 await waitFor(()=>calendarOpen===1,'calendar action');
 const area=screen.getDisplayMatching(upcoming.getBounds()).workArea;
 upcoming.setBounds({x:area.x+40,y:area.y+45,width:355,height:270});
 const bounds=upcoming.getBounds();
 const colors=Buffer.alloc(32*32*4);
 for(let i=0;i<32*32;i++)colors.set([233,180,100,255],i*4);
 const themeImage=nativeImage.createFromBitmap(colors,{width:32,height:32}).toDataURL();
 appearance={...appearance,theme:'dark',locale:'zh-CN',image:themeImage};manager.refreshAppearance();
 await waitFor(async()=>(await text(reminders,'#title'))==='提醒','translated dark widget');
 assert.equal(await text(reminders,'.schedule-kind'),'作业');
 assert.equal(await text(reminders,'.schedule-overdue'),'已逾期');
 assert.equal(await reminders.webContents.executeJavaScript("document.documentElement.style.colorScheme"),'dark');
 const globalWidget=await reminders.webContents.executeJavaScript("window.desktopWidget.state()");
 assert.deepEqual(globalWidget.glints,['#64b4e9','#64b4e9','#64b4e9','#64b4e9']);
 assert.equal(globalWidget.image,undefined);
 await pause(250);
 const picture=await reminders.webContents.capturePage();
 fs.writeFileSync(path.join(profile,'reminders-dark-zh.png'),picture.toPNG());
 manager.dispose();
 ipcMain.removeHandler('scoreler-desktop-widgets');
 ipcMain.removeHandler('scoreler-desktop-widget-action');
 manager=createDesktopWidgets(options);manager.start();
 const reopened=await waitFor(()=>filter('Upcoming tasks'),'upcoming restored');
 const reopenedBounds=reopened.getBounds();
 for(const axis of ['x','y','width','height']){
  assert.ok(Math.abs(reopenedBounds[axis]-bounds[axis])<=1,JSON.stringify({reopenedBounds,bounds}));
 }
 assert.equal(reopened.isAlwaysOnTop(),false);
 await waitFor(async()=>(await text(reopened,'#title'))==='即将到来的任务','reopened widget loaded');
 const restored=await reopened.webContents.executeJavaScript("window.desktopWidget.state()");
 assert.equal(restored.theme.colors.accent,'#a25770');
 assert.equal(restored.transparency,32);
 choose(reopened,'跟随 Scoreler','主题');
 choose(reopened,'跟随 Scoreler','强调色');
 choose(reopened,'不透明','透明度');
 const following=await reopened.webContents.executeJavaScript("window.desktopWidget.state()");
 assert.equal(following.theme.colors.accent,'#397493');
 assert.equal(following.transparency,0);
 assert.equal(following.opacity,100);
 choose(reopened,'关闭小组件');
 await waitFor(()=>!filter('Upcoming tasks'),'widget closed');
 assert.equal(states.at(-1).upcoming.visible,false);
 assert.ok(filter('Reminders'));
 console.log('Verified desktop events and mail, all placement modes, edge expansion, Windows glass compositing, mouse drag and resize, translated theme, and restored size and position.');
 console.log(profile);
 manager.dispose();source.destroy();app.exit(0);
}).catch(error=>{console.error(error,profile);manager?.dispose();app.exit(1);});
