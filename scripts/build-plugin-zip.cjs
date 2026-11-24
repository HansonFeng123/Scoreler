const fs=require('node:fs'),p=require('node:path');
const {zipFiles}=require('../electron/plugin-zip.cjs');
if(require.main===module){const [source,output]=process.argv.slice(2);if(!source||!output)throw Error('Usage: node scripts/build-plugin-zip.cjs <plugin-folder> <output.zip>');const files={};for(const name of ['manifest.json','index.html','LICENSE','README.md'])if(fs.existsSync(p.join(source,name)))files[name]=fs.readFileSync(p.join(source,name));fs.writeFileSync(output,zipFiles(files));}
module.exports={zipFiles};
