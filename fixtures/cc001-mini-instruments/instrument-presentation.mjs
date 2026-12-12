// SPDX-License-Identifier: Apache-2.0
// One presentation controller for the existing two native instruments; no sensors/observer ownership.
const $=id=>document.getElementById(id);
export function mountInstrumentPresentation(speed,compass,unit,readout){
 if(speed.dataset.presentation==='mounted')return;
 speed.dataset.presentation='mounted';
 const root=document.documentElement;
 const widgets=[speed,compass];
 const targets=['search-input','search-btn','gridatlas-menu-bar'].map($).filter(Boolean);
 const buttons=new Map();
 const previousAttributes=new Map();
 let active=null,invoker=null,queued=0;
 const visible=e=>{const a=e.getBoundingClientRect(),c=getComputedStyle(e);return !e.hidden&&c.display!=='none'&&c.visibility!=='hidden'&&a.height>0;};
 function layout(){
  queued=0;
  const top=Math.ceil(Math.max(0,...targets.filter(visible).map(e=>e.getBoundingClientRect().bottom)))+8;
  root.style.setProperty('--cc001-instrument-top',top+'px');
  const prior=visible(speed)&&!speed.dataset.expanded?speed.getBoundingClientRect().height+6:0;
  root.style.setProperty('--cc001-compass-top',Math.ceil(top+prior)+'px');
  const side=visible(compass)&&!compass.dataset.expanded?compass.getBoundingClientRect().width+6:0;
  root.style.setProperty('--cc001-short-side',Math.ceil(side)+'px');
 }
 function queue(){if(!queued)queued=requestAnimationFrame(layout);}
 const ro=new ResizeObserver(queue);
 [...targets,speed,compass].forEach(x=>ro.observe(x));
 addEventListener('resize',queue,{passive:true});
 addEventListener('orientationchange',queue,{passive:true});
 visualViewport?.addEventListener('resize',queue,{passive:true});
 new MutationObserver(queue).observe(document.body,{attributes:true,attributeFilter:['class','style']});
 function close({restore=true}={}){
  if(!active)return;
  const card=active;
  active=null;root.removeAttribute('data-instrument-focus');
  card.removeAttribute('data-expanded');card.removeAttribute('aria-modal');
  const role=previousAttributes.get(card);
  if(role===null)card.removeAttribute('role');else card.setAttribute('role',role);
  const {tap,back}=buttons.get(card);
  tap.setAttribute('aria-expanded','false');
  back.hidden=true;
  card.querySelector('.instrument-compact-close').hidden=false;
  if(restore&&invoker?.isConnected&&!card.hidden)invoker.focus({preventScroll:true});
  invoker=null;queue();
 }
 function open(card,tap){
  if(card.hidden)return;
  if(active===card){close();return;}
  if(active)close({restore:false});
  invoker=tap;
  previousAttributes.set(card,card.getAttribute('role'));
  active=card;card.dataset.expanded='true';
  card.setAttribute('role','dialog');card.setAttribute('aria-modal','true');
  root.dataset.instrumentFocus=card.id;
  tap.setAttribute('aria-expanded','true');
  card.querySelector('.instrument-compact-close').hidden=true;
  const back=buttons.get(card).back;back.hidden=false;back.focus({preventScroll:true});
 }
 function add(card,tap,closer,name){
  tap.setAttribute('aria-haspopup','dialog');tap.setAttribute('aria-expanded','false');
  tap.addEventListener('click',()=>open(card,tap));
  closer.classList.add('instrument-compact-close');
  const back=document.createElement('button');back.type='button';back.className='instrument-back';
  back.textContent='Back to map';back.hidden=true;back.addEventListener('click',()=>close());
  card.append(back);buttons.set(card,{tap,back});
  new MutationObserver(()=>{if(card===active&&card.hidden)close({restore:false});queue();}).observe(card,{attributes:true,attributeFilter:['hidden']});
  tap.dataset.instrumentName=name;
 }
 const face=compass.querySelector('#orient17a-dial');
 const wrapper=document.createElement('button');wrapper.type='button';wrapper.className='compass-dial-expand';
 wrapper.setAttribute('aria-label','Expand compass');
 face.before(wrapper);wrapper.append(face);
 const reference=document.createElementNS('http://www.w3.org/2000/svg','g');
 reference.id='compass-fixed-reference';
 const ticks=compass.querySelector('#orient17a-rose');reference.innerHTML=ticks.innerHTML;
 face.insertBefore(reference,ticks);
 const headingState=document.createElement('small');headingState.id='compass-heading-state';
 headingState.textContent='No heading';wrapper.after(headingState);
 function sense(){headingState.hidden=!ticks.hasAttribute('hidden');}
 new MutationObserver(sense).observe(ticks,{attributes:true,attributeFilter:['hidden']});sense();
 add(speed,readout,speed.querySelector('#speed-close'),'speedometer');
 add(compass,wrapper,compass.querySelector('#cc001-compass-close'),'compass');
 document.addEventListener('keydown',e=>{
  if(!active)return;
  if(e.key==='Escape'){e.preventDefault();close();return;}
  if(e.key!=='Tab')return;
  const nodes=Array.from(active.querySelectorAll('button:not(:disabled)')).filter(visible);
  if(!nodes.length)return;
  const first=nodes[0],last=nodes.at(-1);
  if(e.shiftKey&&(document.activeElement===first||!active.contains(document.activeElement))){e.preventDefault();last.focus();}
  else if(!e.shiftKey&&(document.activeElement===last||!active.contains(document.activeElement))){e.preventDefault();first.focus();}
 });
 document.addEventListener('focusin',e=>{if(active&&!active.contains(e.target))buttons.get(active).back.focus();});
 const css=document.createElement('style');css.textContent=`
 #speed-card:not([data-expanded]),#orient17a-direction:not([data-expanded]){right:max(7px,env(safe-area-inset-right,0px))!important;width:92px!important;margin:0!important;padding:2px 4px 4px;background:#081820ca;border-radius:10px;gap:0}
 #speed-card:not([data-expanded]){top:var(--cc001-instrument-top,115px)!important}
 #orient17a-direction:not([data-expanded]){top:var(--cc001-compass-top,115px)!important}
 @media(orientation:landscape) and (max-height:480px){
  #speed-card:not([data-expanded]){right:calc(max(7px,env(safe-area-inset-right,0px)) + var(--cc001-short-side,0px))!important}
  #orient17a-direction:not([data-expanded]){top:var(--cc001-instrument-top,115px)!important}
 }
 #speed-card:not([data-expanded]) #speed-value{font-size:21px}
 #speed-card:not([data-expanded]) #speed-unit{font-size:9px}
 #speed-card:not([data-expanded]) #speed-status,#orient17a-direction:not([data-expanded]) #orient17a-reason,#orient17a-direction:not([data-expanded]) #orient17a-distance,#orient17a-direction:not([data-expanded]) #orient17a-label{display:none}
 #speed-card:not([data-expanded])>div,#orient17a-direction:not([data-expanded]) .cc001-compass-head{font-size:8px;min-height:20px}
 #speed-card:not([data-expanded]) #speed-close,#orient17a-direction:not([data-expanded]) #cc001-compass-close{font-size:13px;min-width:25px;height:25px;min-height:25px;border:0}
 #speed-card:not([data-expanded]) .instrument-unit{min-height:22px;font-size:9px}
 @media(max-height:440px){#speed-card:not([data-expanded]),#orient17a-direction:not([data-expanded]){width:76px!important}#speed-card:not([data-expanded]) #speed-value{font-size:17px}}
 .compass-dial-expand{pointer-events:auto;cursor:pointer;touch-action:manipulation;display:block;background:none;border:0;padding:0;width:100%;text-align:center;color:inherit}
 .compass-dial-expand:focus-visible,.instrument-back:focus-visible{outline:2px solid white}
 #compass-fixed-reference{stroke:#b6d4d6;opacity:.72}
 #orient17a-dial:has(#orient17a-rose:not([hidden])) #compass-fixed-reference{display:none}
 #compass-heading-state{font-size:10px;color:#b6d4d6}
 #speed-card .instrument-unit{min-height:36px;margin:.1rem auto 0;border-bottom:1px solid #56868a;padding:0 .35rem}
 #speed-card .instrument-back,#orient17a-direction .instrument-back{pointer-events:auto;cursor:pointer;touch-action:manipulation;color:#e4f7f7;border:1px solid #56868a;border-radius:8px;background:#123239;padding:.5rem .8rem;font:600 16px system-ui;min-height:44px;margin:12px auto 0}
 #speed-card .instrument-back[hidden],#orient17a-direction .instrument-back[hidden],.instrument-compact-close[hidden]{display:none!important}
 :root[data-instrument-focus="speed-card"] #orient17a-direction,:root[data-instrument-focus="orient17a-direction"] #speed-card{visibility:hidden!important}
 #speed-card[data-expanded],#orient17a-direction[data-expanded]{position:fixed!important;inset:0!important;z-index:2147481000!important;width:100vw!important;max-width:none!important;height:100dvh!important;max-height:none!important;margin:0!important;border:0;border-radius:0;background:#081820;pointer-events:auto!important;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:6px;padding:env(safe-area-inset-top,0px) 12px env(safe-area-inset-bottom,0px);overflow:auto}
 #speed-card[data-expanded] #speed-face,#orient17a-direction[data-expanded] .compass-dial-expand{width:min(76vw,58dvh,420px)}
 #orient17a-direction[data-expanded] #orient17a-dial{max-width:none;max-height:58dvh}
 #orient17a-direction[data-expanded] .cc001-compass-head,#speed-card[data-expanded]>div{width:min(76vw,420px);font-size:20px;justify-content:center}
 #speed-card[data-expanded] #speed-value{font-size:clamp(30px,13vmin,84px)}
 #speed-card[data-expanded] #speed-unit{font-size:clamp(16px,4vmin,30px)}
 `;
 document.head.append(css);layout();
}
