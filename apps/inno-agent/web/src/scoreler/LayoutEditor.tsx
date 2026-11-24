import {useEffect,useRef,useState} from 'react';
import {ArrowDown,ArrowUp,Undo2,X} from 'lucide-react';
import {
  defaultFeatureLayout,defaultLayoutAppearance,defaultTodayWidgets,moveFeature,todayWidgets,widgetSizes,
  type FeatureLayout,type FeatureZone,type LayoutAppearance,type TodayWidget,type ToolboxId
} from '../../../src/scoreler/feature-layout.js';

export const layoutTitle=(en:boolean)=>en?'Appearance & layout':'外观与布局';
export const widgetLabel=(id:typeof todayWidgets[number],en:boolean)=>({
  agenda:en?'Agenda':'日程',deadlines:en?'Deadlines':'截止日期',
  shortcuts:en?'Study shortcuts':'学习快捷操作','quick-chat':en?'Quick chat':'快速提问',
  upcoming:en?'Upcoming events':'即将到来的日程',email:en?'Recent emails':'最近邮件',
  encouragement:en?'Encouragement':'每日鼓励'
})[id];

export type LayoutFeature = {id:ToolboxId; label:string};
type Section = 'appearance'|'navigation'|'today'|'presets';
const zones=['sidebar','toolbox','hidden'] as const;

