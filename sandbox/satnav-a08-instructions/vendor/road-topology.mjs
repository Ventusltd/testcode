// Conservative, source-ID-preserving topology pilot; not a legal-route certification.
const WALK=new Set(["residential","living_street","service","unclassified","tertiary","secondary","primary","footway","path","pedestrian","steps","track"]);
const DRIVE=new Set(["motorway","motorway_link","trunk","trunk_link","primary","primary_link","secondary","secondary_link","tertiary","tertiary_link","residential","living_street","service","unclassified"]);
const permit=new Set(["yes","designated","permissive"]);
const deny=new Set(["no","private","destination","customers","delivery","agricultural","forestry"]);
const id=x=>typeof x==="string"&&/^[1-9][0-9]*$/.test(x);
const tags=x=>x&&typeof x==="object"&&!Array.isArray(x)?x:{};
function direction(t,mode){
  const keys=mode==="walking"?["oneway:foot"]:["oneway:motorcar","oneway:motor_vehicle","oneway"];
  const v=keys.map(k=>t[k]).find(x=>x!==undefined);
  if(v===undefined)return mode==="driving"&&(t.junction==="roundabout"||t.highway==="motorway"||t.highway==="motorway_link")?1:0;
  return ["yes","true","1"].includes(v)?1:v==="-1"?-1:["no","false","0"].includes(v)?0:null;
}
function eligible(t,mode){
  if(Object.keys(t).some(k=>k.endsWith(":conditional")&&/^(access|vehicle|motor_vehicle|motorcar|foot|oneway)/.test(k)))return false;
  const keys=mode==="walking"?["foot","access"]:["motorcar","motor_vehicle","vehicle","access"];
  const v=keys.map(k=>t[k]).find(x=>x!==undefined);
  if(v!==undefined&&(!permit.has(v)||deny.has(v)))return false;
  return (mode==="walking"?WALK:DRIVE).has(t.highway)&&t.area!=="yes"&&t.construction===undefined;
}
export function compileTopology(source,mode,{maxNodes=50000,maxWays=10000,maxRelations=10000,maxEdges=100000,maxWayRefs=500000}={}){
  if(!["walking","driving"].includes(mode))throw Error("mode");
  const {nodes,ways,relations}=source;
  if(!Array.isArray(nodes)||!Array.isArray(ways)||!Array.isArray(relations)||nodes.length>maxNodes||ways.length>maxWays||relations.length>maxRelations)throw Error("source budget");
  const vertices=new Map(),edges=[],byWay=new Map(),byEdge=new Map(),restrictions=new Map(),issues=[];
  const wayIds=new Set(),relationIds=new Set();let refs=0;
  for(const n of nodes){
    if(!id(n.id)||vertices.has(n.id)||!Number.isFinite(n.lat)||Math.abs(n.lat)>90||!Number.isFinite(n.lon)||Math.abs(n.lon)>180)throw Error("invalid node");
    vertices.set(n.id,n);
  }
  const add=(w,k,a,b,d)=>{
    if(edges.length>=maxEdges)throw Error("edge budget");
    const e={id:w.id+":"+k+":"+d,way:w.id,from:a,to:b,direction:d};
    edges.push(e);byEdge.set(e.id,e);
    if(!byWay.has(w.id))byWay.set(w.id,[]);byWay.get(w.id).push(e);
  };
  for(const w of ways){
    if(!id(w.id)||wayIds.has(w.id)||!Array.isArray(w.nodes))throw Error("invalid way");
    wayIds.add(w.id);refs+=w.nodes.length;if(refs>maxWayRefs)throw Error("way reference budget");
    const t=tags(w.tags);if(!eligible(t,mode))continue;
    const d=direction(t,mode);if(d===null){issues.push("unknown-direction:"+w.id);continue}
    for(let k=1;k<w.nodes.length;k++){
      const a=w.nodes[k-1],b=w.nodes[k];
      if(!vertices.has(a)||!vertices.has(b)){issues.push("missing-node:"+w.id+":"+k);continue}
      if(a===b)continue;
      // A coordinate crossing is not a shared node. Retain original node identities, even if coordinates coincide.
      if(d!==-1)add(w,k,a,b,1);
      if(d!==1)add(w,k,b,a,-1);
    }
  }
  for(const r of relations){
    if(!id(r.id)||relationIds.has(r.id))throw Error("invalid relation");relationIds.add(r.id);
    const t=tags(r.tags);if(t.type!=="restriction"&&!String(t.type??"").startsWith("restriction:"))continue;
    const except=String(t.except??"").split(";").map(x=>x.trim());
    if(mode==="walking"&&except.includes("foot")||mode==="driving"&&except.some(x=>["motorcar","motor_vehicle","vehicle"].includes(x)))continue;
    if(mode==="walking"&&t["restriction:foot"]===undefined&&!Object.keys(t).some(k=>k.startsWith("restriction:foot:"))&&t.type!=="restriction:foot")continue;
    if(mode==="driving"&&t.type==="restriction:foot")continue;
    const rule=mode==="walking"?t["restriction:foot"]??t.restriction:t["restriction:motorcar"]??t["restriction:motor_vehicle"]??t.restriction;
    const m=Array.isArray(r.members)?r.members:[],f=m.filter(x=>x.role==="from"),v=m.filter(x=>x.role==="via"),to=m.filter(x=>x.role==="to");
    const supported=typeof rule==="string"&&/^(no|only)_(left_turn|right_turn|straight_on|u_turn)$/.test(rule)&&!Object.keys(t).some(k=>k.startsWith("restriction")&&k.endsWith(":conditional"))&&f.length===1&&v.length===1&&to.length===1&&f[0].type==="way"&&v[0].type==="node"&&to[0].type==="way"&&vertices.has(v[0].ref)&&wayIds.has(f[0].ref)&&wayIds.has(to[0].ref)&&(f[0].ref!==to[0].ref||rule==="no_u_turn");
    if(!supported){issues.push("unsupported-restriction:"+r.id);continue}
    const via=v[0].ref,from=f[0].ref,target=to[0].ref;
    if(!byWay.get(from)?.some(e=>e.to===via)||!byWay.get(target)?.some(e=>e.from===via)){issues.push("incomplete-restriction:"+r.id);continue}
    const key=JSON.stringify([via,from]);
    if(!restrictions.has(key))restrictions.set(key,[]);
    restrictions.get(key).push({id:r.id,rule,target});
  }
  function turnAllowed(inId,outId){
    const a=byEdge.get(inId),b=byEdge.get(outId);
    if(!a||!b||a.to!==b.from||issues.length)return false;
    for(const r of restrictions.get(JSON.stringify([a.to,a.way]))??[]){
      if(r.rule==="no_u_turn"&&r.target===a.way){if(b.way===a.way&&b.to===a.from)return false;continue}
      if(r.rule.startsWith("no_")&&b.way===r.target||r.rule.startsWith("only_")&&b.way!==r.target)return false;
    }
    return true;
  }
  return {vertices,edges,issues,turnAllowed,completeForPilot:issues.length===0};
}
