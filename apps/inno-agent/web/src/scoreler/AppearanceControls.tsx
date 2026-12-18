import type {LayoutAppearance} from '../../../src/scoreler/feature-layout.js';

export function AppearanceControls({en,appearance,ready,setAppearance}:{en:boolean;appearance:LayoutAppearance;
  ready:boolean;setAppearance:<Key extends keyof LayoutAppearance>(key:Key,value:LayoutAppearance[Key])=>void}){
  const setting=<Value extends string,>(label:string,value:Value,options:readonly [Value,string][],onChange:(value:Value)=>void)=>
    <label>{label}<select value={value} onChange={e=>onChange(e.target.value as Value)}>
      {options.map(([id,label])=><option value={id} key={id}>{label}</option>)}
    </select></label>;
  return <fieldset className="layout-settings appearance-controls" disabled={!ready}>
        {setting(en?'Color mode':'颜色模式',appearance.mode,[['system',en?'System':'跟随系统'],['light',en?'Light':'浅色'],['dark',en?'Dark':'深色']],v=>setAppearance('mode',v))}
        {setting(en?'Surface':'表面样式',appearance.surface,[['glass',en?'Liquid glass':'液态玻璃'],['frosted',en?'Frosted glass':'磨砂玻璃'],['solid',en?'Solid':'纯色']],v=>setAppearance('surface',v))}
        {setting(en?'Density':'界面密度',appearance.density,[['compact',en?'Compact':'紧凑'],['standard',en?'Standard':'标准'],['spacious',en?'Spacious':'宽松']],v=>setAppearance('density',v))}
        {setting(en?'Text size':'文字大小',appearance.textSize,[['small',en?'Small':'小'],['standard',en?'Standard':'标准'],['large',en?'Large':'大']],v=>setAppearance('textSize',v))}
        <label><input type="checkbox" checked={appearance.shortcuts} onChange={e=>setAppearance('shortcuts',e.target.checked)}/>{en?'Show suggested prompts in Study Assistant':'显示学习助手的推荐提示词'}</label>
      </fieldset>;
}
