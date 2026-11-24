import {useEffect,useState} from 'react';import {Bot} from 'lucide-react';
export interface CompanionPreferences{enabled:boolean;style:'toolbar'|'cyber'|'pixel';locale?:string}
export function CompanionSettings({en,notice}:{en:boolean;notice:(message:string)=>void}){const [prefs,setPrefs]=useState<CompanionPreferences|null>(null),[busy,setBusy]=useState(false);const api=window.scorelerDesktop;
 useEffect(()=>{if(api?.getCompanion)void api.getCompanion().then(setPrefs).catch(e=>notice(String(e)));},[]);
 if(!api?.setCompanion||!prefs)return null;const update=async(patch:Partial<CompanionPreferences>)=>{setBusy(true);try{setPrefs(await api.setCompanion!({...patch,locale:en?'en':'zh-CN'}));}catch(e){notice(String(e));}finally{setBusy(false);}};
 return <section className="panel settings-section"><h2><Bot size={18}/>{en?'Desktop companion':'桌面伙伴'}</h2><label className="checkbox-label"><input type="checkbox" disabled={busy} checked={prefs.enabled} onChange={e=>void update({enabled:e.target.checked})}/>{en?'Show desktop companion':'显示桌面伙伴'}</label></section>;
}
