import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Bot,MessageCircle,Trash2} from 'lucide-react';
import {apiFetch} from '../api/client.js';
import type {SessionMeta} from '../api/sessions.js';
export function ChatHistory({sessions,selected,busy,en,open,deleted,notice}:{sessions:SessionMeta[];selected:string|null;busy:boolean;en:boolean;open:(id:string)=>void;deleted:(id:string)=>void;notice:(s:string)=>void}){
 const [menu,setMenu]=useState<{session:SessionMeta;x:number;y:number}|null>(null),[confirm,setConfirm]=useState<SessionMeta|null>(null),[removing,setRemoving]=useState(false);const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const close=(e:PointerEvent)=>{if(!(e.target as Element).closest('.chat-history-context'))setMenu(null);};const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setMenu(null);};window.addEventListener('pointerdown',close);window.addEventListener('keydown',key);return()=>{window.removeEventListener('pointerdown',close);window.removeEventListener('keydown',key);};},[]);
 useEffect(()=>{if(confirm)dialog.current?.showModal();return()=>dialog.current?.close();},[confirm]);
 const remove=async()=>{if(!confirm||busy||removing)return;setRemoving(true);try{await apiFetch('/api/sessions/'+encodeURIComponent(confirm.id)+'?preserveWorkspace=true',{method:'DELETE'});deleted(confirm.id);setConfirm(null);}catch(e){notice(String(e));}finally{setRemoving(false);}};
 const agent=sessions.find(s=>s.personalAgent);
 const history=sessions.filter(s=>!s.personalAgent);
 const defaultName=en?'Personal Agent':'个人助手';
 const agentName=agent?.name==='Personal Agent'||!agent?.name?defaultName:agent.name;
 const openAgent=async()=>{
  if(agent){open(agent.id);return;}
  try{
   const result=await apiFetch<{id:string}>('/api/student/personal-agent/session',{method:'POST'});
   open(result.id);
  }catch(error){notice(String(error));}
 };
 return <aside className="chat-history">
  <h3>{defaultName}</h3>
  <button title={agentName} className={agent&&selected===agent.id?'selected':''}
   disabled={busy||removing} onClick={()=>void openAgent()}>
   <Bot size={16}/><span>{agentName}</span>
  </button>
  <h3 className="history-heading">{en?'Chat History':'对话历史'}</h3>
  {history.length?history.map(s=><button disabled={busy||removing}
   className={s.id===selected?'selected':''} key={s.id} onClick={()=>open(s.id)}
   onContextMenu={e=>{
    e.preventDefault();
    if(busy||removing)return;
    const r=e.currentTarget.getBoundingClientRect();
    setMenu({session:s,x:Math.max(8,Math.min(e.clientX||r.left,window.innerWidth-220)),
     y:Math.max(8,Math.min(e.clientY||r.bottom,window.innerHeight-65))});
   }}>
   <MessageCircle size={14}/><span>{(s.name||s.preview||(en?'New conversation':'新对话')).split('[Student response language preference:')[0].trim()}</span>
  </button>):<p>{en?'Your conversations will appear here.':'对话记录会显示在这里。'}</p>}
  {menu&&createPortal(<div className="chat-history-context panel" role="menu" style={{position:'fixed',left:menu.x,top:menu.y,zIndex:100}}><button role="menuitem" onClick={()=>{setConfirm(menu.session);setMenu(null);}}><Trash2 size={16}/>{en?'Delete conversation':'删除对话'}</button></div>,document.body)}{confirm&&<dialog ref={dialog} className="modal" onCancel={e=>{if(removing)e.preventDefault();else setConfirm(null);}}><h2>{en?'Delete this conversation?':'删除这段对话？'}</h2><p>{confirm.name||confirm.preview}</p><p>{en?'The conversation will be permanently deleted. Saved study materials, notes and videos remain.':'这段对话将永久删除，已保存的学习资料、笔记和视频会保留。'}</p><div className="button-row"><button className="secondary" disabled={removing} onClick={()=>setConfirm(null)}>{en?'Cancel':'取消'}</button><button className="primary" disabled={removing} onClick={()=>void remove()}>{removing?(en?'Deleting…':'正在删除…'):(en?'Delete':'删除')}</button></div></dialog>}</aside>;
}
