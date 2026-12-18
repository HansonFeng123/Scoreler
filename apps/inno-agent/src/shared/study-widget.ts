const unaryOperations = ['abs','sqrt','sin','cos','tan','log','exp','neg'] as const;
const binaryOperations = ['+','-','*','/','^','min','max'] as const;
type UnaryOperation = typeof unaryOperations[number];
type BinaryOperation = typeof binaryOperations[number];
export type WidgetExpression = number | string | [UnaryOperation,WidgetExpression] | [BinaryOperation,WidgetExpression,WidgetExpression];
type WidgetUnit = {unit:string;scale:number;offset:number};
type WidgetPreset = {label:string;values:{input:string;value:number}[]};
type WidgetInput = {id:string;label:string;unit?:string;min:number;max:number;step:number;value:number;control?:'discrete';units?:WidgetUnit[]};
type WidgetResult = {label:string;unit?:string;expression:WidgetExpression;accent?:string};
type ComparisonItem = {title:string;summary:string;tag?:string;details?:string[]};
export type StudyWidget =
  | {kind:'comparison';title:string;description?:string;accent?:string;items:ComparisonItem[]}
  | {kind:'explainer';title:string;description?:string;accent?:string;equation?:string;inputs:WidgetInput[];results:WidgetResult[];
      presets?:WidgetPreset[];visual?:{kind:'graph';input:string;result:number}|{kind:'vector';result:number}};

export const MAX_WIDGET_JSON = 24000;
const safeKey = /^[a-z][a-z0-9_]{0,23}$/;
const reserved = new Set(['constructor','prototype']);

function invalid(field:string):never {
  throw Error('Invalid study widget '+field);
}
function record(value:unknown,fields:string[],field:string):Record<string,unknown> {
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!fields.includes(key)))return invalid(field);
  return value as Record<string,unknown>;
}
function text(value:unknown,max:number,field:string):string {
  if(typeof value!=='string'||!value.trim()||value.length>max)return invalid(field);
  return value.trim();
}
function optional(value:unknown,max:number,field:string) {
  return value===undefined?undefined:text(value,max,field);
}
function optionalAccent(value:unknown):string|undefined {
  if(value===undefined)return undefined;
  if(typeof value!=='string'||!/^#[0-9a-f]{6}$/i.test(value))return invalid('accent color');
  return value.toLowerCase();
}
function number(value:unknown,min:number,max:number,field:string):number {
  if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)return invalid(field);
  return value;
}
function list(value:unknown,min:number,max:number,field:string):unknown[] {
  if(!Array.isArray(value)||value.length<min||value.length>max)return invalid(field);
  return value;
}
function expression(value:unknown,keys:Set<string>,depth=0):WidgetExpression {
  if(depth>9)return invalid('expression depth');
  if(typeof value==='number')return number(value,-1e12,1e12,'constant');
  if(typeof value==='string'&&keys.has(value))return value;
  if(Array.isArray(value)){
    if(value.length===2&&unaryOperations.includes(value[0]))return [value[0],expression(value[1],keys,depth+1)];
    if(value.length===3&&binaryOperations.includes(value[0]))return [value[0],expression(value[1],keys,depth+1),expression(value[2],keys,depth+1)];
  }
  return invalid('expression');
}

