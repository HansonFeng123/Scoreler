import {it,expect,vi,afterEach} from 'vitest';import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';
import {ChatHistory} from './ChatHistory.js';import {apiFetch} from '../api/client.js';vi.mock('../api/client.js',()=>({apiFetch:vi.fn(async()=>({}))}));
Object.defineProperty(HTMLDialogElement.prototype,'showModal',{configurable:true,value:function(){this.setAttribute('open','');}});
Object.defineProperty(HTMLDialogElement.prototype,'close',{configurable:true,value:function(){this.removeAttribute('open');}});
afterEach(()=>{cleanup();vi.clearAllMocks();});
it('opens a context menu, requires confirmation, and deletes only the chosen conversation',async()=>{const deleted=vi.fn();render(<ChatHistory en busy={false} selected="one" sessions={[{id:'one',name:'Example conversation'} as any]} open={vi.fn()} deleted={deleted} notice={vi.fn()}/>);fireEvent.contextMenu(screen.getByText('Example conversation'),{clientX:300,clientY:100});fireEvent.click(screen.getByRole('menuitem',{name:'Delete conversation'}));expect(apiFetch).not.toHaveBeenCalled();expect(screen.getByText(/Saved study materials, notes and videos remain/)).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'Delete'}));await waitFor(()=>expect(deleted).toHaveBeenCalledWith('one'));expect(apiFetch).toHaveBeenCalledWith('/api/sessions/one?preserveWorkspace=true',{method:'DELETE'});});
it('does not delete a conversation if confirmation is cancelled',()=>{render(<ChatHistory en busy={false} selected={null} sessions={[{id:'two',name:'Keep me'} as any]} open={vi.fn()} deleted={vi.fn()} notice={vi.fn()}/>);fireEvent.contextMenu(screen.getByText('Keep me'));fireEvent.click(screen.getByRole('menuitem'));fireEvent.click(screen.getByRole('button',{name:'Cancel'}));expect(apiFetch).not.toHaveBeenCalled();});

it('pins the renamed agent above the full chat history without duplicating it',()=>{
 const open=vi.fn();
 const sessions=Array.from({length:25},(_,i)=>({id:String(i),name:'Chat '+i}));
 render(<ChatHistory en busy={false} selected="agent" sessions={[...sessions,{id:'agent',name:'Mira',personalAgent:true}] as any} open={open} deleted={vi.fn()} notice={vi.fn()}/>);
 const buttons=screen.getAllByRole('button');
 expect(buttons).toHaveLength(26);
 expect(buttons[0].textContent).toBe('Mira');
 expect(buttons[0].className).toBe('selected');
 fireEvent.click(buttons[0]);
 expect(open).toHaveBeenCalledWith('agent');
});
