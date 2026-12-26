import React from 'react';import {it,expect,vi,afterEach} from 'vitest';import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react';import {ModelPicker} from './ModelPicker.js';import {ProviderSettings} from './ProviderSettings.js';import {getSettings,switchBackendModel,upsertProvider} from '../api/settings.js';const model=(id:string)=>({id,name:id,input:['text'],reasoning:false,contextWindow:8192,maxTokens:2048});const config:any={defaultProvider:'cloud',defaultModel:'a',providers:{cloud:{baseUrl:'https://example.com/v1',api:'openai-completions',apiKey:'MASKED',models:[model('a'),model('b')]},ollama:{baseUrl:'http://127.0.0.1:11434/v1',models:[model('openbmb/minicpm-v4.7:1b')]}}};vi.mock('../api/settings.js',()=>({getSettings:vi.fn(),switchBackendModel:vi.fn(),upsertProvider:vi.fn(),probeProviderModels:vi.fn()}));afterEach(()=>{cleanup();vi.clearAllMocks();});
it('switches model from the composer without changing provider credentials',async()=>{vi.mocked(getSettings).mockResolvedValue(config);vi.mocked(switchBackendModel).mockResolvedValue({defaultProvider:'ollama',defaultModel:'openbmb/minicpm-v4.7:1b'});render(<ModelPicker en disabled={false} notice={vi.fn()}/>);const select=await screen.findByRole('combobox',{name:'Chat model'});await waitFor(()=>expect((select as HTMLSelectElement).disabled).toBe(false));fireEvent.change(select,{target:{value:JSON.stringify(['ollama','openbmb/minicpm-v4.7:1b'])}});await waitFor(()=>expect(switchBackendModel).toHaveBeenCalledWith('ollama','openbmb/minicpm-v4.7:1b'));expect(upsertProvider).not.toHaveBeenCalled();});
it('preserves saved keys and other models, and allows key replacement without exposing the saved key',async()=>{vi.mocked(getSettings).mockResolvedValue(config);vi.mocked(upsertProvider).mockResolvedValue(config);render(<ProviderSettings en notice={vi.fn()}/>);await waitFor(()=>expect((screen.getByLabelText('Provider ID') as HTMLInputElement).value).toBe('cloud'));expect((screen.getByLabelText('Provider API key') as HTMLInputElement).value).toBe('');fireEvent.click(screen.getByRole('button',{name:'Save provider'}));await waitFor(()=>expect(upsertProvider).toHaveBeenCalled());let payload=vi.mocked(upsertProvider).mock.calls[0][0];expect(payload.providerId).toBe('cloud');expect(payload.preserveApiKey).toBe(true);expect(payload.apiKey).toBe('');expect(payload.models.map(m=>m.id).sort()).toEqual(['a','b']);await waitFor(()=>expect(screen.getByRole('button',{name:'Save provider'})).toBeTruthy());fireEvent.change(screen.getByLabelText('Provider API key'),{target:{value:'replacement'}});fireEvent.click(screen.getByRole('button',{name:'Save provider'}));await waitFor(()=>expect(upsertProvider).toHaveBeenCalledTimes(2));payload=vi.mocked(upsertProvider).mock.calls[1][0];expect(payload.apiKey).toBe('replacement');expect(payload.preserveApiKey).toBe(false);});

it('adds a separate provider while leaving existing provider settings untouched',async()=>{vi.mocked(getSettings).mockResolvedValue(config);vi.mocked(upsertProvider).mockResolvedValue(config);render(<ProviderSettings en notice={vi.fn()}/>);await waitFor(()=>expect((screen.getByLabelText('Provider ID') as HTMLInputElement).value).toBe('cloud'));fireEvent.click(screen.getByRole('button',{name:'Add provider'}));fireEvent.change(screen.getByLabelText('Provider ID'),{target:{value:'another-provider'}});fireEvent.change(screen.getByLabelText('Model ID'),{target:{value:'new-model'}});fireEvent.change(screen.getByLabelText('Provider API key'),{target:{value:'new-key'}});fireEvent.click(screen.getByRole('button',{name:'Save provider'}));await waitFor(()=>expect(upsertProvider).toHaveBeenCalled());const payload=vi.mocked(upsertProvider).mock.calls[0][0];expect(payload.providerId).toBe('another-provider');expect(payload.models.map(m=>m.id)).toEqual(['new-model']);expect(payload.makeDefault).toBe(false);expect(config.providers.cloud.models).toHaveLength(2);});

import {SchoolSyncSettings} from './SchoolSyncSettings.js';

it('shows the chat catalog after a provider save and saves an independent routine model', async()=>{
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({name:''})));
 const initial={url:'https://school.example/student',classes:[]};
 const sync=vi.fn().mockResolvedValue(initial);
 vi.stubGlobal('scorelerDesktop',{schoolSync:sync});
 try {
  vi.mocked(getSettings).mockResolvedValueOnce({...config,providers:{}}).mockResolvedValue(config);
  render(<SchoolSyncSettings en notice={vi.fn()}/>);
  await screen.findByRole('button',{name:'Add a model'});
  const panel=screen.getByRole('heading',{name:'Personal Agent'}).closest('section');
  expect(panel?.contains(screen.getByRole('heading',{name:'School Sync'}))).toBe(true);
  expect(screen.queryByRole('combobox')).toBeNull();
  window.dispatchEvent(new Event('scoreler-model-changed'));
  const picker=await screen.findByRole('combobox',{name:'Personal Agent model'});
  expect(screen.getByRole('option',{name:'b (cloud)'})).toBeTruthy();
  expect(screen.getByRole('option',{name:/ollama/})).toBeTruthy();
  fireEvent.change(picker,{target:{value:'1'}});
  fireEvent.click(screen.getByRole('button',{name:'Save'}));
  await waitFor(()=>expect(sync).toHaveBeenCalledWith('save',{...initial,model:{provider:'cloud',modelId:'b'}}));
  expect(switchBackendModel).not.toHaveBeenCalled();
 } finally {vi.unstubAllGlobals();}
});
