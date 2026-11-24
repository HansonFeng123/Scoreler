import { ArrowUpRight, FileText } from 'lucide-react';
import type { ChatToolRecord } from '../types/chat.js';
import { GENERATED_DOCUMENTS_ID } from '../../../src/shared/generated-document.js';

interface GeneratedFile { folderId:string; path:string; name:string; workspace:string }

export function documentLinks(tools: ChatToolRecord[] = []) {
  const files = new Map<string,GeneratedFile>();
  const parse = (value:unknown):unknown => typeof value==='string' ? JSON.parse(value) : value;
  for (const tool of tools) {
    if (tool.toolName!=='student_document_generate' || tool.isError || tool.result===undefined) continue;
    try {
      let value = parse(tool.result) as {content?:{type:string;text?:string}[]} | null;
      if (Array.isArray(value?.content)) value = parse(value.content.find(part=>part.type==='text')?.text) as typeof value;
      const file = value as unknown as Partial<GeneratedFile> | null;
      if (typeof file?.folderId!=='string' || typeof file.path!=='string' ||
          !/\.(docx|pdf)$/i.test(file.path) || typeof file.name!=='string' || typeof file.workspace!=='string') continue;
      files.set(JSON.stringify([file.folderId,file.path]),{folderId:file.folderId,path:file.path,name:file.name,workspace:file.workspace});
    } catch { /* An incomplete or invalid tool result offers no file. */ }
  }
  return [...files.values()];
}

export function ChatDocumentLinks({tools,en,notice}:{tools?:ChatToolRecord[];en:boolean;notice:(text:string)=>void}) {
  const files=documentLinks(tools);
  const open=async({folderId,path}:GeneratedFile)=>{
    try {
      await window.scorelerDesktop?.openStudyItem({folderId,path});
    } catch(error){ notice(String(error)); }
  };
  if(!files.length)return null;
  return <div className="chat-note-links">{files.map(file=>{
    const workspace=!en&&file.folderId===GENERATED_DOCUMENTS_ID?'生成的文档':file.workspace;
    const contents=<><FileText size={18}/><span><strong>{file.name}</strong><small>{workspace} / {file.path}</small></span><ArrowUpRight size={15}/></>;
    const key=JSON.stringify([file.folderId,file.path]);
    if(window.scorelerDesktop)return <button key={key} type="button" className="secondary chat-note-link" onClick={()=>void open(file)}>{contents}</button>;
    const query=new URLSearchParams({folderId:file.folderId,path:file.path});
    return <a key={key} className="secondary chat-note-link" href={'/api/student/workspace/content?'+query} target="_blank" rel="noreferrer">{contents}</a>;
  })}</div>;
}
