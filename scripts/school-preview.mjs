import { createServer } from 'node:http';
import JSZip from 'jszip';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';

// This site exists only in the local preview. Its data is deliberately fictional.
export async function createSchoolPreview(preferredPort=3000, historyFile) {
  const base = '/student/classes/101/';
  const slides = async (title, body) => {
    const zip = new JSZip();
    zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/></Types>`);
    zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>`);
    zip.file('ppt/presentation.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst><p:sldSz cx="9144000" cy="5143500"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`);
    zip.file('ppt/_rels/presentation.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/></Relationships>`);
    zip.file('ppt/slides/slide1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/><p:sp><p:nvSpPr><p:cNvPr id="2" name="Content"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>${title}</a:t></a:r></a:p><a:p><a:r><a:t>${body}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`);
    // Keep identical slides byte-for-byte stable across preview restarts.
    for (const entry of Object.values(zip.files)) entry.date = new Date('2025-01-01T00:00:00Z');
    return zip.generateAsync({type:'nodebuffer'});
  };
  const day = (days) => {
    const value = new Date();
    value.setDate(value.getDate()+days);
    value.setHours(14,0,0,0);
    return value.toISOString();
  };
  const friday = (5-new Date().getDay()+7)%7+7;
  const tasks = [
    {tab:'core_tasks', id:1, title:'Economics exam', due:day(friday), category:'Summative'},
    {tab:'internal-assignments', id:2, title:'Market analysis IA', due:day(10), category:'Investigation'},
  ];
  const files = [
    {title:'Opportunity cost', data:await slides('Opportunity cost','The value of the next best alternative forgone.')},
    {title:'Production possibilities', data:await slides('Production possibilities','A point inside the frontier indicates unused resources.')},
  ];
  const classes = {
    '101': {name:'Economics', tasks, files},
    '102': {name:'Chemistry', tasks:[
      {tab:'core_tasks', id:1, title:'Chemical bonding quiz', due:day(6), category:'Formative'},
      {tab:'internal-assignments', id:2, title:'Reaction rates IA', due:day(12), category:'Investigation'},
    ], files:[{title:'Atomic structure', data:await slides('Atomic structure','Protons and neutrons form the nucleus.')}, {title:'Chemical bonding', data:await slides('Chemical bonding','Atoms form bonds through interactions between electrons.')} ]},
    '103': {name:'Physics', tasks:[
      {tab:'core_tasks', id:1, title:'Forces and motion exam', due:day(8), category:'Summative'},
      {tab:'internal-assignments', id:2, title:'Pendulum investigation IA', due:day(15), category:'Investigation'},
    ], files:[{title:'Newton laws', data:await slides('Newton laws','A net force produces acceleration.')}, {title:'Energy transfer', data:await slides('Energy transfer','Energy can be transferred between stores.')} ]},
  };
  const publishedDates=historyFile&&existsSync(historyFile)?JSON.parse(readFileSync(historyFile,'utf8')):[];
  let published=0;
  const publish=async due=>{
    published++;
    const id=100+published;
    const ia=published%2===0;
    tasks.push({tab:ia?'internal-assignments':'core_tasks',id,title:ia?'Research IA '+published:'Economics quiz '+published,due,category:ia?'Investigation':'Formative'});
    files.push({title:'Revision slide '+published,data:await slides('Revision '+published,'Explain how changes in demand affect price and quantity.')});
  };
  for(const date of publishedDates)await publish(date);
  let repeated=false;
  const server = createServer(async (req,res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const path = url.pathname;
    if(req.method==='POST' && path==='/repeat'){
      if(req.headers.origin && req.headers.origin!==`http://${req.headers.host}`){res.writeHead(403);res.end();return;}
      repeated=true;
      res.writeHead(303,{Location:base});res.end();return;
    }
    if (req.method === 'POST' && path === '/publish') {
      if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) {
        res.writeHead(403); res.end(); return;
      }
      const due=day(published+3);
      await publish(due);
      publishedDates.push(due);
      if(historyFile)writeFileSync(historyFile,JSON.stringify(publishedDates));
      res.writeHead(303,{Location:base}); res.end(); return;
    }
    if (req.method !== 'GET') { res.writeHead(405); res.end(); return; }
    if (path === '/101' || path === '/101/' || path === base.slice(0,-1)) {
      res.writeHead(302,{Location:base}); res.end(); return;
    }
    const classMatch = path.match(/^\/student\/classes\/(101|102|103)\/(.*)$/);
    const classId = classMatch?.[1] || '101';
    const lesson = classes[classId];
    const classBase = `/student/classes/${classId}/`;
    const card = item => `<article data-due-at="${item.due}"><a href="${classBase}${item.tab}/${item.id}">${item.title}</a> <span>${item.category} · Pending</span><time datetime="${item.due}">${new Date(item.due).toLocaleString()}</time></article>`;
    let body;
    const tab = classMatch ? classMatch[2].replace(/\/$/,'') : '';
    if (/^\/student\/classes\/(102|103)$/.test(path)) { res.writeHead(302,{Location:path+'/'}); res.end(); return; }
    if (path === '/student' || path === classBase) {
      body = `<p>Classes: ${Object.entries(classes).map(([id,c])=>`<a href="/student/classes/${id}/">${c.name}</a>`).join(' · ')}</p><p>This local test class contains fictional assignments and slides.</p><p>Class link: <code>http://127.0.0.1:${server.address().port}${classBase}</code></p><p>Publish an update, then choose Sync now in Scoreler. Each press adds a task or IA and a slide.</p>${classId === '101' ? `<form method="post" action="/publish"><button type="submit">Publish update (${published})</button></form><form method="post" action="/repeat"><button type="submit">Repeat the first slide under a second link</button></form>` : ''}`;
    } else if (['core_tasks','internal-assignments'].includes(tab)) {
      body = lesson.tasks.filter(item=>item.tab===tab).map(card).join('');
    } else if (tab === 'files') {
      body = lesson.files.map((file,index)=>`<article><a href="${classId === '101' ? '/downloads' : `/downloads/${classId}`}/${index}.pptx">${file.title}.pptx</a></article>`).join('');
      if(classId === '101' && repeated)body+='<article><a href="/downloads/repeated.pptx">Opportunity cost.pptx</a></article>';
    } else if (lesson.tasks.some(item=>`${item.tab}/${item.id}`===tab)) {
      const item = lesson.tasks.find(item=>`${item.tab}/${item.id}`===tab);
      body = `${card(item)}<p class="task-description">Use the class slides and explain your reasoning.</p>`;
    } else {
      if(path==='/downloads/repeated.pptx'&&repeated){
        res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.presentationml.presentation'});
        res.end(files[0].data);return;
      }
      const match = path.match(/^\/downloads\/(?:(102|103)\/)?(\d+)\.pptx$/);
      const file = match && classes[match[1] || '101'].files[Number(match[2])];
      if (!file) { res.writeHead(404); res.end(); return; }
      const etag = `"slide-${match[1] || '101'}-${match[2]}"`;
      if (req.headers['if-none-match'] === etag) { res.writeHead(304); res.end(); return; }
      res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.presentationml.presentation','Content-Length':file.data.length,etag});
      res.end(file.data); return;
    }
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
    res.end(`<!doctype html><meta charset="utf-8"><title>${lesson.name} · School preview</title><style>body{font:18px system-ui;max-width:800px;margin:60px auto;color:#183650}a{color:#1464ab}article,button{padding:16px;margin-top:12px}article{background:#edf5ff}time{display:block;margin-top:8px}nav{padding:16px 0}</style><h1>${lesson.name}</h1><nav><a href="${classBase}">Overview</a> · <a href="${classBase}core_tasks">Tasks</a> · <a href="${classBase}internal-assignments">IA</a> · <a href="${classBase}files">Files</a></nav><main>${body}</main>`);
  });
  const listen = port => new Promise((resolve,reject)=>{
    const onError = error => { server.off('listening',onListening); reject(error); };
    const onListening = () => { server.off('error',onError); resolve(); };
    server.once('error',onError); server.once('listening',onListening); server.listen(port,'127.0.0.1');
  });
  try { await listen(preferredPort); }
  catch (error) { if (error.code !== 'EADDRINUSE') throw error; await listen(0); }
  return {origin:`http://127.0.0.1:${server.address().port}`,server};
}
