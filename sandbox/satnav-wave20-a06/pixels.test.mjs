import {test} from 'node:test';
import assert from 'node:assert/strict';
import {countRoutePixels} from './pixels.mjs';
const cases=[
 [[0,191,255,255],1],
 [[55,180,240,255],1],
 [[221,221,221,255],0],
 [[0,0,0,255],0],
 [[0,191,255,0],0],
 [[0,240,255,255],0],
 [[0,191,255,255,221,221,221,255],1]
];
for(const [data,expected] of cases)test('RGBA '+data.join(','),()=>assert.equal(countRoutePixels({width:data.length/4,height:1,data}),expected));
test('invalid RGBA length',()=>assert.throws(()=>countRoutePixels({width:1,height:1,data:[]})));
