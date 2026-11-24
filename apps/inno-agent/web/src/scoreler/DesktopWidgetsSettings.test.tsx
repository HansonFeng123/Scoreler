import {act,cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {DesktopWidgetsSettings} from './DesktopWidgetsSettings.js';

afterEach(()=>{cleanup();delete window.scorelerDesktop;});
it('changes each widget independently and reflects changes from its own window',async()=>{
  let receive:(value:DesktopWidgetLayout)=>void=()=>{};
  let layout={upcoming:{visible:false,pinned:true},reminders:{visible:false,pinned:true}};
  const api=vi.fn(async(action:string,value?:{id:DesktopWidgetId;patch:DesktopWidgetPatch})=>{
    if(action==='set'&&value)layout={...layout,[value.id]:{...layout[value.id],...value.patch}};
    return layout;
  });
  const unsubscribe=vi.fn();
  window.scorelerDesktop={desktopWidgets:api,onDesktopWidgetSettings:(fn:typeof receive)=>{receive=fn;return unsubscribe;}} as unknown as Window['scorelerDesktop'];
  const {unmount}=render(<DesktopWidgetsSettings en notice={vi.fn()}/>);
  const upcoming=within(await screen.findByRole('group',{name:'Upcoming tasks'}));
  const reminders=within(screen.getByRole('group',{name:'Reminders'}));
  fireEvent.click(upcoming.getByRole('checkbox',{name:'Show on desktop'}));
  await waitFor(()=>expect((upcoming.getByRole('checkbox',{name:'Show on desktop'}) as HTMLInputElement).checked).toBe(true));
  expect((reminders.getByRole('checkbox',{name:'Show on desktop'}) as HTMLInputElement).checked).toBe(false);
  fireEvent.click(upcoming.getByRole('checkbox',{name:'Always on top'}));
  await waitFor(()=>expect((upcoming.getByRole('checkbox',{name:'Always on top'}) as HTMLInputElement).checked).toBe(false));
  expect(api).toHaveBeenCalledWith('set',{id:'upcoming',patch:{pinned:false}});
  act(()=>receive({...layout,upcoming:{...layout.upcoming,visible:false}}));
  await waitFor(()=>expect((upcoming.getByRole('checkbox',{name:'Show on desktop'}) as HTMLInputElement).checked).toBe(false));
  fireEvent.click(reminders.getByRole('button',{name:'Reset size and position'}));
  await waitFor(()=>expect(api).toHaveBeenCalledWith('set',{id:'reminders',patch:{resetPosition:true}}));
  unmount();
  expect(unsubscribe).toHaveBeenCalledOnce();
});
