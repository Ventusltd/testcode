import assert from 'node:assert/strict';
import {present,caution} from './presentation.mjs';
const route = {status:'tracking',kind:'route',nextInstruction:'Turn left',remainingM:333.4};
let checks=0;
function check(input, text){assert.deepEqual(present(input),{text,caution});checks++;}
check(route,'Turn left · 333 m remaining');
check({...route,nextInstruction:'Turn right',remainingM:120.6},'Turn right · 121 m remaining');
check({...route,nextInstruction:'Continue straight',remainingM:40},'Continue straight · 40 m remaining');
check({...route,nextInstruction:'Follow the footpath',remainingM:0},'Follow the footpath · 0 m remaining');
for(const status of ['unavailable','uncertain','routing','offline','stopped','waiting-gps']) check({...route,status},'Route unavailable');
for(const remainingM of [-1,NaN,Infinity,null,'42']) check({...route,remainingM},'Route unavailable');
for(const nextInstruction of [undefined,null,'Destination approach ahead','', '<script>']) check({...route,nextInstruction},'Turn instruction unavailable');
check({...route,kind:'direct'},'Route unavailable');
check(null,'Route unavailable');
console.log(`PASS ${checks} presentation checks`);
