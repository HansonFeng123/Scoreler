import { basename, join } from 'node:path';
import { appendSchoolSyncNotification, createDelegatedChat, finishDelegatedChat } from '../agent/pi-runner.js';
import type { InnoConfig } from '../config.js';
import { studentStore } from './store.js';
import { schoolSyncSettings,runSchoolSyncTool } from './school-sync-tool.js';
import { migrateHourlySync,nextDailyTime,runDueTasks, type PersonalTask, type TaskHost } from './personal-tasks.js';
import { doPersonalWork, dailySummary } from './personal-work.js';

export function startPersonalTasks(directory:string, getConfig:()=>InnoConfig, prepare:()=>Promise<void>=async()=>{}) {
  const store=studentStore(directory);
  const sessions=join(directory,'sessions');
  const host:TaskHost={
    notify: async text=>{
      await prepare();
      return appendSchoolSyncNotification(sessions,text,()=>{
        const file=store.get<{file:string}>('meta','school-sync-chat')?.file;
        return file ? join(sessions,basename(file)) : undefined;
      },path=>store.put('meta',{id:'school-sync-chat',file:basename(path)}));
    },
    createChat: async task=>{
      await prepare();
      return createDelegatedChat(sessions,task.subject+' · '+task.output,task.prompt);
    },
    reply: (id,text)=>finishDelegatedChat(sessions,id,text),
    syncSchool:async()=>runSchoolSyncTool(store,directory),
    summarize: (task,now)=>dailySummary(store,directory,getConfig(),task,now),
    complete: task=>doPersonalWork(store,directory,getConfig(),task),
    alert: text=>{process.send?.({type:'scoreler-personal-reminder',text});},
  };
  if(process.env.INNO_DESKTOP==='1'){
    try { migrateHourlySync(store,schoolSyncSettings(directory)); }
    catch(error){ console.error('School Sync schedule migration failed',error); }
  }
  for(const task of store.list<PersonalTask>('personal-tasks')){
    if(task.status!=='running')continue;
    if(task.hourly){
      store.put('personal-tasks',{...task,status:'pending'});
      continue;
    }
    if(task.dailyAt){
      store.put('personal-tasks',{...task,status:'pending',at:nextDailyTime(task.dailyAt,Date.now())});
      continue;
    }
    store.put('personal-tasks',{...task,status:'failed'});
    void host.notify('Task interrupted by restart · 任务因重启中断\n\n'+task.prompt).catch(console.error);
  }
  const tick=()=>void runDueTasks(store,host).catch(error=>console.error('Personal Agent task error',error));
  const timer=setInterval(tick,5000);
  timer.unref();
  void tick();
}
