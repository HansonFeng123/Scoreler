import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {ChatPluginDownloads,Plugins,type PluginDownload} from './Plugins.js';
import {useState} from 'react';
import {ChatStudyWidgets} from './ChatStudyWidgets.js';

const widget={
  kind:'explainer',title:'Newton’s second law',equation:'F = ma',
  inputs:[
    {id:'force',label:'Net force',unit:'N',min:-20,max:20,step:1,value:7},
    {id:'mass',label:'Mass',unit:'kg',min:1,max:10,step:0.5,value:2}
  ],
  results:[{label:'Acceleration',unit:'m/s²',expression:['/','force','mass']}]
};
const tool=(value:unknown)=>({
  toolName:'student_study_widget',toolCallId:'study-widget',args:{},
  result:{content:[{type:'text',text:JSON.stringify({widget:value})}]}
});
afterEach(cleanup);

it('starts the requested catalog download from chat and presents installation review',async()=>{
  const entry={id:'graphing-calculator',version:'1.0.0',name:'Graphing calculator'};
  const review={manifest:{...entry,owner:'Scoreler',scoreler:{min:'1.0.0',max:'2.0.0'}},token:'review-token'};
  const api=vi.fn(async(action:string)=>action==='review'?review:{catalogue:[],installed:[],appVersion:'1.4.7'});
  window.scorelerDesktop={plugins:api} as unknown as Window['scorelerDesktop'];
  function Harness(){
    const [download,setDownload]=useState<PluginDownload>();
    return download?<Plugins en notice={()=>{}} download={download}/>:<ChatPluginDownloads en open={setDownload} tools={[{
      ...tool({}),toolName:'student_plugin_download',result:{pluginDownload:entry},
    }]}/>;
  }
  try{
    render(<Harness/>);
    expect(api).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Download Graphing calculator'}));
    await screen.findByRole('heading',{name:'Review before installing'});
    expect(api).toHaveBeenCalledWith('review',{id:entry.id,version:entry.version});
    expect(api.mock.calls.some(([action])=>action==='install')).toBe(false);
  }finally{delete window.scorelerDesktop;}
});

it('renders interactive output inline and keeps its state across a restored tool record and later text updates',()=>{
  const {rerender}=render(<ChatStudyWidgets en tools={[tool(widget)]}/>);
  expect(screen.getByRole('heading',{name:widget.title})).toBeTruthy();
  expect(screen.getByText('3.5 m/s²')).toBeTruthy();
  fireEvent.input(screen.getByRole('slider',{name:'Net force (N)'}),{target:{value:'12'}});
  expect(screen.getByText('6 m/s²')).toBeTruthy();
  rerender(<ChatStudyWidgets en tools={[tool(widget)]}/>);
  expect(screen.getByText('6 m/s²')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'Reset values'}));
  expect(screen.getByText('3.5 m/s²')).toBeTruthy();
});

it('switches units without changing the quantity and applies a scenario in either display unit',()=>{
  const {container}=render(<ChatStudyWidgets en tools={[tool({kind:'explainer',title:'Ideal gas',inputs:[
    {id:'temperature',label:'Temperature',unit:'°C',min:-50,max:100,step:1,value:25,units:[{unit:'K',scale:1,offset:273.15}]},
    {id:'pressure',label:'Pressure',unit:'atm',min:.5,max:3,step:.5,value:1,units:[{unit:'kPa',scale:101.325}]}
  ],results:[{label:'Volume',unit:'L',expression:['/',['*',.08206,['+','temperature',273.15]],'pressure']}],
  visual:{kind:'graph',input:'temperature',result:0},presets:[{label:'Double pressure',values:[{input:'pressure',value:2}]}]})]}/>);
  const output=container.querySelector('output strong')!;
  const initial=Number.parseFloat(output.textContent!);
  fireEvent.click(screen.getByRole('button',{name:'K'}));
  fireEvent.click(screen.getByRole('button',{name:'kPa'}));
  const temperature=screen.getByRole('spinbutton',{name:'Temperature (K)'}) as HTMLInputElement;
  const pressure=screen.getByRole('spinbutton',{name:'Pressure (kPa)'}) as HTMLInputElement;
  expect(temperature.valueAsNumber).toBe(298.15);
  expect(pressure.valueAsNumber).toBe(101.325);
  expect(container.querySelector('.plot-x-label')?.textContent).toBe('Temperature (K)');
  expect(Number.parseFloat(output.textContent!)).toBe(initial);
  fireEvent.click(screen.getByRole('button',{name:'Double pressure'}));
  expect(pressure.valueAsNumber).toBe(202.65);
  expect(Number.parseFloat(output.textContent!)).toBeCloseTo(initial/2,4);
  fireEvent.input(pressure,{target:{value:'101.325'}});
  expect(Number.parseFloat(output.textContent!)).toBe(initial);
});

