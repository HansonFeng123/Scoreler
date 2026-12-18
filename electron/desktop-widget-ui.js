const widget=window.desktopWidget;
const byId=id=>document.getElementById(id);
const title=byId('title'),peek=byId('peek'),calendar=byId('calendar');
const icon=byId('widget-icon');
const status=byId('status'),events=byId('events'),prompt=byId('prompt'),shortcuts=byId('shortcuts');
let last;
const labels={
 music:['Music','音乐'],
 upcoming:['Upcoming tasks','即将到来的任务'],reminders:['Reminders','提醒'],agenda:['Agenda','日程'],
 deadlines:['Tasks & deadlines','待办与截止日期'],email:['Recent emails','最近邮件'],
 shortcuts:['Study shortcuts','学习快捷操作'],'quick-chat':['Quick chat','快速提问'],encouragement:['Encouragement','每日寄语'],
};
const eventKinds={
 lesson:['Class','课程'],study:['Study','学习'],assignment:['Assignment','作业'],exam:['Exam','考试'],
};

const paths={
 music:'M9 18V5l12-2v13 M9 18a3 2 0 1 1-6 0 3 2 0 1 1 6 0ZM21 16a3 2 0 1 1-6 0 3 2 0 1 1 6 0Z',
 upcoming:'M12 8v4l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
 agenda:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM3 10h18 M8 3v4 M16 3v4',
 reminders:'M10 21h4 M5 17h14l-2-3v-4a5 5 0 0 0-10 0v4l-2 3Z',
 deadlines:'M9 6H5v15h14V6h-4 M9 3h6v5H9Z M8 14l2 2 5-5',
 email:'M3 5h18v14H3Z M3 6l9 7 9-7',
 shortcuts:'M5 4h6v6H5Z M14 4h6v6h-6Z M5 14h6v6H5Z M14 14h6v6h-6Z',
 'quick-chat':'M20 11a8 8 0 0 1-8 8 9 9 0 0 1-3-.5L4 20l1.5-5A8 8 0 1 1 20 11Z',
 encouragement:'M12 3l2.3 6.7L21 12l-6.7 2.3L12 21l-2.3-6.7L3 12l6.7-2.3L12 3Z',
};
function renderIcon(id){
 const ns='http://www.w3.org/2000/svg';
 const svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 svg.setAttribute('viewBox','0 0 24 24');
 svg.setAttribute('fill','none');
 svg.setAttribute('stroke','currentColor');
 svg.setAttribute('stroke-width','1.65');
 svg.setAttribute('stroke-linejoin','round');
 svg.setAttribute('stroke-linecap','round');
 path.setAttribute('d',paths[id]??paths.shortcuts);
 svg.append(path);
 icon.replaceChildren(svg);
}

