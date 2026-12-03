const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),cp=require('node:child_process');
test('offline build keeps every inline script syntactically valid, including vendor replacement tokens',()=>{
  const root=path.resolve(__dirname,'..');
  cp.execFileSync(process.execPath,['scripts/build-offline.cjs'],{cwd:root});
  const html=fs.readFileSync(path.join(root,'dist/vocabulary-fold-generator.html'),'utf8');
  assert.equal((html.match(/defer src=/g)||[]).length,0);
  const bodies=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
  assert.equal(bodies.length,12);
  for(const body of bodies)assert.doesNotThrow(()=>new vm.Script(body));
  assert.ok(html.includes('id="third-party-licenses"'));
});
