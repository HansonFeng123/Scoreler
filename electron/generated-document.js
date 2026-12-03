import { BrowserWindow } from 'electron';
import { documentLayout, escapeDocumentText, DOCUMENT_COLORS } from '../apps/inno-agent/dist/shared/generated-document.js';

function renderHtml(layout) {
 const content=[];
 let inList=false;
 for(const {kind,text,color} of layout.blocks){
  if(kind==='bullet'&&!inList){content.push('<ul>');inList=true;}
  if(kind!=='bullet'&&inList){content.push('</ul>');inList=false;}
  const tag=kind==='heading'?'h2':kind==='bullet'?'li':'p';
  content.push('<'+tag+(color?' style="color:#'+DOCUMENT_COLORS[color]+'"':'')+'>'+escapeDocumentText(text)+'</'+tag+'>');
 }
 if(inList)content.push('</ul>');
 const title=escapeDocumentText(layout.title);
 return `<!doctype html><html><head><meta charset="utf-8">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
 <title>${title}</title>
 <style>
 @page { size: A4; margin: 20mm; }
 body { font: 11pt/1.55 "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif; color: #182337; }
 h1, h2, p, li { white-space: pre-wrap; overflow-wrap: anywhere; }
 h1 { font-size: 25pt; line-height: 1.2; margin: 0 0 18pt; break-after: avoid; }
 h2 { font-size: 15pt; line-height: 1.35; margin: 16pt 0 6pt; break-after: avoid; }
 p { margin: 0 0 9pt; orphans: 2; widows: 2; }
 ul { margin: 0 0 9pt; padding-inline-start: 20pt; }
 li { margin-bottom: 3pt; }
 </style></head><body><h1>${title}</h1>${content.join('')}</body></html>`;
}

async function renderPdf(layout) {
 const view=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,javascript:false}});
 const timeout=setTimeout(()=>{if(!view.isDestroyed())view.destroy();},30_000);
 try{
  view.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  view.webContents.on('will-navigate',event=>event.preventDefault());
  await view.loadURL('data:text/html;base64,'+Buffer.from(renderHtml(layout)).toString('base64'));
  return await view.webContents.printToPDF({preferCSSPageSize:true,printBackground:true});
 }finally{
  clearTimeout(timeout);
  if(!view.isDestroyed())view.destroy();
 }
}

// Only the application-owned study server can request rendering. It keeps
// ownership of workspace paths and does the actual file write.
export function attachDocumentPdfRenderer(child) {
 let busy=false;
 child.on('message',async message=>{
  if(message?.type!=='scoreler-document-pdf'||typeof message.id!=='string'||!/^[a-f0-9-]{36}$/.test(message.id))return;
  const reply=payload=>{
   if(child.connected)child.send({type:'scoreler-document-pdf-reply',id:message.id,...payload},()=>{});
  };
  if(busy){reply({error:'Another PDF is being created. Try again when it finishes.'});return;}
  busy=true;
  try{
   const pdf=await renderPdf(documentLayout(message.layout));
   if(pdf.length>20*1024*1024)reply({error:'The generated PDF exceeds 20 MB.'});
   else reply({data:pdf.toString('base64')});
  }catch{
   reply({error:'Could not create the PDF. Try a shorter document or choose Word.'});
  }finally{
   busy=false;
  }
 });
}
