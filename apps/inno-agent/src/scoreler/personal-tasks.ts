import { randomUUID } from 'node:crypto';
import { StudentError, type StudentStore, type StudyEvent } from './store.js';
export interface PersonalTask {
  id: string;
  kind: 'reminder' | 'delegate' | 'school-sync';
  prompt: string;
  at: number;
  dailyAt?: string;
  hourly?: boolean;
  summary?: boolean;
  status: 'pending' | 'running' | 'done' | 'failed' | 'cancelled';
  eventId?: string;
  session?: string;
  result?: string;
  subject?: string;
  output?: 'test' | 'notes' | 'video' | 'answer';
  artifact?: {id?:string; path?:string; folderId?:string};
  documents?: string[];
  plan?: string;
  group?: string;
}
const collection = 'personal-tasks';

function futureTime(at:string,now:number) {
  const time=Date.parse(at);
  if (!/(?:Z|[+-]\d\d:\d\d)$/i.test(at) || !Number.isFinite(time) || time <= now) {
    throw new StudentError('Use a future date and time with a timezone offset.');
  }
  return time;
}

export function scheduleTask(store: StudentStore, kind: PersonalTask['kind'], prompt: string, at: string | undefined, now = Date.now()):PersonalTask {
  const time = at ? futureTime(at,now) : now;
  if (!prompt.trim() || prompt.length > 4000) throw new StudentError('Enter a task of up to 4000 characters.');

  const existing = kind==='reminder' && store.list<PersonalTask>(collection).find(task => task.kind === kind &&
    task.prompt === prompt && task.at === time && task.status === 'pending');
  return existing || store.put<PersonalTask>(collection, {id:randomUUID(), kind, prompt, at:time, status:'pending'});
}

export function nextDailyTime(time:string, now:number) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new StudentError('Use local time HH:mm.');
  const [hour,minute] = time.split(':').map(Number);
  const date = new Date(now);
  date.setHours(hour,minute,0,0);
  if (+date <= now) {
    date.setDate(date.getDate()+1);
    date.setHours(hour,minute,0,0);
  }
  return +date;
}

export function scheduleDaily(store:StudentStore, prompt:string, dailyAt:string, summary:boolean, now=Date.now()) {
  if (!prompt.trim() || prompt.length>4000) throw new StudentError('Enter a task of up to 4000 characters.');
  const existing = store.list<PersonalTask>(collection).find(task=>task.dailyAt===dailyAt &&
    task.prompt===prompt && task.summary===summary && ['pending','running'].includes(task.status));
  return existing ?? store.put<PersonalTask>(collection,{
    id:randomUUID(), kind:'reminder', prompt, dailyAt, summary, at:nextDailyTime(dailyAt,now), status:'pending',
  });
}

const hour = 3_600_000;

export function scheduleHourlySync(store:StudentStore, now=Date.now()) {
  const existing=store.list<PersonalTask>(collection).find(task=>task.kind==='school-sync' &&
    (task.status==='pending'||task.status==='running'));
  if (existing) {
    if(existing.hourly) return existing;
    if(existing.status==='running') throw new StudentError('Wait for the current school check to finish.');
    return store.put<PersonalTask>(collection,{...existing,hourly:true,dailyAt:undefined,at:now});
  }
  return store.put<PersonalTask>(collection,{
    id:randomUUID(), kind:'school-sync', prompt:'School Sync', hourly:true, at:now, status:'pending',
  });
}

export function migrateHourlySync(store:StudentStore, state:{enabled?:boolean;url?:string;last?:{checkedAt:string}}, now=Date.now()) {
  const id='hourly-sync-migrated';
  if (store.get('meta',id)) return;
  store.transaction(()=>{
    if (state.enabled && state.url) {
      const last=Date.parse(state.last?.checkedAt ?? '');
      scheduleHourlySync(store,Number.isFinite(last)?Math.max(now,last+hour):now);
    }
    store.put('meta',{id});
  });
}

