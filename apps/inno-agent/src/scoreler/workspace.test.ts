import {withChatFiles} from './chat-files.js';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {describe,it,expect} from 'vitest';import JSZip from 'jszip';
import {saveStudentMemory,readStudentMemory,forgetStudentMemory,memoryPaths} from './memory.js';
import {authorizeStudyFolder,extractStudyPages} from './library.js';
import {renameDrawing,saveDrawing,loadDrawing,listWorkspace,readWorkspaceFile,uploadWorkspaceFile,createWorkspaceDirectory,scopedWorkspacePath,resolveStudyItem,writeWorkspaceText} from './workspace.js';
import {StudentStore,studentStore} from './store.js';
const setup=()=>mkdtempSync(join(tmpdir(),'scoreler-workspace-'));
it('allows direct Downloads requests for one turn without importing or granting writes on reads',async()=>{
 const dir=setup(),downloads=join(dir,'Downloads'),data=join(dir,'data'),outside=join(dir,'Downloads-backup');
 mkdirSync(downloads);mkdirSync(outside);
 const file=join(downloads,'课表.md'),unconnected=join(outside,'untouched.md');
 writeFileSync(file,'Physics\r\nRoom A508');writeFileSync(unconnected,'outside');
 await expect(readWorkspaceFile(data,undefined,file)).rejects.toThrow('outside connected folders');
 let id='';
 await withChatFiles('Find the timetable in Downloads',async()=>{
  const root=(await listWorkspace(data)).roots?.find(root=>root.name==='Downloads');
  expect(root).toMatchObject({chatOnly:true,write:false});id=root!.id;
  expect((await listWorkspace(data,id)).entries?.map(entry=>entry.name)).toEqual(['课表.md']);
  expect((await readWorkspaceFile(data,undefined,file)).text).toBe('Physics\r\nRoom A508');
  await expect(writeWorkspaceText(data,id,'summary.txt',{mode:'create',text:'no'})).rejects.toThrow('did not ask to write');
  await expect(readWorkspaceFile(data,undefined,unconnected)).rejects.toThrow('outside connected folders');
 },downloads);
 expect((await listWorkspace(data)).roots).toEqual([]);
 await expect(readWorkspaceFile(data,id,'课表.md')).rejects.toThrow('current message');
 await withChatFiles('请在下载文件夹里修改课表并保存结果',async()=>{
  const read=await readWorkspaceFile(data,undefined,file);
  const edit={mode:'replace',expectedRevision:read.revision!,oldText:'A508',newText:'A509'} as const;
  await writeWorkspaceText(data,undefined,file,edit);
  expect(readFileSync(file,'utf8')).toBe('Physics\r\nRoom A509');
  await expect(writeWorkspaceText(data,id,'课表.md',edit)).rejects.toThrow('changed since it was read');
  await writeWorkspaceText(data,id,'summary.txt',{mode:'create',text:'Summary'});
  expect(readFileSync(join(downloads,'summary.txt'),'utf8')).toBe('Summary');
 },downloads);
 expect(studentStore(data).list('documents')).toHaveLength(0);
 expect(studentStore(data).list('folders')).toHaveLength(0);
});
it('limits an explicit file to that file and ignores paths in pasted reference blocks',async()=>{
 const dir=setup(),data=join(dir,'data'),file=join(dir,'study notes.txt'),other=join(dir,'other.txt');
 writeFileSync(file,'Notes');writeFileSync(other,'Unrelated');
 await withChatFiles('Read "'+file+'"',async()=>{
  const root=(await listWorkspace(data)).roots?.find(root=>root.name==='study notes.txt');
  expect(root).toMatchObject({file:'study notes.txt',write:false});
  expect((await readWorkspaceFile(data,root!.id,'study notes.txt')).text).toBe('Notes');
  await expect(readWorkspaceFile(data,root!.id,'other.txt')).rejects.toThrow('only names one file');
  await expect(listWorkspace(data,root!.id)).rejects.toThrow('only names one file');
 });
 for(const prompt of ['Do not read "'+file+'"','Summarize this quote:\n> Read "'+file+'"','Summarize this snippet:\n~~~\nRead "'+file+'"\n~~~','Continue from earlier']){
  await withChatFiles(prompt,async()=>expect((await listWorkspace(data)).roots).toHaveLength(0));
 }
});
describe('persistent student knowledge',()=>{
 it('writes a readable file, updates facts and forgets them across reloads',()=>{const dir=setup();saveStudentMemory(dir,'preferred_name','Lin');saveStudentMemory(dir,'semester_end','2027-06-18');expect(readStudentMemory(dir)).toHaveLength(2);expect(readFileSync(memoryPaths(dir).markdown,'utf8')).toContain('2027-06-18');saveStudentMemory(dir,'preferred_name','Hanson');expect(readStudentMemory(dir).find(m=>m.key==='preferred_name')?.value).toBe('Hanson');forgetStudentMemory(dir,'preferred_name');expect(readStudentMemory(dir).map(m=>m.key)).toEqual(['semester_end']);expect(()=>saveStudentMemory(dir,'api_key','secret')).toThrow();});
 it('persists screenshot-only questions and preserves attachments on completion edits',()=>{const dir=setup(),store=new StudentStore(dir);const image={field:'question',mimeType:'image/png',data:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9WQAAAAASUVORK5CYII=','base64').toString('base64')};const mistake=store.saveMistake({subject:'physics',topic:'Waves',question:'',images:[image]});store.close();const reopened=new StudentStore(dir);expect(reopened.get<typeof mistake>('mistakes',mistake.id)?.images).toHaveLength(1);reopened.saveMistake({subject:'physics',topic:'Waves',question:mistake.question,resolved:true},mistake.id);expect(reopened.mistakeImageData(reopened.get<typeof mistake>('mistakes',mistake.id)!.images![0])).toBe(image.data);expect(()=>reopened.saveMistake({subject:'p',topic:'x',images:[{...image,mimeType:'text/html'}]})).toThrow();reopened.close();});
});
describe('subject folder workspaces',()=>{
 it('browses subjects, reads selected files, uploads without overwrites and rejects escapes',async()=>{const dir=setup(),root=join(dir,'Subjects'),data=join(dir,'data');mkdirSync(join(root,'Chemistry'),{recursive:true});mkdirSync(join(root,'Physics'));writeFileSync(join(root,'Chemistry','equilibrium.md'),'Chemical equilibrium is dynamic. 化学平衡。');const folder=await authorizeStudyFolder(data,root);expect((await listWorkspace(data,folder.id)).entries?.map(e=>e.name)).toEqual(['Chemistry','Physics']);expect((await readWorkspaceFile(data,folder.id,'Chemistry/equilibrium.md')).text).toContain('dynamic');await uploadWorkspaceFile(data,folder.id,'Physics','waves.txt',Buffer.from('Superposition'));expect(readFileSync(join(root,'Physics','waves.txt'),'utf8')).toBe('Superposition');await expect(uploadWorkspaceFile(data,folder.id,'Physics','waves.txt',Buffer.from('Overwrite'))).rejects.toThrow(/already exists/);await expect(scopedWorkspacePath(data,folder.id,'../outside')).rejects.toThrow();await expect(uploadWorkspaceFile(data,folder.id,'Physics','../evil.txt',Buffer.from('x'))).rejects.toThrow();await createWorkspaceDirectory(data,folder.id,'Physics','Unit 2');expect((await listWorkspace(data,folder.id,'Physics')).entries?.some(e=>e.name==='Unit 2')).toBe(true);});
 it('extracts Excel cells and PowerPoint slides without LibreOffice',async()=>{const zip=new JSZip();zip.file('xl/workbook.xml','<workbook><sheets><sheet name="Physics" r:id="rId2"/><sheet name="Chemistry" r:id="rId1"/></sheets></workbook>');zip.file('xl/_rels/workbook.xml.rels','<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>');zip.file('xl/sharedStrings.xml','<sst><si><t>Acids &amp; bases</t></si><si><t>Superposition</t></si></sst>');zip.file('xl/worksheets/sheet1.xml','<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>');zip.file('xl/worksheets/sheet2.xml','<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>1</v></c><c r="B1"><v>42</v></c></row></sheetData></worksheet>');const pages=await extractStudyPages('timetable.xlsx',await zip.generateAsync({type:'nodebuffer'}));expect(pages[0].text).toContain('Sheet: Physics');expect(pages[0].text).toContain('Superposition');expect(pages[1].text).toContain('Acids & bases');const ppt=new JSZip();ppt.file('ppt/slides/slide1.xml','<p:sld><a:p><a:r><a:t>Waves &amp; energy</a:t></a:r></a:p></p:sld>');expect(await extractStudyPages('waves.pptx',await ppt.generateAsync({type:'nodebuffer'}))).toEqual([{pageNumber:1,text:'Waves & energy'}]);});
});

describe('opening indexed search results',()=>{
 it('resolves original Office files instead of the imported cache',async()=>{const dir=setup(),root=join(dir,'资料 with spaces');mkdirSync(root);const store=studentStore(dir);store.put('folders',{id:'root',name:'Subjects',path:root,enabled:true});for(const ext of ['xlsx','docx','pptx','pdf']){const name=`课表 sample.${ext}`;writeFileSync(join(root,name),'original');store.put('documents',{id:ext,name,source:`Subjects/${name}`,folderId:'root',relativePath:name});expect(await resolveStudyItem(dir,{documentId:ext})).toBe(join(root,name));}});
 it('uses a verified standalone copy and gives a clear error when missing',async()=>{const dir=setup(),store=studentStore(dir);mkdirSync(join(dir,'study-materials'));store.put('documents',{id:'a',name:'Notes.docx',source:'Notes.docx'});writeFileSync(join(dir,'study-materials/a.docx'),'import');expect(await resolveStudyItem(dir,{documentId:'a'})).toBe(join(dir,'study-materials/a.docx'));store.put('documents',{id:'b',name:'Missing.xlsx',source:'Missing.xlsx'});await expect(resolveStudyItem(dir,{documentId:'b'})).rejects.toThrow('no longer available');});
});
it('saves editable drawings in their workspace, reopens changes and protects other files',async()=>{const dir=setup(),root=join(dir,'Notes');mkdirSync(root);const folder=await authorizeStudyFolder(dir,root);const note={version:1,width:1600,height:1000,elements:[]};await saveDrawing(dir,folder.id,'Note.scoreler-drawing',note,true);expect(await loadDrawing(dir,folder.id,'Note.scoreler-drawing')).toEqual(note);const edited={...note,elements:[{id:'a',kind:'text',color:'#202124',points:[{x:40,y:80}],text:'化学 Chemistry'}]};await saveDrawing(dir,folder.id,'Note.scoreler-drawing',edited,false);expect(await loadDrawing(dir,folder.id,'Note.scoreler-drawing')).toEqual(edited);await expect(saveDrawing(dir,folder.id,'Note.scoreler-drawing',note,true)).rejects.toThrow('already exists');await expect(saveDrawing(dir,folder.id,'../escape.scoreler-drawing',note,true)).rejects.toThrow();await expect(saveDrawing(dir,folder.id,'homework.txt',note,false)).rejects.toThrow();});

it('renames a saved drawing without replacing another file',async()=>{const dir=setup(),root=join(dir,'Notes');mkdirSync(root);const folder=await authorizeStudyFolder(dir,root),note={version:1,width:1600,height:1000,elements:[]};await saveDrawing(dir,folder.id,'old.scoreler-drawing',note,true);await renameDrawing(dir,folder.id,'old.scoreler-drawing','new.scoreler-drawing');expect(await loadDrawing(dir,folder.id,'new.scoreler-drawing')).toEqual(note);await expect(loadDrawing(dir,folder.id,'old.scoreler-drawing')).rejects.toThrow();await saveDrawing(dir,folder.id,'other.scoreler-drawing',note,true);await expect(renameDrawing(dir,folder.id,'new.scoreler-drawing','other.scoreler-drawing')).rejects.toThrow('already exists');expect(await loadDrawing(dir,folder.id,'new.scoreler-drawing')).toEqual(note);});

it('retains casual interests across store sessions and updates them without losing other facts',()=>{const dir=setup();saveStudentMemory(dir,'interest_computer_science','Likes computer science');saveStudentMemory(dir,'learning_style','Prefers visual examples');const reopened=readStudentMemory(dir);expect(reopened.find(m=>m.key==='interest_computer_science')?.value).toBe('Likes computer science');saveStudentMemory(dir,'interest_computer_science','Especially enjoys programming and algorithms');expect(readStudentMemory(dir)).toHaveLength(2);expect(readFileSync(memoryPaths(dir).markdown,'utf8')).toContain('programming and algorithms');});
