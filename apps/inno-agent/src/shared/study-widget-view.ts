/// <reference lib="dom" />
import {evaluateWidgetExpression,parseStudyWidget,type StudyWidget,type WidgetExpression} from './study-widget.js';

export const widgetStyles = `
.study-widget-view{color:var(--widget-text);font:inherit;min-width:0;overflow-wrap:anywhere}
.study-widget-view :is(h3,h4,p){margin:0}
.study-widget-view header{display:grid;gap:5px;margin-bottom:14px}
.study-widget-view h3{font-size:1.04rem}
.study-widget-view p,.study-widget-view ul{line-height:1.5;font-size:.86rem}
.study-widget-view .comparison-items{display:grid;gap:1px;background:var(--widget-line);border:1px solid var(--widget-line);overflow:hidden;border-radius:10px}
.study-widget-view .comparison-items article{display:grid;gap:6px;padding:13px;background:var(--widget-surface)}
.study-widget-view .comparison-title{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.study-widget-view .comparison-title span{font-size:.75rem;background:color-mix(in srgb,var(--study-accent) 16%,var(--widget-surface));padding:3px 7px;border-radius:6px}
.study-widget-view ul{margin:0;padding-inline-start:1.25em}

.study-widget-view{container-type:inline-size;--study-accent:#2966B8;--study-ink:color-mix(in srgb,var(--study-accent) 68%,var(--widget-text))}
.study-widget-view .explainer-layout{display:grid;gap:15px;align-items:start}
.study-widget-view .explainer-controls{display:grid;gap:12px;min-width:0}
.study-widget-view .explainer-input{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px 10px;font-size:.82rem;font-weight:600}
.study-widget-view .explainer-input input[type=range]{grid-column:1/-1;width:100%;padding:0;margin:0;min-height:22px;accent-color:var(--study-ink)}
.study-widget-view .explainer-input input[type=number]{width:6.5em;max-width:100%;padding:5px 6px;margin:0;border:1px solid var(--widget-line);border-radius:7px;background:var(--widget-surface);color:var(--widget-text);font:inherit;font-variant-numeric:tabular-nums}
.study-widget-view .explainer-equation{justify-self:start;color:var(--study-ink);font-weight:650;font-size:1.1rem}
.study-widget-view .explainer-results{display:flex;gap:8px;flex-wrap:wrap}
.study-widget-view .explainer-results output{display:grid;gap:2px;padding:7px 11px;background:color-mix(in srgb,var(--result-accent,var(--study-accent)) 13%,var(--widget-surface));border-inline-start:2px solid var(--result-accent,var(--study-ink));border-radius:7px;font-size:.76rem}
.study-widget-view .explainer-results strong{font-size:1.02rem;font-variant-numeric:tabular-nums}
.study-widget-view figure{display:grid;gap:7px;margin:0;padding:11px;min-width:0;border:1px solid var(--widget-line);border-radius:11px;background:var(--widget-surface);--plot-ink:color-mix(in srgb,var(--result-accent,var(--study-accent)) 75%,var(--widget-text))}
.study-widget-view svg{display:block;width:100%;height:auto;overflow:visible}
.study-widget-view .plot-axis-label{font-size:.76rem;font-weight:600}
.study-widget-view .plot-x-label{text-align:center}
.study-widget-view .plot-tick{fill:var(--widget-text);font:11px system-ui,sans-serif;font-variant-numeric:tabular-nums}
.study-widget-view .plot-grid{stroke:var(--widget-line);stroke-opacity:.53;stroke-width:1}
.study-widget-view .plot-zero{stroke:var(--widget-line);stroke-width:1.5}
.study-widget-view .plot-current{stroke:var(--plot-ink);stroke-width:2.6;fill:none}
.study-widget-view .plot-reference{stroke:var(--widget-text);stroke-width:1.5;opacity:.54;stroke-dasharray:5 4;fill:none}
.study-widget-view .plot-guide{stroke:var(--plot-ink);opacity:.6;stroke-dasharray:3 3;stroke-width:1.25}
.study-widget-view .plot-point{fill:var(--result-accent,#C53B49);stroke:var(--widget-surface);stroke-width:2}
.study-widget-view figcaption{display:grid;gap:3px;font-size:.74rem;font-variant-numeric:tabular-nums}
.study-widget-view .plot-baseline{opacity:.8}
.study-widget-view .widget-buttons{display:flex;flex-wrap:wrap;gap:4px;grid-column:1/-1}
.study-widget-view .widget-buttons button{font:inherit;font-size:.8rem;border:1px solid var(--widget-line);color:var(--widget-text);background:var(--widget-surface);padding:4px 9px;border-radius:6px;cursor:pointer}
.study-widget-view .widget-buttons button[aria-pressed=true]{background:color-mix(in srgb,var(--study-accent) 20%,var(--widget-surface));border-color:var(--study-ink);font-weight:600}
.study-widget-view .widget-reset{justify-self:start;color:var(--widget-text);border:1px solid var(--widget-line);background:var(--widget-surface);padding:5px 8px;border-radius:6px;font:inherit;font-size:.76rem;cursor:pointer}
@container (min-width:570px){.study-widget-view .explainer-layout:has(figure){grid-template-columns:minmax(168px, .75fr) minmax(0,1.25fr)}}
`;

