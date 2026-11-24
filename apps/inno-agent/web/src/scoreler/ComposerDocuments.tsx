import {CHAT_DOCUMENT_LIMIT} from '../../../src/shared/study-file-limits.js';
import {useState} from 'react';
import {ChevronDown,FileSpreadsheet,FileText,Presentation,X} from 'lucide-react';

type DocumentAttachment={id:string;name:string};
const previewCount=3;
export function sortComposerDocuments<T extends {name:string}>(files:T[],locale:string){
 const collator=new Intl.Collator(locale,{numeric:true,sensitivity:'base'});
 return [...files].sort((a,b)=>collator.compare(a.name,b.name));
}

export function ComposerDocuments({documents,skipped,en,disabled,remove}:{documents:DocumentAttachment[];skipped:number;en:boolean;disabled:boolean;remove:(id:string)=>void}){
 const [expanded,setExpanded]=useState(false);
 const overflow=documents.length>previewCount;
 const showAll=overflow&&expanded;
 const visible=showAll?documents:documents.slice(0,previewCount);
 return <section className="composer-documents" aria-label={en?'Attached files':'已附加的文件'}>
  <header className="composer-documents-header">
   <span>{en?(documents.length===1?'1 file':documents.length+' files'):documents.length+' 个文件'}</span>
   {overflow&&<button type="button" className="composer-documents-toggle" aria-expanded={showAll} onClick={()=>setExpanded(value=>!value)}>
    {showAll?(en?'Show less':'收起'):(en?'Show all':'显示全部')}<ChevronDown size={14}/>
   </button>}
  </header>
  <ul className="composer-documents-grid" data-expanded={showAll}>
   {visible.map(file=>{
    const extension=file.name.split('.').pop()?.toLowerCase();
    const Icon=extension==='pptx'?Presentation:extension==='xlsx'||extension==='csv'?FileSpreadsheet:FileText;
    return <li key={file.id} className="composer-document">
     <span className="composer-document-icon"><Icon size={15} aria-hidden="true"/></span>
     <span className="composer-document-name" title={file.name}>{file.name}</span>
     <button type="button" className="icon-button composer-document-remove" disabled={disabled} aria-label={(en?'Remove file: ':'移除文件：')+file.name} onClick={()=>remove(file.id)}><X size={13}/></button>
    </li>;
   })}
  </ul>
  {skipped>0&&<p className="composer-documents-limit" role="status">{en?'Limit: '+CHAT_DOCUMENT_LIMIT+' per message. '+skipped+' left out.':'每条消息最多 '+CHAT_DOCUMENT_LIMIT+' 个文档，另有 '+skipped+' 个未添加。'}</p>}
 </section>;
}
