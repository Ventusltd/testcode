import tempfile,pathlib,json,unittest
from ingest import compile_tiles
class Ingest(unittest.TestCase):
 def test_seams(self):
  d={"nodes":[{"id":"1","lon":.01,"lat":.01},{"id":"2","lon":.99,"lat":.99},{"id":"3","lon":.5,"lat":.5}],"ways":[{"id":"8","nodes":["1","2"],"tags":{"highway":"residential"}},{"id":"9","nodes":["1","3"],"tags":{"highway":"footway"}}],"relations":[{"id":"10","tags":{"type":"restriction:foot"},"members":[{"type":"way","ref":"9","role":"from"}]}]}
  with tempfile.TemporaryDirectory() as p:
   p=pathlib.Path(p);m=compile_tiles(d,p,(0,0,1,1));self.assertEqual(len(m["tiles"]),25);self.assertEqual(m["quarantined_way_count"],1)
   for e in m["tiles"]:
    t=json.loads((p/e["file"]).read_text());self.assertEqual([w["id"] for w in t["ways"]],["8"]);self.assertEqual({n["id"] for n in t["nodes"]},{"1","2"})
if __name__=="__main__":unittest.main()
