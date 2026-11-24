import {useEffect,useRef,useState} from 'react';
import {PackagePlus} from 'lucide-react';
import {evaluateWidgetExpression,parseStudyWidget,type StudyWidget} from '../../../src/shared/study-widget.js';
import {mountStudyWidget} from '../../../src/shared/study-widget-view.js';
import type {ChatToolRecord} from '../types/chat.js';
import type {ToolboxPlugin} from './EmbeddedPlugin.js';
type InstalledState={installed:ToolboxPlugin[];id?:string};

export function widgetsFromTools(tools:ChatToolRecord[] = []){
  const widgets=new Map<string,StudyWidget>();
  for(const tool of tools){
    if(tool.toolName!=='student_study_widget'||tool.isError||tool.result===undefined)continue;
    try {
      const parse=(value:unknown)=>typeof value==='string'?JSON.parse(value):value;
      let payload=parse(tool.result);
      if(Array.isArray(payload?.content))payload=parse(payload.content.find((part:{type:string})=>part.type==='text')?.text);
      const widget=parseStudyWidget(payload?.widget);
      widgets.set(JSON.stringify(widget),widget);
    } catch { /* Incomplete or invalid tool data is omitted. */ }
  }
  return widgets;
}

function StudyWidgetCard({widget,en,onSaved}:{widget:StudyWidget;en:boolean;onSaved?:(installed:ToolboxPlugin[])=>void}){
  const slot=useRef<HTMLDivElement>(null);
  const [status,setStatus]=useState<'idle'|'saving'|'saved'>('idle'),[error,setError]=useState('');
  useEffect(()=>{
    if(slot.current)return mountStudyWidget(slot.current,widget,en,evaluateWidgetExpression);
  },[widget,en]);
  const desktop=window.scorelerDesktop?.plugins;
  const save=async()=>{
    if(!desktop||status!=='idle')return;
    setStatus('saving');setError('');
    try{
      const next=await desktop('save-widget',{definitionJson:JSON.stringify(widget)}) as InstalledState;
      if(!Array.isArray(next?.installed)||!next.installed.some(entry=>entry.manifest.id===next.id))throw Error();
      onSaved?.(next.installed.filter(entry=>entry.enabled));setStatus('saved');
    }catch{
      setStatus('idle');setError(en?'Could not save widget. Try again.':'无法保存小组件，请重试。');
    }
  };
  return <section className="chat-study-widget"><div ref={slot}/>
    {desktop&&<footer className="widget-actions"><button type="button" className="secondary" disabled={status!=='idle'} onClick={()=>void save()}>
      <PackagePlus size={15}/>{status==='saved'?(en?'Saved to Toolbox':'已保存到百宝箱'):
        status==='saving'?(en?'Saving…':'正在保存…'):(en?'Save to Toolbox':'保存到百宝箱')}
    </button>{error&&<small role="alert">{error}</small>}</footer>}
  </section>;
}

export function ChatStudyWidgets({tools,en,onSaved}:{tools?:ChatToolRecord[];en:boolean;onSaved?:(installed:ToolboxPlugin[])=>void}){
  const cache=useRef<{tools?:ChatToolRecord[];widgets:Map<string,StudyWidget>}|null>(null);
  if(!cache.current||cache.current.tools!==tools){
    const next=widgetsFromTools(tools);
    for(const key of next.keys()){
      const existing=cache.current?.widgets.get(key);
      if(existing)next.set(key,existing);
    }
    cache.current={tools,widgets:next};
  }
  const widgets=cache.current.widgets;
  if(!widgets.size)return null;
  return <div className="chat-study-widgets">
    {Array.from(widgets,([key,widget])=><StudyWidgetCard key={key} widget={widget} en={en} onSaved={onSaved}/>)}
  </div>;
}
