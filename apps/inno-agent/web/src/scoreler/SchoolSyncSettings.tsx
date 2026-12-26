import {useEffect,useState} from 'react';
import {apiFetch} from '../api/client.js';
import {getSettings} from '../api/settings.js';
import {modelChoices} from './modelChoices.js';

export function SchoolSyncSettings({en,notice,openAgent}:{en:boolean;notice:(text:string)=>void;openAgent?:()=>void}){
 const call=window.scorelerDesktop?.schoolSync;
 const [value,setValue]=useState({url:'',classes:[] as SchoolSyncClass[],model:undefined as SchoolSyncModel|undefined});
 const [status,setStatus]=useState<SchoolSyncStatus>();
 const [models,setModels]=useState<ReturnType<typeof modelChoices>>();
 const [modelError,setModelError]=useState(false);
 useEffect(()=>{
  if(!call)return;
  let revision=0;
  const refresh=()=>{
   const current=++revision;
   void getSettings().then(settings=>{
    if(current===revision){setModels(modelChoices(settings));setModelError(false);}
   }).catch(()=>{if(current===revision)setModelError(true);});
  };
  refresh();
  window.addEventListener('scoreler-model-changed',refresh);
  return ()=>{revision++;window.removeEventListener('scoreler-model-changed',refresh);};
 },[call]);
 const [workspaces,setWorkspaces]=useState<{id:string;name:string}[]>([]);
 useEffect(()=>{
  if(!call)return;
  void apiFetch<{roots:{id:string;name:string}[]}>('/api/student/workspace').then(data=>setWorkspaces(data.roots??[])).catch(()=>{});
 },[call]);
 const [agentName,setAgentName]=useState('');
 const [savedName,setSavedName]=useState('');
 useEffect(()=>{
  if(!call)return;
  void apiFetch<{name:string}>('/api/student/personal-agent').then(({name})=>{
   setAgentName(name);
   setSavedName(name);
  }).catch(error=>notice(String(error)));
 },[call]);
 const [busy,setBusy]=useState(false);
 useEffect(()=>{void call?.('state').then(state=>{setStatus(state);setValue({...state,model:state.model});}).catch(error=>notice(String(error)));},[]);
 if(!call)return null;
 async function run(action:'save'|'login'|'sync'){
  setBusy(true);
  try{
   if(action==='save'&&agentName!==savedName){
    const result=await apiFetch<{name:string}>('/api/student/personal-agent',{
     method:'PUT',body:JSON.stringify({name:agentName}),
    });
    setSavedName(result.name);
    setAgentName(result.name);
   }
   const next=await call!(action,action==='save'?value:undefined);
   setStatus(next);
   if(action==='save')setValue({...next,model:next.model});
  }catch(error){notice(String(error));}
  finally{setBusy(false);}
 }
 const dirty=agentName!==savedName||value.url!==status?.url||JSON.stringify(value.classes)!==JSON.stringify(status?.classes)||JSON.stringify(value.model)!==JSON.stringify(status?.model);
 return <section id="personal-agent-settings" className="panel settings-section">
  <h2>{en?'Personal Agent':'个人助手'}</h2>
  <form onSubmit={event=>{event.preventDefault();void run('save');}}>
   <div>
    <label>{en?'Personal Agent name':'个人助手名称'}
     <input value={agentName} maxLength={48} disabled={busy} placeholder={en?'Personal Agent':'个人助手'}
      onChange={event=>setAgentName(event.target.value)}/>
    </label>
    {modelError?<p role="alert">{en?'Could not load configured models.':'无法加载已配置的模型。'}</p>
     :!models?<p role="status">{en?'Loading models…':'正在加载模型…'}</p>
     :models.length?<label>{en?'Personal Agent model':'个人助手模型'}
      <select aria-label={en?'Personal Agent model':'个人助手模型'} disabled={busy}
       value={models.findIndex(model=>model.provider===value.model?.provider&&model.id===value.model?.modelId)}
       onChange={event=>{
        const chosen=models[Number(event.target.value)];
        setValue({...value,model:chosen?{provider:chosen.provider,modelId:chosen.id}:undefined});
       }}>
       <option value={-1}>{en?'Rules only for School Sync':'学校同步仅使用规则'}</option>
       {models.map((model,index)=><option key={JSON.stringify([model.provider,model.id])} value={index}>{model.name} ({model.provider})</option>)}
      </select>
     </label>:<p>{en?'Add a model for delegated tasks and AI classification.':'添加模型后可委派任务并使用 AI 分类。'}
      <button type="button" className="text-button" onClick={()=>document.getElementById('setup-models')?.scrollIntoView({block:'start'})}>{en?'Add a model':'添加模型'}</button>
     </p>}
    {models&&value.model&&!models.some(model=>model.provider===value.model?.provider&&model.id===value.model?.modelId)&&
     <p role="alert">{en?'Saved model unavailable. Using rules.':'已保存的模型不可用，当前使用规则。'}
      <button type="button" className="text-button" onClick={()=>setValue({...value,model:undefined})}>{en?'Clear selection':'清除选择'}</button>
     </p>}
    {value.model&&<small>{en?'The selected model handles delegated work and classifies changed assignments. Delegated work can include selected study materials. ChatGPT requires background permission.':'所选模型负责处理委派任务和分类更新的作业。委派任务可能会使用所选学习资料。ChatGPT 需要后台使用授权。'}</small>}
   </div>
   <h3 id="school-sync-settings">{en?'School Sync':'学校同步'}</h3>
   <p>{en?'Scoreler checks your classes for tasks, internal assignments and files. Your agent uses these updates privately to plan reminders.':'Scoreler 会检查所选课程的任务、内部评估和文件。个人助手会在后台处理更新并安排提醒。'}</p>
   {!value.classes.length&&<label>{en?'School portal link':'学校门户链接'}
    <input type="url" value={value.url} placeholder="https://school.managebac.cn/student" onChange={event=>setValue({...value,url:event.target.value})}/>
   </label>}
   {value.classes.map((entry,index)=><fieldset key={index}>
    <legend>{en?'Class':'课程'} {index+1}</legend>
    <label>{en?'Class name':'课程名称'}<input required maxLength={120} value={entry.name}
     onChange={event=>setValue({...value,classes:value.classes.map((item,i)=>i===index?{...item,name:event.target.value}:item)})}/></label>
    <label>{en?'ManageBac class link':'ManageBac 课程链接'}<input required type="url" value={entry.url}
     onChange={event=>setValue({...value,classes:value.classes.map((item,i)=>i===index?{...item,url:event.target.value}:item)})}/></label>
    {workspaces.length>0&&<label>{en?'File workspace':'文件工作区'}
     <select value={entry.workspaceId??''} onChange={event=>setValue({...value,classes:value.classes.map((item,i)=>i===index?{...item,workspaceId:event.target.value||undefined}:item)})}>
      <option value="">{en?'Automatic · reuse or create a class folder':'自动匹配或创建课程文件夹'}</option>
      {workspaces.map(folder=><option key={folder.id} value={folder.id}>{folder.name}</option>)}
     </select>
    </label>}
    <button type="button" className="secondary" onClick={()=>setValue({...value,classes:value.classes.filter((_,i)=>i!==index)})}>{en?'Remove class':'移除课程'}</button>
   </fieldset>)}
   <button type="button" className="secondary" disabled={busy||value.classes.length>=16}
    onClick={()=>setValue({...value,classes:[...value.classes,{name:'',url:''}]})}>{en?'Add class':'添加课程'}</button>
   <button type="button" className="secondary" disabled={busy||dirty||!status?.url} onClick={openAgent}>
    {en?'Ask Personal Agent to sync hourly':'让个人助手每小时同步'}
   </button>
   <div className="button-row">
    <button className="primary" disabled={busy||!dirty}>{en?'Save':'保存'}</button>
    <button className="secondary" type="button" disabled={busy||dirty||!status?.url} onClick={()=>void run('login')}>{en?'Open school sign-in':'打开学校登录'}</button>
    <button className="secondary" type="button" disabled={busy||dirty||!status?.url} onClick={()=>void run('sync')}>{en?'Sync now':'立即同步'}</button>
   </div>
  </form>
  <p>{en?'Sign in through Scoreler’s school window. Check sync status here.':'请在 Scoreler 的学校窗口登录。同步状态会显示在这里。'}</p>
  {busy&&<p role="status">{en?'Working…':'处理中…'}</p>}
  {status?.error&&<p role="alert">{status.error}</p>}
  {!!status?.last?.failedFiles&&<p role="alert">{en?'Failed downloads':'下载失败'} {status.last.failedFiles}</p>}
  {!!status?.last?.failures?.length&&<details><summary>{en?'Download details':'下载详情'}</summary>
   {status.last.failures.map((file,index)=><p key={index}>{file.subject} · {file.name} · {file.reason}</p>)}
  </details>}
  {!!status?.last?.modelFailures&&<p role="status">{en?'Model unavailable for some tasks. Used rules for those tasks.':'部分任务无法使用所选模型，已使用规则分类。'}</p>}
  {status?.last&&<p role="status">{new Date(status.last.checkedAt).toLocaleString()} · {en?'Updated tasks':'更新任务'} {status.last.tasks} · {en?'Updated files':'更新文件'} {status.last.files} · {en?'Tasks without a verified due time':'未确认截止时间的任务'} {status.last.missingDue}</p>}
 </section>;
}