export function parseStudyWidget(value:unknown):StudyWidget {
  const raw=record(value,['kind','title','description','accent','items','equation','inputs','results','visual','presets'],'definition');
  const title=text(raw.title,80,'title'),description=optional(raw.description,500,'description');
  const accent=optionalAccent(raw.accent);
  if(raw.kind==='comparison'){
    record(raw,['kind','title','description','accent','items'],'comparison');
    const items=list(raw.items,2,12,'items').map(candidate=>{
      const item=record(candidate,['title','summary','tag','details'],'comparison item');
      return {title:text(item.title,100,'item title'),summary:text(item.summary,500,'summary'),tag:optional(item.tag,40,'tag'),
        details:item.details===undefined?undefined:list(item.details,1,6,'details').map(value=>text(value,240,'detail'))};
    });
    return {kind:'comparison',title,description,...(accent?{accent}:{}),items};
  }
  if(raw.kind!=='explainer')return invalid('kind');
  record(raw,['kind','title','description','accent','equation','inputs','results','visual','presets'],'explainer');
  const inputs=list(raw.inputs,1,6,'inputs').map<WidgetInput>(candidate=>{
    const item=record(candidate,['id','label','unit','min','max','step','value','control','units'],'input');
    if(typeof item.id!=='string'||!safeKey.test(item.id)||reserved.has(item.id))return invalid('input identifier');
    const min=number(item.min,-1e9,1e9,'minimum'),max=number(item.max,-1e9,1e9,'maximum');
    if(max<=min)return invalid('input range');
    const value=number(item.value,min,max,'input value'),step=number(item.step,1e-9,max-min,'input step');
    const steps=(value-min)/step;
    if((max-min)/step>10000||Math.abs(steps-Math.round(steps))>1e-7)return invalid('input step alignment');
    const control=item.control;
    if(control!==undefined&&control!=='discrete')return invalid('input control');
    const unit=optional(item.unit,20,'input unit');
    const units=item.units===undefined?undefined:list(item.units,1,4,'alternate units').map(candidate=>{
      const option=record(candidate,['unit','scale','offset'],'alternate unit');
      return {unit:text(option.unit,20,'unit symbol'),scale:number(option.scale,1e-9,1e9,'unit scale'),offset:option.offset===undefined?0:number(option.offset,-1e9,1e9,'unit offset')};
    });
    if(units&&(!unit||control==='discrete'||new Set([unit,...units.map(option=>option.unit)]).size!==units.length+1||units.some(option=>min*option.scale+option.offset>=max*option.scale+option.offset)))return invalid('input units');
    return {id:item.id,...(units?{units}:{}),...(control==='discrete'?{control}:{}),label:text(item.label,70,'input label'),unit,min,max,step,value};
  });
  const keys=new Set(inputs.map(input=>input.id));
  if(keys.size!==inputs.length)return invalid('duplicate input');
  const results=list(raw.results,1,5,'results').map(candidate=>{
    const item=record(candidate,['label','unit','expression','accent'],'result');
    const accent=optionalAccent(item.accent);
    return {...(accent?{accent}:{}),label:text(item.label,70,'result label'),unit:optional(item.unit,20,'result unit'),expression:expression(item.expression,keys)};
  });
  const widget:Extract<StudyWidget,{kind:'explainer'}>={kind:'explainer',title,description,...(accent?{accent}:{}),equation:optional(raw.equation,160,'equation'),inputs,results};
  if(raw.presets!==undefined){
    widget.presets=list(raw.presets,1,6,'presets').map(candidate=>{
      const preset=record(candidate,['label','values'],'preset');
      const seen=new Set<string>();
      const values=list(preset.values,1,inputs.length,'preset values').map(candidate=>{
        const entry=record(candidate,['input','value'],'preset value');
        const input=inputs.find(item=>item.id===entry.input);
        if(!input||seen.has(input.id))return invalid('preset input');
        seen.add(input.id);
        const value=number(entry.value,input.min,input.max,'preset value');
        const steps=(value-input.min)/input.step;
        if(input.control==='discrete'&&Math.abs(steps-Math.round(steps))>1e-7)return invalid('preset step');
        return {input:input.id,value};
      });
      return {label:text(preset.label,45,'button label'),values};
    });
  }
  if(raw.visual!==undefined){
    const chart=record(raw.visual,['kind','input','result'],'visual');
    const result=number(chart.result,0,results.length-1,'visual result');
    if(!Number.isInteger(result))return invalid('visual result index');
    if(chart.kind==='graph'&&typeof chart.input==='string'&&keys.has(chart.input))widget.visual={kind:'graph',input:chart.input,result};
    else if(chart.kind==='vector'&&chart.input===undefined)widget.visual={kind:'vector',result};
    else return invalid('visual kind or input');
  }
  return widget;
}