// This trusted renderer is also embedded in the ordinary plugin entry point.
export function mountStudyWidget(root:HTMLElement,widget:StudyWidget,en:boolean,evaluate:(expr:WidgetExpression,values:Record<string,number>)=>number){
  const doc=root.ownerDocument;
  function add<Tag extends keyof HTMLElementTagNameMap>(parent:HTMLElement,tag:Tag,text?:string,name?:string){
    const element=doc.createElement(tag);
    if(text!==undefined)element.textContent=text;
    if(name)element.className=name;
    parent.append(element);
    return element;
  }
  const container=add(root,'div',undefined,'study-widget-view');
  if(widget.accent)container.style.setProperty('--study-accent',widget.accent);
  const header=add(container,'header');
  add(header,'h3',widget.title);
  if(widget.description)add(header,'p',widget.description);
  if(widget.kind==='comparison'){
    const group=add(container,'div',undefined,'comparison-items');
    for(const item of widget.items){
      const card=add(group,'article'),title=add(card,'div',undefined,'comparison-title');
      add(title,'h4',item.title);
      if(item.tag)add(title,'span',item.tag);
      add(card,'p',item.summary);
      if(item.details?.length){
        const details=add(card,'ul');
        for(const detail of item.details)add(details,'li',detail);
      }
    }
    return ()=>container.remove();
  }
  const layout=add(container,'div',undefined,'explainer-layout');
  const controls=add(layout,'div',undefined,'explainer-controls');
  if(widget.equation)add(controls,'p',widget.equation,'explainer-equation');
  const values:Record<string,number>=Object.create(null);
  const fmt=new Intl.NumberFormat(en?'en':'zh-CN',{maximumSignificantDigits:6});
  const axisFmt=new Intl.NumberFormat(en?'en':'zh-CN',{maximumSignificantDigits:3});
  const scientific=new Intl.NumberFormat(en?'en':'zh-CN',{notation:'scientific',maximumSignificantDigits:3});
  const axisNumber=(value:number)=>value!==0&&(Math.abs(value)>=1e5||Math.abs(value)<.001)?scientific.format(value):axisFmt.format(value);
  const withUnit=(n:number,unit?:string)=>Number.isFinite(n)?fmt.format(n)+(unit?' '+unit:''):(en?'Undefined':'未定义');
  const withLabel=(item:{label:string;unit?:string})=>item.label+(item.unit?' ('+item.unit+')':'');
  const displayUnits=new Map<string,{unit?:string;scale:number;offset:number}>();
  const shown=(id:string,value:number)=>{const unit=displayUnits.get(id)!;return Number((value*unit.scale+unit.offset).toPrecision(15));};
  const inputs=widget.inputs.map(item=>{
    const group=add(controls,'div',undefined,'explainer-input');
    const label=withLabel(item);
    const heading=add(group,'span',label);
    const field=add(group,'input');
    field.type='number';
    field.setAttribute('aria-label',label);
    const slider=add(group,'input');
    slider.type='range';
    slider.setAttribute('aria-label',label);
    const base={unit:item.unit,scale:1,offset:0};
    const options=[base,...(item.units??[])];
    displayUnits.set(item.id,base);
    for(const input of [field,slider]){
      input.min=String(item.min);
      input.max=String(item.max);
      input.step=item.control==='discrete'?String(item.step):'any';
    }
    const set=(value:number)=>{
      const limited=Math.min(item.max,Math.max(item.min,value));
      return item.control==='discrete'
        ?Number((item.min+Math.min(Math.floor((item.max-item.min)/item.step+1e-8),Math.round((limited-item.min)/item.step))*item.step).toPrecision(15))
        :limited;
    };
    const sync=()=>{
      const config=displayUnits.get(item.id)!;
      heading.textContent=withLabel({label:item.label,unit:config.unit});
      field.setAttribute('aria-label',heading.textContent);
      slider.setAttribute('aria-label',heading.textContent);
      field.min=String(shown(item.id,item.min));field.max=String(shown(item.id,item.max));
      field.value=String(shown(item.id,values[item.id]!));
      slider.value=String(values[item.id]);
      if(item.units)slider.setAttribute('aria-valuetext',withUnit(shown(item.id,values[item.id]!),config.unit));
    };
    const fromDisplay=(value:number)=>{const config=displayUnits.get(item.id)!;return (value-config.offset)/config.scale;};
    if(item.units){
      const groupButtons=add(group,'div',undefined,'widget-buttons');
      groupButtons.setAttribute('role','group');groupButtons.setAttribute('aria-label',item.label+(en?' units':'单位'));
      const buttons=options.map(option=>{const button=add(groupButtons,'button',option.unit);button.type='button';return button;});
      buttons.forEach((button,index)=>{
        button.setAttribute('aria-pressed',String(index===0));
        button.addEventListener('click',()=>{
          displayUnits.set(item.id,options[index]!);
          buttons.forEach((entry,i)=>entry.setAttribute('aria-pressed',String(i===index)));
          sync();refresh();
        });
      });
    }
    const magnitude=Math.max(Math.abs(item.min),Math.abs(item.max));
    const digits=Math.min(15,Math.max(6,Math.ceil(Math.log10(magnitude/(item.max-item.min)))+5));
    slider.addEventListener('input',()=>{
      const value=Number(slider.valueAsNumber.toPrecision(digits));
      values[item.id]=set(value);
      sync();
      refresh();
    });
    field.addEventListener('input',()=>{
      const value=field.valueAsNumber;
      if(!Number.isFinite(value)||field.validity.rangeUnderflow||field.validity.rangeOverflow||field.validity.stepMismatch)return;
      values[item.id]=set(fromDisplay(value));slider.value=String(values[item.id]);
      if(item.units)slider.setAttribute('aria-valuetext',withUnit(value,displayUnits.get(item.id)!.unit));
      refresh();
    });
    const commit=()=>{
      if(Number.isFinite(field.valueAsNumber)&&field.valueAsNumber!==shown(item.id,values[item.id]!))values[item.id]=set(fromDisplay(field.valueAsNumber));
      sync();
      refresh();
    };
    field.addEventListener('change',commit);
    field.addEventListener('blur',commit);
    field.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();commit();}});
    values[item.id]=item.value;
    sync();
    return {item,sync};
  });
  if(widget.presets){
    const buttons=add(controls,'div',undefined,'widget-buttons');
    buttons.setAttribute('role','group');buttons.setAttribute('aria-label',en?'Try a scenario':'尝试情景');
    for(const preset of widget.presets){
      const button=add(buttons,'button',preset.label);button.type='button';
      button.addEventListener('click',()=>{
        for(const entry of preset.values)values[entry.input]=entry.value;
        for(const input of inputs)input.sync();
        refresh();
      });
    }
  }
  const results=add(controls,'div',undefined,'explainer-results');
  const outputs=widget.results.map(result=>{
    const line=add(results,'output');
    line.setAttribute('aria-live','polite');
    if(result.accent)line.style.setProperty('--result-accent',result.accent);
    add(line,'span',result.label);
    return add(line,'strong');
  });
  const reset=add(controls,'button',en?'Reset values':'重置数值','widget-reset');
  reset.type='button';
  reset.addEventListener('click',()=>{
    for(const {item,sync} of inputs){
      values[item.id]=item.value;
      sync();
    }
    axis=undefined;
    refresh();
  });

  const visual=widget.visual;
  const chartResult=visual&&widget.results[visual.result]!;
  const xInput=visual?.kind==='graph'?widget.inputs.find(input=>input.id===visual.input):undefined;
  const figure=visual&&add(layout,'figure');
  if(figure&&chartResult?.accent)figure.style.setProperty('--result-accent',chartResult.accent);
  if(figure&&xInput&&chartResult)add(figure,'span',withLabel(chartResult),'plot-axis-label');
  const ns='http://www.w3.org/2000/svg';
  function svgElement<K extends keyof SVGElementTagNameMap>(parent:SVGElement|HTMLElement,tag:K,attributes:Record<string,string|number>){
    const element=doc.createElementNS(ns,tag);
    for(const [key,value] of Object.entries(attributes))element.setAttribute(key,String(value));
    parent.append(element);
    return element;
  }
  const plot=figure&&svgElement(figure,'svg',{viewBox:'0 0 520 220','aria-hidden':'true'});
  const xLabel=figure&&xInput&&add(figure,'span',withLabel(xInput),'plot-axis-label plot-x-label');
  const caption=figure&&add(figure,'figcaption');
  const reading=caption&&add(caption,'span');
  const baselineLegend=caption&&xInput&&add(caption,'span',en?'Dashed line: starting values':'虚线：初始设置','plot-baseline');
  const initial={...values};
  const sample=(expr:WidgetExpression,input:typeof xInput,settings:Record<string,number>)=>{
    if(!input)return [];
    const context={...settings};
    return Array.from({length:101},(_,index)=>{
      context[input.id]=input.min+(input.max-input.min)*index/100;
      return evaluate(expr,context);
    });
  };
  const baseline=chartResult?sample(chartResult.expression,xInput,initial):[];
  let axis:{low:number;high:number;step:number}|undefined;

  function chartDomain(low:number,high:number){
    if(low===high){
      const padding=Math.max(Math.abs(low)*.2,1e-10);
      low-=padding;high+=padding;
    }
    // Keep most interactions on the same scale, so changes in slope are visible.
    const raw=(high-low)/4, power=10**Math.floor(Math.log10(raw));
    const decade=raw/power,step=(decade<=1?1:decade<=2?2:decade<=5?5:10)*power;
    return {low:Math.floor(low/step)*step,high:Math.ceil(high/step)*step,step};
  }

  function refresh(){
    if(widget.kind!=='explainer')return;
    const evaluated=widget.results.map((item,index)=>{
      const result=evaluate(item.expression,values);
      outputs[index]!.textContent=withUnit(result,item.unit);
      return result;
    });
    if(!visual||!chartResult||!plot||!reading)return;
    const current=evaluated[visual.result]!;
    const width=Math.max(220,plot.clientWidth||520);
    plot.setAttribute('viewBox','0 0 '+width+' '+(xInput?220:135));
    plot.replaceChildren();
    const line=(x1:number,y1:number,x2:number,y2:number,name:string)=>svgElement(plot,'line',{x1,y1,x2,y2,class:name});
    if(!xInput){
      const direction=current<0?(en?'left':'向左'):(en?'right':'向右');
      reading.textContent=chartResult.label+' · '+withUnit(current,chartResult.unit)+(Number.isFinite(current)&&current!==0?' · '+direction:'');
      const origin=width/2;
      line(22,65,width-22,65,'plot-zero');
      if(!Number.isFinite(current)||current===0)return;
      const sign=Math.sign(current),tip=origin+sign*Math.min(origin-34,18+32*Math.log1p(Math.abs(current)));
      line(origin,65,tip,65,'plot-current');
      svgElement(plot,'polygon',{points:`${tip+12*sign},65 ${tip-4*sign},57 ${tip-4*sign},73`,class:'plot-point'});
      return;
    }
    const unit=displayUnits.get(xInput.id)!.unit;
    if(xLabel)xLabel.textContent=withLabel({label:xInput.label,unit});
    reading.textContent=xInput.label+' · '+withUnit(shown(xInput.id,values[xInput.id]!),unit)+'  /  '+chartResult.label+' · '+withUnit(current,chartResult.unit);
    const series=sample(chartResult.expression,xInput,values);
    const plottable=(value:number)=>Number.isFinite(value)&&Math.abs(value)<=1e100;
    const finite=[...series,...baseline,current].filter(plottable);
    const compare=widget.inputs.some(item=>item.id!==xInput.id&&values[item.id]!==initial[item.id]);
    if(baselineLegend)baselineLegend.hidden=!compare||!baseline.some(plottable);
    if(!finite.length)return;
    const min=Math.min(...finite),max=Math.max(...finite);
    const padding=(max-min)*.32;
    if(!axis)axis=chartDomain(min-padding,max+padding);
    else if(min<axis.low||max>axis.high)axis=chartDomain(Math.min(min-padding,axis.low),Math.max(max+padding,axis.high));
    const {low,high,step}=axis;
    const left=48,right=width-20,top=12,bottom=189;
    const x=(value:number)=>left+(value-xInput.min)/(xInput.max-xInput.min)*(right-left);
    const y=(value:number)=>bottom-(value-low)/(high-low)*(bottom-top);
    for(let i=0;i<=8&&low+i*step<=high+step*.001;i++){
      const value=Math.abs(low+i*step)<step*1e-8?0:low+i*step, py=y(value);
      line(left,py,right,py,value===0?'plot-zero':'plot-grid');
      svgElement(plot,'text',{x:left-7,y:py+4,'text-anchor':'end',class:'plot-tick'}).textContent=axisNumber(value);
    }
    for(let i=0;i<=4;i++){
      const value=xInput.min+(xInput.max-xInput.min)*i/4,px=x(value);
      line(px,top,px,bottom,shown(xInput.id,value)===0?'plot-zero':'plot-grid');
      svgElement(plot,'text',{x:px,y:bottom+17,'text-anchor':'middle',class:'plot-tick'}).textContent=axisNumber(shown(xInput.id,value));
    }
    const curve=(points:number[],name:string)=>{
      let command='M';
      const path=points.map((value,index)=>{
        if(!plottable(value)){command='M';return '';}
        const point=command+(left+index/100*(right-left)).toFixed(2)+' '+y(value).toFixed(2);
        command='L';return point;
      }).join(' ');
      svgElement(plot,'path',{class:name,d:path});
    };
    if(compare&&baseline.some(plottable))curve(baseline,'plot-reference');
    curve(series,'plot-current');
    if(plottable(current)){
      const px=x(values[xInput.id]!),py=y(current);
      line(left,py,px,py,'plot-guide');
      line(px,py,px,bottom,'plot-guide');
      svgElement(plot,'circle',{cx:px,cy:py,r:5,class:'plot-point'});
    }
  }
  refresh();
  doc.defaultView?.addEventListener('scoreler-theme-change',refresh);
  const observer=plot&&doc.defaultView?.ResizeObserver&&new doc.defaultView.ResizeObserver(refresh);
  if(observer&&plot)observer.observe(plot);
  return ()=>{if(observer)observer.disconnect();doc.defaultView?.removeEventListener('scoreler-theme-change',refresh);container.remove();};
}

