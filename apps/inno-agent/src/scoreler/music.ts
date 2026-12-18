import {randomUUID} from 'node:crypto';
import {createReadStream, createWriteStream} from 'node:fs';
import {mkdir, readFile, rm, stat} from 'node:fs/promises';
import type {IncomingMessage, ServerResponse} from 'node:http';
import {basename,isAbsolute,join} from 'node:path';
import {Readable, Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {audioTypes, coverTypes, extension, lyricKey, type MusicTrack, type Playlist} from '../shared/music.js';
import {json,readBody} from '../server/http-helpers.js';
import {studentStore,StudentError} from './store.js';
import {listWorkspace,resolveWorkspaceFile} from './workspace.js';

const limit = 150*1024*1024;
const library = (dir:string) => studentStore(dir).list<MusicTrack>('music-tracks');
const playlists = (dir:string) => studentStore(dir).list<Playlist>('music-playlists');
function changeMembership(dir:string,playlistId:string,trackId:string,included:boolean){
  const store=studentStore(dir);
  const list=store.get<Playlist>('music-playlists',playlistId);
  if(!list)throw new StudentError('Playlist not found');
  const tracks=list.tracks.filter(id=>id!==trackId);
  if(included){
    if(list.tracks.includes(trackId))return list;
    if(tracks.length>=2000)throw new StudentError('Playlist is full');
    tracks.push(trackId);
  }
  return store.put('music-playlists',{...list,tracks});
}
const assetPath = (dir:string, file:string) => join(dir,'music',file);
const validExt = (types:Record<string,string>,ext:string) => Object.hasOwn(types,ext);
const getTrack = (dir:string,id:string) => {
  const track = studentStore(dir).get<MusicTrack>('music-tracks',id);
  if (!track) throw new StudentError('Track not found');
  return track;
};

async function saveAsset(dir:string,name:string,source:Readable,max:number) {
  await mkdir(assetPath(dir,''),{recursive:true});
  const file = assetPath(dir,name);
  let size = 0;
  const cap = new Transform({transform(chunk:Buffer,_encoding,callback){
    size += chunk.length;
    callback(size > max ? new StudentError('Music file exceeds the size limit') : null,chunk);
  }});
  try {
    await pipeline(source,cap,createWriteStream(file,{flags:'wx'}));
    if (!size) throw new StudentError('Empty music file');
  } catch(error) {
    await rm(file,{force:true});
    throw error;
  }
}

async function importTrack(dir:string,name:string,source:Readable,lyrics?:string) {
  const filename = basename(name).slice(0,255);
  const ext = extension(filename);
  if (!validExt(audioTypes,ext)) throw new StudentError('Unsupported audio format');
  const id = randomUUID();
  await saveAsset(dir,id+'.'+ext,source,limit);
  return studentStore(dir).put<MusicTrack>('music-tracks',{id,filename,title:filename.slice(0,-ext.length-1).replaceAll('+',' '),lyrics});
}

export async function importWorkspaceMusic(dir:string,path:string,folderId?:string,lyricsPath?:string,playlist?:string) {
  const resolved = await resolveWorkspaceFile(dir,folderId,path);
  const info = await stat(resolved.path);
  if (!info.isFile() || info.size>limit) throw new StudentError('Choose an audio file up to 150 MB');
  let lyrics:string|undefined;
  if (!lyricsPath) {
    const parent = resolved.relativePath?.replace(/[^/]+$/,'').replace(/\/$/,'') ?? '';
    // A named file can have a narrower scope than its parent directory.
    try {
      const listing = await listWorkspace(dir,resolved.folder.id,parent);
      const siblings = listing.entries ?? [];
      const matches = siblings.filter(item => item.kind==='file' &&
        /\.(lrc|srt|vtt|txt)$/i.test(item.name) && lyricKey(item.name) === lyricKey(basename(path)));
      if (matches.length===1) lyricsPath = matches[0].path;
    } catch { /* An optional sibling is unavailable in this scope. */ }
  }
  if (lyricsPath) {
    if (!/\.(lrc|srt|vtt|txt)$/i.test(lyricsPath)) throw new StudentError('Unsupported lyrics format');
    const selected = await resolveWorkspaceFile(dir,isAbsolute(lyricsPath)?undefined:resolved.folder.id,lyricsPath);
    if ((await stat(selected.path)).size > 128*1024) throw new StudentError('Lyrics exceed 128 KB');
    lyrics = await readFile(selected.path,'utf8');
  }
  const track = await importTrack(dir,basename(path),createReadStream(resolved.path),lyrics);
  if (playlist?.trim()) {
    const name = playlist.trim().slice(0,100);
    const existing = playlists(dir).find(item=>item.name===name);
    studentStore(dir).put('music-playlists',{id:existing?.id??randomUUID(),name,tracks:[...(existing?.tracks??[]),track.id]});
  }
  return {id:track.id,title:track.title,hasLyrics:!!lyrics};
}

async function serveAsset(req:IncomingMessage,res:ServerResponse,path:string,type:string) {
  const {size} = await stat(path);
  const range = req.headers.range;
  const headers:Record<string,string|number> = {'Content-Type':type,'Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
  const match = range?.match(/^bytes=(\d*)-(\d*)$/);
  const start = !range ? 0 : match?.[1] ? Number(match[1]) : Math.max(0,size-Number(match?.[2]));
  const end = match?.[1] && match[2] ? Math.min(size-1,Number(match[2])) : size-1;
  if (range && (!match || !Number.isSafeInteger(start) || start>end || start<0)) {
    res.writeHead(416,{'Content-Range':'bytes */'+size}).end();
    return;
  }
  headers['Content-Length'] = end-start+1;
  if (range) headers['Content-Range'] = 'bytes '+start+'-'+end+'/'+size;
  res.writeHead(range?206:200,headers);
  const stream = createReadStream(path,{start,end});
  res.on('close',()=>stream.destroy());
  stream.on('error',()=>res.destroy());
  stream.pipe(res);
}

export async function musicRoute(req:IncomingMessage,res:ServerResponse,method:string,url:string,dir:string) {
  const {pathname,searchParams} = new URL(url,'http://localhost');
  const prefix = '/api/student/music';
  const store = studentStore(dir);
  if (pathname===prefix && method==='GET') {
    json(res,200,{tracks:library(dir),playlists:playlists(dir)});
    return;
  }
  if (pathname===prefix+'/upload' && method==='POST') {
    if (req.headers['content-type']!=='application/octet-stream') throw new StudentError('Expected audio bytes');
    if (Number(req.headers['content-length'])>limit) throw new StudentError('Music file exceeds the size limit');
    const name = searchParams.get('name')??'';
    const playlistId=searchParams.get('playlist');
    const playlist=playlistId?store.get<Playlist>('music-playlists',playlistId):undefined;
    if(playlistId&&!playlist)throw new StudentError('Playlist not found');
    if(playlist&&playlist.tracks.length>=2000)throw new StudentError('Playlist is full');
    const track=await importTrack(dir,name,req);
    if(playlistId)changeMembership(dir,playlistId,track.id,true);
    json(res,201,track);
    return;
  }
  if (pathname===prefix+'/playlist' && method==='PUT') {
    const body = await readBody(req,{maxBytes:256*1024}) as Partial<Playlist>|null;
    if (!body || typeof body.name!=='string' || !body.name.trim() || body.name.length>100 ||
        !Array.isArray(body.tracks) || body.tracks.length>2000) throw new StudentError('Invalid playlist');
    const existing = body.id ? store.get<Playlist>('music-playlists',body.id) : undefined;
    if (body.id && !existing) throw new StudentError('Playlist not found');
    const known = new Set(library(dir).map(track=>track.id));
    if (body.tracks.some(id=>!known.has(id))) throw new StudentError('Playlist contains an unknown track');
    json(res,200,store.put('music-playlists',{id:existing?.id??randomUUID(),name:body.name.trim(),tracks:[...new Set(body.tracks)]}));
    return;
  }
  const relative = pathname.slice(prefix.length);
  const playlistMatch = relative.match(/^\/playlist\/([\da-f-]{36})$/);
  if (playlistMatch && method==='DELETE') {
    store.remove('music-playlists',playlistMatch[1]);
    json(res,200,{deleted:true});
    return;
  }
  const deleteMatch = relative.match(/^\/([\da-f-]{36})$/);
  if (deleteMatch && method==='DELETE') {
    const id=deleteMatch[1];
    const track=store.get<MusicTrack>('music-tracks',id);
    if (track) {
      store.transaction(()=>{
        for (const list of playlists(dir)) {
          if (list.tracks.includes(id)) {
            store.put('music-playlists',{...list,tracks:list.tracks.filter(trackId=>trackId!==id)});
          }
        }
        store.remove('music-tracks',id);
      });
      const files=[id+'.'+extension(track.filename),...(track.cover?[track.cover]:[])];
      await Promise.all(files.map(file=>rm(assetPath(dir,file),{force:true})));
    }
    json(res,200,{deleted:true});
    return;
  }
  const trackMatch = pathname.slice(prefix.length).match(/^\/([\da-f-]{36})\/(audio|cover|lyrics|playlists)$/);
  if (trackMatch) {
    const [,id,kind] = trackMatch;
    const track = getTrack(dir,id);
    if(kind==='playlists'&&method==='PUT'){
      const body=await readBody(req,{maxBytes:1024}) as {playlistId?:unknown;included?:unknown}|null;
      if(typeof body?.playlistId!=='string'||typeof body.included!=='boolean')throw new StudentError('Invalid playlist change');
      json(res,200,changeMembership(dir,body.playlistId,id,body.included));
      return;
    }
    if (kind==='audio' && method==='GET') {
      const ext=extension(track.filename);
      await serveAsset(req,res,assetPath(dir,id+'.'+ext),audioTypes[ext]);
      return;
    }
    if (kind==='cover' && method==='GET' && track.cover) {
      await serveAsset(req,res,assetPath(dir,track.cover),coverTypes[extension(track.cover)]);
      return;
    }
    if (kind==='cover' && method==='PUT') {
      if (req.headers['content-type']!=='application/octet-stream'||Number(req.headers['content-length'])>8*1024*1024) throw new StudentError('Invalid cover upload');
      const ext = extension(searchParams.get('name')??'');
      if (!validExt(coverTypes,ext) || req.headers['content-type']!=='application/octet-stream') throw new StudentError('Choose a PNG, JPG or WebP cover');
      const cover = randomUUID()+'.'+ext;
      await saveAsset(dir,cover,req,8*1024*1024);
      const current = store.get<MusicTrack>('music-tracks',id);
      if (!current) {
        await rm(assetPath(dir,cover),{force:true});
        throw new StudentError('Track not found');
      }
      const saved = store.put('music-tracks',{...current,cover});
      if (current.cover) await rm(assetPath(dir,current.cover),{force:true});
      json(res,200,saved);
      return;
    }
    if (kind==='lyrics' && method==='PUT') {
      const body = await readBody(req,{maxBytes:256*1024}) as {lyrics?:unknown}|null;
      if (typeof body?.lyrics!=='string' || Buffer.byteLength(body.lyrics)>128*1024) throw new StudentError('Invalid lyrics');
      json(res,200,store.put('music-tracks',{...getTrack(dir,id),lyrics:body.lyrics}));
      return;
    }
  }
  json(res,404,{error:'Music route not found'});
}
