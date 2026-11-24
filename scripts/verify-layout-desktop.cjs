const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const http = require('node:http');
const {createHash}=require('node:crypto');
const {pathToFileURL}=require('node:url');
const {spawn} = require('node:child_process');
const {app,BrowserWindow,WebContentsView,session,protocol,ipcMain,screen} = require('electron');
const {createPlugins,registerScheme}=require('../electron/plugins.cjs');
const {createDesktopWidgets}=require('../electron/desktop-widgets.cjs');

const root = path.resolve(__dirname,'..');
const runtime = path.join(root,'runtime');
fs.mkdirSync(runtime,{recursive:true});
const profile = fs.mkdtempSync(path.join(runtime,'layout-desktop-'));
app.setPath('userData',profile);
app.disableHardwareAcceleration();
registerScheme(protocol);
let backend,model,widgetPromptVerified=false;
const sleep = ms => new Promise(resolve=>setTimeout(resolve,ms));

async function until(check,label) {
  for(let attempt=0;attempt<150;attempt++){
    const value=await check();
    if(value)return value;
    await sleep(80);
  }
  throw Error('Timed out waiting for '+label);
}

async function verify() {
  const port=await new Promise(resolve=>{
    const socket=net.createServer();
    socket.listen(0,'127.0.0.1',()=>{const port=socket.address().port;socket.close(()=>resolve(port));});
  });
  const base='http://127.0.0.1:'+port;
  const account=path.join(profile,'study');
  const definition={kind:'explainer',title:'Force and mass widget',equation:'a = F / m',accent:'#2966b8',
    inputs:[{id:'force',label:'Force',unit:'N',min:-10,max:10,step:1,value:7},{id:'mass',label:'Mass',unit:'kg',min:1,max:10,step:1,value:2}],
    results:[{label:'Acceleration',unit:'m/s²',expression:['/','force','mass']}],visual:{kind:'graph',input:'force',result:0}};
  model=http.createServer((req,res)=>{
    let source='';
    req.on('data',chunk=>source+=chunk);
    req.on('end',()=>{
      const request=JSON.parse(source);
      const prompt=request.tools?.find(tool=>tool.function?.name==='student_study_widget')?.function.description;
      if(prompt?.includes('precise number field')&&prompt.includes('halves the graph slope'))widgetPromptVerified=true;
      const completed=request.messages.some(message=>message.role==='tool');
      const choice=completed?{role:'assistant',content:'The force explainer is ready.'}:
        {role:'assistant',tool_calls:[{index:0,id:'call_study_widget',type:'function',
          function:{name:'student_study_widget',arguments:JSON.stringify({definitionJson:JSON.stringify(definition)})}}]};
      res.writeHead(200,{'content-type':'text/event-stream'});
      const chunk=(delta,reason)=>({id:'widget-test-chat',object:'chat.completion.chunk',created:1,model:'widget-fixture',
        choices:[{index:0,delta,finish_reason:reason}]});
      res.end('data: '+JSON.stringify(chunk(choice,null))+'\n\ndata: '+JSON.stringify(chunk({},completed?'stop':'tool_calls'))+'\n\ndata: [DONE]\n\n');
    });
  });
  await new Promise(resolve=>model.listen(0,'127.0.0.1',resolve));
  const config=require('../electron/default-config.cjs').defaultConfig('without-free-models');
  config.providers={fixture:{api:'openai-completions',baseUrl:'http://127.0.0.1:'+model.address().port+'/v1',apiKey:'',
    models:[{id:'widget-fixture',name:'Widget fixture',input:['text'],contextWindow:32768,maxTokens:4096,reasoning:false}]}};
  config.defaultProvider='fixture';config.defaultModel='widget-fixture';
  fs.mkdirSync(path.join(account,'config'),{recursive:true});
  fs.writeFileSync(path.join(account,'config','config.json'),JSON.stringify(config));
  const log=fs.openSync(path.join(profile,'backend.log'),'w');
  backend=spawn(process.env.npm_node_execpath||'node',[path.join(root,'apps/inno-agent/dist/server.js'),'--home',account,'--port',String(port)],{
    cwd:root,env:{...process.env,INNO_DESKTOP:'1',SCORELER_FREE_MODELS:'0',INIT_CWD:root,
      INNO_HOME:account,INNO_CONFIG_FILE:path.join(account,'config','config.json'),INNO_CONFIG_DIR:path.join(account,'config'),
      INNO_DATA_DIR:path.join(account,'data'),INNO_WORKSPACE_DIR:path.join(account,'generated')},
    stdio:['ignore',log,log],windowsHide:true
  });
  fs.closeSync(log);
  await until(async()=>{
    if(backend.exitCode!==null)throw Error('Backend exited with code '+backend.exitCode);
    try{return (await fetch(base+'/health')).ok;}catch{return false;}
  },'backend');
  for(const channel of ['scoreler-companion-get','scoreler-companion-set','scoreler-app-info','scoreler-update-preferences','scoreler-network','scoreler-timer-sync','scoreler-open-at-login','scoreler-cli'])
    ipcMain.handle(channel,()=>({saved:true,enabled:false,visible:false,configured:false}));
  let desktopAppearance;
  ipcMain.handle('scoreler-appearance-set',(_event,value)=>{desktopAppearance=value;return {saved:true};});
  ipcMain.handle('scoreler-mail-state',()=>({configured:true,messages:[{uid:1,subject:'Room changed',from:'School office',unread:true}]}));
  ipcMain.handle('scoreler-chatgpt',()=>({session:{status:'disconnected'},models:[]}));
  const win=new BrowserWindow({width:1380,height:930,show:false,webPreferences:{
    preload:path.join(root,'electron/preload.cjs'),contextIsolation:true,backgroundThrottling:false,offscreen:true
  }});
  win.webContents.on('console-message',event=>fs.appendFileSync(path.join(profile,'renderer.log'),event.message+'\n'));
  const manager=createPlugins({app:{getPath:key=>app.getPath(key),getAppPath:()=>root},getWindow:()=>win,
    BrowserWindow,WebContentsView,session,dialog:{}});
  ipcMain.handle('scoreler-plugins',(_event,action,value)=>manager.action(action,value));
  const desktop=createDesktopWidgets({
    BrowserWindow,ipcMain,home:profile,getMainWindow:()=>win,getAppearance:()=>({locale:'en'}),
    validateMain:event=>assert.equal(event.sender,win.webContents),getEvents:async()=>[],isQuitting:()=>false,
    screen:{
      getDisplayMatching:bounds=>screen.getDisplayMatching(bounds),
      getPrimaryDisplay:()=>screen.getPrimaryDisplay(),
      removeListener:(event,listener)=>screen.removeListener(event,listener),
      getCursorScreenPoint:()=>{
        const area=win.getBounds();return {x:area.x+area.width+2,y:area.y+80};
      },
    },
  });
  const {setupStudyBrowser}=await import(pathToFileURL(path.join(root,'electron/study-browser.js')).href);
  const browser=setupStudyBrowser({home:account,getMainWindow:()=>win,getPort:()=>port});
  const partition='persist:scoreler-study-'+createHash('sha256').update(account).digest('hex').slice(0,12);
  session.fromPartition(partition).protocol.handle('https',request=>request.url==='https://school-widget-fixture.invalid/'?
    new Response('<!doctype html><title>School browser fixture</title><main>Fixture only</main>',{headers:{'content-type':'text/html'}}):
    new Response('Not found',{status:404}));
  const run=(fn,...args)=>win.webContents.executeJavaScript('('+fn.toString()+')(...'+JSON.stringify(args)+')');
  const named=(label,container='body')=>run((label,container)=>{
    const button=[...document.querySelectorAll(container+' button')].find(b=>b.textContent.trim()===label||b.getAttribute('aria-label')===label);
    if(!button||button.disabled)throw Error('Missing or disabled control '+label);
    button.click();return true;
  },label,container);
  const waitFor=(query)=>until(()=>run(query),query.toString());
  const snapshot=async name=>{
    await sleep(300);
    const image=await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('No Electron paint frame')),3000);
      win.webContents.once('paint',(_event,_dirty,image)=>{clearTimeout(timeout);resolve(image);});
      win.webContents.invalidate();
    });
    fs.writeFileSync(path.join(profile,name+'.png'),image.toPNG());
  };
  await win.loadURL(base);
  await run(()=>localStorage.setItem('scoreler.locale','en'));
  win.reload();
  await waitFor(()=>document.documentElement.lang==='en'&&!!document.querySelector('.home-chatbox textarea'));
  const light=await run(()=>getComputedStyle(document.querySelector('.home-chatbox form')).backgroundColor);
  await named('Dark mode');
  await waitFor(()=>document.documentElement.dataset.theme==='dark');
  await until(()=>desktopAppearance?.theme==='dark'&&desktopAppearance.variables?.['--surface'],'theme synced to Windows');
  const expectedSurface=await run(()=>getComputedStyle(document.documentElement).getPropertyValue('--surface').trim());
  assert.equal(desktopAppearance.variables['--surface'],expectedSurface);
  const dark=await run(()=>getComputedStyle(document.querySelector('.home-chatbox form')).backgroundColor);
  assert.notEqual(dark,light);
  assert.equal(await run(()=>getComputedStyle(document.querySelector('.home-chatbox textarea')).backgroundColor),'rgba(0, 0, 0, 0)');
  const wallpaper=await run(()=>{
    const root=document.documentElement;
    const canvas=document.createElement('canvas'),context=canvas.getContext('2d');
    context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
    root.style.setProperty('--custom-background','url('+canvas.toDataURL()+')');
    root.style.setProperty('--glass-opacity','10%');
    return getComputedStyle(document.querySelector('.scoreler')).backgroundImage;
  });
  assert.match(wallpaper,/linear-gradient.*data:image/);
  await snapshot('today-dark-wallpaper');
  await run(()=>document.documentElement.style.removeProperty('--custom-background'));
  await named('Light mode');
  await waitFor(()=>document.documentElement.dataset.theme==='light');
  assert.ok(await run(()=>!!document.querySelector('.home-encouragement')));
  const cards=await run(()=>Object.fromEntries([...document.querySelectorAll('[data-widget]')].map(el=>{
    const {x,y,height}=el.getBoundingClientRect();return [el.dataset.widget,{x,y,height}];
  })));
  assert.ok(cards.agenda.height<350,JSON.stringify(cards.agenda));
  assert.equal(cards.agenda.x,cards.deadlines.x);
  assert.equal(cards.shortcuts.x,cards['quick-chat'].x);
  assert.ok(cards['quick-chat'].y<cards.deadlines.y+120);
  await snapshot('today-light');
  assert.ok(await run(()=>document.querySelector('.widget-picker summary').textContent.includes('Add widgets')));
  assert.equal(await run(()=>[...document.querySelectorAll('.today-heading button')].some(button=>button.textContent.includes('Edit layout'))),false);
  const pointer=async(selector,dx,dy)=>{
    const {x,y}=await run(selector=>{
      const rect=document.querySelector(selector).getBoundingClientRect();
      return {x:Math.round(rect.x+rect.width/2),y:Math.round(rect.y+rect.height/2)};
    },selector);
    const input=(type,x,y,buttons)=>win.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{
      type,x,y,button:type==='mouseMoved'?'none':'left',buttons,clickCount:1
    });
    await input('mousePressed',x,y,1);
    await input('mouseMoved',x+dx,y+dy,1);
    await input('mouseReleased',x+dx,y+dy,0);
  };
  win.webContents.debugger.attach('1.3');
  await run(()=>{
    window.pointerTrace=[];
    for(const type of ['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture']){
      window.addEventListener(type,event=>window.pointerTrace.push([type,event.clientX,event.clientY,event.target.className,event.target.closest?.('[data-widget]')?.dataset.widget]),true);
    }
  });
  await pointer('[data-widget=shortcuts] h2',-460,95);
  const pointerTrace=await run(()=>window.pointerTrace);
  assert.ok(pointerTrace.some(event=>event[0]==='pointerdown'&&event[4]==='shortcuts'),JSON.stringify(pointerTrace));
  await sleep(100);
  assert.equal(await run(()=>document.querySelector('[data-widget=shortcuts]').parentElement.dataset.widgetColumn),
    'left',JSON.stringify(pointerTrace));
  await pointer('[data-widget=agenda] .today-widget-resize',-75,44);
  await waitFor(()=>!!document.querySelector('[data-widget=agenda]').style.getPropertyValue('--today-widget-height'));
  await pointer('[data-widget=agenda] .today-drag',0,-700);
  const desktopAgenda=await until(()=>BrowserWindow.getAllWindows().find(window=>window.getTitle().endsWith('· Agenda')),
    'outside release launches native Agenda widget');
  assert.equal(desktopAgenda.getParentWindow(),null);
  desktopAgenda.close();
  win.webContents.debugger.detach();
  await run(()=>{
    document.querySelector('[data-widget=agenda]').dispatchEvent(new MouseEvent('contextmenu',{
      bubbles:true,cancelable:true,clientX:400,clientY:340,button:2
    }));
  });
  await waitFor(()=>!!document.querySelector('.today-widget-settings'));
  await run(()=>{
    const select=[...document.querySelectorAll('.today-widget-settings select')].find(el=>el.closest('label').textContent.startsWith('Theme'));
    select.value='ocean';select.dispatchEvent(new Event('change',{bubbles:true}));
    const slider=document.querySelector('.today-widget-settings input[type=range]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(slider,'55');
    slider.dispatchEvent(new Event('input',{bubbles:true}));slider.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await snapshot('today-editing');
  await run(()=>document.querySelector('.today-widget-settings').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
  await run(()=>{
    document.querySelector('.widget-picker summary').click();
    const add=[...document.querySelectorAll('.widget-picker label')].find(label=>label.textContent==='Recent emails');
    add.querySelector('input').click();
    const encouragement=[...document.querySelectorAll('.widget-picker label')].find(label=>label.textContent==='Encouragement');
    encouragement.querySelector('input').click();
    document.querySelector('.widget-picker summary').click();
  });
  await waitFor(()=>document.querySelector('[data-widget=email]')?.textContent.includes('Room changed'));

  const widgets=await until(async()=>{
    const layout=await fetch(base+'/api/student/feature-layout').then(r=>r.json());
    return layout.today?.includes('email')&&!layout.today.includes('encouragement')&&layout;
  },'widget selection persisted');
  assert.equal(widgets.todayVersion,2);
  assert.equal(widgets.widgets.shortcuts.column,'left');
  assert.equal(widgets.widgets.agenda.theme,'ocean');
  assert.equal(widgets.widgets.agenda.transparency,55);
  assert.ok(widgets.widgets.agenda.width<100);
  assert.ok(widgets.widgets.agenda.height>=152);
  win.reload();
  await waitFor(()=>document.querySelector('[data-widget=agenda]')?.dataset.widgetTheme==='ocean');
  assert.equal(await run(()=>!!document.querySelector('[data-widget=encouragement]')),false);
  await run(()=>{
    document.querySelector('.widget-picker summary').click();
    [...document.querySelectorAll('.widget-picker label')].find(label=>label.textContent==='Encouragement').querySelector('input').click();
    document.querySelector('.widget-picker summary').click();
  });
  await waitFor(()=>!!document.querySelector('[data-widget=encouragement] .home-encouragement'));
  await named('Settings','.sidebar');
  await waitFor(()=>!!document.querySelector('.page-settings .page-heading'));
  await named('Edit layout');
  await named('Navigation','.layout-editor');
  await run(()=>{
    const select=[...document.querySelectorAll('.layout-editor select')].find(el=>el.parentElement.textContent.startsWith('Sidebar position'));
    select.value='right';select.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await waitFor(()=>document.querySelector('.scoreler').dataset.sidebarSide==='right');
  await named('Apply','.layout-editor');
  await waitFor(()=>!document.querySelector('.layout-editor'));
  const persisted=await fetch(base+'/api/student/feature-layout').then(r=>r.json());
  assert.equal(persisted.appearance.sidebarSide,'right');
  win.reload();
  await waitFor(()=>document.querySelector('.scoreler')?.dataset.sidebarSide==='right');
  assert.ok(await run(()=>document.querySelector('.sidebar').getBoundingClientRect().left>100));
  await named('Study assistant','.sidebar');
  await waitFor(()=>!!document.querySelector('.composer textarea'));
  await run(()=>{
    const input=document.querySelector('.composer textarea');
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,'Explain F = ma with an interactive widget');
    input.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await waitFor(()=>!!document.querySelector('.composer button[type=submit]:enabled'));
  await run(()=>document.querySelector('.composer button[type=submit]').click());
  await waitFor(()=>document.querySelector('.chat-study-widget')?.textContent.includes('3.5 m/s²'));
  assert.equal(manager.store.list().installed.length,0);
  await run(()=>{
    const input=document.querySelector('.chat-study-widget input[type=range]');
    input.value='10';input.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert.ok(await run(()=>document.querySelector('.chat-study-widget').textContent.includes('5 m/s²')));
  assert.equal(widgetPromptVerified,true);
  const beforeSlope=await run(()=>document.querySelector('.chat-study-widget .plot-current').getAttribute('d'));
  await run(()=>{
    const mass=document.querySelectorAll('.chat-study-widget input[type=number]')[1];
    mass.value='2.5';mass.dispatchEvent(new Event('input',{bubbles:true}));
  });
  assert.ok(await run(()=>document.querySelector('.chat-study-widget').textContent.includes('4 m/s²')));
  assert.notEqual(await run(()=>document.querySelector('.chat-study-widget .plot-current').getAttribute('d')),beforeSlope);
  assert.equal(await run(()=>document.querySelectorAll('.chat-study-widget input[type=range]')[1].step),'any');
  assert.ok(await run(()=>document.querySelector('.chat-study-widget').textContent.includes('Net force (N)')||
    document.querySelector('.chat-study-widget').textContent.includes('Force (N)')));
  await snapshot('chat-widget');
  await named('Save to Toolbox','.chat-study-widget');
  await waitFor(()=>document.querySelector('.chat-study-widget').textContent.includes('Saved to Toolbox'));
  await named('Today','.sidebar');
  await run(()=>{
    document.querySelector('.widget-picker summary').click();
    [...document.querySelectorAll('.widget-picker label')].find(label=>label.textContent==='Force and mass widget').querySelector('input').click();
    document.querySelector('.widget-picker summary').click();
  });
  const homeView=await until(()=>win.contentView.children.find(child=>child.webContents?.getURL().startsWith('scoreler-tool:')),'agent widget on Today');
  await until(()=>homeView.webContents.executeJavaScript("document.body?.textContent.includes('3.5 m/s²')"),'Today widget formula');
  assert.equal(await homeView.webContents.executeJavaScript("typeof scorelerDesktop"),'undefined');
  assert.equal(await homeView.webContents.executeJavaScript("document.querySelector('input[type=number]')?.step"),'any');
  assert.ok(await homeView.webContents.executeJavaScript("!!document.querySelector('svg .plot-current')"));
  homeView.webContents.emit('context-menu',{}, {x:12,y:14});
  await waitFor(()=>document.querySelector('.today-widget-settings')?.textContent.includes('Force and mass widget'));
  await until(()=>homeView.getBounds().width===0,'embedded widget hidden beneath its context menu');
  await run(()=>document.querySelector('.today-widget-settings').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));

  await named('Toolbox','.sidebar');
  await named('Force and mass widget');
  const view=await until(()=>win.contentView.children.find(child=>child.webContents?.getURL().startsWith('scoreler-tool:')),'embedded widget');
  await until(()=>view.webContents.executeJavaScript("document.body?.textContent.includes('3.5 m/s²')"),'plugin formula');
  assert.equal(await view.webContents.executeJavaScript("typeof require"),'undefined');
  assert.equal(await run(()=>!!document.querySelector('.sidebar-menu-trigger')),false);
  await run(()=>window.scorelerDesktop.browser('enable',true));
  await named('School browser','.sidebar');
  await waitFor(()=>!!document.querySelector('.study-browser'));
  await run(()=>window.scorelerDesktop.browser('navigate','https://school-widget-fixture.invalid/'));
  const browserView=await until(()=>win.contentView.children.find(child=>child.webContents?.getURL()==='https://school-widget-fixture.invalid/'),'school browser');
  await until(()=>browserView.webContents.executeJavaScript("document.body?.textContent.includes('Fixture only')"),'school browser fixture');
  await run(()=>window.scorelerDesktop.browser('enable',false));
  await waitFor(()=>!document.querySelector('.study-browser'));
  await named('Settings','.sidebar');
  await waitFor(()=>!!document.querySelector('.desktop-widget-settings'));
  const typeScale=async()=>{
    const rendered=await run(()=>{
      const key=el=>{const s=getComputedStyle(el);return [s.fontFamily,s.fontSize,s.fontWeight].join('|');};
      const group=selector=>Array.from(new Set([...document.querySelectorAll(selector)].filter(el=>el.getClientRects().length).map(key)));
      return {headings:group('.settings-grid h2'),labels:group('.settings-grid label'),
        fields:group('.settings-grid input:not([type=range],[type=color],[type=checkbox]),.settings-grid select'),
        font:document.fonts.check('14px "Segoe UI"')};
    });
    assert.ok(rendered.font);
    assert.equal(rendered.headings.length,1,JSON.stringify(rendered.headings));
    assert.match(rendered.headings[0],/Segoe UI.*Microsoft YaHei UI.*\|16px\|600/);
    assert.equal(rendered.labels.length,1,JSON.stringify(rendered.labels));
    assert.match(rendered.labels[0],/Segoe UI.*Microsoft YaHei UI.*\|14px\|500/);
    assert.equal(rendered.fields.length,1,JSON.stringify(rendered.fields));
    assert.match(rendered.fields[0],/Segoe UI.*Microsoft YaHei UI.*\|14px/);
  };
  await typeScale();
  assert.equal(await run(()=>getComputedStyle(document.querySelector('.desktop-widget-setting label')).flexDirection),'row');
  await snapshot('settings-light-en');
  const language=locale=>run(locale=>{
    const select=[...document.querySelectorAll('.settings-grid select')].find(item=>[...item.options].some(option=>option.value==='zh-CN'));
    select.value=locale;select.dispatchEvent(new Event('change',{bubbles:true}));
  },locale);
  await language('zh-CN');
  await waitFor(()=>document.documentElement.lang==='zh-CN'&&document.querySelector('.desktop-widget-settings')?.textContent.includes('桌面小组件'));
  await typeScale();
  await snapshot('settings-light-zh');
  win.setSize(1100,650);
  await waitFor(()=>innerHeight<=700);
  await named('编辑布局');
  await named('导航','.layout-editor');
  const bounds=await run(()=>{
    const body=document.querySelector('.layout-editor-body');
    const footer=document.querySelector('.layout-editor footer');
    body.scrollTop=body.scrollHeight;
    return {bodyBottom:body.getBoundingClientRect().bottom,footerTop:footer.getBoundingClientRect().top,
      footerBottom:footer.getBoundingClientRect().bottom,viewport:innerHeight,scrollTop:body.scrollTop};
  });
  assert.ok(bounds.bodyBottom<=bounds.footerTop&&bounds.footerBottom<=bounds.viewport&&bounds.scrollTop>0,JSON.stringify(bounds));
  await snapshot('editor-scroll-zh');
  desktop.dispose();
  browser.dispose();
  win.destroy();
}

app.whenReady().then(verify).then(()=>{
  console.log('Verified Electron widget move, resize, theme, transparency, restart, drawer scrolling, Chinese typography, and embedded tools.');
  console.log('Screenshots and profile: '+profile);
  backend?.kill();
  model?.close();
  app.exit(0);
},error=>{
  console.error(error,profile);
  backend?.kill();
  model?.close();
  app.exit(1);
});
