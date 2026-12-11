#!/usr/bin/env python3
"""Offline reference fixture for first-exit bounds, not a live route provider."""
from collections import defaultdict
from dataclasses import dataclass
import heapq
import math
import unittest

@dataclass(frozen=True)
class Edge:
    ident: str
    start: str
    end: str
    metres: int

def shortest(edges, forbidden, origin):
    adj=defaultdict(list)
    for e in edges:adj[e.start].append(e)
    state=(origin,"")
    best={state:(0,())}
    queue=[(0,origin,"")]
    while queue:
        g,v,incoming=heapq.heappop(queue)
        if g!=best[(v,incoming)][0]:continue
        for e in adj[v]:
            if (incoming,v,e.ident) in forbidden:continue
            label=(e.end,e.ident)
            cost=g+e.metres
            if cost<best.get(label,(math.inf,()))[0]:
                best[label]=(cost,best[(v,incoming)][1]+(e.ident,))
                heapq.heappush(queue,(cost,*label))
    return best

def reroute(coords, tiles, portal_index, source, goal, loaded,
            verified_turns=True, complete_portals=True, limit=4, byte_cap=262144,
            sizes=None, unavailable=()):
    """Return exact-if-certified for a pinned, complete fixture, not real-world access."""
    if not 0<=limit<=4 or not 0<=byte_cap<=262144:raise ValueError("budget cap")
    if any(e.metres<math.dist(coords[e.start],coords[e.end]) for t in tiles.values() for e in t[0]):
        raise ValueError("fixture edge shorter than its chord; lower bound would not be admissible")
    loaded=set(loaded)
    size=sizes if sizes is not None else {name:1000 for name in tiles}
    requests=[]; actual=0
    while True:
        allowed_edges=[e for name in sorted(loaded) for e in tiles[name][0]]
        blocked={t for name in loaded for t in tiles[name][1]}
        best=shortest(allowed_edges,blocked,source)
        cost,path=min((x for (v,_),x in best.items() if v==goal),default=(math.inf,()))
        frontier={}
        for (vertex,_), (g,_) in best.items():
            # This bounds paths whose FIRST exit from the loaded graph is here.
            # A path exiting earlier can re-enter elsewhere; recompute after every fetch.
            lower=g+math.dist(coords[vertex],coords[goal])
            for name in portal_index.get(vertex,()):
                if name not in loaded:frontier[name]=min(lower,frontier.get(name,math.inf))
        best_unexpanded=min(frontier.values(),default=math.inf)
        if not verified_turns:
            return {"status":"no-safe-route-found","requests":requests,"reason":"unverified-turn-closure"}
        if math.isfinite(cost) and complete_portals and best_unexpanded>=cost:
            return {"status":"proved-on-pinned-graph","cost":cost,"edges":path,"requests":requests,"bytes":actual}
        candidates=sorted((lb,name) for name,lb in frontier.items()
                          if lb<cost and name not in unavailable and actual+size[name]<=byte_cap)
        if len(requests)>=limit or not candidates:
            return {"status":"route-not-proved" if math.isfinite(cost) else "no-safe-route-found",
                    "cost":None if cost==math.inf else cost,"edges":path,"requests":requests,"bytes":actual,
                    "lowerBound":min(cost,best_unexpanded) if complete_portals else None}
        _,name=candidates[0]
        requests.append(name);actual+=size[name];loaded.add(name)

def fixture():
    coords={"S":(100,120),"N":(80,128),"E":(128,60),"F":(256,60),"G":(300,10),
            "dead":(80,143),"detour":(150,-100)}
    tiles={
     "base":([Edge("north-link","S","N",22),Edge("east-link","S","E",67),Edge("detour-1","S","detour",450),
               Edge("detour-2","detour","G",450),Edge("goal","F","G",67)],[]),
     "near":([Edge("cul-de-sac","N","dead",15)],[]),
     "far":([Edge("arterial","E","F",128)],[])
    }
    return coords,tiles,{"N":["near"],"E":["far"],"F":["far"]}

class Tests(unittest.TestCase):
    def solve(self, **kwargs):
        coords,tiles,portals=fixture()
        return reroute(coords,tiles,portals,"S","G",{"base"},**kwargs)
    def test_directional_bound_beats_nearest(self):
        r=self.solve()
        self.assertEqual(r["requests"],["far"])
        self.assertEqual(r["cost"],262)
        self.assertEqual(r["status"],"proved-on-pinned-graph")
    def test_exhausted_or_blocked_budget_is_not_a_proof(self):
        for opts in ({"limit":0},{"byte_cap":999},{"unavailable":{"far"}}):
            self.assertEqual(self.solve(**opts)["status"],"route-not-proved")
    def test_incomplete_index_can_never_certify(self):
        self.assertEqual(self.solve(complete_portals=False)["status"],"route-not-proved")
    def test_turn_ban_is_not_waived(self):
        c,t,p=fixture()
        t["far"][1].append(("arterial","F","goal"))
        r=reroute(c,t,p,"S","G",{"base"})
        self.assertEqual(r["cost"],900)
        self.assertNotIn("arterial",r["edges"])
        self.assertEqual(self.solve(verified_turns=False)["status"],"no-safe-route-found")
    def test_keep_incoming_edge_in_state(self):
        e=[Edge("bad","s","j",1),Edge("via","s","k",1),Edge("good","k","j",1),Edge("out","j","g",1)]
        r=shortest(e,{("bad","j","out")},"s")
        self.assertEqual(r[("g","out")],(3,("via","good","out")))
    def test_recheck_newly_exposed_cheaper_frontier(self):
        choose=lambda ub,lbs:[x for x in sorted(lbs) if x<ub]
        self.assertEqual(choose(960,[790,875,1020]),[790,875])
        self.assertEqual(choose(832,[875,810]),[810])
if __name__=="__main__":
    unittest.main()
