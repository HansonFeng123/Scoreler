import {useEffect,useState} from 'react';
import {apiFetch} from '../api/client.js';
import type {NoteLink} from './ChatNoteLinks.js';
import {TeachingVideos} from './TeachingVideos.js';
import type {TeachingVideo} from '../../../src/scoreler/video-types.js';

interface Task {
 id:string;
 prompt:string;
 status:'pending'|'running'|'done'|'failed'|'cancelled';
 at:number;
 dailyAt?:string;
 hourly?:boolean;
 kind?:string;
 session?:string;
 output?:string;
 artifact?:{id?:string;folderId?:string;path?:string};
}

export function usePersonalTasks(active:boolean){
 const [tasks,setTasks]=useState<Task[]>([]);
 useEffect(()=>{
  if(!active)return;
  let mounted=true;
  const load=()=>void apiFetch<Task[]>('/api/student/personal-agent/tasks').then(list=>{
   if(mounted)setTasks(list);
  }).catch(()=>{});
  load();
  const timer=window.setInterval(load,4000);
  return ()=>{mounted=false;window.clearInterval(timer);};
 },[active]);
 return tasks;
}

export function PersonalTasks({tasks,en,open,notice}:{tasks:Task[];en:boolean;open:(id:string)=>void;notice:(s:string)=>void}){
 const pending=tasks.filter(t=>t.status==='pending'||t.status==='running').sort((a,b)=>a.at-b.at);
 if(!pending.length)return null;
 return <details className="personal-tasks">
  <summary>{en?'Upcoming and active tasks':'待办与进行中的任务'} ({pending.length})</summary>
  {pending.map(task=><div key={task.id}>
   <span>{task.hourly&&(en?'Hourly · ':'每小时 · ')}{task.dailyAt&&(en?'Daily · ':'每天 · ')}{task.status==='running'?(en?'Working…':'处理中…'):new Date(task.at).toLocaleString()} · {task.kind==='school-sync'?(en?'School Sync':'学校同步'):task.prompt}</span>
   {task.session&&<button className="text-button" onClick={()=>open(task.session!)}>{en?'View chat':'查看对话'}</button>}
   {(task.status==='pending'||task.dailyAt||task.hourly)&&<button className="text-button" onClick={()=>void apiFetch('/api/student/personal-agent/tasks/'+encodeURIComponent(task.id),{method:'DELETE'}).catch(e=>notice(String(e)))}>{en?'Cancel':'取消'}</button>}
  </div>)}
 </details>;
}

export function TaskResult({task,en,open,openNote,openTest,notice}:{task:Task;en:boolean;open:(id:string)=>void;openNote:(note:NoteLink)=>void;openTest:(id:string)=>void;notice:(s:string)=>void}){
 const [video,setVideo]=useState<TeachingVideo>();
 const artifact=task.artifact;
 useEffect(()=>{
  if(task.output==='video'&&artifact?.id&&task.status==='done'){
   void apiFetch<TeachingVideo[]>('/api/student/videos').then(list=>setVideo(list.find(v=>v.id===artifact.id))).catch(e=>notice(String(e)));
  }
 },[task.output,artifact?.id,task.status]);
 return <>
  <div className="button-row">
   {task.session&&<button className="secondary" onClick={()=>open(task.session!)}>{en?'View chat':'查看对话'}</button>}
   {task.output==='notes'&&artifact?.path&&artifact.folderId&&<button className="secondary" onClick={()=>openNote({path:artifact.path!,folderId:artifact.folderId!})}>{en?'Open note':'打开笔记'}</button>}
   {task.output==='test'&&artifact?.id&&<button className="secondary" onClick={()=>openTest(artifact.id!)}>{en?'Open mock test':'打开模拟测试'}</button>}
  </div>
  {video&&<TeachingVideos videos={[video]} locale={en?'en':'zh-CN'} notice={notice}/>}
 </>;
}
