import {useEffect,useState} from 'react';
import {useCustomThemes,saveCustomThemes} from './useCustomThemes.js';
export function GlassTransparency({en,notice}:{en:boolean;notice:(message:string)=>void}){
 const {value,loaded}=useCustomThemes(),[level,setLevel]=useState(value.glassTransparency??14);
 useEffect(()=>setLevel(value.glassTransparency??14),[value.glassTransparency]);
 const save=(next:number)=>{if(next!==(value.glassTransparency??14))void saveCustomThemes({...value,glassTransparency:next}).catch(error=>notice(String(error)));};
 return <section className="glass-transparency"><label><span>{en?'Glass transparency':'玻璃透明度'} <output>{level}%</output></span><input aria-label={en?'Glass transparency':'玻璃透明度'} type="range" min="0" max="90" step="1" value={level} disabled={!loaded} onChange={event=>{const next=event.currentTarget.valueAsNumber;setLevel(next);window.dispatchEvent(new CustomEvent('scoreler-glass-preview',{detail:next}));}} onPointerUp={event=>save(event.currentTarget.valueAsNumber)} onKeyUp={event=>save(event.currentTarget.valueAsNumber)} onBlur={event=>save(event.currentTarget.valueAsNumber)}/></label><p className="quiet-note">{en?'Higher transparency reveals more of your background.':'透明度越高，背景越清晰。'}</p></section>;
}
