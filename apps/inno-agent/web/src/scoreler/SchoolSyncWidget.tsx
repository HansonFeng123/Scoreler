import {useEffect,useState} from 'react';

export function SchoolSyncWidget({en,openSettings,onSynced}:{en:boolean;openSettings:()=>void;onSynced:()=>void}){
 const sync=window.scorelerDesktop?.schoolSync;
 const [status,setStatus]=useState<SchoolSyncStatus>();
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 useEffect(()=>{
  if(!sync)return;
  let mounted=true;
  const update=()=>void sync('state').then(state=>{if(mounted)setStatus(state);}).catch(()=>{});
  update();
  const timer=window.setInterval(update,30000);
  window.addEventListener('focus',update);
  return ()=>{mounted=false;window.clearInterval(timer);window.removeEventListener('focus',update);};
 },[sync]);
 async function run(){
  if(!sync||busy)return;
  setBusy(true);
  setError('');
  try{setStatus(await sync('sync'));onSynced();}
  catch(error){setError(String(error));}
  finally{setBusy(false);}
 }
 return <section>
  <div className="section-heading">
   <h2>{en?'School Sync':'学校同步'}</h2>
   <button type="button" className="text-button" onClick={openSettings}>{en?'Settings':'设置'}</button>
  </div>
  <p role="status">{busy?(en?'Syncing…':'正在同步…'):status?.last
   ? new Date(status.last.checkedAt).toLocaleString(en?'en':'zh-CN')
   : (en?'No completed sync yet.':'尚未完成同步。')}</p>
  {status?.last&&<p>{en?'Assignments':'任务'} {status.last.tasks} · {en?'Files':'文件'} {status.last.files} · {en?'Unverified due times':'未确认截止时间'} {status.last.missingDue}</p>}
  {!!status?.last?.failedFiles&&<p role="alert">{en?'Failed downloads':'下载失败'} {status.last.failedFiles}</p>}
  {(error||status?.error)&&<p role="alert">{error||status?.error}</p>}
  {sync&&<button className="secondary" type="button" disabled={busy||!status?.url} onClick={()=>void run()}>{en?'Sync now':'立即同步'}</button>}
 </section>;
}
