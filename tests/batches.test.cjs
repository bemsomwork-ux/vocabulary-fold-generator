const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const C=require('../core.js');
const context={window:{}};vm.runInNewContext(fs.readFileSync(require.resolve('../batches-data.js'),'utf8'),context);
const batches=JSON.parse(JSON.stringify(context.window.FOLD_BATCHES));
test('three source batches have complete bilingual vocabulary and no sentence entries',()=>{
  assert.deepEqual(batches.map(b=>[b.name,b.entries.length]),[['Hello English L2',193],['Hello English L3',232],['Hello English L4',305]]);
  for(const b of batches){assert.equal(new Set(b.entries.map(e=>e.english)).size,b.entries.length);for(const e of b.entries){assert.ok(e.english&&e.chinese&&e.ipa);assert.ok(!/[?！。]/.test(e.english));assert.notEqual(e.english,'it hurts');}}
});
test('a seeded group keeps an existing user number and reserves other built-in numbers',()=>{
  const existing={groups:[{id:'002',entries:[{english:'cat',chinese:'猫'}]}]};
  const seed={groups:[{id:'L2-001',entries:[{english:'cat',chinese:'猫'}]},{id:'L2-002',entries:[{english:'dog',chinese:'狗'}]}]};
  const merged=C.mergeRegistries(existing,seed);
  assert.equal(C.buildGroups([{english:'cat',chinese:'猫'}],8,merged).groups[0].id,'002');
  assert.equal(C.buildGroups([{english:'dog',chinese:'狗'}],8,merged).groups[0].id,'L2-002');
  assert.equal(existing.groups.length,1);
});
test('a built-in number collision fails without replacing user contents',()=>{
  assert.throws(()=>C.mergeRegistries({groups:[{id:'L2-001',entries:[{english:'cat',chinese:'猫'}]}]},{groups:[{id:'L2-001',entries:[{english:'dog',chinese:'狗'}]}]}),/冲突/);
});
