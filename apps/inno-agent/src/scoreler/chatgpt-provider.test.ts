import {withChatGPTUserTurn} from './chatgpt-activity.js';
import {it,expect} from 'vitest';
import {studyRequest,streamChatGPT} from './chatgpt-provider.js';
import {fitChatGPTImages} from './chatgpt-image-budget.js';
import sharp from 'sharp';
it('sends instructions, study history, image input and namespaced local tool context without API credentials',()=>{
 const result=studyRequest('account-model',{systemPrompt:'Study instruction',messages:[{role:'user',content:[{type:'text',text:'Explain this'},{type:'image',mimeType:'image/png',data:'AAAA'}],timestamp:0},{role:'assistant',api:'scoreler-chatgpt',provider:'scoreler-chatgpt',model:'account-model',content:[{type:'toolCall',id:'call_1',name:'student_list',arguments:{}}],stopReason:'toolUse',timestamp:0,usage:{} as any},{role:'toolResult',toolCallId:'call_1',toolName:'student_list',content:[{type:'text',text:'Study material'}],isError:false,timestamp:0}],tools:[{name:'student_list',description:'List study notes',parameters:{type:'object',properties:{}} as any}]});
 expect(result.instructions).toBe('Study instruction');expect(result.tools?.[0]).toMatchObject({type:'namespace',name:'scoreler'});expect(result.input[0]).toMatchObject({role:'user',content:[{type:'input_text'},{type:'input_image'}]});expect(result.input[2]).toMatchObject({type:'function_call_output',call_id:'call_1',output:'Study material'});expect(JSON.stringify(result)).not.toMatch(/apiKey|authorization|refreshToken/);
});
it('includes a PDF tool’s image alongside its page citation in the ChatGPT follow-up',()=>{
 const request=studyRequest('fixture',{messages:[{role:'user',content:'Verify page two',timestamp:0},
  {role:'assistant',provider:'scoreler-chatgpt',api:'scoreler-chatgpt',model:'fixture',usage:{} as any,stopReason:'toolUse',timestamp:1,content:[{type:'toolCall',id:'call_pdf',name:'student_pdf_page',arguments:{page:2}}]},
  {role:'toolResult',toolCallId:'call_pdf',toolName:'student_pdf_page',content:[{type:'text',text:'Physical PDF page 2'},{type:'image',mimeType:'image/jpeg',data:'AA=='}],isError:false,timestamp:2}]});
 expect(request.input.at(-1)).toEqual({type:'function_call_output',call_id:'call_pdf',output:[
  {type:'input_text',text:'Physical PDF page 2'},{type:'input_image',detail:'high',image_url:'data:image/jpeg;base64,AA=='}]});
});
it('fails closed outside the private desktop transport',async()=>{
 const result=await streamChatGPT({api:'scoreler-chatgpt',provider:'scoreler-chatgpt',id:'test'} as any,{messages:[]}).result();expect(result.stopReason).toBe('error');expect(result.errorMessage).toMatch(/desktop app/);
});
it('fits an oversized conversation using smaller copies of old photos, preserving the originals and newest photo',async()=>{
 const png=await sharp({create:{width:240,height:120,channels:3,background:'#f2f2f2'}}).png().toBuffer();
 // PNG readers ignore trailing bytes, which makes a realistic size fixture
 // without allocating or decoding multiple full resolution images.
 const large=Buffer.concat([png,Buffer.alloc(4*1024*1024)]).toString('base64');
 const messages=Array.from({length:6},(_,timestamp)=>({
  role:'user' as const,timestamp,content:[
   {type:'text' as const,text:'Page '+timestamp},
   {type:'image' as const,mimeType:'image/png',data:timestamp===5?png.toString('base64'):large},
  ],
 }));
 const request=studyRequest('synthetic',{messages});
 const newest=(request.input.at(-1) as any).content[1].image_url;
 expect(Buffer.byteLength(JSON.stringify(request))).toBeGreaterThan(24*1024*1024);
 await fitChatGPTImages(request);
 const users=request.input as Array<{content:Array<{type:string;text?:string;image_url?:string}>}>;
 expect(Buffer.byteLength(JSON.stringify(request))).toBeLessThan(24*1024*1024);
 expect(users.map(user=>user.content[0].text)).toEqual(messages.map((_,i)=>'Page '+i));
 expect(users.every(user=>user.content[1].type==='input_image')).toBe(true);
 expect(users[0].content[1].image_url).toMatch(/^data:image\/jpeg;base64,/);
 expect(users.at(-1)?.content[1].image_url).toBe(newest);
 expect(messages[0].content[1]).toMatchObject({mimeType:'image/png',data:large});
});
it('streams a private desktop reply and returns a local study tool call to the agent',async()=>{
 const send=process.send,desktop=process.env.INNO_DESKTOP,existingListeners=process.listeners('message');
 try{process.env.INNO_DESKTOP='1';process.send=((request:any,callback:any)=>{
  expect(request.payload.userTurnId).toBe('synthetic-user-turn');callback?.(null);queueMicrotask(()=>{const deliver=(message:any)=>{for(const listener of process.listeners('message'))if(!existingListeners.includes(listener))listener(message,undefined);};deliver({type:'scoreler-chatgpt-reply',id:request.id,delta:'Checking notes'});deliver({type:'scoreler-chatgpt-reply',id:request.id,done:true,output:[{type:'function_call',namespace:'scoreler',name:'student_list',call_id:'call_1',arguments:'{}'}]});});return true;
 }) as any;
 const result=await withChatGPTUserTurn('synthetic-user-turn',()=>streamChatGPT({api:'scoreler-chatgpt',provider:'scoreler-chatgpt',id:'synthetic'} as any,{messages:[{role:'user',content:'List my notes',timestamp:0}],tools:[{name:'student_list',description:'List',parameters:{type:'object',properties:{}} as any}]}).result());
 expect(result.stopReason).toBe('toolUse');expect(result.content).toContainEqual({type:'toolCall',id:'call_1',name:'student_list',arguments:{}});
 }finally{process.send=send;if(desktop===undefined)delete process.env.INNO_DESKTOP;else process.env.INNO_DESKTOP=desktop;}
});
it('replays transcript instructions and tool additions/removals from the current Pi engine',()=>{
 const context:any={messages:[{role:'system',content:'Scoreler can create study notes.',toolsAdded:[{name:'student_note_create',description:'Create a note',parameters:{type:'object',properties:{}}},{name:'removed_tool',description:'Old tool',parameters:{type:'object',properties:{}}}],timestamp:0},{role:'user',content:'Save my note',timestamp:1},{role:'system',content:'Use the permanent note library.',toolsRemoved:[{name:'removed_tool'}],timestamp:2}]};
 const request=studyRequest('synthetic',context);expect(request.instructions).toContain('Scoreler can create study notes');expect(request.instructions).toContain('permanent note library');expect(request.tools?.[0].tools.map(t=>t.name)).toEqual(['student_note_create']);expect(request.input).toEqual([{role:'user',content:'Save my note'}]);
});