function scheduleRows(rows,locale){
 const en=locale==='en',today=new Date().toDateString();
 const clock=new Intl.DateTimeFormat(locale,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const day=new Intl.DateTimeFormat(locale,{weekday:'short',month:'short',day:'numeric'});
 return rows.map(row=>{
  const item=document.createElement('li'),marker=document.createElement('span');
  const content=document.createElement('div'),title=document.createElement('strong');
  const details=document.createElement('div'),time=document.createElement('time'),badge=document.createElement('span');
  const kind=eventKinds[row.kind]?.[en?0:1]??(en?'Event':'日程');
  const start=new Date(row.start),end=Number.isFinite(row.end)?new Date(row.end):null;
  const sameDay=end?.toDateString()===start.toDateString();
  const duration=end?(sameDay?clock.format(start)+'–'+clock.format(end):
   day.format(start)+' '+clock.format(start)+' → '+day.format(end)+' '+clock.format(end)):clock.format(start);
  const date=start.toDateString()===today||end&&!sameDay?'':day.format(start)+' · ';
  item.className=row.overdue?'schedule-row overdue':'schedule-row';
  marker.className='schedule-marker';marker.setAttribute('aria-hidden','true');
  content.className='schedule-content';
  title.textContent=row.title;
  badge.className='schedule-kind';badge.textContent=kind;
  time.dateTime=start.toISOString();time.textContent=date+duration;
  details.className='schedule-details';
  if(row.overdue){
   const overdue=document.createElement('span');
   overdue.className='schedule-overdue';overdue.textContent=en?'Overdue':'已逾期';
   details.append(overdue,' · ');
  }
  if(row.subject)details.append(row.subject,' · ');
  details.append(time);content.append(title,details);item.append(marker,content,badge);
  return item;
 });
}

const musicBars=Array.from({length:18},()=>document.createElement('i'));
byId('music-bars').append(...musicBars);
for(const action of ['toggle','previous','next','mode'])byId('music-'+action).addEventListener('click',()=>widget.music(action).catch(handleError));
byId('music-open').addEventListener('click',()=>widget.calendar().catch(handleError));
byId('music-seek').addEventListener('change',event=>widget.music({seek:Number(event.target.value)}).catch(handleError));
function renderMusic(value,en){
 const seek=byId('music-seek');
 const mode=value?.mode??'order';
 byId('music-title').textContent=value?.title||(en?'Choose a track':'选择歌曲');
 byId('music-lyric').textContent=value?.lyric??'';
 byId('music-open').textContent=en?'Open library':'打开音乐库';
 byId('music-toggle').textContent=value?.playing?'Ⅱ':'▶';
 byId('music-toggle').ariaLabel=value?.playing?(en?'Pause':'暂停'):(en?'Play':'播放');
 byId('music-previous').ariaLabel=en?'Previous':'上一首';
 byId('music-next').ariaLabel=en?'Next':'下一首';
 byId('music-mode').textContent={order:'⇥',shuffle:'⤨',repeat:'↻¹'}[mode];
 byId('music-mode').title=byId('music-mode').ariaLabel={order:en?'In order':'顺序播放',shuffle:en?'Shuffle':'随机播放',repeat:en?'Repeat one':'单曲循环'}[mode];
 seek.ariaLabel=en?'Position':'播放进度';
 seek.max=String(value?.duration||1);
 if(document.activeElement!==seek)seek.value=String(value?.time??0);
 seek.disabled=!value?.duration;
 musicBars.forEach((bar,index)=>bar.style.setProperty('--music-level',String(value?.levels?.[index]??0)));
}

function render(value){
 last=value;
 const {locale,id,rows,loaded,failed,theme,collapsed,opacity,glints}=value,en=locale==='en';
 const lang=en?0:1;
 document.documentElement.lang=locale;
 document.documentElement.style.colorScheme=theme.mode;
 document.documentElement.dataset.glass=String(opacity<100);
 document.documentElement.dataset.opacityCustom=String(value.customOpacity);
 document.documentElement.dataset.mode=theme.mode;
 document.documentElement.style.setProperty('--widget-alpha',opacity+'%');
 glints.forEach((color,index)=>{
  if(color)document.documentElement.style.setProperty('--glint-'+index,color);
  else document.documentElement.style.removeProperty('--glint-'+index);
 });
 for(let i=glints.length;i<4;i++)document.documentElement.style.removeProperty('--glint-'+i);
 document.body.dataset.music=String(id==='music');
 document.body.dataset.encouragement=String(id==='encouragement');
 if(icon.dataset.id!==id){renderIcon(id);icon.dataset.id=id;}
 document.body.dataset.collapsed=String(collapsed);
 document.body.dataset.edgeSide=value.side??'';
 document.body.dataset.plugin=String(id.startsWith('plugin:'));
 const isSchedule=['upcoming','reminders','agenda','deadlines'].includes(id);
 document.body.dataset.schedule=String(isSchedule);
 for(const [key,color] of Object.entries(theme.colors))document.documentElement.style.setProperty('--'+key,color);
 title.textContent=labels[id]?.[lang]??value.pluginName??(en?'Widget':'小组件');

 peek.hidden=!collapsed;
 peek.ariaLabel=en?'Show '+title.textContent:'显示'+title.textContent;
 peek.title=peek.ariaLabel;
 byId('title').title=en?'Drag to move':'拖动以移动';
 document.querySelector('.widget-resize').title=en?'Drag to resize':'拖动以调整大小';
 byId('composer-action').hidden=id!=='quick-chat';
 calendar.textContent=en?'Open in assistant':'在学习助手中打开';
 prompt.hidden=id!=='quick-chat';
 prompt.ariaLabel=prompt.placeholder=en?'Message…':'输入消息…';
 shortcuts.hidden=id!=='shortcuts';
 if(id==='shortcuts')shortcuts.replaceChildren(...([
  ['calendar',en?'Open calendar':'打开日历'],['library',en?'Open study workspace':'打开学习工作区'],
  ['practice',en?'Create a practice test':'生成练习测试'],
 ].map(([action,label])=>{
  const button=document.createElement('button');
  button.type='button';button.textContent=label;
  button.addEventListener('click',()=>widget.calendar(action).catch(handleError));
  return button;
 })));
 byId('music').hidden=id!=='music';
 if(id==='music')renderMusic(value.music,en);
 status.textContent=id==='music'?'':id==='encouragement'?value.message:id.startsWith('plugin:')||['quick-chat','shortcuts'].includes(id)?'':
  !loaded?(en?'Loading…':'正在加载…'):
  failed?(id==='email'?(en?'Email is unavailable.':'邮件暂不可用。'):(en?'Schedule unavailable.':'日程暂不可用。')):
  id==='email'&&!value.mailConfigured?(en?'Connect your school email in Scoreler.':'请在 Scoreler 中连接学校邮箱。'):
  rows.length?'':id==='email'?(en?'No recent emails.':'暂无最近邮件。'):
  id==='reminders'?(en?'No reminders.':'暂无提醒。'):(en?'No items to show.':'暂无内容。');
 if(isSchedule){
  events.replaceChildren(...scheduleRows(rows,locale));
  return;
 }
 const date=new Intl.DateTimeFormat(locale,{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
 events.replaceChildren(...rows.map(row=>{
  const li=document.createElement('li'),name=document.createElement('strong'),time=document.createElement('time');
  name.textContent=row.title||(en?'No subject':'无主题');
  if(row.unread){
   const unread=document.createElement('span');
   unread.className='mail-unread';unread.ariaLabel=en?'Unread':'未读';
   name.prepend(unread);
  }
  if(row.detail){const detail=document.createElement('span');detail.textContent=row.detail;li.append(name,detail);}
  else li.append(name);
  if(Number.isFinite(row.start)){
   time.dateTime=new Date(row.start).toISOString();
   time.textContent=(row.overdue?(en?'Overdue · ':'已逾期 · '):'')+date.format(row.start);
   li.append(time);
  }
  if(row.overdue)li.className='overdue';
  return li;
 }));
}
function handleError(){status.textContent=last?.locale==='en'?'Widget unavailable.':'小组件暂不可用。';}
peek.addEventListener('click',()=>widget.peek().then(render).catch(handleError));
calendar.addEventListener('click',()=>widget.calendar(last?.id==='quick-chat'?prompt.value:undefined).then(()=>{prompt.value='';}).catch(handleError));
let drag,frame=0,suppressClick=false;
document.body.addEventListener('pointerdown',event=>{
 suppressClick=false;
 const target=event.target instanceof Element&&event.target.closest('.widget-header,.widget-resize');
 if(!target||event.button!==0||last?.collapsed)return;
 const kind=target.classList.contains('widget-resize')?'resize':'move';
 drag={id:event.pointerId,kind,x:event.screenX,y:event.screenY,changed:false};
 event.preventDefault();
 target.setPointerCapture(event.pointerId);
 void widget.gesture('start',kind).catch(handleError);
});
document.body.addEventListener('pointermove',event=>{
 if(drag?.id!==event.pointerId)return;
 if(!drag.changed&&Math.hypot(event.screenX-drag.x,event.screenY-drag.y)<4)return;
 drag.changed=true;
 document.body.dataset.dragging='true';
 if(!frame)frame=requestAnimationFrame(()=>{
  frame=0;
  void widget.gesture('track').catch(handleError);
 });
});
function finishDrag(event){
 if(!drag||event?.pointerId!==undefined&&event.pointerId!==drag.id)return;
 suppressClick=drag.changed||drag.kind==='resize';
 drag=undefined;
 cancelAnimationFrame(frame);frame=0;
 document.body.removeAttribute('data-dragging');
 if(suppressClick&&event?.type==='pointerup')void widget.gesture('track').catch(handleError);
 void widget.gesture('finish').catch(handleError);
}
document.body.addEventListener('pointerup',finishDrag);
document.body.addEventListener('pointercancel',finishDrag);
document.body.addEventListener('lostpointercapture',finishDrag);
window.addEventListener('blur',finishDrag);
document.body.addEventListener('click',event=>{
 if(suppressClick){suppressClick=false;return;}
 if(event.target instanceof Element&&event.target.closest('.widget-resize'))return;
 if(last&&!last.collapsed&&!(event.target instanceof Element&&event.target.closest('button,input,textarea,select,a,label')))
  void widget.calendar().catch(handleError);
});
widget.subscribe(render);
widget.onMusic(value=>renderMusic(value,last?.locale==='en'));
widget.onError(handleError);
widget.state().then(render).catch(handleError);
