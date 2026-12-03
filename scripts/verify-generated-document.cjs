const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {mkdir,mkdtemp,rm,readFile,writeFile} = require('node:fs/promises');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {once} = require('node:events');

async function verifyWorker(dataDir) {
 const {saveGeneratedDocument}=await import('../apps/inno-agent/dist/scoreler/generated-document.js');
 const {listWorkspace,resolveStudyItem,hasLegacyGeneratedDocuments}=await import('../apps/inno-agent/dist/scoreler/workspace.js');
 const {extractStudyPages,authorizeStudyFolder}=await import('../apps/inno-agent/dist/scoreler/library.js');
 const {studentStore}=await import('../apps/inno-agent/dist/scoreler/store.js');
 const {GENERATED_DOCUMENTS_ID}=await import('../apps/inno-agent/dist/shared/generated-document.js');
 const subjectRoot=join(dataDir,'G10上');
 await mkdir(join(subjectRoot,'Chemistry'),{recursive:true});
 const workspace=await authorizeStudyFolder(dataDir,subjectRoot);
 assert.deepEqual((await listWorkspace(dataDir)).roots,[{id:workspace.id,name:'G10上'}]);
 assert.equal(await hasLegacyGeneratedDocuments(dataDir),false);
 const options={folderId:workspace.id,directory:'Chemistry',title:'中英双语 revision',format:'pdf',blocks:[
  {kind:'heading',text:'化学平衡 / Chemistry'},
  {kind:'bullet',text:'Keep the <example> & solution as literal text.'},
  ...Array.from({length:55},(_,i)=>({kind:'paragraph',text:`Line ${i+1}. At equilibrium, forward and reverse reaction rates are equal.`}))
 ]};
 const saved=await saveGeneratedDocument(dataDir,options);
 assert.equal(saved.folderId,workspace.id);
 assert.equal(saved.path,'Chemistry/中英双语 revision.pdf');
 assert((await listWorkspace(dataDir,saved.folderId,'Chemistry')).entries.some(file=>file.name===saved.name));
 const path=await resolveStudyItem(dataDir,saved);
 const pdf=await readFile(path);
 const pages=await extractStudyPages(path,pdf);
 assert(pages.length>1,'PDF should paginate');
 const text=pages.map(page=>page.text).join(' ');
 assert.match(text,/化学平衡/);assert.match(text,/<example> & solution/);assert.match(text,/Line 55/);
 await assert.rejects(saveGeneratedDocument(dataDir,{...options,format:'docx',filename:'../outside'}),/Invalid file/);
 await assert.rejects(saveGeneratedDocument(dataDir,{...options,format:'docx',directory:'../outside'}),/Invalid workspace path/);
 await assert.rejects(saveGeneratedDocument(dataDir,{...options,format:'docx',folderId:undefined}),/Choose an existing connected folder/);
 await assert.rejects(saveGeneratedDocument(dataDir,{...options,format:'docx',folderId:GENERATED_DOCUMENTS_ID,directory:''}),/Choose an existing connected folder/);
 assert.equal(await hasLegacyGeneratedDocuments(dataDir),false);
 await mkdir(join(dataDir,'generated-documents'));
 await writeFile(join(dataDir,'generated-documents','previous.pdf'),pdf);
 assert.equal(await hasLegacyGeneratedDocuments(dataDir),true);
 assert.deepEqual(await readFile(await resolveStudyItem(dataDir,{folderId:GENERATED_DOCUMENTS_ID,path:'previous.pdf'})),pdf);
 const docx=await saveGeneratedDocument(dataDir,{...options,format:'docx'});
 const word=await readFile(await resolveStudyItem(dataDir,docx));
 await assert.rejects(saveGeneratedDocument(dataDir,{...options,format:'docx'}),/already exists/);
 assert.deepEqual(await readFile(await resolveStudyItem(dataDir,docx)),word);
 const result={pdfPages:pages.length,bilingualText:true,safeWorkspace:true,noOverwrite:true,wordCreated:true};
 await (await import('../apps/inno-agent/dist/scoreler/library.js')).waitForIndexing(dataDir);
 studentStore(dataDir).close();
 await writeFile(join(dataDir,'verification.json'),JSON.stringify(result));
}

async function main(){
 if(process.argv[2]==='--worker'){
  try{await verifyWorker(process.argv[3]);}finally{if(process.connected)process.disconnect();}
  return;
 }
 const {app}=require('electron');
 app.disableHardwareAcceleration();
 app.on('window-all-closed',()=>{});
 const profile=await mkdtemp(join(tmpdir(),'scoreler-document-'));
 app.setPath('userData',profile);
 try{
  await app.whenReady();
  const {attachDocumentPdfRenderer}=await import('../electron/generated-document.js');
  const child=spawn(process.execPath,[__filename,'--worker',join(profile,'data')],{
   env:{...process.env,ELECTRON_RUN_AS_NODE:'1',INNO_DESKTOP:'1'},stdio:['ignore','inherit','inherit','ipc'],windowsHide:true,
  });
  attachDocumentPdfRenderer(child);
  const [code]=await once(child,'exit');
  assert.equal(code,0,'Document worker did not complete');
  const verified=await readFile(join(profile,'data','verification.json'));
  if(process.argv[2])await writeFile(process.argv[2],verified);
  else console.log(verified.toString());
 }finally{
  await rm(profile,{recursive:true,force:true,maxRetries:2}).catch(()=>{});
 }
 app.exit(0);
}

main().catch(error=>{console.error(error);if(process.versions.electron&&!process.env.ELECTRON_RUN_AS_NODE)require('electron').app.exit(1);else process.exitCode=1;});