export function studyWidgetPluginHtml(value:unknown) {
  const widget=parseStudyWidget(value);
  const payload=JSON.stringify(widget).replace(/[<>&\u2028\u2029]/g,char=>'\\u'+char.charCodeAt(0).toString(16).padStart(4,'0'));
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Scoreler study widget</title><style>
body{font:14px/1.5 "Segoe UI","Microsoft YaHei UI","PingFang SC","Noto Sans CJK SC",system-ui,sans-serif;margin:20px;background:var(--scoreler-bg,#f4f6f4);color:var(--scoreler-text,#203328);
--widget-text:var(--scoreler-text,#203328);--widget-surface:var(--scoreler-surface,#fff);--widget-line:var(--scoreler-line,#b6c0b9);
--widget-accent:var(--scoreler-accent,#376a4a);--widget-tint:color-mix(in srgb,var(--widget-accent) 16%,var(--widget-surface))}
${widgetStyles}</style></head><body><main id="widget"></main><script>
const w = ${payload};
const en = window.ScorelerPlugin?.locale !== 'zh-CN';
document.documentElement.lang=en?'en':'zh-CN';
(${mountStudyWidget.toString()})(document.getElementById('widget'),w,en,(${evaluateWidgetExpression.toString()}));
</script></body></html>`;
}
