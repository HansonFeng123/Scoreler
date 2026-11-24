import {apiFetch} from '../api/client.js';
import React,{StrictMode} from 'react';import {it,expect,vi,afterEach,beforeEach} from 'vitest';import {render,screen,fireEvent,waitFor,cleanup,within} from '@testing-library/react';
import {Scoreler} from './Scoreler.js';import {streamChat} from '../api/chat.js';import {createSession,getSession} from '../api/sessions.js';
const {stateResponse}=vi.hoisted(()=>({stateResponse:vi.fn()}));
vi.mock('../api/client.js',()=>({apiFetch:vi.fn(async(path:string)=>{if(path==='/api/student/state')return stateResponse();if(path.includes('subject-folders'))return [];if(path==='/api/settings')return {providers:{},defaultProvider:'',defaultModel:''};return {};})}));
beforeEach(()=>stateResponse.mockReset().mockResolvedValue({events:[],mistakes:[],exams:[],documents:[],videos:[],folders:[],activity:[],preferences:{responseLanguage:'auto',reminders:false}}));
vi.mock('../api/sessions.js',()=>({listSessions:vi.fn(async()=>[]),getSession:vi.fn(async()=>({messages:[]})),createSession:vi.fn(async()=>({id:'fresh-chat'}))}));
vi.mock('../api/chat.js',()=>({streamChat:vi.fn(async function*(){yield {turnId:'t',event:{type:'text_delta',delta:'Here is your answer.'}};yield {turnId:'t',event:{type:'done',fullText:'Here is your answer.'}};}),abortChat:vi.fn(),submitChatPermission:vi.fn()}));
afterEach(()=>{cleanup();localStorage.clear();vi.clearAllMocks();});
it('sends the home message once into a fresh assistant chat under StrictMode',async()=>{localStorage.setItem('scoreler.locale','en');localStorage.setItem('scoreler.session','older-chat');Element.prototype.scrollIntoView=vi.fn();render(<StrictMode><Scoreler/></StrictMode>);const input=await screen.findByRole('textbox',{name:'Ask from Today'});fireEvent.change(input,{target:{value:'Explain isotopes'}});fireEvent.click(screen.getByRole('button',{name:'Send to assistant'}));await screen.findByText('Here is your answer.');expect(streamChat).toHaveBeenCalledTimes(1);expect(createSession).toHaveBeenCalledTimes(1);expect(getSession).not.toHaveBeenCalled();expect(vi.mocked(streamChat).mock.calls[0][0]).toBe('Explain isotopes');await waitFor(()=>expect(localStorage.getItem('scoreler.session')).toBe('fresh-chat'));expect(document.querySelector('.home-chatbox')).toBeNull();});

it('sends a larger picture batch in pick and paste order',async()=>{
  localStorage.setItem('scoreler.locale','en');
  Element.prototype.scrollIntoView=vi.fn();
  const {container}=render(<Scoreler/>);
  await screen.findByRole('textbox',{name:'Ask from Today'});
  fireEvent.click(screen.getByRole('button',{name:'Study assistant'}));
  const picker=container.querySelector<HTMLInputElement>('.composer input[type=file]')!;
  const files=Array.from({length:12},(_,i)=>new File([String(i)],`photo-${i}.png`,{type:'image/png'}));
  fireEvent.change(picker,{target:{files:files.slice(0,8)}});
  await screen.findByAltText('photo-7.png');
  fireEvent.paste(picker.form!,{clipboardData:{items:files.slice(8).map(file=>({kind:'file',type:file.type,getAsFile:()=>file}))}});
  await screen.findByAltText('photo-11.png');
  expect([...container.querySelectorAll<HTMLImageElement>('.image-attachments img')].map(img=>img.alt)).toEqual(files.map(file=>file.name));
  fireEvent.click(screen.getByRole('button',{name:'Remove image: photo-2.png'}));
  fireEvent.submit(picker.form!);
  await screen.findByText('Here is your answer.');
  expect(vi.mocked(streamChat).mock.calls[0][4]).toEqual(files.flatMap((file,i)=>i===2?[]:[{data:btoa(String(i)),mimeType:file.type}]));
});

