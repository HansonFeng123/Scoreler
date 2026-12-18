const {test}=require('node:test');
const assert=require('node:assert/strict');
const {pluginTheme}=require('./plugin-theme.cjs');
const {resizedWidgetBounds,normalizeWidgetLayout,availableWidgetBounds,edgeWidgetBounds,desktopWidgetItems,desktopMailItems,widgetTheme,widgetImageColors,widgetSurfaceOpacity}=require('./desktop-widget-state.cjs');

test('restores desktop widget visibility, pinning, and usable geometry after a monitor change',()=>{
 const layout=normalizeWidgetLayout({upcoming:{visible:true,pinned:false,bounds:{x:4800,y:-10,width:340,height:210}},
  reminders:{visible:'yes',pinned:true,bounds:{x:0,y:0,width:Infinity,height:160}},unknown:{visible:true}});
 assert.equal(layout.unknown,undefined);
 assert.deepEqual(layout.reminders,{visible:false,pinned:true,placement:'top'});
 assert.deepEqual(availableWidgetBounds('upcoming',layout.upcoming,{x:0,y:0,width:1920,height:1040}),{x:1580,y:0,width:340,height:210});
 assert.equal(layout.upcoming.pinned,false);
 assert.equal(layout.upcoming.placement,'desktop');
});

test('keeps the compact Music widget size when restoring saved bounds',()=>{
 const bounds={x:20,y:30,width:218,height:176};
 const area={x:0,y:0,width:1920,height:1040};
 const original={...bounds,width:420,height:340};
 assert.deepEqual(resizedWidgetBounds('music',original,area,-100,-90),{...bounds,width:320,height:250});
 assert.deepEqual(resizedWidgetBounds('music',original,area,-500,-500),bounds);
 const layout=normalizeWidgetLayout({music:{visible:true,bounds},agenda:{visible:true,bounds}});
 assert.deepEqual(layout.music.bounds,bounds);
 assert.deepEqual(layout.agenda.bounds,{...bounds,width:260,height:190});
});

test('separates future schedule, imminent classes, homework deadlines and overdue reminders',()=>{
 const now=Date.UTC(2028,0,1,12);
 const entry=(id,kind,minutes,completed=false)=>({id,title:id,kind,completed,start:new Date(now+60000*minutes).toISOString(),
  end:new Date(now+60000*(minutes+5)).toISOString()});
 const items=desktopWidgetItems([
  entry('done','assignment',-10,true),entry('past lesson','lesson',-10),entry('overdue','assignment',-5),
  entry('imminent','lesson',6),entry('due','exam',30),entry('later','assignment',1500)
 ],now);
 assert.deepEqual(items.upcoming.map(row=>row.id),['imminent','due','later']);
 assert.deepEqual(items.reminders.map(row=>row.id),['overdue','due','imminent']);
 assert.equal(items.reminders[0].overdue,true);
});

test('keeps the subject and time range for classes and the due time for assignments',()=>{
 const now=Date.UTC(2028,0,1,12);
 const start=new Date(now+60000).toISOString(),end=new Date(now+2400000).toISOString();
 const {upcoming}=desktopWidgetItems([
  {id:'class',title:'Physics · A508',kind:'lesson',subject:' Physics ',start,end},
  {id:'essay',title:'Essay',kind:'assignment',subject:'English',start,end},
  {id:'study',title:'Review notes',kind:'study',start,end:'invalid'},
 ],now);
 assert.deepEqual(upcoming[0],{id:'class',title:'Physics · A508',kind:'lesson',start:Date.parse(start),
  end:Date.parse(end),subject:'Physics',overdue:false});
 assert.equal(upcoming[1].subject,'English');
 assert.equal(upcoming[1].end,undefined);
 assert.equal(upcoming[2].end,undefined);
});

test('preserves approved placement modes and strips emails to widget metadata',()=>{
 const layout=normalizeWidgetLayout({'plugin:study-units':{visible:true,placement:'edge'},email:{placement:'top'}});
 assert.equal(layout['plugin:study-units'].placement,'edge');
 const edge=edgeWidgetBounds({bounds:{x:1840,y:40,width:340,height:210}},{x:0,y:0,width:1920,height:1040},0);
 assert.deepEqual(edge,{x:1890,y:40,width:30,height:58});
 const message=desktopMailItems([{subject:'Schedule changed',from:'School',date:'2028-01-01T12:00:00Z',unread:true,text:'Private body'}])[0];
 assert.deepEqual(message,{title:'Schedule changed',detail:'School',start:Date.UTC(2028,0,1,12),unread:true});
});

test('round trips independent appearance and uses the application colors when following its theme',()=>{
 const global={theme:'dark',palette:'ocean',variables:{'--surface':'#293a43','--accent':'#5481a3','--text':'#f0f0f0'}};
 const layout=normalizeWidgetLayout({agenda:{appearance:{scheme:'light',accent:'#926d34',transparency:32}},
  email:{appearance:{accent:'url(image)',scheme:'auto',transparency:100}}});
 assert.deepEqual(layout.agenda.appearance,{scheme:'light',accent:'#926d34',transparency:32});
 assert.deepEqual(normalizeWidgetLayout(JSON.parse(JSON.stringify(layout))),layout);
 assert.equal(layout.email.appearance,undefined);
 assert.deepEqual(pluginTheme(widgetTheme(global,layout.email.appearance)),pluginTheme(global));
 const independent=pluginTheme(widgetTheme(global,layout.agenda.appearance));
 assert.equal(independent.mode,'light');
 assert.equal(independent.colors.surface,'#ffffff');
 assert.equal(independent.colors.accent,'#926d34');
 assert.notEqual(independent.colors.text,global.variables['--text']);
});

test('keeps the clear glass surface highly transparent and samples theme picture colors as plain RGB',()=>{
 assert.equal(widgetSurfaceOpacity[44],18);
 assert.equal(widgetSurfaceOpacity[0],100);
 assert.deepEqual(widgetImageColors(Buffer.from([
  210,165,65,255, 230,110,180,255,
  226,245,180,255, 245,245,245,255,
 ]),2,2),['#41a5d2','#b46ee6','#b4f5e2',null]);
 assert.deepEqual(widgetImageColors(Buffer.alloc(0),2,2),[]);
});
