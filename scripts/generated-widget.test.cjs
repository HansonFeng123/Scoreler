const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {buildGeneratedWidget,currentGeneratedWidget}=require('../electron/generated-widget.cjs');
const {createPlugins}=require('../electron/plugins.cjs');
const {unpack}=require('../electron/plugin-store.cjs');

const root=path.resolve(__dirname,'..');
const definitionJson=JSON.stringify({kind:'explainer',title:'Force and mass',equation:'F = ma',
  description:'</script><script>globalThis.injected=true</script>',
  inputs:[{id:'force',label:'Force',value:7,step:1,min:-20,max:20,unit:'N'},{id:'mass',label:'Mass',value:2,step:1,min:1,max:10,unit:'kg'}],
  results:[{label:'Acceleration',unit:'m/s²',expression:['/','force','mass']}],visual:{kind:'vector',result:0}});

test('generated widgets install and export through the same package validator as catalogue plugins',async t=>{
 const home=await fs.mkdtemp(path.join(os.tmpdir(),'scoreler-generated-widget-'));
 t.after(()=>fs.rm(home,{recursive:true,force:true}));
 const zip=path.join(home,'export.zip'),state=createPlugins({
  app:{getAppPath:()=>root,getPath:()=>home},getWindow:()=>null,
  dialog:{showSaveDialog:async()=>({canceled:false,filePath:zip})}
 });
 const saved=await state.action('save-widget',{definitionJson});
 assert.equal(saved.installed[0].origin,'generated');
 assert.equal(saved.installed[0].manifest.id,saved.id);
 assert.equal((await state.action('save-widget',{definitionJson})).installed.length,1);
 await state.action('enable',{id:saved.id,enabled:false});
 await assert.rejects(state.action('export-widget',{id:saved.id,owner:'../account'}),/GitHub username/);
 const receipt=await state.action('export-widget',{id:saved.id,owner:'StudentAuthor'});
 assert.match(receipt.sha256,/^[a-f0-9]{64}$/);
 const packageZip=await fs.readFile(zip),pkg=await unpack(packageZip,saved.appVersion);
 assert.equal(pkg.manifest.owner,'StudentAuthor');
 assert.equal(pkg.manifest.id,saved.id);
 assert.equal(pkg.manifest.apiVersion,1);
 assert.equal(pkg.manifest.widget,true);
 assert.deepEqual(pkg.manifest.permissions,[]);
 assert.ok(pkg.files.has('index.html'));
 assert.doesNotMatch(pkg.files.get('index.html').toString(),/<script>globalThis.injected=true/);
 assert.match(pkg.files.get('index.html').toString(),/\\u003c\/script\\u003e/);
 assert.equal(state.store.state()[saved.id].manifest.owner,'Scoreler-Local');
 assert.equal(state.store.state()[saved.id].enabled,false);
 await assert.rejects(buildGeneratedWidget(root,'{"kind":"explainer","inputs":[]}'),/Invalid study widget/);
});

test('older locally generated widgets use the current renderer with their original definition',async()=>{
 const built=await buildGeneratedWidget(root,definitionJson);
 const unpacked=await unpack(built.bytes,'1.4.5');
 const content=unpacked.files.get('index.html').toString();
 const definition=content.match(/const w = [^\r\n]+;/)[0];
 const legacy='<script>\n'+definition+'\nconst en = true;\n</script>';
 const pkg={origin:'generated',manifest:built.manifest,html:legacy};
 const rendered=await currentGeneratedWidget(pkg);
 assert.equal(rendered.manifest.id,built.manifest.id);
 assert.match(rendered.html,/explainer-layout/);
 assert.equal(pkg.html,legacy);
 assert.equal(await currentGeneratedWidget({...pkg,origin:'catalogue'}).then(value=>value.html),legacy);
 const changed={...pkg,html:legacy.replace('Force and mass','Different widget')};
 assert.equal(await currentGeneratedWidget(changed),changed);
});