it('keeps the existing draft when a picture batch exceeds the message size budget',async()=>{
  localStorage.setItem('scoreler.locale','en');
  Element.prototype.scrollIntoView=vi.fn();
  const {container}=render(<Scoreler/>);
  await screen.findByRole('textbox',{name:'Ask from Today'});
  fireEvent.click(screen.getByRole('button',{name:'Study assistant'}));
  const picker=container.querySelector<HTMLInputElement>('.composer input[type=file]')!;
  const picture=new File(['first'],'first.png',{type:'image/png'});
  fireEvent.change(picker,{target:{files:[picture]}});
  await screen.findByAltText('first.png');
  const overBudget=Array.from({length:4},(_,i)=>Object.defineProperty(new File(['x'],`large-${i}.png`,{type:'image/png'}),'size',{value:5*1024*1024}));
  fireEvent.change(picker,{target:{files:overBudget}});
  await screen.findByText(/send them in smaller batches in this chat/i);
  expect([...container.querySelectorAll<HTMLImageElement>('.image-attachments img')].map(img=>img.alt)).toEqual(['first.png']);
});

it('shows overdue and future unfinished deadlines without hiding additional tasks',async()=>{localStorage.setItem('scoreler.locale','en');const make=(id:string,day:number,kind='assignment',completed=false)=>({id,title:id,subject:'',kind,completed,start:new Date(Date.now()+day*86400000).toISOString(),end:new Date(Date.now()+day*86400000+1800000).toISOString()});stateResponse.mockResolvedValueOnce({events:[...Array.from({length:5},(_,i)=>make(`Overdue task ${i+1}`,-i-1)),make('Upcoming submission',3),make('Completed homework',-1,'assignment',true),make('Past class',-1,'lesson')],preferences:{responseLanguage:'auto',reminders:false}});render(<Scoreler/>);await screen.findByText('Overdue task 1');expect(screen.getAllByText('Overdue')).toHaveLength(5);expect(document.querySelectorAll('.deadline-row')).toHaveLength(6);expect(screen.getByText('Upcoming submission')).toBeTruthy();expect(document.querySelector('.deadline-section')?.textContent).not.toContain('Completed homework');expect(document.querySelector('.deadline-section')?.textContent).not.toContain('Past class');});

it('sends the app theme to the pet automatically without a separate pet toggle',async()=>{localStorage.setItem('scoreler.locale','en');localStorage.setItem('scoreler.theme','dark');const set=vi.fn(async()=>({enabled:true,style:'pixel',theme:'dark'}));window.scorelerDesktop={setCompanion:set} as any;try{render(<Scoreler/>);await waitFor(()=>expect(set).toHaveBeenCalledWith({locale:'en',theme:'dark',palette:'sage'}));expect(document.documentElement.dataset.theme).toBe('dark');}finally{delete window.scorelerDesktop;}});

it('opens Send to AI material as an editable draft and calls the model only after explicit Send',async()=>{localStorage.setItem('scoreler.locale','en');Element.prototype.scrollIntoView=vi.fn();stateResponse.mockResolvedValueOnce({events:[],mistakes:[{id:'mistake-draft',subject:'Chemistry',topic:'Atoms',question:'What is an atom?',answer:'',correction:'',images:[]}],exams:[],documents:[],videos:[],folders:[],activity:[],preferences:{responseLanguage:'auto',reminders:false}}).mockResolvedValueOnce({events:[],mistakes:[{id:'mistake-draft',subject:'Chemistry',topic:'Atoms',question:'What is an atom?',answer:'',correction:'',images:[]}],exams:[],documents:[],videos:[],folders:[],activity:[],preferences:{responseLanguage:'auto',reminders:false}});render(<StrictMode><Scoreler/></StrictMode>);await screen.findByRole('textbox',{name:'Ask from Today'});fireEvent.click(screen.getByRole('button',{name:'Mistake notebook'}));fireEvent.click(await screen.findByRole('button',{name:/Chemistry/}));fireEvent.click(screen.getByRole('button',{name:'Select subject mistakes'}));fireEvent.click(screen.getByRole('button',{name:'Send to AI'}));await waitFor(()=>expect((document.querySelector('.composer textarea') as HTMLTextAreaElement)?.value).toContain('mistake-draft'));expect(streamChat).not.toHaveBeenCalled();expect(createSession).not.toHaveBeenCalled();const draft=document.querySelector('.composer textarea')!;fireEvent.change(draft,{target:{value:'Please explain my selected mistake in simple words.'}});expect(streamChat).not.toHaveBeenCalled();fireEvent.click(document.querySelector('.composer button[type="submit"]')!);await screen.findByText('Here is your answer.');expect(streamChat).toHaveBeenCalledTimes(1);expect(vi.mocked(streamChat).mock.calls[0][0]).toContain('Please explain my selected mistake in simple words.');});

