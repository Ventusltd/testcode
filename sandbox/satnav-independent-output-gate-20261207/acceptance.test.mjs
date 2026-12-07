import test from 'node:test';
import assert from 'node:assert/strict';
import { checkResult } from './acceptance.mjs';
// Abstract node IDs and distances only, not real coordinates.
const expected = Object.freeze({status:'mapped',revision:'fixture-1',route:['A','B','C'],remainingM:120,instruction:'left'});
const good = {...expected,source:'mapped-fixture'};
const unavailable = {status:'unavailable',route:null,remainingM:null,instruction:null};
const cases = [
 ['valid mapped result',good,expected,[]],
 ['valid unavailable',unavailable,{status:'unavailable'},[]],
 ['straight-line shortcut',{...good,route:['A','C'],remainingM:85},expected,['route','remaining']],
 ['wrong maneuver',{...good,instruction:'right'},expected,['instruction']],
 ['stale revision',{...good,revision:'old'},expected,['revision']],
 ['nonfinite distance',{...good,remainingM:Infinity},expected,['remaining']],
 ['direct bearing mislabeled',{...good,source:'direct'},expected,['source']],
 ['missing geometry',{...good,route:null},expected,['route']],
 ['fallback masquerading as route',{...unavailable,route:['A','C'],remainingM:85,instruction:'straight'},{status:'unavailable'},['no-fallback-route','no-false-distance','no-false-instruction']],
 ['missing result',null,expected,['result']],
 ['different status',{...good,status:'unavailable'},expected,['status']],
 ['valid right-turn sample',{...good,instruction:'right'},{...expected,instruction:'right'},[]],
];
for (const [name,result,want,errors] of cases) test(name,()=>assert.deepEqual(checkResult(result,want),errors));
