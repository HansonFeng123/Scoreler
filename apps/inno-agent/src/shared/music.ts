export const audioTypes: Record<string,string> = {
  mp3:'audio/mpeg', flac:'audio/flac', wav:'audio/wav', ogg:'audio/ogg',
  opus:'audio/ogg', m4a:'audio/mp4', aac:'audio/aac', webm:'audio/webm',
};
export const coverTypes: Record<string,string> = {
  png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp',
};
export const extension = (name:string) => name.split('.').pop()?.toLowerCase() ?? '';
export type MusicTrack = {id:string; title:string; filename:string; cover?:string; lyrics?:string};
export type Playlist = {id:string; name:string; tracks:string[]};
export type MusicLibrary = {tracks:MusicTrack[]; playlists:Playlist[]};
export type PlaybackMode = 'order'|'shuffle'|'repeat';
export type MusicSnapshot = {
  title:string; lyric:string; playing:boolean; time:number; duration:number; mode:PlaybackMode; levels:readonly number[];
};
export type MusicCommand = 'toggle'|'next'|'previous'|'mode'|{seek:number};

export function lyricKey(filename:string) {
  return filename.replace(/\.[^.]+$/,'').replace(/&amp;/gi,'&').replace(/(?:歌词|lyrics)$/i,'')
    .normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
}

export function parseLyrics(text:string) {
  const offset = Number(text.match(/\[offset:([+-]?\d+)\]/i)?.[1] ?? 0)/1000;
  const cues:{at:number;text:string}[] = [];
  for (const line of text.split(/\r?\n/)) {
    const stamps = [...line.matchAll(/\[(\d+):(\d{2}(?:[.:]\d{1,3})?)\]/g)];
    const caption = line.replace(/\[[^\]]+\]/g,'').trim();
    for (const stamp of stamps) {
      if (caption) cues.push({at:Math.max(0,60*Number(stamp[1])+Number(stamp[2].replace(':','.'))+offset),text:caption});
    }
  }
  for (const block of text.split(/\r?\n\s*\r?\n/)) {
    const lines = block.split(/\r?\n/);
    const index = lines.findIndex(line=>line.includes('-->'));
    const stamp = lines[index]?.match(/(?:(\d+):)?(\d{2}):(\d{2})[.,](\d{3})\s+-->/);
    const caption = lines.slice(index+1).join(' ').trim();
    if (stamp && caption) cues.push({at:3600*Number(stamp[1]??0)+60*Number(stamp[2])+Number(stamp[3])+Number(stamp[4])/1000,text:caption});
  }
  const grouped:typeof cues=[];
  for (const cue of cues.sort((a,b)=>a.at-b.at)) {
    const previous=grouped.at(-1);
    if(previous?.at===cue.at){
      if(!previous.text.split('\n').includes(cue.text))previous.text+='\n'+cue.text;
    }else grouped.push(cue);
  }
  return grouped;
}