it('toggles the shared light/dark theme directly from Today',async()=>{localStorage.setItem('scoreler.locale','en');render(<Scoreler/>);const toggle=await screen.findByRole('button',{name:'Dark mode'});fireEvent.click(toggle);await waitFor(()=>expect(document.documentElement.dataset.theme).toBe('dark'));expect(localStorage.getItem('scoreler.theme')).toBe('dark');fireEvent.click(screen.getByRole('button',{name:'Light mode'}));await waitFor(()=>expect(document.documentElement.dataset.theme).toBe('light'));});
it('hides ended lessons on Today but retains ongoing classes and unfinished homework',async()=>{localStorage.setItem('scoreler.locale','en');const now=Date.now(),make=(id:string,kind:string,start:number,end:number)=>({id,title:id,kind,subject:'',completed:false,start:new Date(start).toISOString(),end:new Date(end).toISOString()});stateResponse.mockResolvedValueOnce({events:[make('Ended class','lesson',now-3600000,now-1000),make('Ongoing class','lesson',now-1000,now+3600000),make('Future class','lesson',now+3600000,now+7200000),make('Unfinished homework','assignment',now-1000,now+1000)],preferences:{responseLanguage:'auto',reminders:false}});render(<Scoreler/>);await screen.findByText('Ongoing class');expect(screen.queryByText('Ended class')).toBeNull();expect(screen.getByText('Future class')).toBeTruthy();expect(screen.getAllByText('Unfinished homework').length).toBeGreaterThan(0);});

it('pins a plugin to the sidebar, opens it there, and moves it back to Toolbox',async()=>{
  localStorage.setItem('scoreler.locale','en');
  const id='plugin:science-toolkit';
  const plugin={enabled:true,manifest:{id:'science-toolkit',name:'Science Toolkit',version:'1.2.0',icon:'atom'}};
  const plugins=vi.fn(async()=>({installed:[plugin]}));
  window.scorelerDesktop={plugins} as any;
  vi.stubGlobal('ResizeObserver',class {observe(){} disconnect(){}});
  try{
    render(<Scoreler/>);
    const sidebar=within(screen.getByRole('navigation'));
    fireEvent.click(sidebar.getByRole('button',{name:'Toolbox'}));
    const tile=await screen.findByRole('button',{name:/Science Toolkit/});
    await waitFor(()=>expect(sidebar.getByRole('button',{name:'Today'}).getAttribute('draggable')).toBe('true'));
    const dataTransfer={setData:vi.fn(),getData:()=>id,types:['application/x-scoreler-feature']};
    fireEvent.dragStart(tile,{dataTransfer});
    fireEvent.drop(sidebar.getByRole('button',{name:'Today'}),{dataTransfer});
    const shortcut=sidebar.getByRole('button',{name:'Science Toolkit'});
    expect(shortcut.querySelector('.lucide-atom')).not.toBeNull();
    expect(document.querySelector('.toolbox-tile')?.parentElement?.textContent).not.toContain('Science Toolkit');
    await waitFor(()=>expect(vi.mocked(apiFetch).mock.calls.some(([url,options])=>url==='/api/student/feature-layout'&&options?.method==='PUT'&&JSON.parse(options.body as string).sidebar[0]===id)).toBe(true));
    fireEvent.click(shortcut);
    await waitFor(()=>expect(plugins).toHaveBeenCalledWith('open',expect.objectContaining({id:'science-toolkit',embedded:true})));
    fireEvent.dragStart(shortcut,{dataTransfer});
    fireEvent.drop(sidebar.getByRole('button',{name:'Toolbox'}),{dataTransfer});
    expect(sidebar.queryByRole('button',{name:'Science Toolkit'})).toBeNull();
    expect((await screen.findByRole('button',{name:'Science Toolkit'})).classList.contains('toolbox-tile')).toBe(true);
  }finally{
    cleanup();
    delete window.scorelerDesktop;
    vi.unstubAllGlobals();
  }
});

