const {TAB_HEIGHT}=require('./companion-edge.cjs');
const ids=['upcoming','reminders','agenda','deadlines','email','shortcuts','quick-chat','encouragement','music'];
const isPluginId=id=>typeof id==='string'&&/^plugin:[a-z][a-z0-9-]{2,63}$/.test(id);
const modes=['top','edge','desktop'];
const {clampBounds}=require('./companion-state.cjs');
const {pluginTheme}=require('./plugin-theme.cjs');
const widgetSchemes=['light','dark'];
const widgetAccents={sage:'#507c66',ocean:'#397493',lavender:'#79618f',amber:'#926d34',rose:'#a25770'};
// Keep the saved values stable. Glass and Clear now reveal more of the actual desktop.
const widgetTransparency=[0,18,32,44];
const widgetSurfaceOpacity={0:100,18:68,32:37,44:18};
const edgeWidth=30;

function widgetImageColors(bitmap,width,height){
 if(width<2||height<2||bitmap.length!==width*height*4)return [];
 return [0,1,2,3].map(quadrant=>{
  const sum=[0,0,0];
  let total=0;
  for(let y=0;y<height;y++){
   for(let x=0;x<width;x++){
    if(Number(x>=width/2)+2*Number(y>=height/2)!==quadrant)continue;
    const i=(y*width+x)*4,r=bitmap[i+2],g=bitmap[i+1],b=bitmap[i];
    // Favor colored regions in artwork with large white or monochrome areas.
    const chroma=Math.max(r,g,b)-Math.min(r,g,b);
    const weight=chroma*chroma*(bitmap[i+3]/255);
    total+=weight;sum[0]+=r*weight;sum[1]+=g*weight;sum[2]+=b*weight;
   }
  }
  return total?'#'+sum.map(value=>Math.round(value/total).toString(16).padStart(2,'0')).join(''):null;
 });
}

function widgetAppearance(value){
 const theme={};
 if(widgetSchemes.includes(value?.scheme))theme.scheme=value.scheme;
 if(typeof value?.accent==='string'&&/^#[a-f0-9]{6}$/i.test(value.accent))theme.accent=value.accent;
 if(widgetTransparency.includes(value?.transparency))theme.transparency=value.transparency;
 return theme;
}

function widgetTheme(global={},local={}){
 const scheme=local.scheme??global.theme;
 const modeChanged=!!local.scheme&&local.scheme!==global.theme;
 if(!modeChanged&&!local.accent)return global;
 const resolved=modeChanged?pluginTheme({palette:global.palette,theme:scheme}):pluginTheme(global);
 const accent=local.accent??pluginTheme(global).colors.accent;
 const {surface}=resolved.colors;
 const variables=modeChanged?{}:{...global.variables};
 // Supply the base surface so the desktop shell and an embedded widget share one color scheme.
 return {...global,theme:scheme,variables:{...variables,'--surface':surface,'--accent':accent}};
}

const minimumWidgetSize=id=>id==='music'?{width:218,height:176}:{width:260,height:190};

function resizedWidgetBounds(id,bounds,area,dx,dy){
 const minimum=minimumWidgetSize(id);
 const width=Math.min(Math.max(minimum.width,bounds.width+dx),900,area.width);
 const height=Math.min(Math.max(minimum.height,bounds.height+dy),1000,area.height);
 return clampBounds({...bounds,width,height},area);
}

function normalizeWidgetLayout(value){
 const raw=value&&typeof value==='object'?value:{};
 const plugins=Object.keys(raw).filter(isPluginId).slice(0,40);
 return Object.fromEntries([...ids,...plugins].map(id=>{
  const config=raw[id]??{},bounds=config.bounds;
  const valid=bounds&&['x','y','width','height'].every(key=>Number.isSafeInteger(bounds[key]));
  const placement=modes.includes(config.placement)?config.placement:(config.pinned===false?'desktop':'top');
  const appearance=widgetAppearance(config.appearance),minimum=minimumWidgetSize(id);
  return [id,{visible:config.visible===true,pinned:placement!=='desktop',placement,
   ...(Object.keys(appearance).length?{appearance}:{}),
   ...(valid?{bounds:{x:bounds.x,y:bounds.y,width:Math.max(minimum.width,Math.min(900,bounds.width)),
    height:Math.max(minimum.height,Math.min(1000,bounds.height))}}:{})}];
 }));
}

const edgeSide=(bounds,area)=>bounds.x+bounds.width/2>=area.x+area.width/2?'right':'left';
function edgeWidgetBounds(config,area,position=0,count=1){
 const right=edgeSide(config.bounds,area)==='right';
 const height=Math.min(TAB_HEIGHT,Math.max(30,Math.floor((area.height-8)/count)-6));
 const y=count>1?area.y+4+position*(height+6):config.bounds.y;
 return {x:right?area.x+area.width-edgeWidth:area.x,
  y:Math.min(area.y+Math.max(0,area.height-height),Math.max(area.y,y)),width:edgeWidth,height:Math.min(height,area.height)};
}

function availableWidgetBounds(id,config,area){
 const offset=id==='reminders'?110:0;
 return clampBounds(config.bounds??{x:area.x+area.width-350-offset,y:area.y+50+offset,width:326,height:310},area);
}

function desktopWidgetItems(events,now=Date.now()){
 const rows=[];
 for(const e of Array.isArray(events)?events:[]){
  if(!e||e.completed||typeof e.title!=='string'||typeof e.id!=='string')continue;
  if(!['lesson','study','assignment','exam'].includes(e.kind))continue;
  const start=Date.parse(e.start),end=Date.parse(e.end);
  if(!Number.isFinite(start))continue;
  const deadline=e.kind==='assignment'||e.kind==='exam';
  const subject=typeof e.subject==='string'?e.subject.trim().slice(0,100):'';
  const duration=!deadline&&Number.isFinite(end)&&end>start?{end}:{};
  rows.push({id:e.id,title:e.title.slice(0,160),kind:e.kind,start,...duration,...(subject?{subject}:{}),
   overdue:deadline&&start<now,upcoming:(deadline?start:Math.max(start,Number.isFinite(end)?end:start))>=now,deadline});
 }
 rows.sort((a,b)=>a.start-b.start);
 const narrow=items=>items.slice(0,10).map(({upcoming,deadline,...row})=>row);
 return {
  upcoming:narrow(rows.filter(e=>e.upcoming)),
  reminders:narrow([...rows.filter(e=>e.overdue).reverse(),
   ...rows.filter(e=>!e.overdue&&e.deadline&&e.start<now+24*60*60*1000),
   ...rows.filter(e=>e.kind==='lesson'&&e.start>now&&e.start<=now+15*60*1000)]),
  agenda:narrow(rows.filter(e=>new Date(e.start).toDateString()===new Date(now).toDateString())),
  deadlines:narrow(rows.filter(e=>e.deadline))
 };
}
function desktopMailItems(messages){
 return (Array.isArray(messages)?messages:[]).slice(0,8).map(m=>({
  title:String(m.subject??'').slice(0,160),detail:String(m.from??'').slice(0,160),
  start:Date.parse(m.date)||null,unread:m.unread===true,
 }));
}
module.exports={resizedWidgetBounds,ids,isPluginId,modes,normalizeWidgetLayout,availableWidgetBounds,edgeSide,edgeWidgetBounds,desktopWidgetItems,
 desktopMailItems,widgetAppearance,widgetTheme,widgetSchemes,widgetAccents,widgetTransparency,widgetSurfaceOpacity,widgetImageColors};