// Kept free of imports so a standard offline plugin can use exactly the same evaluator.
export function evaluateWidgetExpression(expr:WidgetExpression,values:Record<string,number>):number {
  if(typeof expr==='number')return expr;
  if(typeof expr==='string')return values[expr]??NaN;
  const a=evaluateWidgetExpression(expr[1],values);
  if(expr.length===2){
    switch(expr[0]){
      case 'abs': return Math.abs(a);
      case 'sqrt': return Math.sqrt(a);
      case 'sin': return Math.sin(a);
      case 'cos': return Math.cos(a);
      case 'tan': return Math.tan(a);
      case 'log': return Math.log(a);
      case 'exp': return Math.exp(a);
      case 'neg': return -a;
    }
  }
  const b=evaluateWidgetExpression(expr[2],values);
  switch(expr[0]){
    case '+': return a+b;
    case '-': return a-b;
    case '*': return a*b;
    case '/': return a/b;
    case '^': return a**b;
    case 'min': return Math.min(a,b);
    case 'max': return Math.max(a,b);
  }
}

export const PROACTIVE_STUDY_WIDGET_PROMPT = 'When the student asks for an explanation, create one inline interactive study widget in the same reply if changing an input or comparing cases makes the concept easier to understand. Do not wait for an explicit tool request. If the student asks for buttons or unit switching in a previous widget, generate an updated widget using validated unit or preset buttons. For example, when asked to explain F = ma, call student_study_widget with force and mass controls and an acceleration graph, then explain the relationship and suggest one experiment. For simple definitions, quick facts, or a request for text only, skip the widget. Showing a widget in chat does not save it to Toolbox.';

export const STUDY_WIDGET_HELP = [
  'Use student_study_widget for a learning task that benefits from manipulating a quantity or comparing options. Match the user’s language. Give the tool a specific title, short variable labels, units where relevant, and a correct expression. Explain the relationship in chat with one concrete thing to try.',
  'The tool takes definitionJson, a JSON object encoded as a string. Choose a thematic accent as #RRGGBB when helpful. Use blue for the main relationship, red for an important contrast, or other distinct colors when appropriate; keep general text readable. For a requested monochrome widget set the widget and result accents explicitly. You can also distinguish results with individual accent colors. Avoid relying on color to communicate meaning. Example comparison: {"kind":"comparison","title":"Cooling methods","accent":"#147589","items":[{"title":"Fans","summary":"Move air."},{"title":"Misting","summary":"Cools by evaporation."}]}',
  'For continuous measurements, leave control out. Every input gets a smooth slider and a precise number field. Use "control":"discrete" only for quantities with genuinely separate steps, such as a count of people. Choose realistic ranges and initial values. The step must divide the offset of the initial value from min.',
  'Create buttons when they help the learner compare scenarios or switch units. Add input.units for continuous inputs, for example Celsius input unit °C with units:[{"unit":"K","scale":1,"offset":273.15}]. For atm use units:[{"unit":"kPa","scale":101.325}]. Display value = input value × scale + offset. Inputs, ranges, formulas and presets use the original unit. Unit buttons preserve the physical value and update fields and graph labels. Add presets:[{"label":"Double pressure","values":[{"input":"pressure","value":2}]}] to set one or more inputs in a click. Use the actual declared input IDs and valid values.',
  'Use a graph when the learner should see how an input changes a result. Set visual.input to the horizontal-axis variable and visual.result to the zero-based result index. Other quantities are live parameters of the same expression. Choose an x-axis variable with a clear relationship to the result. Use a vector visual when direction and relative magnitude are the main idea.',
  'Example: {"kind":"explainer","title":"Newton’s second law","equation":"a = F / m","accent":"#2966B8","inputs":[{"id":"force","label":"Net force","unit":"N","min":-20,"max":20,"step":0.1,"value":6},{"id":"mass","label":"Mass","unit":"kg","min":1,"max":8,"step":0.1,"value":2}],"results":[{"label":"Acceleration","unit":"m/s²","expression":["/","force","mass"]}],"visual":{"kind":"graph","input":"force","result":0}}. Verify that doubling mass at 6 N gives 1.5 m/s² and halves the graph slope. Keep mass positive. For other subjects, check at least two contrasting valid settings and exclude physically impossible inputs.',
  'Expression operands are numbers, declared input IDs or arrays of operator and operands. Binary operators: + - * / ^ min max. Unary operators: abs sqrt sin cos tan log exp neg. Trig arguments are in radians.',
  'Never emit executable widget code. To make a widget reusable, create it in chat and let the user explicitly select Save to Toolbox. Saved widgets can be exported as standard Scoreler plugin ZIPs.'
].join('\n');
