import { test,expect,vi } from 'vitest';
import { mkdtempSync,rmSync,mkdirSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { StudentStore,studentStore } from './store.js';
import { migrateHourlySync,runDueTasks, scheduleTask, cancelTask, type TaskHost, type PersonalTask } from './personal-tasks.js';
import { createStudentTools } from './tools.js';

function fixture(){
 const directory=mkdtempSync(join(tmpdir(),'scoreler-review-'));
 const db=studentStore(directory);
 db.put('meta',{id:'school-sync-chat',file:'agent.jsonl'});
 const log:string[]=[];
 const host:TaskHost={
  notify:async text=>{log.push(text);},
  alert:vi.fn(),
  createChat:async t=>{log.push('chat:'+t.output);return t.id;},
  complete:async t=>'Answer '+t.output,
  reply:async (id,text)=>{log.push(id+' '+text);},
 };
 return {db,host,log,directory,close:()=>{db.close();rmSync(directory,{recursive:true,force:true});}};
}

test('Friday exam produces one Saturday check-in, survives restart and respects cancellation',async()=>{
 const f=fixture();
 let store=f.db;
 try{
  const start=new Date(2030,0,11,14);
  const exam={kind:'exam',title:'Economics',subject:'Economics',completed:false,start:start.toISOString(),end:new Date(+start+3600000).toISOString()};
  store.saveEvent(exam,'exam');
  await runDueTasks(store,f.host,+new Date(2030,0,3));
  const [task]=store.list<PersonalTask>('personal-tasks');
  expect(task.at).toBe(+new Date(2030,0,5,10));
  store.close();
  store=new StudentStore(f.directory);
  await runDueTasks(store,f.host,task.at);
  await runDueTasks(store,f.host,task.at+1000);
  expect(f.log).toHaveLength(1);
  expect(f.log[0]).toContain('mock test');
  expect(f.host.alert).toHaveBeenCalledTimes(1);
  const later=new Date(2030,0,18,14);
  store.saveEvent({...exam,start:later.toISOString(),end:new Date(+later+3600000).toISOString()},'exam');
  await runDueTasks(store,f.host,task.at+1000);
  const next=store.list<PersonalTask>('personal-tasks').find(t=>t.status==='pending')!;
  cancelTask(store,next.id);
  await runDueTasks(store,f.host,next.at);
  expect(f.log).toHaveLength(1);
 }finally{store.close();rmSync(f.directory,{recursive:true,force:true});}
});

test('Personal Agent announces a plan before starting separate chats and returns each answer',async()=>{
 const f=fixture();
 try{
  const tools=createStudentTools(f.directory,undefined,()=>'agent.jsonl');
  const delegate=tools.find(t=>t.name==='student_personal_delegate')!;
  const plan='I will create a mock test and notes from your Economics slides.';
  const execute=delegate.execute as any;
  await execute('call',{plan,subject:'Economics',jobs:[{output:'test',prompt:'Make a mock test'},{output:'notes',prompt:'Write notes'}]});
  await runDueTasks(f.db,f.host);
  expect(f.log[0]).toBe(plan);
  expect(f.log.slice(1,3)).toEqual(['chat:test','chat:notes']);
  expect(f.log.filter(x=>x.includes('scoreler-task:'))).toHaveLength(2);
  expect(f.db.list<PersonalTask>('personal-tasks').every(t=>t.status==='done'&&t.session)).toBe(true);
  await runDueTasks(f.db,f.host);
  expect(f.log.filter(x=>x===plan)).toHaveLength(1);
 }finally{f.close();}
});

test('a rendering video can stay active while the next reminder arrives',async()=>{
 const f=fixture();
 try{
  const task=scheduleTask(f.db,'delegate','Explain elasticity',undefined,100);
  f.db.put('personal-tasks',{...task,output:'video',plan:'I will explain elasticity in a video.',group:'video'});
  scheduleTask(f.db,'reminder','Ready to review?',new Date(200).toISOString(),100);
  let finish!:(text:string)=>void;
  f.host.complete=()=>new Promise(resolve=>{finish=resolve;});
  const rendering=runDueTasks(f.db,f.host,100);
  await runDueTasks(f.db,f.host,200);
  expect(f.log).toContain('Ready to review?');
  finish('Video ready');
  await rendering;
  expect(f.db.get<PersonalTask>('personal-tasks',task.id)?.status).toBe('done');
 }finally{f.close();}
});

test('an exam discovered after the review weekend asks once immediately and a completed exam stays quiet',async()=>{
 const f=fixture();
 try{
  const start=new Date(2030,0,11,14);
  const event={kind:'exam',title:'Economics',subject:'Economics',completed:false,start:start.toISOString(),end:new Date(+start+3600000).toISOString()};
  f.db.saveEvent(event,'school-urgent');
  f.db.saveEvent({...event,completed:true},'school-submitted');
  await runDueTasks(f.db,f.host,+new Date(2030,0,10,9));
  await runDueTasks(f.db,f.host,+new Date(2030,0,10,10));
  expect(f.log).toHaveLength(1);
  expect(f.log[0]).toContain('Have you finished reviewing?');
 }finally{f.close();}
});

test('Personal Agent schedules a daily summary in local time, catches up once and cancels without calendar writes',async()=>{
 const f=fixture();
 const start=new Date(2030,0,3,19,59);
 vi.useFakeTimers({now:start,toFake:['Date']});
 try{
  const tool=createStudentTools(f.directory,undefined,()=>'agent.jsonl').find(t=>t.name==='student_personal_reminder')!;
  const execute=tool.execute as any;
  const params={dailyAt:'20:00',summary:true,message:'Summarize my schoolwork in English'};
  await execute('one',params);
  await execute('two',params);
  const [task]=f.db.list<PersonalTask>('personal-tasks');
  expect(f.db.list('personal-tasks')).toHaveLength(1);
  expect(task.at).toBe(+new Date(2030,0,3,20));
  f.host.summarize=async (_,now)=>'Summary for '+new Date(now).getDate();
  await runDueTasks(f.db,f.host,task.at-1);
  expect(f.log).toEqual([]);
  await Promise.all([runDueTasks(f.db,f.host,task.at),runDueTasks(f.db,f.host,task.at)]);
  expect(f.log).toEqual(['Summary for 3']);
  const next=f.db.get<PersonalTask>('personal-tasks',task.id)!;
  expect(next.at).toBe(+new Date(2030,0,4,20));
  const reopened=+new Date(2030,0,6,21);
  await runDueTasks(f.db,f.host,reopened);
  await runDueTasks(f.db,f.host,reopened);
  expect(f.log).toEqual(['Summary for 3','Summary for 6']);
  expect(f.db.get<PersonalTask>('personal-tasks',task.id)?.at).toBe(+new Date(2030,0,7,20));
  cancelTask(f.db,task.id);
  await runDueTasks(f.db,f.host,+new Date(2030,0,7,20));
  expect(f.log).toHaveLength(2);
  expect(f.db.list('events')).toEqual([]);
  await expect(execute('bad',{...params,dailyAt:'25:00'})).rejects.toThrow();
  await expect(execute('bad',{...params,at:'2030-01-08T12:00:00Z'})).rejects.toThrow();
 }finally{vi.useRealTimers();f.close();}
});

test('a future reminder from the agent fires only at the requested time',async()=>{
 const f=fixture();
 try{
  const tool=createStudentTools(f.directory,undefined,()=>'agent.jsonl').find(t=>t.name==='student_personal_reminder')!;
  const at=new Date(Date.now()+86400000);
  await (tool.execute as any)('call',{at:at.toISOString(),message:'Have you reviewed the slides?'});
  await runDueTasks(f.db,f.host,+at-1);
  expect(f.log).toEqual([]);
  await runDueTasks(f.db,f.host,+at);
  await runDueTasks(f.db,f.host,+at+5000);
  expect(f.log).toEqual(['Have you reviewed the slides?']);
  expect(f.db.list('events')).toEqual([]);
 }finally{f.close();}
});

test('agent creates, edits and deletes single and grouped future tasks atomically',async()=>{
 const f=fixture();
 try{
  const tool=createStudentTools(f.directory,undefined,()=>'agent.jsonl').find(t=>t.name==='student_personal_tasks')!;
  const execute=async (args:unknown)=>JSON.parse((await (tool.execute as any)('call',args)).content[0].text);
  const at=new Date(Date.now()+86400000).toISOString();
  const {created:[one,daily,hourly]}=await execute({create:[
    {prompt:'Review',at},{prompt:'Summary',dailyAt:'20:00',summary:true},{prompt:'Stretch',hourly:true}
  ]});
  const cancelled=scheduleTask(f.db,'reminder','Old',at);
  cancelTask(f.db,cancelled.id);
  expect(await execute({})).toHaveLength(3);
  expect(await execute({includeHistory:true})).toHaveLength(4);
  await execute({update:[{id:one.id,prompt:'Read slides'}]});
  await execute({update:[{id:daily.id,dailyAt:'21:00'},{id:hourly.id,at}]});
  const current=await execute({});
  expect(current[0].prompt).toBe('Read slides');
  expect(current[1].dailyAt).toBe('21:00');
  expect(current[2].hourly).toBeUndefined();
  await expect(execute({update:[{id:one.id,prompt:'Wrong'},{id:daily.id,dailyAt:'28:00'}]})).rejects.toThrow();
  await expect(execute({deleteIds:[one.id,'missing']})).rejects.toThrow();
  await expect(execute({create:[{prompt:'Valid',at},{prompt:'Invalid',at,dailyAt:'09:00'}]})).rejects.toThrow();
  expect(await execute({})).toEqual(current);
  await execute({deleteIds:[one.id]});
  await execute({deleteIds:[daily.id,hourly.id]});
  expect(await execute({})).toEqual([]);
  expect(f.db.list('events')).toEqual([]);
 }finally{f.close();}
});

test('hourly School Sync is a single private tool task and deletion stops future runs',async()=>{
 const f=fixture();
 const directory=join(f.directory,'data');
 try{
  mkdirSync(join(f.directory,'school-sync'));
  writeFileSync(join(f.directory,'school-sync','state.json'),JSON.stringify({url:'https://test.managebac.cn/student'}));
  const store=studentStore(directory);
  store.put('meta',{id:'school-sync-chat',file:'agent.jsonl'});
  const tools=createStudentTools(directory,undefined,()=>'agent.jsonl');
  const sync=tools.find(t=>t.name==='student_personal_school_sync')!.execute as any;
  const manage=tools.find(t=>t.name==='student_personal_tasks')!.execute as any;
  await sync('first',{schedule:'hourly'});
  await sync('second',{schedule:'hourly'});
  const [task]=store.list<PersonalTask>('personal-tasks');
  expect(store.list('personal-tasks')).toHaveLength(1);
  expect(task.kind).toBe('school-sync');
  f.host.syncSchool=vi.fn().mockRejectedValueOnce(new Error('Offline')).mockResolvedValue({});
  await runDueTasks(store,f.host,task.at);
  await runDueTasks(store,f.host,task.at+3599999);
  expect(f.host.syncSchool).toHaveBeenCalledTimes(1);
  await runDueTasks(store,f.host,task.at+3600000);
  expect(f.host.syncSchool).toHaveBeenCalledTimes(2);
  await manage('delete',{deleteIds:[task.id]});
  await runDueTasks(store,f.host,task.at+7200000);
  expect(f.host.syncSchool).toHaveBeenCalledTimes(2);
  expect(f.log).toEqual([]);
  expect(store.list('events')).toEqual([]);
  store.close();
 }finally{f.close();}
});

test('legacy hourly setting migrates once and never resurrects a deleted schedule',()=>{
 const f=fixture();
 try{
  const now=Date.now();
  const state={enabled:true,url:'https://school.test/student',last:{checkedAt:new Date(now-60000).toISOString()}};
  migrateHourlySync(f.db,state,now);
  const [task]=f.db.list<PersonalTask>('personal-tasks');
  expect(task.at).toBe(now+3540000);
  cancelTask(f.db,task.id);
  migrateHourlySync(f.db,state,now+7200000);
  expect(f.db.list<PersonalTask>('personal-tasks')).toHaveLength(1);
  expect(f.db.get<PersonalTask>('personal-tasks',task.id)?.status).toBe('cancelled');
 }finally{f.close();}
});
