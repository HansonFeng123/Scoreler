import {describe,expect,it} from 'vitest';
import {evaluateWidgetExpression,parseStudyWidget} from './study-widget.js';

const force={
  kind:'explainer',title:'Newton’s second law',equation:'F = ma',
  inputs:[
    {id:'force',label:'Net force',unit:'N',min:-20,max:20,step:1,value:7},
    {id:'mass',label:'Mass',unit:'kg',min:1,max:10,step:0.5,value:2}
  ],
  results:[{label:'Acceleration',unit:'m/s²',expression:['/','force','mass']}],
  visual:{kind:'vector',result:0}
};

describe('study widget contract',()=>{
  it('validates the force app and recalculates from the slider values',()=>{
    const spec=parseStudyWidget(force);
    if(spec.kind!=='explainer')throw Error('Expected explainer');
    const formula=spec.results[0]!.expression;
    expect(evaluateWidgetExpression(formula,{force:7,mass:2})).toBe(3.5);
    expect(evaluateWidgetExpression(formula,{force:-12,mass:4})).toBe(-3);
    expect(evaluateWidgetExpression(formula,{force:0,mass:0})).toBeNaN();
    expect(spec.visual).toEqual({kind:'vector',result:0});
    expect(parseStudyWidget({...force,visual:{kind:'graph',input:'mass',result:0}})).toHaveProperty('visual.input','mass');
  });

  it('preserves bilingual comparison card data',()=>{
    const widget=parseStudyWidget({kind:'comparison',title:'降温方法',items:[
      {title:'风扇',summary:'促进空气流通。',tag:'基准',details:['耗电量较低']},
      {title:'喷雾',summary:'利用蒸发降低体感温度。'}
    ]});
    expect(widget).toHaveProperty('items.0.tag','基准');
    expect(widget).toHaveProperty('items.1.title','喷雾');
  });

  it('allows validated colors and discrete controls without accepting injected CSS',()=>{
    const colored={...force,accent:'#2966B8',inputs:[{...force.inputs[0],control:'discrete'},force.inputs[1]],
      results:[{...force.results[0],accent:'#168572'}]};
    expect(parseStudyWidget(colored)).toMatchObject({accent:'#2966b8',inputs:[{control:'discrete'},{}],results:[{accent:'#168572'}]});
    expect(()=>parseStudyWidget({...force,accent:'url(https://example.test)'})).toThrow(/accent color/);
    expect(()=>parseStudyWidget({...force,results:[{...force.results[0],accent:'var(--override)'}]})).toThrow(/accent color/);
  });

  it('rejects unsupported operations, duplicate inputs, and invalid bounds',()=>{
    const withExpression=(expression:unknown)=>({...force,results:[{...force.results[0],expression}]});
    for(const invalid of [
      {...force,presets:[{label:'Bad preset',values:[{input:'other',value:0}]}]},
      {...force,inputs:[{...force.inputs[0],units:[{unit:'kN',scale:0}]},force.inputs[1]]},
      {...force,html:'<script>alert(1)</script>'},
      {...force,visual:{kind:'graph',input:'other',result:0}},
      {...force,visual:{kind:'vector',result:2}},
      {...force,inputs:[force.inputs[0],force.inputs[0]]},
      {...force,inputs:[{...force.inputs[0],step:1e-9},force.inputs[1]]},
      withExpression(['eval','force']),withExpression(['+','missing',0]),
      withExpression(['sin',Infinity]),withExpression(['sin','force',0]),
      withExpression('constructor')
    ])expect(()=>parseStudyWidget(invalid)).toThrow(/Invalid study widget/);
  });
});