export function LayoutEditor({en,draft,features,section,change,undo,canUndo,apply,cancel}:{en:boolean;draft:FeatureLayout;
  features:LayoutFeature[];section:Section;change:(next:FeatureLayout)=>void;undo:()=>void;canUndo:boolean;apply:()=>Promise<void>;cancel:()=>void}){
  const [tab,setTab]=useState(section),[name,setName]=useState(''),[saving,setSaving]=useState(false),[error,setError]=useState('');
  const [accentFeature,setAccentFeature]=useState<ToolboxId>('assistant');
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{dialog.current?.querySelector<HTMLElement>('.layout-editor-close')?.focus();},[]);
  const appearance=draft.appearance??defaultLayoutAppearance();
  const widgets=(draft.today??defaultTodayWidgets).filter((id):id is typeof todayWidgets[number]=>
    todayWidgets.includes(id as typeof todayWidgets[number]));
  const pluginIds=features.map(({id})=>id).filter(id=>id.startsWith('plugin:')) as `plugin:${string}`[];
  const featureMap=new Map(features.map(feature=>[feature.id,feature.label]));
  const edit=change;
  const setAppearance=<Key extends keyof LayoutAppearance,>(key:Key,value:LayoutAppearance[Key])=>
    edit({...draft,appearance:{...appearance,[key]:value}});
  const save=async()=>{
    setSaving(true);setError('');
    try{await apply();}
    catch{setSaving(false);setError(en?'Could not save the layout. Try again.':'无法保存布局，请重试。');}
  };
  const zoneName=(zone:FeatureZone)=>({sidebar:en?'Sidebar':'侧栏',toolbox:en?'Toolbox':'百宝箱',hidden:en?'Hidden':'已隐藏'})[zone];
  function ids(zone:FeatureZone) {
    return [...new Set([...(draft[zone]??[]),...(zone==='toolbox'?pluginIds.filter(id=>!draft.sidebar.includes(id)&&!draft.hidden?.includes(id)):[])])]
      .filter(id=>featureMap.has(id));
  }
  const shiftFeature=(id:ToolboxId,zone:FeatureZone,ordered:ToolboxId[],i:number,shift:number)=>{
    const before=shift===-1?ordered[i-1]:ordered[i+2];
    edit(moveFeature(draft,id,zone,before,pluginIds));
  };
  const moveWidget=(index:number,by:number)=>{
    const next=[...widgets],other=index+by;
    if(other<0||other>=next.length)return;
    [next[index],next[other]]=[next[other]!,next[index]!];
    edit({...draft,today:[...next,...(draft.today??[]).filter(id=>id.startsWith('plugin:'))]});
  };
  const labels={appearance:en?'Appearance':'外观',navigation:en?'Navigation':'导航',today:en?'Today':'今天',presets:en?'Presets':'预设'};
  const setting=<Value extends string,>(label:string,value:Value,options:readonly [Value,string][],onChange:(value:Value)=>void)=>
    <label>{label}<select value={value} onChange={e=>onChange(e.target.value as Value)}>
      {options.map(([id,label])=><option value={id} key={id}>{label}</option>)}
    </select></label>;
  const reset=()=>{
    if(tab==='today')edit({...draft,today:undefined,sizes:undefined,widgets:undefined});
    if(tab==='appearance')edit({...draft,appearance:defaultLayoutAppearance()});
    if(tab==='navigation'){
      const next={...draft,...defaultFeatureLayout()};
      delete next.hidden;edit(next);
    }
  };
  return <dialog open className="layout-editor" aria-labelledby="layout-editor-title" ref={dialog}
    onKeyDown={e=>{if(e.key==='Escape'&&!saving){e.stopPropagation();cancel();}}}>
    <header><h2 id="layout-editor-title">{layoutTitle(en)}</h2>
      <button className="layout-editor-close icon-button" aria-label={en?'Close':'关闭'} disabled={saving} onClick={cancel}><X size={18}/></button>
    </header>
    <nav aria-label={layoutTitle(en)}>{(Object.keys(labels) as Section[]).map(key=>
      <button type="button" key={key} aria-pressed={tab===key} onClick={()=>setTab(key)}>{labels[key]}</button>)}</nav>
    <div className="layout-editor-body"><fieldset disabled={saving} className="layout-editor-fields">
      {tab==='appearance'&&<div className="layout-settings">
        {setting(en?'Color mode':'颜色模式',appearance.mode,[['system',en?'System':'跟随系统'],['light',en?'Light':'浅色'],['dark',en?'Dark':'深色']],v=>setAppearance('mode',v))}
        {setting(en?'Surface':'表面样式',appearance.surface,[['glass',en?'Glass':'玻璃'],['solid',en?'Solid':'纯色']],v=>setAppearance('surface',v))}
        {setting(en?'Density':'界面密度',appearance.density,[['compact',en?'Compact':'紧凑'],['standard',en?'Standard':'标准'],['spacious',en?'Spacious':'宽松']],v=>setAppearance('density',v))}
        {setting(en?'Text size':'文字大小',appearance.textSize,[['small',en?'Small':'小'],['standard',en?'Standard':'标准'],['large',en?'Large':'大']],v=>setAppearance('textSize',v))}
        <label><input type="checkbox" checked={appearance.shortcuts} onChange={e=>setAppearance('shortcuts',e.target.checked)}/>{en?'Assistant shortcuts':'助手快捷操作'}</label>
        <label>{en?'Feature accent':'功能强调色'}<select value={accentFeature} onChange={e=>setAccentFeature(e.target.value as ToolboxId)}>
          {features.map(({id,label})=><option key={id} value={id}>{label}</option>)}
        </select></label>
        <div className="layout-row">
          <input type="color" aria-label={en?'Accent color':'强调色'} value={appearance.featureAccents[accentFeature]??'#507c66'} onChange={e=>setAppearance('featureAccents',{...appearance.featureAccents,[accentFeature]:e.target.value})}/>
          <button type="button" className="secondary" disabled={!appearance.featureAccents[accentFeature]} onClick={()=>{
            const next={...appearance.featureAccents};delete next[accentFeature];setAppearance('featureAccents',next);
          }}>{en?'Use theme color':'使用主题颜色'}</button>
        </div>
      </div>}
      {tab==='navigation'&&<>
        <div className="layout-settings">
          {setting(en?'Sidebar position':'侧栏位置',appearance.sidebarSide,[['left',en?'Left':'左侧'],['right',en?'Right':'右侧']],v=>setAppearance('sidebarSide',v))}
          <label><input type="checkbox" checked={appearance.sidebarIcons} onChange={e=>setAppearance('sidebarIcons',e.target.checked)}/>{en?'Icons only':'仅显示图标'}</label>
        </div>
        {zones.map(zone=>{
          const ordered=ids(zone);
          return <section key={zone}><h3>{zoneName(zone)}</h3>{ordered.map((id,index)=><div className="layout-row" key={id}>
            <span>{featureMap.get(id)}</span>
            <select aria-label={featureMap.get(id)} value={zone} onChange={e=>edit(moveFeature(draft,id,e.target.value as FeatureZone,undefined,pluginIds))}>
              {zones.map(item=><option value={item} key={item}>{zoneName(item)}</option>)}
            </select>
            {zone!=='hidden'&&<><button className="icon-button" aria-label={en?'Move up':'上移'} disabled={index===0} onClick={()=>shiftFeature(id,zone,ordered,index,-1)}><ArrowUp size={15}/></button>
              <button className="icon-button" aria-label={en?'Move down':'下移'} disabled={index===ordered.length-1} onClick={()=>shiftFeature(id,zone,ordered,index,1)}><ArrowDown size={15}/></button></>}
          </div>)}</section>;
        })}
      </>}
      {tab==='today'&&[...widgets,...todayWidgets.filter(id=>!widgets.includes(id))].map(id=>{
        const index=widgets.indexOf(id);
        return <div className="layout-row" key={id}>
          <label><input type="checkbox" checked={index>=0} onChange={e=>{
            const current=draft.today??defaultTodayWidgets;
            edit({...draft,today:e.target.checked?[...current,id]:current.filter(item=>item!==id)});
          }}/>{widgetLabel(id,en)}</label>
          {index>=0&&<><select aria-label={en?'Widget size':'组件大小'} value={draft.sizes?.[id]??'standard'}
            onChange={e=>edit({...draft,sizes:{...draft.sizes,[id]:e.target.value}} as FeatureLayout)}>
            {widgetSizes.map((size,i)=><option key={size} value={size}>{en?size:['紧凑','标准','宽'][i]}</option>)}
          </select><button className="icon-button" aria-label={en?'Move up':'上移'} disabled={index===0} onClick={()=>moveWidget(index,-1)}><ArrowUp size={15}/></button>
            <button className="icon-button" aria-label={en?'Move down':'下移'} disabled={index===widgets.length-1} onClick={()=>moveWidget(index,1)}><ArrowDown size={15}/></button></>}
        </div>;
      })}
      {tab==='presets'&&<>
        <div className="layout-row"><input aria-label={en?'Preset name':'预设名称'} value={name} maxLength={40} onChange={e=>setName(e.target.value)}/>
          <button className="secondary" disabled={!name.trim()||(draft.presets?.length??0)>=12||draft.presets?.some(item=>item.name.toLowerCase()===name.trim().toLowerCase())} onClick={()=>{
            const {presets, ...layout}=draft;
            edit({...draft,presets:[...(presets??[]),{name:name.trim(),layout}]});setName('');
          }}>{en?'Save preset':'保存预设'}</button>
        </div>
        {(draft.presets??[]).map(item=><div key={item.name} className="layout-row"><span>{item.name}</span>
          <button className="secondary" onClick={()=>edit({...item.layout,presets:draft.presets})}>{en?'Preview':'预览'}</button>
          <button className="icon-button" aria-label={en?'Remove preset':'移除预设'} onClick={()=>edit({...draft,presets:draft.presets?.filter(p=>p.name!==item.name)})}><X size={16}/></button>
        </div>)}
      </>}
    </fieldset></div>
    {error&&<p role="alert">{error}</p>}
    <footer>
      {tab!=='presets'&&<button className="text-button" disabled={saving} onClick={reset}>{en?'Reset section':'重置此部分'}</button>}
      <button className="icon-button" aria-label={en?'Undo change':'撤销更改'} title={en?'Undo change':'撤销更改'} disabled={!canUndo||saving} onClick={undo}><Undo2 size={17}/></button>
      <button className="secondary" disabled={saving} onClick={cancel}>{en?'Cancel':'取消'}</button>
      <button className="primary" disabled={saving} onClick={()=>void save()}>{en?'Apply':'应用'}</button>
    </footer>
  </dialog>;
}
