// SPDX-License-Identifier: Apache-2.0
// Verbatim createArrival extracted from GridAtlas 53f2904a89c8e6a9db1c11a784cf6a935baee600
// tools/satnav/orientation/orient17a-v9212-navigation.mjs (blob 0a897653a7f96c45d732886f0b48093aedb05b67).
// Independent historical browser tests: GridAtlas PR159. No second geometry implementation.
export function createArrival({radiusM=15,maxGapMs=2500,minSpanMs=2000}={}){
 let samples=[],last=-Infinity,identity=null;
 function reset(){samples=[];last=-Infinity;identity=null;}
 function observe({fix,metrics,key,now=Date.now(),eligible=true}){
  if(key!==identity){reset();identity=key;}
  if(!eligible||!Number.isFinite(fix?.timestampMs)||!Number.isFinite(now)||fix.timestampMs>now||now-fix.timestampMs>10000||!Number.isFinite(fix.accuracyM)||fix.accuracyM<=0||!Number.isFinite(metrics?.distanceM)||metrics.distanceM<0||metrics.distanceM+fix.accuracyM>radiusM){samples=[];return false;}
  const t=fix.timestampMs;
  if(t<last){samples=[];return false;}
  if(t===last)return samples.length>=3&&samples.at(-1)-samples[0]>=minSpanMs;
  if(t-last>maxGapMs)samples=[];
  last=t;
  // Keep the first fix of the uninterrupted run and the latest two. A legal
  // 2500 ms cadence must not lose its first fix; memory remains bounded.
  samples.push(t);if(samples.length>3)samples.splice(1,1);
  return samples.length>=3&&t-samples[0]>=minSpanMs;
 }
 return {observe,reset};
}
