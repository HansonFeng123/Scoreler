import {cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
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
