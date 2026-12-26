export const pageFeatures=['home','assistant','calendar','library','exams','mistakes','notes','videos','email','music','browser'] as const;
export const toolFeatures=['dictation','capsules','calculator','timer','stopwatch','startup','wheel','markdown','number','plugins'] as const;
export type ToolFeature=typeof toolFeatures[number];
export type FeatureId=typeof pageFeatures[number]|ToolFeature;
export type PluginTileId=`plugin:${string}`;
export type ToolboxId=FeatureId|PluginTileId;
export const todayWidgets=['agenda','deadlines','shortcuts','quick-chat','upcoming','email','encouragement','music','school-sync'] as const;
export type TodayWidget=typeof todayWidgets[number]|PluginTileId;
export const isTodayWidget=(id:string):id is TodayWidget=>todayWidgets.includes(id as typeof todayWidgets[number])||isPluginTileId(id);
export const defaultTodayWidgets:readonly TodayWidget[]=['encouragement','agenda','deadlines','shortcuts','quick-chat'];
export const widgetThemes=['app','sage','ocean','lavender','amber'] as const;
export type WidgetAppearance={
  column?:'left'|'right';
  width?:number;
  height?:number;
  wide?:boolean;
  theme?:typeof widgetThemes[number];
  transparency?:number;
};
export const widgetColumn=(id:TodayWidget):'left'|'right'=>
  id==='agenda'||id==='deadlines'||id==='encouragement'?'left':'right';
export const widgetSizes=['compact','standard','wide'] as const;
type WidgetSize=typeof widgetSizes[number];
export interface LayoutAppearance {
  sidebarSide:'left'|'right';
  sidebarIcons:boolean;
  density:'compact'|'standard'|'spacious';
  textSize:'small'|'standard'|'large';
  mode:'system'|'light'|'dark';
  surface:'glass'|'frosted'|'solid';
  shortcuts:boolean;
  featureAccents:Partial<Record<ToolboxId,string>>;
}
export interface LayoutPreset {
  sidebar:ToolboxId[];
  toolbox:ToolboxId[];
  hidden?:ToolboxId[];
  today?:TodayWidget[];
  todayVersion?:2;
  sizes?:Partial<Record<TodayWidget,WidgetSize>>;
  widgets?:Partial<Record<TodayWidget,WidgetAppearance>>;
  appearance?:LayoutAppearance;
}
export interface FeatureLayout extends LayoutPreset {presets?:Array<{name:string;layout:LayoutPreset}>}
export type FeatureZone='sidebar'|'toolbox'|'hidden';

const features: readonly FeatureId[]=[...pageFeatures,...toolFeatures];
export const isFeatureId=(id:string):id is FeatureId=>features.includes(id as FeatureId);
export const isPluginTileId=(id:string):id is PluginTileId=>/^plugin:[a-z][a-z0-9-]{2,63}$/.test(id);
export const isToolboxId=(id:string):id is ToolboxId=>isFeatureId(id)||isPluginTileId(id);
export const defaultFeatureLayout=():FeatureLayout=>({sidebar:[...pageFeatures],toolbox:[...toolFeatures]});
export const defaultLayoutAppearance=():LayoutAppearance=>({
 sidebarSide:'left',sidebarIcons:false,density:'standard',textSize:'standard',mode:'light',
 surface:'glass',shortcuts:true,featureAccents:{}
});

function layoutAppearance(raw:Partial<LayoutAppearance>):LayoutAppearance {
 const defaults=defaultLayoutAppearance();
 const accents=raw.featureAccents&&typeof raw.featureAccents==='object'?Object.entries(raw.featureAccents):[];
 return {
  sidebarSide:raw.sidebarSide==='right'?'right':'left',
  sidebarIcons:raw.sidebarIcons===true,
  density:raw.density==='compact'||raw.density==='spacious'?raw.density:defaults.density,
  textSize:raw.textSize==='large'||raw.textSize==='small'?raw.textSize:defaults.textSize,
  mode:raw.mode==='system'||raw.mode==='dark'?raw.mode:defaults.mode,
  surface:raw.surface==='solid'||raw.surface==='frosted'?raw.surface:'glass',
  shortcuts:raw.shortcuts!==false,
  featureAccents:Object.fromEntries(accents.slice(0,100).filter(([id,value])=>isToolboxId(id)&&typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)))
 };
}

