import {stat} from 'node:fs/promises';
import {extname} from 'node:path';
import sharp from 'sharp';
import {screenshotDocument} from '../memory/l2/document-parser.js';
import {studyFileLimit} from '../shared/study-file-limits.js';
import {StudentError} from './store.js';

export async function studyPdfPage(path:string,page:number){
 if(extname(path).toLowerCase()!=='.pdf')throw new StudentError('Choose a PDF.');
 if(!Number.isSafeInteger(page)||page<1)throw new StudentError('Use a physical PDF page number, starting at 1.');
 const info=await stat(path);
 if(!info.isFile()||info.size>studyFileLimit(path))throw new StudentError('Choose a readable PDF within the study file size limit.');
 const [render]=await screenshotDocument(path,[page],{highResolution:true});
 if(!render)throw new StudentError('Page '+page+' is outside this PDF.');
 const data=await sharp(render.imageBuffer,{limitInputPixels:48_000_000}).flatten({background:'#fff'})
  .resize({width:2500,height:2900,fit:'inside',withoutEnlargement:true}).jpeg({quality:90}).toBuffer();
 return {type:'image' as const,mimeType:'image/jpeg',data:data.toString('base64')};
}