it('adds and removes Home widgets and persists placement and appearance immediately',async()=>{
  localStorage.setItem('scoreler.locale','en');
  const {container}=render(<Scoreler/>);
  await screen.findByRole('button',{name:'Move Agenda'});
  expect(screen.queryByRole('button',{name:'Edit layout'})).toBeNull();
  expect(container.querySelector('[data-widget=deadlines]')?.parentElement?.dataset.widgetColumn).toBe('left');
  const picker=screen.getByText('Add widgets',{selector:'summary'});
  fireEvent.click(picker);
  const add=screen.getByRole('checkbox',{name:'Encouragement'});
  expect((add as HTMLInputElement).checked).toBe(true);
  fireEvent.click(add);
  expect(screen.queryByRole('region',{name:'Encouragement'})).toBeNull();
  fireEvent.click(add);
  expect(screen.getByRole('region',{name:'Encouragement'})).toBeTruthy();
  fireEvent.keyDown(picker,{key:'Escape'});
  fireEvent.keyDown(screen.getByRole('button',{name:'Move Agenda'}),{key:'ArrowRight'});
  const card=screen.getByRole('region',{name:'Agenda'});
  fireEvent.contextMenu(card);
  const dialog=screen.getByRole('dialog',{name:'Widget settings'});
  const menu=within(dialog);
  fireEvent.change(menu.getByRole('combobox',{name:'Theme'}),{target:{value:'ocean'}});
  fireEvent.change(menu.getByRole('slider',{name:'Transparency'}),{target:{value:'55'}});
  fireEvent.keyDown(dialog,{key:'Escape'});
  fireEvent.keyDown(within(card).getByRole('button',{name:'Resize Agenda'}),{key:'ArrowLeft'});
  expect(card.parentElement?.dataset.widgetColumn).toBe('right');
  await waitFor(()=>{
    const updates=vi.mocked(apiFetch).mock.calls.filter(([path,opts])=>path==='/api/student/feature-layout'&&opts?.method==='PUT');
    expect(JSON.parse(updates.at(-1)![1]!.body as string)).toMatchObject({
      todayVersion:2,widgets:{agenda:{column:'right',theme:'ocean',transparency:55,width:95}},
    });
  });
});

it('opens the calendar on a primary click and sets full width through the right-click menu',async()=>{
  localStorage.setItem('scoreler.locale','en');
  const {container}=render(<Scoreler/>);
  await screen.findByRole('button',{name:'Move Agenda'});
  fireEvent.contextMenu(screen.getByRole('region',{name:'Agenda'}));
  const menu=within(screen.getByRole('dialog',{name:'Widget settings'}));
  fireEvent.change(menu.getByRole('combobox',{name:'Width'}),{target:{value:'full'}});
  expect(container.querySelector('.today-widget-wide [data-widget=agenda]')).toBeTruthy();
  fireEvent.keyDown(screen.getByRole('dialog',{name:'Widget settings'}),{key:'Escape'});
  fireEvent.click(screen.getByRole('region',{name:'Agenda'}));
  expect(container.querySelector('.page-calendar')).toBeTruthy();
});