it('displays Chinese comparison cards as text and does not interpret model HTML',()=>{
  const summary='<img src="https://example.test/track" onerror="alert(1)">';
  const {container}=render(<ChatStudyWidgets en={false} tools={[tool({kind:'comparison',title:'降温技术',items:[
    {title:'风扇',summary,tag:'基准'},
    {title:'喷雾',summary:'蒸发冷却'}
  ]})]}/>);
  expect(screen.getByRole('heading',{name:'降温技术'})).toBeTruthy();
  expect(screen.getByText(summary)).toBeTruthy();
  expect(container.querySelector('img')).toBeNull();
});

it('omits incomplete and failed tool records',()=>{
  const {container}=render(<ChatStudyWidgets en tools={[tool({kind:'unknown'}),{...tool(widget),isError:true}]}/>);
  expect(container.firstChild).toBeNull();
});

it('installs the widget only after the user uses Save to Toolbox',async()=>{
  const saved={enabled:true,manifest:{id:'study-newton',name:'Newton’s second law',description:'',version:'1.0.0'}};
  const save=vi.fn(async()=>({id:saved.manifest.id,installed:[saved]}));
  window.scorelerDesktop={plugins:save} as unknown as Window['scorelerDesktop'];
  try {
    const onSaved=vi.fn();
    render(<ChatStudyWidgets tools={[tool(widget)]} en onSaved={onSaved}/>);
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button',{name:'Save to Toolbox'}));
    await screen.findByRole('button',{name:'Saved to Toolbox'});
    expect(save).toHaveBeenCalledOnce();
    expect(save).toHaveBeenCalledWith('save-widget',expect.objectContaining({definitionJson:expect.stringContaining('Newton')}));
    expect(onSaved).toHaveBeenCalledWith([saved]);
  } finally { delete window.scorelerDesktop; }
});

it('keeps the force graph scale and changes the slope when mass is typed or dragged',()=>{
  const {container}=render(<ChatStudyWidgets en tools={[tool({
    ...widget,accent:'#2966B8',results:[{...widget.results[0],accent:'#168572'}],
    visual:{kind:'graph',input:'force',result:0},
  })]}/>);
  const graph=container.querySelector('figure')!;
  expect(graph.textContent).toContain('Acceleration (m/s²)');
  expect(graph.textContent).toContain('Net force (N)');
  expect(graph.style.getPropertyValue('--result-accent')).toBe('#168572');
  const before=graph.querySelector('.plot-current')!.getAttribute('d');
  const ticks=()=>[...graph.querySelectorAll('.plot-tick')].map(label=>label.textContent);
  const baselineTicks=ticks();
  const input=screen.getByRole('spinbutton',{name:'Mass (kg)'}) as HTMLInputElement;
  const slider=screen.getByRole('slider',{name:'Mass (kg)'}) as HTMLInputElement;
  expect(slider.step).toBe('any');
  fireEvent.input(input,{target:{value:'4'}});
  expect(slider.valueAsNumber).toBe(4);
  expect(screen.getByText('1.75 m/s²')).toBeTruthy();
  expect(graph.querySelector('.plot-current')!.getAttribute('d')).not.toBe(before);
  expect(graph.querySelector('.plot-reference')!.getAttribute('d')).toBe(before);
  expect(ticks()).toEqual(baselineTicks);
  fireEvent.input(slider,{target:{value:'2.375'}});
  expect(input.valueAsNumber).toBe(2.375);
  expect(screen.getByText('2.94737 m/s²')).toBeTruthy();
  fireEvent.input(input,{target:{value:''}});
  fireEvent.blur(input);
  expect(input.valueAsNumber).toBe(2.375);
  fireEvent.input(input,{target:{value:'-1'}});
  fireEvent.blur(input);
  expect(input.valueAsNumber).toBe(1);
  fireEvent.click(screen.getByRole('button',{name:'Reset values'}));
  expect(input.valueAsNumber).toBe(2);
  expect(graph.querySelector('.plot-reference')).toBeNull();
  expect(graph.querySelector('.plot-current')!.getAttribute('d')).toBe(before);
});

it('preserves discrete input when the model explicitly asks for countable steps',()=>{
  render(<ChatStudyWidgets en tools={[tool({
    ...widget,inputs:[{...widget.inputs[0],control:'discrete'},widget.inputs[1]],
  })]}/>);
  const slider=screen.getByRole('slider',{name:'Net force (N)'}) as HTMLInputElement;
  const input=screen.getByRole('spinbutton',{name:'Net force (N)'}) as HTMLInputElement;
  expect(slider.step).toBe('1');
  fireEvent.input(input,{target:{value:'3.6'}});
  expect(slider.valueAsNumber).toBe(7);
  fireEvent.blur(input);
  expect(slider.valueAsNumber).toBe(4);
});
