export interface NativeViewBounds {x:number;y:number;width:number;height:number}

export function nativeViewBounds(slot:HTMLElement):NativeViewBounds {
  const rect=slot.getBoundingClientRect();
  const pane=slot.closest<HTMLElement>('.content')?.getBoundingClientRect();
  const card=slot.closest<HTMLElement>('.today-widget-content')?.getBoundingClientRect();
  const covers=['dialog[open]','.workspace-dialog-backdrop','.drawing-backdrop','.today-widget-settings','.widget-picker[open]'];
  const overlay=slot.ownerDocument.querySelector(covers.join(','));
  const left=Math.max(0,rect.left,pane?.left??0,card?.left??0),top=Math.max(0,rect.top,pane?.top??0,card?.top??0);
  const right=Math.min(innerWidth,rect.right,pane?.right??innerWidth,card?.right??innerWidth),
    bottom=Math.min(innerHeight,rect.bottom,pane?.bottom??innerHeight,card?.bottom??innerHeight);
  if(overlay||!slot.getClientRects().length)return {x:left,y:top,width:0,height:0};
  return {x:left,y:top,width:Math.max(0,right-left),height:Math.max(0,bottom-top)};
}

export function watchNativeViewBounds(slot:HTMLElement,send:(bounds:NativeViewBounds)=>void){
  let frame=0,last='';
  const update=()=>{
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>{
      const bounds=nativeViewBounds(slot),key=JSON.stringify(bounds);
      if(key!==last){last=key;send(bounds);}
    });
  };
  const resize=typeof ResizeObserver==='undefined'?null:new ResizeObserver(update);
  resize?.observe(slot);
  const card=slot.closest<HTMLElement>('.today-widget-content');
  if(card)resize?.observe(card);
  const pane=slot.closest<HTMLElement>('.content');
  if(pane)resize?.observe(pane);
  const mutations=new MutationObserver(update);
  mutations.observe(slot.ownerDocument.body,{childList:true,subtree:true,attributes:true,
    attributeFilter:['open','data-sidebar-side','hidden']});
  window.addEventListener('resize',update);
  window.addEventListener('scroll',update,true);
  update();
  return ()=>{
    cancelAnimationFrame(frame);resize?.disconnect();mutations.disconnect();
    window.removeEventListener('resize',update);window.removeEventListener('scroll',update,true);
  };
}
