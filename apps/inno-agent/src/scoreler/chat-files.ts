import {AsyncLocalStorage} from 'node:async_hooks';
import {createHash} from 'node:crypto';
import {lstat,realpath} from 'node:fs/promises';
import {homedir} from 'node:os';
import {basename,dirname,isAbsolute,join,normalize,parse,relative,sep} from 'node:path';
import {StudentError} from './store.js';

type Grant={id:string;name:string;root:string;file?:string;write:boolean};
const active=new AsyncLocalStorage<{grants:Grant[];open:boolean}>();
const readAction=/\b(?:find|search|look|list|read|open|check|inspect|summari[sz]e|compare|use|scan|show|browse|extract|review|locate)\b|找|查|搜|读|打开|列出|查看|检查|总结|对比|使用|提取|浏览/i;
const writeAction=/\b(?:add|create|write|edit|update|replace|append|save|export|modify|generate|put)\b|添加|新增|创建|写入|编辑|修改|更新|替换|追加|保存|存到|导出|生成|放到/i;
const negation=/\b(?:do not|don't|never|must not|not to|without)\b|不要|不许|不得|禁止|无需|不用|别(?:读|找|打开|改|存|写|用)/i;

function validAbsolute(path:string){
 return isAbsolute(path)&&!path.startsWith('\\\\')&&!path.startsWith('//')&&
  !/[\u0000-\u001f]/.test(path)&&!path.slice(parse(path).root.length).includes(':')&&
  !path.split(/[\\/]/).some(part=>part==='.'||part==='..')&&normalize(path)!==parse(path).root;
}
const same=(left:string,right:string)=>relative(left,right)==='';
const within=(root:string,path:string)=>{
 const inner=relative(root,path);
 return inner!=='..'&&!inner.startsWith('..'+sep)&&!isAbsolute(inner);
};

async function grantPath(path:string,write:boolean,exact=false):Promise<Grant|undefined>{
 if(!validAbsolute(path))return;
 const full=normalize(path);
 const info=await lstat(full).catch(()=>null);
 if(info?.isSymbolicLink()||(!info&&!write))return;
 const file=exact||!info?.isDirectory()?basename(full):undefined;
 if(file&&info&&!info.isFile())return;
 const dir=file?dirname(full):full;
 if(dir===parse(dir).root)return;
 // Bind the grant to the named physical directory, never a link into another folder.
 const root=await realpath(dir).catch(()=>null);
 if(!root||!same(root,dir)||(await lstat(root).catch(()=>null))?.isDirectory()!==true)return;
 const id='chat-files-'+createHash('sha256').update(root+'\0'+(file??'')).digest('hex').slice(0,16);
 return {id,root,name:file??basename(root),file,write};
}

async function grantsForPrompt(prompt:string,downloads:string){
 const grants=new Map<string,Grant>();
 const body=prompt.slice(0,24000).replace(/(?:^|\n)\s*[\x60~]{3,}[^\n]*\n[\s\S]*?(?:\n\s*[\x60~]{3,}[^\n]*(?=\n|$)|$)/g,'')
  .replace(/^\s*>.*$/gm,'').replace(/!?\[[^\]\r\n]*\]\([^\r\n]*\)/g,'');
 // Separate source and destination when the user requests both.
 const clauses=body.split(/[\n。；;!?！？]|\.\s+|\s+(?:and\s+then|then|and(?=\s+(?:save|create|write|edit|update|add|export|put|generate|find|read|search|open)\b))\s+|然后|并(?:把|将)?(?=保存|写入|创建|修改|导出|生成|查找|读取)/i);
 for(const clause of clauses){
  if(grants.size>=12)break;
  const firstAction=clause.search(readAction),firstWrite=clause.search(writeAction);
  const quoted=[...clause.matchAll(/["“\x60]([^"”\x60]+)["”\x60]/g)].filter(match=>validAbsolute(match[1]));
  const rest=clause.replace(/["“\x60][^"”\x60]*["”\x60]/g,match=>' '.repeat(match.length));
  const candidates=[...quoted.map(m=>({path:m[1],index:m.index!})),...[...rest.matchAll(/(?:[A-Za-z]:[\\/]|(?<![\w:/])\/)[^\s"'“”\x60<>|，。；、]+/g)].map(m=>({path:m[0].replace(/[),，。]+$/,''),index:m.index!}))];
  const onlyPaths=candidates.length>0&&!rest.replace(/(?:[A-Za-z]:[\\/]|(?<![\w:/])\/)[^\s"'“”\x60<>|，。；、]+/g,'').replace(/[\s,，、]+/g,'');
  if(negation.test(clause)||(firstAction<0&&firstWrite<0&&!onlyPaths))continue;
  const lower=rest.toLowerCase();
  if(/(?<![\w\\/])(?:downloads(?: folder)?|下载文件夹|下载目录|下载文件夹里|下载区)(?![\w\\/])|(?:在|到|从|我的|里)下载(?:里|中|内|下)?(?!了|的链接)/i.test(rest)){
   const m=lower.search(/\bdownloads\b|下载/);
   const prefix=clause.slice(0,m);
   const write=firstWrite>=0&&(firstAction<0||firstWrite<firstAction||/\b(?:to|in|into|under)\s+(?:my\s+)?$/i.test(prefix)&&!/\bfrom\s+(?:my\s+)?$/i.test(prefix))&&!/\bfrom\s+(?:my\s+)?$/i.test(prefix);
   // Windows can redirect the system Downloads directory to a different drive.
   // Resolve this trusted alias once and bind the grant to its physical target.
   const physicalDownloads=await realpath(downloads).catch(()=>null);
   const grant=physicalDownloads?await grantPath(physicalDownloads,write):undefined;
   if(grant)grants.set(grant.id,{...grant,name:'Downloads'});
  }
  for(const {path,index} of candidates.slice(0,12-grants.size)){
   const before=clause.slice(0,index);
   const to=/\b(?:to|into|as|under)\s*$/i.test(before)||/(?:到|为|至)\s*$/.test(before);
   const from=/\b(?:from|using)\s*$/i.test(before)||/(?:从|用)\s*$/.test(before);
   const write=firstWrite>=0&&!from&&((firstWrite<index&&to)||candidates.length===1&&(firstAction<0||firstWrite<firstAction));
   const grant=await grantPath(path,write);
   if(grant)grants.set(grant.id,grant);
  }
 }
 return [...grants.values()];
}

export async function withChatFiles<T>(prompt:string,run:()=>Promise<T>,downloads=process.env.SCORELER_DOWNLOADS_DIR||join(homedir(),'Downloads')):Promise<T>{
 const context={open:true,grants:await grantsForPrompt(prompt,downloads)};
 try{return await active.run(context,run);}finally{context.open=false;}
}
const grants=()=>{const context=active.getStore();return context?.open?context.grants:[];};
export const chatFileRoots=()=>grants().map(({id,name,file,write})=>({id,name,chatOnly:true,...(file?{file}:{}),write}));
export const chatFileGrant=(id:string)=>grants().find(grant=>grant.id===id);
export function absoluteChatFile(path:string,folderId?:string){
 if(!validAbsolute(path))return;
 for(const grant of grants().filter(g=>!folderId||g.id===folderId).sort((a,b)=>Number(!!b.file)-Number(!!a.file))){
  if(grant.file?!same(join(grant.root,grant.file),path):!within(grant.root,path))continue;
  return {folderId:grant.id,path:relative(grant.root,path)};
 }
}
export function checkChatFilePath(grant:Grant,path:string,operation:'read'|'list'|'write'){
 if(operation==='write'&&!grant.write)throw new StudentError('This chat request did not ask to write here.');
 if(grant.file&&(operation==='list'||!same(join(grant.root,grant.file),path)))throw new StudentError('This chat request only names one file.');
}