interface TaskChange {
  prompt?:string;
  at?:string;
  dailyAt?:string;
  hourly?:boolean;
  summary?:boolean;
}

export function changeTasks(store:StudentStore, changes:{
  create?:TaskChange[];
  update?:(TaskChange & {id:string})[];
  deleteIds?:string[];
}, now=Date.now()) {
  const {create=[],update=[],deleteIds=[]}=changes;
  const ids=[...update.map(item=>item.id),...deleteIds];
  if (ids.length+create.length>50 || new Set(ids).size!==ids.length) {
    throw new StudentError('Choose up to 50 distinct tasks.');
  }
  return store.transaction(()=>{
    const apply=(change:TaskChange, task?:PersonalTask)=>{
      const prompt=change.prompt??task?.prompt;
      if(!prompt?.trim() || prompt.length>4000) throw new StudentError('Enter a task of up to 4000 characters.');
      const timeFields=[change.at,change.dailyAt,change.hourly].filter(value=>value!==undefined);
      if(timeFields.length>1 || (!task && !timeFields.length)) throw new StudentError('Choose one schedule per task.');
      if(task?.kind==='school-sync' && (change.prompt!==undefined || change.summary!==undefined)) {
        throw new StudentError('Change the School Sync schedule only.');
      }
      if(task?.kind==='delegate' && (change.dailyAt || change.hourly || change.summary)) {
        throw new StudentError('Delegated work needs a single run time.');
      }
      const dailyAt=timeFields.length?change.dailyAt:task?.dailyAt;
      const hourly=timeFields.length?change.hourly:task?.hourly;
      const summary=change.summary??task?.summary;
      let at=task?.at??now;
      if(change.at!==undefined){
        at=futureTime(change.at,now);
      } else if(change.dailyAt!==undefined) at=nextDailyTime(change.dailyAt,now);
      else if(change.hourly) at=now;
      if(!task && dailyAt) return scheduleDaily(store,prompt,dailyAt,!!summary,now);
      if(!task && !hourly && !summary) return scheduleTask(store,'reminder',prompt,change.at,now);
      const entry:PersonalTask={id:randomUUID(),kind:'reminder',status:'pending',...task,prompt,at,dailyAt,hourly,summary};
      if(!task && hourly){
        const existing=store.list<PersonalTask>(collection).find(item=>item.hourly && item.prompt===prompt && item.summary===summary && ['pending','running'].includes(item.status));
        if(existing) return existing;
      }
      return store.put(collection,entry);
    };
    const created=create.map(item=>apply(item));
    const updated=update.map(item=>{
      const task=store.get<PersonalTask>(collection,item.id);
      if(!task || task.status!=='pending') throw new StudentError('Choose a pending task to edit.');
      return apply(item,task);
    });
    for(const id of deleteIds){
      const task=cancelTask(store,id);
      if(!task.eventId && !task.session) store.remove(collection,id);
    }
    return {created,updated,deleted:deleteIds};
  });
}

export function cancelTask(store: StudentStore, id: string) {
  const task = store.get<PersonalTask>(collection,id);
  if (!task || (task.status !== 'pending' && !((task.dailyAt||task.hourly) && task.status==='running'))) throw new StudentError('Only pending tasks and active recurring tasks can be cancelled.');
  return store.put(collection,{...task,status:'cancelled'});
}

// Use the last Saturday before the exam in the student's local calendar.
export function reviewTime(start: string) {
  const date = new Date(start);
  date.setDate(date.getDate() - (date.getDay() + 1));
  date.setHours(10,0,0,0);
  return date.getTime();
}

