import {it,expect} from 'vitest';import {defaultFeatureLayout,featureLayout,moveFeature} from './feature-layout.js';
it('moves functions in both directions and reorders without duplicates',()=>{let value=moveFeature(defaultFeatureLayout(),'notes','toolbox','calculator');expect(value.sidebar).not.toContain('notes');expect(value.toolbox.indexOf('notes')).toBeLessThan(value.toolbox.indexOf('calculator'));value=moveFeature(value,'dictation','sidebar','home');expect(value.sidebar[0]).toBe('dictation');expect(value.toolbox).not.toContain('dictation');value=moveFeature(value,'calendar','sidebar','assistant');expect(value.sidebar.indexOf('calendar')).toBeLessThan(value.sidebar.indexOf('assistant'));expect(new Set([...value.sidebar,...value.toolbox]).size).toBe(defaultFeatureLayout().sidebar.length+defaultFeatureLayout().toolbox.length);});
it('preserves valid saved order, removes invalid duplicates and adds new features',()=>{const value=featureLayout({sidebar:['notes','notes','bogus'],toolbox:['home']});expect(value.sidebar[0]).toBe('notes');expect(value.toolbox[0]).toBe('home');expect([...value.sidebar,...value.toolbox]).toHaveLength(defaultFeatureLayout().sidebar.length+defaultFeatureLayout().toolbox.length);expect(value.sidebar).toContain('music');expect(value.toolbox).toContain('dictation');});

it('keeps installed plugin positions with native tiles across reload and moves both ways',()=>{
 const graph='plugin:graphing-calculator';
 const science='plugin:science-toolkit';
 const ordered=moveFeature(defaultFeatureLayout(),science,'toolbox','calculator',[graph,science]);
 expect(ordered.toolbox.slice(0,4)).toEqual(['dictation','capsules',science,'calculator']);
 const mixed=moveFeature(ordered,'notes','toolbox',graph,[graph,science]);
 const restored=featureLayout(JSON.parse(JSON.stringify(mixed)));
 expect(restored.toolbox.at(-2)).toBe('notes');
 expect(restored.toolbox.at(-1)).toBe(graph);
 const pinned=featureLayout(moveFeature(restored,graph,'sidebar','home',[graph,science]));
 expect(pinned.sidebar[0]).toBe(graph);
 expect(pinned.toolbox).not.toContain(graph);
 const movedOther=moveFeature(pinned,'timer','toolbox',science,[graph,science]);
 expect(movedOther.toolbox).not.toContain(graph);
 const unpinned=featureLayout(moveFeature(movedOther,graph,'toolbox',science,[graph,science]));
 expect(unpinned.toolbox.indexOf(graph)).toBe(unpinned.toolbox.indexOf(science)-1);
 expect(unpinned.sidebar).not.toContain(graph);
 expect(featureLayout({sidebar:[graph],toolbox:[graph,graph]}).toolbox).not.toContain(graph);
});

it('round-trips hidden features, widget settings and named presets without duplicating shortcuts',()=>{
 const science='plugin:science-toolkit';
 const layout=featureLayout({
  sidebar:['assistant'],toolbox:['calculator'],hidden:['notes',science],today:['quick-chat','agenda','agenda','not-a-widget'],
  sizes:{agenda:'wide','quick-chat':'compact',deadlines:'invalid'},
  appearance:{sidebarSide:'right',sidebarIcons:true,density:'compact',mode:'system',featureAccents:{assistant:'#8844cc',invalid:'red'}},
  presets:[{name:'  Study  ',layout:{sidebar:['library'],hidden:['notes'],today:[]}},{name:'study',layout:{}}]
 });
 expect(layout.today).toEqual(['encouragement','quick-chat','agenda']);
 expect(layout.sizes).toEqual({agenda:'wide','quick-chat':'compact'});
 expect(layout.appearance?.featureAccents).toEqual({assistant:'#8844cc'});
 expect(layout.presets).toHaveLength(1);
 expect(layout.presets?.[0]?.name).toBe('Study');
 expect(layout.presets?.[0]?.layout.today).toEqual(['encouragement']);
 expect(moveFeature(layout,'calculator','sidebar',undefined,[science]).toolbox).not.toContain(science);
 const restored=featureLayout(JSON.parse(JSON.stringify(layout)));
 expect(restored).toEqual(layout);
 expect(restored.sidebar).not.toContain('notes');
 expect(restored.toolbox).not.toContain(science);
 expect(moveFeature(restored,science,'toolbox','calculator',[science]).toolbox[0]).toBe(science);
});

it('keeps encouragement optional after migrating older Today layouts',()=>{
 expect(featureLayout({today:['agenda']}).today).toEqual(['encouragement','agenda']);
 const hidden=featureLayout({today:['agenda'],todayVersion:2});
 expect(hidden.today).toEqual(['agenda']);
 expect(featureLayout(JSON.parse(JSON.stringify(hidden))).today).toEqual(['agenda']);
});
