import {motion,useReducedMotion} from 'motion/react';
import {useEffect,useMemo,useRef,useState,useSyncExternalStore,type CSSProperties} from 'react';
import {AudioLines,Disc3,FileText,ImagePlus,ListMusic,Music2,Pause,Play,Plus,Repeat1,Shuffle,SkipBack,SkipForward,Trash2,X} from 'lucide-react';
import {audioTypes,extension,lyricKey,parseLyrics,type MusicCommand,type MusicLibrary,type MusicSnapshot,type MusicTrack,type PlaybackMode,type Playlist} from '../../../src/shared/music.js';
import './music.css';

const endpoint='/api/student/music';
const modes:PlaybackMode[]=['order','shuffle','repeat'];
const empty:MusicLibrary={tracks:[],playlists:[]};
let library=empty;
let current:string|undefined;
let queue:string[]=[];
let mode:PlaybackMode='order';
let audio:HTMLAudioElement|undefined;
let context:AudioContext|undefined;
let analyser:AnalyserNode|undefined;
let meter:ReturnType<typeof setInterval>|undefined;
const idleLevels=Array<number>(18).fill(0);
let levels:readonly number[]=idleLevels;
const levelListeners=new Set<()=>void>();
const levelSnapshot=()=>levels;
const subscribeLevels=(fn:()=>void)=>{levelListeners.add(fn);return()=>{levelListeners.delete(fn);};};
function showLevels(next:readonly number[]){
 if(next.every((value,index)=>value===levels[index]))return;
 levels=next;
 for(const fn of levelListeners)fn();
}
function stopMeter(){clearInterval(meter);meter=undefined;showLevels(idleLevels);}
function startMeter(player:HTMLAudioElement){
 if(!context){
  try{
   context=new AudioContext();
   analyser=context.createAnalyser();
   analyser.fftSize=8192;
   analyser.minDecibels=-85;
   analyser.maxDecibels=-22;
   analyser.smoothingTimeConstant=.25;
   analyser.connect(context.destination);
   context.createMediaElementSource(player).connect(analyser);
  }catch{void context?.close().catch(()=>{});context=undefined;analyser=undefined;return;}
 }
 if(context.state==='suspended')void context.resume().catch(()=>{});
 if(meter||!analyser)return;
 const data=new Uint8Array(analyser.frequencyBinCount);
 const edges=Array.from({length:idleLevels.length+1},(_,index)=>45*(12000/45)**(index/idleLevels.length));
 const hertzPerBin=context.sampleRate/analyser.fftSize;
 meter=setInterval(()=>{
  analyser?.getByteFrequencyData(data);
  showLevels(edges.slice(0,-1).map((low,index)=>{
   const start=Math.ceil(low/hertzPerBin),end=Math.max(start+1,Math.ceil(edges[index+1]/hertzPerBin));
   let power=0;
   for(let i=start;i<end;i++)power+=data[i]**2;
   const level=Math.sqrt(power/(end-start))/255;
   return Math.round(Math.min(1,Math.pow(level,.8)*1.45)*32)/32;
  }));
 },45);
}
let failure='';
let snapshot:{library:MusicLibrary;current?:string;failure:string;playing:boolean;time:number;duration:number;mode:PlaybackMode}={library,current,failure,playing:false,time:0,duration:0,mode};
const listeners=new Set<()=>void>();
const subscribe=(fn:()=>void)=>{listeners.add(fn);return()=>{listeners.delete(fn);};};
const snapshotOf=()=>snapshot;
function update(){
 snapshot={library,current,failure,playing:!!audio&&!audio.paused,time:audio?.currentTime??0,
  duration:Number.isFinite(audio?.duration)?audio!.duration:0,mode};
 for(const fn of listeners)fn();
}
function audioPlayer(){
 if(audio)return audio;
 const player=new Audio();
 for(const event of ['play','pause','timeupdate','durationchange','emptied'])player.addEventListener(event,update);
 player.addEventListener('playing',()=>startMeter(player));
 player.addEventListener('pause',stopMeter);
 player.addEventListener('ended',stopMeter);
 player.addEventListener('error',()=>{stopMeter();failure='decode';update();});
 player.addEventListener('ended',()=>advance(1,true));
 audio=player;
 return player;
}
function play(id:string,ids:string[]){
 const player=audioPlayer();
 queue=ids;
 failure='';
 if(current!==id){current=id;player.src=endpoint+'/'+id+'/audio';}
 if(context?.state==='suspended')void context.resume().catch(()=>{});
 void player.play().catch(error=>{if(error.name!=='AbortError'&&current===id){failure='decode';update();}});
 update();
}
function advance(direction:number,ended=false){
 if(!current)return;
 if(ended&&mode==='repeat'){audioPlayer().currentTime=0;play(current,queue);return;}
 const options=queue.filter(id=>id!==current);
 const target=mode==='shuffle'&&direction===1&&options.length
  ?options[Math.floor(Math.random()*options.length)]
  :queue[queue.indexOf(current)+direction]??(!ended?queue[direction===1?0:queue.length-1]:undefined);
 if(target)play(target,queue);
 else update();
}
function control(command:MusicCommand){
 if(typeof command==='object'){
  if(audio&&Number.isFinite(audio.duration)){
   audio.currentTime=Math.max(0,Math.min(audio.duration,command.seek));
   update();
  }
 }else if(command==='mode'){mode=modes[(modes.indexOf(mode)+1)%modes.length];update();}
 else if(command==='next'||command==='previous')advance(command==='next'?1:-1);
 else if(audio&&!audio.paused)audio.pause();
 else if(current)play(current,queue);
 else if(library.tracks[0])play(library.tracks[0].id,library.tracks.map(track=>track.id));
}
async function request<T>(path='',options?:RequestInit):Promise<T>{
 const response=await fetch(endpoint+path,options);
 if(!response.ok)throw Error((await response.json().catch(()=>null))?.error??'Music request failed');
 return response.json() as Promise<T>;
}
const jsonOptions=(value:unknown):RequestInit=>({method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
async function refresh(){
 library=await request<MusicLibrary>();
 const existing=new Set(library.tracks.map(track=>track.id));
 queue=queue.filter(id=>existing.has(id));
 if(current&&!existing.has(current)){
  current=undefined;
  failure='';
  audio?.pause();
  audio?.removeAttribute('src');
  audio?.load();
 }
 update();
}
const useMusic=()=>useSyncExternalStore(subscribe,snapshotOf,snapshotOf);
const timeLabel=(time:number)=>Math.floor(time/60)+':'+String(Math.floor(time%60)).padStart(2,'0');
function activeLyric(track:MusicTrack|undefined,time:number){
 return parseLyrics(track?.lyrics??'').findLast(cue=>cue.at<=time)?.text??'';
}

export function MusicHost(){
 useEffect(()=>{
  const desktop=window.scorelerDesktop;
  let last='';
  const publish=()=>{
   const {time,duration,playing,mode}=snapshot;
   const track=library.tracks.find(track=>track.id===current);
   const state:MusicSnapshot={title:track?.title??'',lyric:activeLyric(track,time).slice(0,500),time:Math.floor(time),duration,playing,mode,levels};
   const key=JSON.stringify(state);
   if(last!==key){last=key;desktop?.syncMusic?.(state)?.catch(()=>{});}
  };
  const off=subscribe(publish);
  const offLevels=desktop?.syncMusic?subscribeLevels(publish):undefined;
  const offCommand=desktop?.onMusicCommand?.(command=>{if(command==='toggle'&&!current)void refresh().then(()=>control(command)).catch(()=>{});else control(command);});
  const load=()=>void refresh().catch(()=>{});
  load();
  window.addEventListener('focus',load);
  return()=>{off();offLevels?.();offCommand?.();window.removeEventListener('focus',load);};
 },[]);
 return null;
}
function MusicBars(){
 const values=useSyncExternalStore(subscribeLevels,levelSnapshot,levelSnapshot);
 return <span className="music-bars" aria-hidden="true">{values.map((value,index)=><i key={index} style={{'--music-level':value} as CSSProperties}/>)}</span>;
}
function Cover({track}:{track?:MusicTrack}){
 return <span className="music-art">{track?.cover?<img alt="" src={endpoint+'/'+track.id+'/cover?v='+track.cover}/>:<Disc3 aria-hidden="true"/>}</span>;
}
function Transport({en}:{en:boolean}){
 const {playing,time,duration,mode}=useMusic();
 const label=(a:string,b:string)=>en?a:b;
 const Mode=mode==='shuffle'?Shuffle:mode==='repeat'?Repeat1:ListMusic;
 const modeLabel=mode==='order'?label('In order','顺序播放'):mode==='shuffle'?label('Shuffle','随机播放'):label('Repeat one','单曲循环');
 return <div className="music-transport">
  <div className="music-seek"><time>{timeLabel(time)}</time><input type="range" aria-label={label('Playback position','播放进度')} min={0} max={duration||1} step="0.1" value={Math.min(time,duration)} disabled={!duration} onChange={e=>control({seek:Number(e.target.value)})}/><time>{timeLabel(duration)}</time></div>
  <MusicBars/>
  <div className="music-controls">
   <button type="button" className="music-mode" title={modeLabel} aria-label={modeLabel} onClick={()=>control('mode')}><Mode size={17}/></button>
   <button type="button" aria-label={label('Previous','上一首')} onClick={()=>control('previous')}><SkipBack size={19}/></button>
   <button type="button" className="music-play" aria-label={playing?label('Pause','暂停'):label('Play','播放')} onClick={()=>control('toggle')}>{playing?<Pause size={21}/>:<Play size={21}/>}</button>
   <button type="button" aria-label={label('Next','下一首')} onClick={()=>control('next')}><SkipForward size={19}/></button>
  </div>
 </div>;
}

export function MusicWidget({en,open}:{en:boolean;open:()=>void}){
 const state=useMusic();
 const track=state.library.tracks.find(track=>track.id===state.current);
 return <section className="music-mini">
  <div className="music-now"><Cover track={track}/><div><button type="button" className="text-button music-title" onClick={open}>{track?.title??(en?'Music':'音乐')}</button><p>{activeLyric(track,state.time)||(en?'Open your music library':'打开音乐库')}</p></div></div>
  <Transport en={en}/>
 </section>;
}

export function MusicPage({en,notice}:{en:boolean;notice:(text:string)=>void}){
 const state=useMusic();
 const {tracks,playlists}=state.library;
 const track=tracks.find(track=>track.id===state.current);
 const [playlist,setPlaylist]=useState('');
 const [membership,setMembership]=useState<string>();
 const [picking,setPicking]=useState(false);
 const [picked,setPicked]=useState<string[]>([]);
 const [name,setName]=useState('');
 const playlistDialog=useRef<HTMLDialogElement>(null);
 const [busy,setBusy]=useState(false);
 const [search,setSearch]=useState('');
 const selected=playlists.find(item=>item.id===playlist);
 const activeTracks=selected?selected.tracks.flatMap(id=>tracks.find(track=>track.id===id)??[]):tracks;
 const visible=activeTracks.filter(track=>track.title.toLowerCase().includes(search.trim().toLowerCase()));
 const audioInput=useRef<HTMLInputElement>(null);
 const cues=useMemo(()=>parseLyrics(track?.lyrics??''),[track?.lyrics]);
 const cueIndex=cues.findLastIndex(cue=>cue.at<=state.time);
 const lyricStart=Math.max(0,cueIndex);
 const visibleLyrics=cues.slice(lyricStart,lyricStart+(cueIndex<0?2:3));
 const reduceMotion=useReducedMotion();
 const label=(a:string,b:string)=>en?a:b;
 useEffect(()=>{void refresh().catch(error=>notice(String(error)));},[notice]);

 async function edit(task:()=>Promise<unknown>){
  setBusy(true);
  try{await task();}catch(error){notice(String(error));}
  finally{try{await refresh();}catch(error){notice(String(error));}setBusy(false);}
 }
 async function importFiles(files:File[]){
  const audioFiles=files.filter(file=>Object.hasOwn(audioTypes,extension(file.name)));
  const lyricFiles=files.filter(file=>/\.(lrc|srt|vtt|txt)$/i.test(file.name));
  let added=0;
  const errors:string[]=[];
  for(const file of audioFiles){
   try{
    if(file.size>150*1024*1024)throw Error(label('Audio exceeds 150 MB','音频超过 150 MB'));
    const query=new URLSearchParams({name:file.name,...(selected?{playlist:selected.id}:{})});
    const imported=await request<MusicTrack>('/upload?'+query,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});
    added++;
    const matches=lyricFiles.filter(lyric=>lyricKey(lyric.name)===lyricKey(file.name));
    if(matches.length===1)await attachLyrics(imported,matches[0]);
   }catch(error){errors.push(file.name+' · '+String(error));}
  }

  if(errors.length)notice(errors.join('\n'));
  else if(!added)notice(label('Select an audio file. To attach lyrics on their own, use a track’s lyrics button.','请选择音频文件。单独添加歌词时，请使用歌曲旁的歌词按钮。'));
 }
 async function attachLyrics(item:MusicTrack,file:File){
  if(file.size>128*1024)throw Error(label('Lyrics exceed 128 KB','歌词超过 128 KB'));
  const bytes=await file.arrayBuffer();
  let lyrics=new TextDecoder().decode(bytes);
  const first=new Uint8Array(bytes);
  if(first[0]===255&&first[1]===254)lyrics=new TextDecoder('utf-16le').decode(bytes);
  else if(first[0]===254&&first[1]===255)lyrics=new TextDecoder('utf-16be').decode(bytes);
  else if(lyrics.includes('\uFFFD'))lyrics=new TextDecoder('gb18030').decode(bytes);
  await request('/'+item.id+'/lyrics',jsonOptions({lyrics}));
 }
 function deletePlaylist(list:Playlist){
  if(!window.confirm(label('Delete this playlist? Its songs will stay in the main playlist.','删除此播放列表？歌曲仍会保留在主播放列表中。')))return;
  void edit(async()=>{
   await request('/playlist/'+list.id,{method:'DELETE'});
   setPlaylist('');setPicking(false);setPicked([]);
  });
 }
 function removeSong(item:MusicTrack){
  if(selected){
   void edit(()=>request('/'+item.id+'/playlists',jsonOptions({playlistId:selected.id,included:false})));
   return;
  }
  if(!window.confirm(label('Delete this song from Scoreler and every playlist? Your original file will stay on disk.','从 Scoreler 和所有播放列表删除此歌曲？原始文件仍会保留。')))return;
  if(current===item.id)audio?.pause();
  void edit(()=>request('/'+item.id,{method:'DELETE'}));
 }
 const setList=(value:Omit<Playlist,'id'>&{id?:string})=>request<Playlist>('/playlist',jsonOptions(value));
 return <section className="music-page" onDragOver={e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();}} onDrop={e=>{if(e.dataTransfer.files.length){e.preventDefault();if(!busy)void edit(()=>importFiles([...e.dataTransfer.files]));}}}>
  <header className="page-heading music-heading"><div><h1>{label('Music','音乐')}</h1><p>{label('Your local library, playlists, and synced lyrics.','本地音乐、播放列表和同步歌词。')}</p></div>
   <div className="button-row music-import-actions">
    <button type="button" className="secondary" disabled={busy} onClick={()=>{setName('');playlistDialog.current?.showModal();}}><Plus size={17}/>{label('New playlist','新建播放列表')}</button>
    {selected&&<button type="button" className="secondary" disabled={busy||!tracks.length} onClick={()=>{setPicked([]);setPicking(true);}}><ListMusic size={17}/>{label('Add from main playlist','从主播放列表添加')}</button>}
    <button type="button" className="primary" disabled={busy} onClick={()=>audioInput.current?.click()}><Plus size={18}/>{busy?label('Working…','处理中…'):selected?label('Add MP3 from files','从文件添加 MP3'):label('Add MP3','添加 MP3')}</button>
   </div>
   <input hidden ref={audioInput} type="file" multiple accept=".mp3" onChange={e=>{const files=[...(e.currentTarget.files??[])];e.currentTarget.value='';const mp3=files.filter(file=>extension(file.name)==='mp3');if(mp3.length)void edit(()=>importFiles(mp3));}}/>
  </header>
  <dialog className="modal music-playlist-dialog" ref={playlistDialog} aria-labelledby="music-playlist-title">
   <header><h2 id="music-playlist-title">{label('New playlist','新建播放列表')}</h2></header>
   <form onSubmit={e=>{e.preventDefault();if(!busy&&name.trim())void edit(async()=>{
    const created=await setList({name:name.trim(),tracks:[]});
    setPicking(false);setPlaylist(created.id);playlistDialog.current?.close();
   });}}>
    <label>{label('Playlist name','播放列表名称')}<input autoFocus required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
    <div className="modal-actions">
     <button type="button" className="secondary" onClick={()=>playlistDialog.current?.close()}>{label('Cancel','取消')}</button>
     <button className="primary" disabled={busy||!name.trim()}>{label('Create playlist','创建播放列表')}</button>
    </div>
   </form>
  </dialog>
  <div className="music-layout">
   <section className="panel music-library" aria-label={label('Library','音乐库')}>
    <div className="music-library-head"><h2><ListMusic size={21}/>{label('Library','音乐库')}</h2><input type="search" aria-label={label('Search tracks','搜索歌曲')} placeholder={label('Search tracks','搜索歌曲')} value={search} onChange={e=>setSearch(e.target.value)}/></div>
    <div className="music-playlists" aria-label={label('Playlists','播放列表')}>
     <button type="button" aria-pressed={!playlist} onClick={()=>{setPicking(false);setPlaylist('');}}>{label('Main playlist','主播放列表')}</button>
     {playlists.map(item=><button type="button" key={item.id} aria-pressed={playlist===item.id} onClick={()=>{setPicking(false);setPlaylist(item.id);}}>{item.name}</button>)}
    </div>

    {selected&&<button type="button" className="text-button music-delete-playlist" disabled={busy} onClick={()=>deletePlaylist(selected)}><Trash2 size={15}/>{label('Delete playlist','删除播放列表')}</button>}
    <p className="music-library-hint">{selected?label('New imports also appear in the main playlist.','导入的歌曲也会显示在主播放列表。'):label('Every imported song appears here. Drop audio and matching lyrics to import them together.','所有导入的歌曲都会显示在这里。可将音频和歌词一起拖入。')}</p>
    {selected&&picking&&<fieldset className="music-pick" disabled={busy}>
     <legend>{label('Add from main playlist','从主播放列表添加')}</legend>
     <div className="music-pick-tracks">{tracks.filter(item=>!selected.tracks.includes(item.id)).map(item=><label key={item.id}>
      <input type="checkbox" checked={picked.includes(item.id)} onChange={event=>{const checked=event.currentTarget.checked;setPicked(previous=>checked?[...previous,item.id]:previous.filter(id=>id!==item.id));}}/><span>{item.title}</span>
     </label>)}</div>
     {tracks.every(item=>selected.tracks.includes(item.id))&&<p>{label('All songs are already in this playlist.','所有歌曲已在此播放列表中。')}</p>}
     <div className="button-row"><button type="button" className="secondary" onClick={()=>setPicking(false)}>{label('Cancel','取消')}</button>
      <button type="button" className="primary" disabled={!picked.length} onClick={()=>void edit(async()=>{
       for(const id of picked)await request('/'+id+'/playlists',jsonOptions({playlistId:selected.id,included:true}));
       setPicking(false);setPicked([]);
      })}>{label('Add selected','添加所选歌曲')}</button></div>
    </fieldset>}
    {!visible.length&&!picking&&<div className="music-empty"><Music2 size={24}/>{!tracks.length?label('Add MP3 files to get started.','添加 MP3 文件以开始。'):label('No tracks in this view.','当前视图没有歌曲。')}{selected&&!activeTracks.length&&!!tracks.length&&<button className="secondary" onClick={()=>{setPicked([]);setPicking(true);}}>{label('Choose songs from the main playlist','从主播放列表选择歌曲')}</button>}</div>}
    <ul className="music-tracks">{visible.map(item=><li key={item.id} data-current={item.id===track?.id}>
     <button className="music-track" type="button" onClick={()=>play(item.id,activeTracks.map(track=>track.id))}><Cover track={item}/><span><strong>{item.title}</strong><small>{extension(item.filename).toUpperCase()}{item.lyrics?' · '+label('Lyrics','歌词'):''}</small></span></button>
     <div className="music-actions">
      <label className="music-file" title={label('Attach lyrics','添加歌词')}><FileText size={17}/><input disabled={busy} type="file" aria-label={label('Attach lyrics','添加歌词')+' · '+item.title} accept=".lrc,.srt,.vtt,.txt" onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(file)void edit(()=>attachLyrics(item,file));}}/></label>
      <label className="music-file" title={label('Change cover','更换封面')}><ImagePlus size={17}/><input disabled={busy} type="file" aria-label={label('Change cover','更换封面')+' · '+item.title} accept=".png,.jpg,.jpeg,.webp" onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(file)void edit(async()=>{if(file.size>8*1024*1024)throw Error(label('Cover exceeds 8 MB','封面超过 8 MB'));return request('/'+item.id+'/cover?'+new URLSearchParams({name:file.name}),{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body:file});});}}/></label>
      {!!playlists.length&&<div className="music-membership">
       <button className="text-button" type="button" title={label('Manage playlists','管理播放列表')} aria-label={label('Manage playlists','管理播放列表')+' · '+item.title} aria-expanded={membership===item.id} onClick={()=>setMembership(membership===item.id?undefined:item.id)}><ListMusic size={18}/></button>
       {membership===item.id&&<div className="music-membership-list" onKeyDown={event=>{if(event.key==='Escape'){setMembership(undefined);event.currentTarget.previousElementSibling instanceof HTMLElement&&event.currentTarget.previousElementSibling.focus();}}}>
        {playlists.map(list=><label key={list.id}><input type="checkbox" checked={list.tracks.includes(item.id)} disabled={busy} onChange={event=>{const included=event.currentTarget.checked;void edit(()=>request('/'+item.id+'/playlists',jsonOptions({playlistId:list.id,included})));}}/>{list.name}</label>)}
       </div>}
      </div>}
      <button className="text-button" type="button" disabled={busy} title={selected?label('Remove from this playlist','从此播放列表移除'):label('Delete from library','从音乐库删除')}
       aria-label={(selected?label('Remove from this playlist','从此播放列表移除'):label('Delete from library','从音乐库删除'))+' · '+item.title}
       onClick={()=>removeSong(item)}>{selected?<X size={17}/>:<Trash2 size={17}/>}</button>
     </div>
    </li>)}</ul>
   </section>
   <section className="panel music-player">
    <div className="music-now"><Cover track={track}/><div><small><AudioLines size={15}/>{label('Now playing','正在播放')}</small><h2>{track?.title??label('Choose a track','选择歌曲')}</h2></div></div>
    <Transport en={en}/>
    {state.failure&&<p role="alert">{label('This audio could not be played. Check the file or try another format.','无法播放此音频。请检查文件或尝试其他格式。')}</p>}
    <div className="music-lyrics" aria-label={label('Lyrics','歌词')}>
     {cues.length?<div className="music-lyric-roll">
      {cueIndex<0&&<p className="music-lyric-waiting">{label('Waiting for the first lyric…','等待歌词开始…')}</p>}
      {visibleLyrics.map((cue,index)=>{
       const active=cueIndex>=0&&index===0;
       return <motion.p key={track?.id+'-'+cue.at} layout={reduceMotion?false:'position'}
        initial={reduceMotion?false:{opacity:0,y:6}} animate={{opacity:1,y:0}} transition={{duration:reduceMotion?0:.2}}
        className={active?'music-lyric-current':'music-lyric-upcoming'} aria-current={active?'true':undefined}>{cue.text}</motion.p>;
      })}
     </div>:<p>{track?.lyrics||label('Attach an LRC, SRT, VTT, or text file to show lyrics here.','添加 LRC、SRT、VTT 或文本文件以显示歌词。')}</p>}
    </div>
   </section>
  </div>
 </section>;
}