export function updateReviews(store: StudentStore, now: number) {
  const events = store.list<StudyEvent>('events');
  const tasks = store.list<PersonalTask>(collection);
  const active = new Set<string>();
  for (const event of events) {
    if (event.kind !== 'exam' || event.completed || Date.parse(event.start) <= now) continue;
    const weekend = reviewTime(event.start);
    const id = 'review-' + event.id + '-' + weekend;
    const previous = tasks.find(task => task.id === id);
    // A newly discovered exam after its review weekend needs a check-in now.
    if (!previous && weekend < now && !event.id.startsWith('school-')) continue;
    const at = previous?.at ?? Math.max(weekend,now);
    active.add(id);
    if (previous && previous.status !== 'pending') continue;
    const zh = store.preferences().responseLanguage === 'zh-CN' ||
      (store.preferences().responseLanguage === 'auto' && /[\u4e00-\u9fff]/.test(event.title+event.subject));
    const label = [event.subject,event.title].filter(Boolean).join(' · ');
    const timing = new Date(event.start).toLocaleString(zh?'zh-CN':'en',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
    const prompt = zh ? '「'+label+'」将于 '+timing+' 开始。你完成复习了吗？需要我帮你准备模拟测试或复习笔记吗？'
      : label+' is scheduled for '+timing+'. Have you finished reviewing? Would you like help with a mock test or review notes?';
    if (previous?.prompt !== prompt) store.put<PersonalTask>(collection,{
      id, kind:'reminder', prompt, at, status:'pending', eventId:event.id,
    });
  }
  for (const task of tasks) {
    if (task.eventId && task.status === 'pending' && !active.has(task.id)) cancelTask(store,task.id);
  }
}

export interface TaskHost {
  notify: (text:string) => Promise<void>;
  createChat: (task:PersonalTask) => Promise<string>;
  reply: (session:string,text:string) => Promise<void>;
  complete: (task:PersonalTask) => Promise<string>;
  syncSchool?: () => Promise<unknown>;
  summarize?: (task:PersonalTask, now:number) => Promise<string>;
  alert: (text:string) => void;
}

export async function runDueTasks(store: StudentStore, host: TaskHost, now = Date.now()) {
  updateReviews(store,now);
  const due=store.list<PersonalTask>(collection).filter(task=>task.status==='pending'&&task.at<=now);
  const plans=new Map<string,Promise<void>>();
  for(const task of due){
    task.status='running';
    store.put(collection,task);
  }
  await Promise.all(due.map(async task=>{
    try {
      if(task.group&&task.plan){
        if(!plans.has(task.group))plans.set(task.group,host.notify(task.plan));
        await plans.get(task.group);
      }
      if (task.kind==='school-sync') {
        await host.syncSchool!();
      } else if (task.kind === 'reminder') {
        const text = task.summary ? await host.summarize!(task,now) : task.prompt;
        if (store.get<PersonalTask>(collection,task.id)?.status!=='running') return;
        await host.notify(text);
        if (store.preferences().reminders) host.alert(text);
      } else {
        task.session = await host.createChat(task);
        store.put(collection,task);
        task.result = await host.complete(task);
        await host.reply(task.session,task.result);
        await host.notify('**Delegated task · 委派任务**\n\n'+task.prompt+'\n\n'+task.result+'\n\n[scoreler-task:'+task.id+']');
      }
      task.status = 'done';
    } catch (error) {
      if(store.get<PersonalTask>(collection,task.id)?.status!=='running') return;
      task.status = 'failed';
      // The widget and settings show sync errors. Keep background runs private.
      if(task.kind!=='school-sync'){
        const message = 'Task failed · 任务失败\n\n'+task.prompt+(error instanceof StudentError?'\n\n'+error.message:'');
        if (task.session && !task.result) await host.reply(task.session,message).catch(()=>{});
        await host.notify(message+'\n\n[scoreler-task:'+task.id+']').catch(()=>{});
      }
    }
    if(task.hourly || task.dailyAt){
      if(store.get<PersonalTask>(collection,task.id)?.status!=='running') return;
      task.at=task.hourly ? now+hour : nextDailyTime(task.dailyAt!,now);
      task.status='pending';
    }
    store.put(collection,task);
  }));
}
