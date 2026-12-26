import {useEffect,useRef,useState,type CSSProperties,type PointerEvent as ReactPointerEvent,type ReactNode} from 'react';
import {GripHorizontal,Plus} from 'lucide-react';
import {
  defaultTodayWidgets,todayWidgets,widgetColumn,widgetThemes,type FeatureLayout,type PluginTileId,type TodayWidget,type WidgetAppearance,
} from '../../../src/scoreler/feature-layout.js';
import {createPortal} from 'react-dom';
import {widgetLabel} from './LayoutEditor.js';

const columns=['left','right'] as const;
const limit=(value:number,min:number,max:number)=>Math.round(Math.min(max,Math.max(min,value)));
type Column=typeof columns[number];
type EditTarget={column:Column;before?:TodayWidget};
type Gesture={
  pointer:number; id:TodayWidget; kind:'move'|'resize'; x:number; y:number;
  width:number; height:number; columnWidth:number;
};
type Preview={id:TodayWidget; x:number; y:number; target?:EditTarget; size?:WidgetAppearance};

export function TodayWidgets({en,layout,content,pluginLabels,header,ready,onChange,onDesktop,onOpen}:{
  en:boolean;layout:FeatureLayout;content:Partial<Record<TodayWidget,ReactNode>>;
  pluginLabels:ReadonlyMap<PluginTileId,string>;
  header:(picker:ReactNode)=>ReactNode;ready:boolean;
  onChange:(update:(previous:FeatureLayout)=>FeatureLayout)=>void;
  onDesktop?:(id:TodayWidget,origin:'drag'|'button')=>void;
  onOpen:(id:TodayWidget)=>void;
}){
  const board=useRef<HTMLDivElement>(null);
  const gesture=useRef<Gesture|null>(null);
  const removeListeners=useRef<(()=>void)|null>(null);
  useEffect(()=>()=>removeListeners.current?.(),[]);
  const [moving,setMoving]=useState(false);
  const dragged=useRef<TodayWidget|null>(null);
  const [preview,setPreview]=useState<Preview|null>(null);
  const [settings,setSettings]=useState<{id:TodayWidget;x:number;y:number}|null>(null);
  const menu=useRef<HTMLDivElement>(null);
  const picker=useRef<HTMLDetailsElement>(null);
  useEffect(()=>{
    const dismiss=(event:PointerEvent)=>{
      if(picker.current?.open&&event.target instanceof Node&&!picker.current.contains(event.target))picker.current.open=false;
    };
    window.addEventListener('pointerdown',dismiss);
    return()=>window.removeEventListener('pointerdown',dismiss);
  },[]);
  useEffect(()=>{
    if(!settings)return;
    menu.current?.focus();
    const dismiss=(event:PointerEvent)=>{
      if(event.target instanceof Node&&!menu.current?.contains(event.target))setSettings(null);
    };
    window.addEventListener('pointerdown',dismiss);
    return()=>window.removeEventListener('pointerdown',dismiss);
  },[settings]);
  const visible=layout.today??defaultTodayWidgets;
  const available:TodayWidget[]=[...todayWidgets,...pluginLabels.keys()];
  const labelFor=(id:TodayWidget)=>id.startsWith('plugin:')?pluginLabels.get(id as PluginTileId)??id:
    widgetLabel(id as typeof todayWidgets[number],en);
  const isWide=(id:TodayWidget)=>layout.widgets?.[id]?.wide??(layout.sizes?.[id]==='wide'||id==='encouragement');
  const showSettings=(id:TodayWidget,x:number,y:number)=>{
    if(!ready)return;
    setSettings({id,x:Math.max(8,Math.min(x,innerWidth-272)),y:Math.max(8,Math.min(y,innerHeight-285))});
  };
  useEffect(()=>window.scorelerDesktop?.onWidgetContextMenu?.(({id,x,y})=>{
    if(visible.includes(id as TodayWidget)&&pluginLabels.has(id as PluginTileId))showSettings(id as TodayWidget,x,y);
  }),[visible,pluginLabels,ready]);
  const columnFor=(id:TodayWidget)=>layout.widgets?.[id]?.column??widgetColumn(id);
  const update=(id:TodayWidget,value:WidgetAppearance)=>
    onChange(previous=>({...previous,widgets:{...previous.widgets,[id]:{...previous.widgets?.[id],...value}}}));
  const move=(id:TodayWidget,{column,before}:EditTarget)=>{
    onChange(previous=>{
      const next=(previous.today??defaultTodayWidgets).filter(item=>item!==id);
      const index=before===undefined?-1:next.indexOf(before);
      next.splice(index<0?next.length:index,0,id);
      return {...previous,today:next,todayVersion:2,
        widgets:{...previous.widgets,[id]:{...previous.widgets?.[id],column,wide:false}}};
    });
  };
  const setVisible=(id:TodayWidget,show:boolean)=>onChange(previous=>{
    const selected=(previous.today??defaultTodayWidgets).filter(item=>item!==id);
    return {...previous,today:show?[...selected,id]:selected,todayVersion:2};
  });
  const start=(event:ReactPointerEvent<HTMLElement>,id:TodayWidget,kind:Gesture['kind'])=>{
    if(event.button!==0||gesture.current||!ready)return;
    const card=event.currentTarget.closest<HTMLElement>('.today-widget');
    if(!card?.parentElement)return;
    const rect=card.getBoundingClientRect();
    event.preventDefault();
    dragged.current=null;
    setMoving(kind==='move');
    if(event.currentTarget.tagName==='BUTTON')event.currentTarget.focus({preventScroll:true});
    event.currentTarget.setPointerCapture(event.pointerId);
    gesture.current={pointer:event.pointerId,id,kind,x:event.clientX,y:event.clientY,
      width:rect.width,height:rect.height,columnWidth:card.parentElement.getBoundingClientRect().width};
    window.addEventListener('pointermove',track,true);
    window.addEventListener('pointerup',finish,true);
    window.addEventListener('pointercancel',cancelGesture,true);
    window.addEventListener('blur',cancelGesture);
    removeListeners.current=()=>{
      window.removeEventListener('pointermove',track,true);
      window.removeEventListener('pointerup',finish,true);
      window.removeEventListener('pointercancel',cancelGesture,true);
      window.removeEventListener('blur',cancelGesture);
    };
  };
  const measure=(event:PointerEvent,active:Gesture):Preview=>{
    const x=event.clientX-active.x,y=event.clientY-active.y;
    if(active.kind==='resize')return {id:active.id,x:0,y:0,size:{
      width:limit((active.width+x)/active.columnWidth*100,68,100),
      height:limit(active.height+y,152,1200),
    }};
    const columnNodes=[...board.current!.querySelectorAll<HTMLElement>('[data-widget-column]')];
    const bounds=columnNodes.map(node=>node.getBoundingClientRect());
    const stacked=Math.abs(bounds[0]!.left-bounds[1]!.left)<2;
    const axis=stacked?event.clientY:event.clientX;
    const boundary=stacked?(bounds[0]!.bottom+bounds[1]!.top)/2:(bounds[0]!.right+bounds[1]!.left)/2;
    const index=axis<boundary?0:1;
    const before=[...columnNodes[index]!.querySelectorAll<HTMLElement>('[data-widget]')].find(card=>{
      if(card.dataset.widget===active.id)return false;
      const rect=card.getBoundingClientRect();
      return event.clientY<rect.top+rect.height/2;
    })?.dataset.widget as TodayWidget|undefined;
    return {id:active.id,x,y,target:{column:columns[index]!,before}};
  };
  const cancelGesture=()=>{
    removeListeners.current?.();
    removeListeners.current=null;
    gesture.current=null;setMoving(false);setPreview(null);
  };
  const track=(event:PointerEvent)=>{
    const active=gesture.current;
    if(active?.pointer!==event.pointerId)return;
    if(Math.hypot(event.clientX-active.x,event.clientY-active.y)>=4||dragged.current===active.id){
      dragged.current=active.id;
      setPreview(measure(event,active));
    }
  };
  const finish=(event:PointerEvent)=>{
    const active=gesture.current;
    if(active?.pointer!==event.pointerId)return;
    if(Math.hypot(event.clientX-active.x,event.clientY-active.y)<4){cancelGesture();return;}
    dragged.current=active.id;
    if(active.kind==='move'&&active.id!=='school-sync'&&onDesktop&&(event.clientX<0||event.clientY<0||event.clientX>=innerWidth||event.clientY>=innerHeight)){
      cancelGesture();
      onDesktop(active.id,'drag');
      return;
    }
    const result=measure(event,active);
    cancelGesture();
    if(result.target)move(active.id,result.target);
    if(result.size)update(active.id,result.size);
  };
  const keyboardMove=(id:TodayWidget,key:string)=>{
    const column=columnFor(id);
    if(key==='ArrowLeft'||key==='ArrowRight'){
      const destination=key==='ArrowLeft'?'left':'right';
      if(destination!==column||isWide(id))move(id,{column:destination});
    }else{
      const items=visible.filter(item=>!isWide(item)&&columnFor(item)===column);
      const index=items.indexOf(id);
      if(key==='ArrowUp'&&index>0)move(id,{column,before:items[index-1]});
      if(key==='ArrowDown'&&index<items.length-1)move(id,{column,before:items[index+2]});
    }
  };
  const themeLabels=en?['App theme','Sage','Ocean','Lavender','Amber']:['应用主题','鼠尾草','海洋蓝','薰衣草','暖琥珀'];
  const renderWidget=(id:TodayWidget)=>{
    const appearance=layout.widgets?.[id];
    const active=preview?.id===id?preview:null;
    const width=active?.size?.width??appearance?.width;
    const height=active?.size?.height??appearance?.height;
    const label=labelFor(id);
    const style={
      '--today-widget-width':width===undefined?undefined:width+'%',
      '--today-widget-height':height===undefined?undefined:height+'px',
      '--today-widget-opacity':appearance?.transparency===undefined?undefined:(100-appearance.transparency)+'%',
      transform:active?.target?`translate(${active.x}px,${active.y}px)`:undefined,
    } as CSSProperties;
    return <section aria-label={label} tabIndex={0}
      onContextMenu={event=>{event.preventDefault();showSettings(id,event.clientX,event.clientY);}}
      onPointerDown={event=>{
        if(!(event.target as Element).closest('button,input,textarea,select,a,label,[role=button]'))start(event,id,'move');
      }}
      onClick={event=>{
        if(dragged.current===id&&event.detail){dragged.current=null;return;}
        if(!(event.target as Element).closest('button,input,textarea,select,a,label,[role=button]'))onOpen(id);
      }}
      onKeyDown={event=>{
        if(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10'){
          const {left,top}=event.currentTarget.getBoundingClientRect();
          event.preventDefault();showSettings(id,left+10,top+10);
        }
        if(event.target===event.currentTarget&&event.key==='Enter')onOpen(id);
      }} key={id} className="panel today-widget" style={style}
      data-widget={id} data-widget-size={layout.sizes?.[id]??'standard'}
      data-widget-theme={appearance?.theme??'app'} data-moving={!!active?.target}
      data-drop-before={preview?.target?.before===id||undefined}>
      {ready&&<button type="button" className="today-drag" onPointerDown={e=>start(e,id,'move')}
        aria-label={en?'Move '+label:'移动'+label} title={en?'Move '+label:'移动'+label} onKeyDown={e=>{
          if(e.key.startsWith('Arrow')){e.preventDefault();keyboardMove(id,e.key);}
        }}><GripHorizontal size={16}/></button>}
      <div className="today-widget-content">{content[id]}</div>
      {ready&&<button type="button" className="today-widget-resize" onPointerDown={e=>start(e,id,'resize')}
        aria-label={en?'Resize '+label:'调整'+label+'大小'} onKeyDown={e=>{
          if(!e.key.startsWith('Arrow'))return;
          e.preventDefault();
          const rect=e.currentTarget.closest('.today-widget')!.getBoundingClientRect();
          if(e.key==='ArrowLeft'||e.key==='ArrowRight')update(id,{width:limit((width??100)+(e.key==='ArrowRight'?5:-5),68,100)});
          else update(id,{height:limit((height??rect.height)+(e.key==='ArrowDown'?20:-20),152,1200)});
        }}/>}
    </section>;
  };
  const menuAppearance=settings?layout.widgets?.[settings.id]:undefined;
  return <>
    {header(<details className="widget-picker" ref={picker} onKeyDown={e=>{
      if(e.key==='Escape'&&picker.current?.open){
        picker.current.open=false;
        picker.current.querySelector('summary')?.focus();
      }
    }}>
      <summary className="secondary"><Plus size={15}/>{en?'Add widgets':'添加小组件'}</summary>
      <div>{available.map(id=><label key={id}><input type="checkbox" disabled={!ready} checked={visible.includes(id)}
        onChange={e=>setVisible(id,e.target.checked)}/>{labelFor(id)}</label>)}
        <button type="button" className="text-button" disabled={!ready} onClick={()=>
          onChange(previous=>({...previous,today:undefined,todayVersion:undefined,sizes:undefined,widgets:undefined}))}>
          {en?'Reset widgets':'重置小组件'}
        </button>
      </div>
    </details>)}
    <div className="today-widgets" data-dragging={moving} ref={board} onKeyDown={e=>{
      if(e.key==='Escape'){
        if(gesture.current)cancelGesture();
        else if(settings)setSettings(null);
      }
    }}>
      {visible.some(id=>isWide(id)&&content[id]!==undefined)&&<div className="today-widget-wide">
        {visible.filter(id=>isWide(id)&&content[id]!==undefined).map(renderWidget)}
      </div>}
      {columns.map(column=><div className="today-widget-column" data-widget-column={column} key={column}
        data-drop-end={preview?.target?.column===column&&!preview.target.before||undefined}>
        {visible.filter(id=>!isWide(id)&&columnFor(id)===column&&content[id]!==undefined).map(renderWidget)}
      </div>)}
    </div>
    {settings&&createPortal(<div className="today-widget-settings" ref={menu}
      role="dialog" aria-label={en?'Widget settings':'小组件设置'} tabIndex={-1}
      style={{left:settings.x,top:settings.y}} onContextMenu={e=>e.preventDefault()}
      onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setSettings(null);}}}>
      <strong>{labelFor(settings.id)}</strong>
      <label>{en?'Width':'宽度'}<select value={isWide(settings.id)?'full':'column'}
        onChange={e=>update(settings.id,{wide:e.target.value==='full',width:100})}>
        <option value="column">{en?'Column':'单列'}</option><option value="full">{en?'Full width':'全宽'}</option>
      </select></label>
      <label>{en?'Theme':'主题'}<select value={menuAppearance?.theme??'app'}
        onChange={e=>update(settings.id,{theme:e.target.value as WidgetAppearance['theme']})}>
        {widgetThemes.map((theme,index)=><option key={theme} value={theme}>{themeLabels[index]}</option>)}
      </select></label>
      <label>{en?'Transparency':'透明度'}<input type="range" min={0} max={90} value={menuAppearance?.transparency??0}
        onChange={e=>update(settings.id,{transparency:e.target.valueAsNumber})}/></label>
      {onDesktop&&settings.id!=='school-sync'&&<button type="button" className="text-button" onClick={()=>{onDesktop(settings.id,'button');setSettings(null);}}>
        {en?'Show on desktop':'在桌面显示'}
      </button>}
      <button type="button" className="text-button" onClick={()=>{
        setVisible(settings.id,false);
        setSettings(null);
      }}>{en?'Remove widget':'移除小组件'}</button>
    </div>,board.current?.closest('.scoreler')??document.body)}
  </>;
}
