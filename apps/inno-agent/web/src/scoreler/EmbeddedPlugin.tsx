import {useEffect,useRef,useState} from 'react';
import {nativeViewBounds,watchNativeViewBounds} from './nativeViewBounds.js';
export type ToolboxPlugin={manifest:{id:string;name:string;description:string;version:string;icon?:string;widget?:boolean};enabled:boolean;origin?:string};
export function EmbeddedPlugin({plugin,locale,notice,compact=false}:{plugin:ToolboxPlugin;locale:string;notice:(text:string)=>void;compact?:boolean}){
 const slot=useRef<HTMLDivElement>(null),[ready,setReady]=useState(false);
 useEffect(()=>{
  const api=window.scorelerDesktop?.plugins,element=slot.current;if(!api||!element)return;
  const viewId=crypto.randomUUID(),id=plugin.manifest.id;let active=true,opened=false,stop:(()=>void)|undefined;
  setReady(false);
  void api('open',{id,locale,embedded:true,display:compact?'widget':'tool',viewId,bounds:nativeViewBounds(element)}).then(()=>{
   opened=true;
   if(!active)return api('close',{id,viewId});
   setReady(true);
   stop=watchNativeViewBounds(element,bounds=>{void api('resize',{id,viewId,bounds}).catch(e=>{if(active)notice(String(e));});});
  }).catch(e=>{if(active)notice(String(e));});
  return()=>{active=false;stop?.();if(opened)void api('close',{id,viewId}).catch(()=>{});};
 },[plugin.manifest.id,locale,compact]);
 return <section className={compact?"embedded-plugin widget-plugin":"panel embedded-plugin"}>{!compact&&<div className="section-heading"><h2>{plugin.manifest.name}</h2><small>{plugin.manifest.version} · {locale==='en'?'Offline plugin':'离线插件'}</small></div>}<div className="embedded-plugin-slot" ref={slot} aria-label={plugin.manifest.name}>{!ready&&<p role="status">{locale==='en'?'Opening tool…':'正在打开工具…'}</p>}</div></section>;
}
