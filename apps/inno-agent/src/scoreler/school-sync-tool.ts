import { randomUUID } from 'node:crypto';
import { existsSync,readFileSync } from 'node:fs';
import { join } from 'node:path';
import { StudentError, type StudentStore } from './store.js';
import { scheduleHourlySync } from './personal-tasks.js';

export function schoolSyncSettings(directory:string) {
  const file=join(directory,'..','school-sync','state.json');
  return existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{};
}

// The scheduled activation invokes the same tool action as the chat, with no model round trip.
export function runSchoolSyncTool(store:StudentStore, directory:string, schedule?:'hourly', signal?:AbortSignal) {
  if (schedule==='hourly') {
    if (!schoolSyncSettings(directory).url) throw new StudentError('Save your school link in Personal Agent settings first.');
    const task=scheduleHourlySync(store);
    return {id:task.id, schedule, nextRun:new Date(task.at).toISOString()};
  }
  if (schedule!==undefined) throw new StudentError('Use hourly or omit the schedule for a single check.');
  return requestSchoolSync(signal);
}

interface SyncResult {
  checkedAt: string;
  tasks: number;
  files: number;
  missingDue: number;
  failedFiles: number;
  modelFailures: number;
}

export function requestSchoolSync(signal?:AbortSignal):Promise<SyncResult> {
  if (!process.connected || !process.send || process.env.INNO_DESKTOP !== '1') {
    throw new StudentError('School Sync requires the Scoreler desktop app.');
  }
  signal?.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const id=randomUUID();
    const finish=(error?:unknown,result?:SyncResult)=>{
      clearTimeout(timeout);
      process.off('message',receive);
      process.off('disconnect',disconnected);
      signal?.removeEventListener('abort',aborted);
      if(error)reject(error);
      else resolve(result!);
    };
    const disconnected=()=>finish(new StudentError('Scoreler desktop disconnected during school sync.'));
    const aborted=()=>finish(signal?.reason ?? new Error('Cancelled'));
    const receive=(value:unknown)=>{
      const response=value as {type?:string;id?:string;error?:string;result?:SyncResult}|null;
      if(response?.type!=='scoreler-school-sync-reply'||response.id!==id)return;
      if(!response.result)return finish(new StudentError(response.error || 'School sync failed.'));
      finish(undefined,response.result);
    };
    const timeout=setTimeout(()=>finish(new StudentError('Sync is still running. Check progress in Settings.')),300000);
    process.on('message',receive);
    process.once('disconnect',disconnected);
    signal?.addEventListener('abort',aborted,{once:true});
    process.send!({type:'scoreler-school-sync-request',id},error=>{if(error)disconnected();});
  });
}
