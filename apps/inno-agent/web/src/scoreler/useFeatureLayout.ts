import {useEffect,useRef,useState} from 'react';
import {apiFetch} from '../api/client.js';
import {defaultFeatureLayout,featureLayout,moveFeature,isToolboxId,type FeatureZone,type ToolboxId,type PluginTileId,type FeatureLayout} from '../../../src/scoreler/feature-layout.js';

export function useFeatureLayout(notice:(message:string)=>void){
  const [layout,setLayout]=useState(defaultFeatureLayout),[ready,setReady]=useState(false);
  const [lastMove,setLastMove]=useState<FeatureLayout|null>(null);
  const current=useRef(layout),saved=useRef(layout),queue=useRef(Promise.resolve());
  useEffect(()=>{
    let active=true,loaded=false,loading=false;
    const load=()=>{
      if(loading||loaded)return;
      loading=true;
      void apiFetch<FeatureLayout>('/api/student/feature-layout').then(value=>{
        if(!active)return;
        saved.current=current.current=featureLayout(value);
        setLayout(current.current);
        loaded=true;setReady(true);
      }).catch(error=>{if(active)notice(String(error));}).finally(()=>{loading=false;});
    };
    load();
    window.addEventListener('focus',load);
    return()=>{active=false;window.removeEventListener('focus',load);};
  },[]);

  const replace=(value:FeatureLayout|((current:FeatureLayout)=>FeatureLayout))=>{
    if(!ready)return Promise.reject(new Error('Layout is unavailable'));
    const draft=typeof value==='function'?value(current.current):value;
    const next=featureLayout({...draft,todayVersion:2});
    current.current=next;
    setLayout(next);
    const operation=queue.current.then(async()=>{
      await apiFetch('/api/student/feature-layout',{method:'PUT',body:JSON.stringify(next)});
      saved.current=next;
    }).catch(error=>{
      if(current.current===next){
        current.current=saved.current;
        setLayout(saved.current);
      }
      throw error;
    });
    queue.current=operation.catch(()=>{});
    return operation;
  };
  const move=(id:ToolboxId,zone:FeatureZone,before?:ToolboxId,plugins?:readonly PluginTileId[])=>{
    if(!ready||id===before)return;
    const previous=current.current;
    void replace(moveFeature(previous,id,zone,before,plugins)).then(()=>setLastMove(previous)).catch(error=>notice(String(error)));
  };
  const undoMove=()=>{
    if(!lastMove)return;
    const next={...current.current,sidebar:lastMove.sidebar,toolbox:lastMove.toolbox,hidden:lastMove.hidden};
    void replace(next).then(()=>setLastMove(null)).catch(error=>notice(String(error)));
  };
  const apply=(next:FeatureLayout)=>replace(next).then(()=>setLastMove(null));
  return {layout,move,replace,apply,undoMove,canUndoMove:!!lastMove,ready};
}

export const featureDragType='application/x-scoreler-feature';

export function draggedToolboxTile(event:{dataTransfer:DataTransfer}):ToolboxId|undefined{
  const id=event.dataTransfer.getData(featureDragType);
  return isToolboxId(id)?id:undefined;
}
