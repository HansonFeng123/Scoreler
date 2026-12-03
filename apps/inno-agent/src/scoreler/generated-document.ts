import { randomUUID } from 'node:crypto';
import JSZip from 'jszip';
import { documentLayout, escapeDocumentText, DOCUMENT_COLORS, type DocumentColor, type DocumentLayout } from '../shared/generated-document.js';
import {chatFileGrant} from './chat-files.js';
import { scopedWorkspacePath, uploadWorkspaceFile, validateWorkspaceName, workspaceRoots } from './workspace.js';
import { stat } from 'node:fs/promises';
import { StudentError } from './store.js';

const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const relationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
const wordType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.';
const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

async function makeWord(layout: DocumentLayout) {
  const zip = new JSZip();
  zip.file('[Content_Types].xml', xml + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/>
    <Override PartName="/word/document.xml" ContentType="${wordType}document.main+xml"/>
    <Override PartName="/word/styles.xml" ContentType="${wordType}styles+xml"/>
    <Override PartName="/word/numbering.xml" ContentType="${wordType}numbering+xml"/>
  </Types>`);
  const rels = (entries: [string,string][]) => xml + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${entries.map(([type,target],i) => `<Relationship Id="rId${i+1}" Type="${relationships}${type}" Target="${target}"/>`).join('')}</Relationships>`;
  zip.file('_rels/.rels', rels([['officeDocument','word/document.xml']]));
  zip.file('word/_rels/document.xml.rels', rels([['styles','styles.xml'],['numbering','numbering.xml']]));
  const style = (id: string, name: string, size: number, before: number, after: number, heading: boolean) =>
    `<w:style w:type="paragraph" w:styleId="${id}"${id==='Normal'?' w:default="1"':''}><w:name w:val="${name}"/>${id==='Normal'?'':'<w:basedOn w:val="Normal"/><w:next w:val="Normal"/>'}<w:pPr>${heading?'<w:keepNext/>':''}<w:spacing w:before="${before}" w:after="${after}"/>${id==='Heading1'?'<w:outlineLvl w:val="0"/>':''}</w:pPr><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Microsoft YaHei"/>${heading?'<w:b/>':''}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:style>`;
  zip.file('word/styles.xml', xml + `<w:styles xmlns:w="${word}">${style('Normal','Normal',22,0,140,false)}${style('Title','Title',48,0,300,true)}${style('Heading1','heading 1',30,260,110,true)}</w:styles>`);
  zip.file('word/numbering.xml', xml + `<w:numbering xmlns:w="${word}"><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="420" w:hanging="250"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`);
  const paragraph = (text: string, properties = '', color?:DocumentColor) => `<w:p>${properties?'<w:pPr>'+properties+'</w:pPr>':''}<w:r>${color?'<w:rPr><w:color w:val="'+DOCUMENT_COLORS[color]+'"/></w:rPr>':''}${text.split('\n').map(line => `<w:t xml:space="preserve">${escapeDocumentText(line)}</w:t>`).join('<w:br/>')}</w:r></w:p>`;
  const body = layout.blocks.map(({kind,text,color}) => paragraph(text,kind==='heading'?'<w:pStyle w:val="Heading1"/>':kind==='bullet'?'<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>':'',color)).join('');
  zip.file('word/document.xml', xml + `<w:document xmlns:w="${word}"><w:body>${paragraph(layout.title,'<w:pStyle w:val="Title"/>')}${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
}

function desktopPdf(layout: DocumentLayout, signal?: AbortSignal): Promise<Buffer> {
  if (!process.connected || !process.send || process.env.INNO_DESKTOP !== '1') {
    throw new StudentError('PDF generation is available in the Scoreler desktop app. Word documents can also be generated here.');
  }
  signal?.throwIfAborted();
  return new Promise((resolve, reject) => {
    const id = randomUUID();
    const finish = (error?: unknown, data?: Buffer) => {
      clearTimeout(timer);
      process.off('message', reply);
      process.off('disconnect', disconnected);
      signal?.removeEventListener('abort', aborted);
      if (error) reject(error);
      else resolve(data!);
    };
    const disconnected = () => finish(new StudentError('The desktop PDF renderer disconnected.'));
    const aborted = () => finish(signal?.reason ?? new Error('Cancelled'));
    const reply = (value: unknown) => {
      const message = value as {type?:string;id?:string;data?:string;error?:string} | null;
      if (message?.type !== 'scoreler-document-pdf-reply' || message.id !== id) return;
      if (typeof message.data !== 'string' || message.data.length > 28 * 1024 * 1024) {
        finish(new StudentError(message.error || 'Could not create this PDF.'));
        return;
      }
      const data = Buffer.from(message.data, 'base64');
      if (data.subarray(0, 5).toString() !== '%PDF-') finish(new StudentError('The PDF renderer returned an invalid file.'));
      else finish(undefined, data);
    };
    const timer = setTimeout(() => finish(new StudentError('PDF generation timed out. Try a shorter document.')), 35_000);
    process.on('message', reply);
    process.once('disconnect', disconnected);
    signal?.addEventListener('abort', aborted, {once:true});
    process.send!({type:'scoreler-document-pdf',id,layout}, error => { if (error) disconnected(); });
  });
}

export async function saveGeneratedDocument(dataDir: string, input: DocumentLayout & {
  format: 'docx' | 'pdf'; folderId: string; directory: string; filename?: string;
}, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const {format} = input;
  if (format !== 'docx' && format !== 'pdf') throw new StudentError('Choose Word (.docx) or PDF (.pdf).');
  const layout = documentLayout(input);
  const safeTitle = layout.title.replace(/[\\/:*?"<>|\x00-\x1f]/g,'-').slice(0,130).trim().replace(/[. ]+$/,'');
  let name = input.filename === undefined ? safeTitle || 'Document' : validateWorkspaceName(input.filename);
  name = name.replace(/\.(docx?|pdf)$/i,'').trim();
  if (input.filename === undefined && /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(name)) name = 'Document - ' + name;
  if (!name) throw new StudentError('Provide a file name.');
  name = validateWorkspaceName(name + '.' + format);
  const { folderId, directory } = input;
  if (typeof directory !== 'string' || (!chatFileGrant(folderId)&&!workspaceRoots(dataDir).some(root => root.id === folderId))) {
    throw new StudentError('Choose an existing connected folder with student_workspace_list before saving the document.');
  }
  const target = await scopedWorkspacePath(dataDir,folderId,directory,'write',name);
  if (!(await stat(target.path)).isDirectory()) throw new StudentError('Choose an existing folder, not a file.');
  const data = format === 'docx' ? await makeWord(layout) : await desktopPdf(layout,signal);
  signal?.throwIfAborted();
  const saved = await uploadWorkspaceFile(dataDir,folderId,directory,name,data);
  return {...saved, folderId, workspace:target.folder.name, format};
}
