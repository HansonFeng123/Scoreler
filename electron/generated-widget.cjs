const {createHash}=require('node:crypto');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {zipFiles}=require('./plugin-zip.cjs');

function creatorName(value){
 if(typeof value!=='string'||!/^[a-zA-Z0-9](?:[a-zA-Z0-9]|-(?=[a-zA-Z0-9])){0,38}$/.test(value))throw Error('Enter a valid GitHub username');
 return value;
}

async function buildGeneratedWidget(root,definitionJson){
 if(typeof definitionJson!=='string'||definitionJson.length>24000)throw Error('Invalid study widget definition');
 const shared=path.join(root,'apps','inno-agent','dist','shared');
 const {parseStudyWidget}=await import(pathToFileURL(path.join(shared,'study-widget.js')).href);
 const {studyWidgetPluginHtml}=await import(pathToFileURL(path.join(shared,'study-widget-view.js')).href);
 const widget=parseStudyWidget(JSON.parse(definitionJson));
 const digest=createHash('sha256').update(JSON.stringify(widget)).digest('hex');
 const manifest={
  id:'study-'+digest.slice(0,32),owner:'Scoreler-Local',name:widget.title,description:widget.description??'',
  version:'1.0.0',scoreler:{min:'1.3.1',max:'1.99.99'},permissions:[],entry:'index.html',apiVersion:1,widget:true,
  icon:widget.kind==='explainer'?'chart-line':'book-text'
 };
 return {manifest,bytes:zipFiles({'manifest.json':JSON.stringify(manifest,null,2),'index.html':studyWidgetPluginHtml(widget)})};
}

async function currentGeneratedWidget(pkg){
 if(pkg.origin!=='generated')return pkg;
 const definition=pkg.html.match(/\r?\nconst w = ([^\r\n]{1,150000});\r?\nconst en = /)?.[1];
 if(!definition)return pkg;
 try{
  const shared=path.join(__dirname,'..','apps','inno-agent','dist','shared');
  const {parseStudyWidget}=await import(pathToFileURL(path.join(shared,'study-widget.js')).href);
  const {studyWidgetPluginHtml}=await import(pathToFileURL(path.join(shared,'study-widget-view.js')).href);
  const widget=parseStudyWidget(JSON.parse(definition));
  const id='study-'+createHash('sha256').update(JSON.stringify(widget)).digest('hex').slice(0,32);
  return id===pkg.manifest.id?{...pkg,html:studyWidgetPluginHtml(widget)}:pkg;
 }catch{return pkg;}
}

function exportGeneratedWidget(pkg,owner){
 const manifest={...pkg.manifest,owner:creatorName(owner),widget:true};
 return zipFiles({'manifest.json':JSON.stringify(manifest,null,2),'index.html':pkg.html});
}

module.exports={buildGeneratedWidget,currentGeneratedWidget,exportGeneratedWidget,creatorName};
