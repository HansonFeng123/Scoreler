import { test,expect } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { studentStore } from './store.js';
import { authorizeStudyFolder,waitForIndexing } from './library.js';
import { placeSchoolFile } from './school-files.js';

test('class workspace keeps original files and skips identical copies across repeated imports',async()=>{
 const root=mkdtempSync(join(tmpdir(),'scoreler-workspace-'));
 const dir=join(root,'data');
 const store=studentStore(dir);
 try{
  const target=join(root,'Economics');
  const source=join(root,'school-sync','files','school.test','Economics');
  mkdirSync(target);
  mkdirSync(source,{recursive:true});
  const folder=await authorizeStudyFolder(dir,target);
  const id='a'.repeat(64);
  const name='notes.txt';
  const upload=(body:string)=>{
   writeFileSync(join(source,id.slice(0,12)+'-'+name),body);
   return placeSchoolFile(dir,store,{host:'school.test',id,subject:'Economics',name,digest:createHash('sha256').update(body).digest('hex')});
  };
  const first=await upload('Original lesson');
  expect(first.folderId).toBe(folder.id);
  expect(await upload('Original lesson')).toEqual(first);
  const second=await upload('Revised lesson');
  expect(second.path).not.toBe(first.path);
  expect(readdirSync(target)).toHaveLength(2);
  expect(readFileSync(join(target,name),'utf8')).toBe('Original lesson');
  await waitForIndexing(dir);
 }finally{store.close();rmSync(root,{recursive:true,force:true});}
});

test('automatic placement creates a class folder once and reuses an existing nested folder or explicit workspace',async()=>{
 const root=mkdtempSync(join(tmpdir(),'scoreler-lessons-'));
 const dir=join(root,'data');
 const store=studentStore(dir);
 const upload=async(subject:string,name:string,workspaceId?:string)=>{
  const source=join(root,'school-sync','files','school.test',subject);
  mkdirSync(source,{recursive:true});
  const id=createHash('sha256').update(subject+name).digest('hex');
  const body=subject+' handout';
  writeFileSync(join(source,id.slice(0,12)+'-'+name),body);
  return placeSchoolFile(dir,store,{host:'school.test',id,subject,name,workspaceId,digest:createHash('sha256').update(body).digest('hex')});
 };
 try{
  const first=await upload('Physics','lab.txt');
  expect(await upload('Physics','lab.txt')).toEqual(first);
  expect((await upload('Physics','slides.txt')).folderId).toBe(first.folderId);
  const science=join(root,'Science');
  mkdirSync(join(science,'Grade 10','Chemistry'),{recursive:true});
  const folder=await authorizeStudyFolder(dir,science);
  expect(await upload('Chemistry','lab.txt')).toEqual({folderId:folder.id,path:'Grade 10/Chemistry/lab.txt'});
  expect(await upload('Economics','notes.txt',folder.id)).toEqual({folderId:folder.id,path:'notes.txt'});
  expect(store.list('folders')).toHaveLength(2);
  expect(readFileSync(join(science,'Grade 10','Chemistry','lab.txt'),'utf8')).toBe('Chemistry handout');
  await expect(upload('History','book.txt','missing')).rejects.toThrow('Reconnect');
  await waitForIndexing(dir);
 }finally{store.close();rmSync(root,{recursive:true,force:true});}
});
