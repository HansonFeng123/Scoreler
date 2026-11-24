import {useEffect,useState} from 'react';
import {LayoutGrid,RotateCcw} from 'lucide-react';

export function DesktopWidgetsSettings({en,notice}:{en:boolean;notice:(message:string)=>void}){
  const desktop=window.scorelerDesktop;
  const [layout,setLayout]=useState<DesktopWidgetLayout>(),[busy,setBusy]=useState(false),[failed,setFailed]=useState(false);
  const request=desktop?.desktopWidgets;
  const load=()=>{
    setFailed(false);
    void request?.('state').then(setLayout).catch(()=>setFailed(true));
  };
  useEffect(()=>{
    if(!request)return;
    load();
    return desktop?.onDesktopWidgetSettings?.(setLayout);
  },[request]);
  if(!request)return null;
  const change=async(id:DesktopWidgetId,patch:DesktopWidgetPatch)=>{
    setBusy(true);
    try{setLayout(await request('set',{id,patch}));}
    catch{notice(en?'Could not update the desktop widget.':'无法更新桌面小组件。');}
    finally{setBusy(false);}
  };
  const titles={upcoming:en?'Upcoming tasks':'即将到来的任务',reminders:en?'Reminders':'提醒'};
  return <section className="panel settings-section desktop-widget-settings">
    <h2><LayoutGrid size={17}/>{en?'Desktop widgets':'桌面小组件'}</h2>
    {layout?(['upcoming','reminders'] as const).map(id=><fieldset key={id} className="desktop-widget-setting" disabled={busy}>
      <legend>{titles[id]}</legend>
      <label><input type="checkbox" checked={layout[id].visible} onChange={e=>void change(id,{visible:e.target.checked})}/>
        {en?'Show on desktop':'在桌面上显示'}</label>
      <label><input type="checkbox" checked={layout[id].pinned} onChange={e=>void change(id,{pinned:e.target.checked})}/>
        {en?'Always on top':'始终置顶'}</label>
      <button type="button" className="text-button" onClick={()=>void change(id,{resetPosition:true})}>
        <RotateCcw size={14}/>{en?'Reset size and position':'重置大小和位置'}
      </button>
    </fieldset>):failed?<button type="button" className="secondary" onClick={load}>{en?'Retry':'重试'}</button>:
      <p role="status">{en?'Loading…':'正在加载…'}</p>}
  </section>;
}
