// SPDX-License-Identifier: Apache-2.0
// Re-use actual native controls; no new route controller or sensor listener.
export function mountControlsDock(){
 const D=document,W=window,$=id=>D.getElementById(id);
 function mount(){
  const dock=$('g203-native-dock'), speedToggle=$('speed-toggle'), compassToggle=$('field-compass-toggle');
  const speed=$('speed-card'),compass=$('orient17a-direction');
  if(!dock||!speedToggle||!compassToggle||!speed||!compass)return false;
  if($('cc001-controls-toggle'))return true;
  const button=D.createElement('button');
  button.id='cc001-controls-toggle';button.type='button';button.textContent='Controls';
  button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls',dock.id);
  const launches=D.createElement('div');launches.id='cc001-instrument-launchers';
  launches.setAttribute('role','group');launches.setAttribute('aria-label','Compass and speedometer');
  D.body.append(button,launches);launches.append(compassToggle,speedToggle);
  speedToggle.textContent='Speed';speedToggle.setAttribute('aria-label','Speedometer');
  function menu(open,focus=false){
   dock.dataset.controlsMenu=open?'open':'closed';dock.inert=!open;
   button.setAttribute('aria-expanded',String(open));
   if(focus)(open?$('satnav-toggle'):button)?.focus({preventScroll:true});
  }
  function place(){
   const editing=D.activeElement===$('search-input');
   launches.dataset.editing=String(editing);
   speedToggle.hidden=!speed.hidden;
   compassToggle.hidden=!compass.hidden;
   launches.hidden=Boolean(speedToggle.hidden&&compassToggle.hidden);
   const h=launches.hidden?0:launches.getBoundingClientRect().height+5;
   const drawSpeed=!speed.hidden&&!speed.hasAttribute('data-expanded');
   const drawCompass=!compass.hidden&&!compass.hasAttribute('data-expanded');
   D.documentElement.style.setProperty('--cc001-instrument-bottom',Math.ceil(h)+'px');
   D.documentElement.style.setProperty('--cc001-instrument-stack',drawSpeed?Math.ceil(speed.getBoundingClientRect().height+5)+'px':'0px');
   D.documentElement.style.setProperty('--cc001-instrument-right',drawCompass?Math.ceil(compass.getBoundingClientRect().width+5)+'px':'0px');
  }
  let scheduled=0;
  function queue(){if(!scheduled)scheduled=requestAnimationFrame(()=>{scheduled=0;place();});}
  const mo=new MutationObserver(queue);
  for(const el of [speed,compass])mo.observe(el,{attributes:true,attributeFilter:['hidden','data-expanded']});
  const ro=new ResizeObserver(queue);
  for(const el of [speed,compass,launches])ro.observe(el);
  W.addEventListener('resize',queue,{passive:true});
  W.visualViewport?.addEventListener('resize',queue,{passive:true});
  $('search-input')?.addEventListener('focus',queue);
  $('search-input')?.addEventListener('blur',queue);
  button.addEventListener('click',()=>menu(dock.dataset.controlsMenu!=='open',true));
  dock.addEventListener('click',e=>{
   if(!e.target.closest('button'))return;
   // The individual controls keep their own actions and may stop bubbling.
   setTimeout(()=>menu(false,dock.contains(D.activeElement)),0);
  },true);
  D.addEventListener('keydown',e=>{if(e.key==='Escape'&&dock.dataset.controlsMenu==='open'){e.preventDefault();menu(false,true);}});
  D.addEventListener('pointerdown',e=>{if(dock.dataset.controlsMenu==='open'&&!dock.contains(e.target)&&!button.contains(e.target))menu(false);});
  function host(){
   const at=D.fullscreenElement||D.webkitFullscreenElement||D.body;
   if(button.parentElement!==at)at.append(button,launches);
   menu(false);queue();
  }
  for(const name of ['fullscreenchange','webkitfullscreenchange'])D.addEventListener(name,host);
  const style=D.createElement('style');style.textContent=`
   :root{--cc001-controls-base:max(8px,env(safe-area-inset-bottom,0px));--cc001-controls-right:max(8px,env(safe-area-inset-right,0px));}
   #cc001-controls-toggle,#cc001-instrument-launchers>button{box-sizing:border-box;min-height:44px;padding:0 8px;background:#081820ed;border:1px solid #367078;border-radius:8px;color:#e4f7f7;font:600 12px system-ui;pointer-events:auto;touch-action:manipulation}
   #cc001-controls-toggle{position:fixed;left:max(8px,env(safe-area-inset-left,0px));bottom:var(--cc001-controls-base);z-index:10031}
   #cc001-controls-toggle[aria-expanded="true"]{background:#123239;border-color:#70dadd}
   #cc001-controls-toggle:focus-visible,#cc001-instrument-launchers>button:focus-visible{outline:2px solid white}
   #g203-native-dock[data-controls-menu="closed"]{display:none!important}
   #g203-native-dock[data-controls-menu="open"]{bottom:calc(var(--cc001-controls-base) + 49px)!important;width:min(210px,calc(100vw - 104px))!important}
   #cc001-instrument-launchers{z-index:10031;position:fixed;right:var(--cc001-controls-right);bottom:var(--cc001-controls-base);display:grid;gap:4px;width:92px}
   #cc001-instrument-launchers[hidden],#cc001-instrument-launchers>button[hidden],#cc001-instrument-launchers[data-editing="true"]{display:none!important}
   #speed-card:not([data-expanded]),#orient17a-direction:not([data-expanded]){top:auto!important;right:var(--cc001-controls-right)!important}
   #speed-card:not([data-expanded]){bottom:calc(var(--cc001-controls-base) + var(--cc001-instrument-bottom,0px))!important}
   #orient17a-direction:not([data-expanded]){bottom:calc(var(--cc001-controls-base) + var(--cc001-instrument-bottom,0px) + var(--cc001-instrument-stack,0px))!important}
   body:has(#search-input:focus) :is(#speed-card,#orient17a-direction):not([data-expanded]){visibility:hidden}
   @media(orientation:landscape) and (max-height:480px){
     #orient17a-direction:not([data-expanded]){bottom:calc(var(--cc001-controls-base) + var(--cc001-instrument-bottom,0px))!important}
     #speed-card:not([data-expanded]){right:calc(var(--cc001-controls-right) + var(--cc001-instrument-right,0px))!important}
   }
  `;
  D.head.append(style);menu(false);place();return true;
 }
 if(!mount()){
  const observer=new MutationObserver(()=>{if(mount())observer.disconnect();});
  observer.observe(D.body,{childList:true,subtree:true});
 }
}