function layoutPreset(value:unknown):LayoutPreset {
 const raw=value as Partial<LayoutPreset>|null;
 const seen=new Set<string>();
 const clean=<Id extends ToolboxId>(items:unknown,accept:(id:string)=>id is Id):Id[]=>
  Array.isArray(items)?items.slice(0,100).filter((id):id is Id=>typeof id==='string'&&accept(id)&&!seen.has(id)&&!!seen.add(id)):[];
 const sidebar=clean(raw?.sidebar,isToolboxId);
 const toolbox=clean(raw?.toolbox,isToolboxId);
 const hidden=clean(raw?.hidden,isToolboxId);
 for(const id of features){
  if(seen.has(id))continue;
  if(pageFeatures.includes(id as typeof pageFeatures[number]))sidebar.push(id);
  else toolbox.push(id);
 }
 const today=Array.isArray(raw?.today)?[...new Set(raw.today.slice(0,40).filter((id):id is TodayWidget=>typeof id==='string'&&isTodayWidget(id)))]:undefined;
 if(today&&raw?.todayVersion!==2&&!today.includes('encouragement'))today.unshift('encouragement');
 const sizes=raw?.sizes&&typeof raw.sizes==='object'
  ?Object.fromEntries(todayWidgets.flatMap(id=>{
    const size=raw.sizes?.[id];
    return size&&widgetSizes.includes(size)?[[id,size]]:[];
  })):undefined;
 const widgetIds=Object.keys(raw?.widgets??{}).slice(0,40).filter(isTodayWidget);
 const widgets=Object.fromEntries(widgetIds.flatMap(id=>{
  const item=raw?.widgets?.[id];
  if(!item||typeof item!=='object')return [];
  const clean:WidgetAppearance={};
  if(item.column==='left'||item.column==='right')clean.column=item.column;
  if(typeof item.wide==='boolean')clean.wide=item.wide;
  if(item.theme&&widgetThemes.includes(item.theme))clean.theme=item.theme;
  for(const [key,min,max] of [['width',68,100],['height',152,1200],['transparency',0,90]] as const){
   const value=item[key];
   if(typeof value==='number'&&Number.isFinite(value))clean[key]=Math.round(Math.max(min,Math.min(max,value)));
  }
  return Object.keys(clean).length?[[id,clean]]:[];
 }));
 return {sidebar,toolbox,...(hidden.length?{hidden}:{}),...(today?{today,todayVersion:2}:{}),
  ...(sizes?{sizes}:{}),...(Object.keys(widgets).length?{widgets}:{}),
  ...(raw?.appearance&&typeof raw.appearance==='object'?{appearance:layoutAppearance(raw.appearance)}:{})};
}

export function featureLayout(value:unknown):FeatureLayout {
 const result:FeatureLayout=layoutPreset(value);
 const presets=(value as Partial<FeatureLayout>|null)?.presets;
 if(Array.isArray(presets)){
  const names=new Set<string>();
  result.presets=presets.slice(0,12).flatMap(item=>{
    if(typeof item?.name!=='string'||!item.name.trim()||item.name.length>40||!item.layout||typeof item.layout!=='object')return [];
    const name=item.name.trim(),key=name.toLowerCase();
    if(names.has(key))return [];
    names.add(key);
    return [{name,layout:layoutPreset(item.layout)}];
  });
 }
 return result;
}

export function moveFeature(layout:FeatureLayout,id:ToolboxId,zone:FeatureZone,before?:ToolboxId,plugins:readonly PluginTileId[]=[]):FeatureLayout {
 if(id===before)return layout;
 const next=featureLayout(layout);
 next.sidebar=next.sidebar.filter(item=>item!==id);
 const hidden=(next.hidden??[]).filter(item=>item!==id);
 next.hidden=hidden;
 const sidebarIds=new Set(next.sidebar);
 const hiddenIds=new Set(hidden);
 next.toolbox=Array.from(new Set([...next.toolbox,...plugins])).filter(item=>item!==id&&!sidebarIds.has(item)&&!hiddenIds.has(item));
 const destination=zone==='hidden'?hidden:next[zone];
 const index=before?destination.indexOf(before):-1;
 destination.splice(index<0?destination.length:index,0,id);
 if(!hidden.length)delete next.hidden;
 return next;
}
