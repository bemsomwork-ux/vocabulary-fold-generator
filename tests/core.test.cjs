const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const target = path.join(__dirname, '../core.js');
const C = fs.existsSync(target) ? require(target) : {};
const sample = Array.from({length:9}, (_,i)=>({english:`word${i+1}`,chinese:`词义${i+1}`,ipa:'',contentId:'',row:i+2}));

test('识别中文和英文表头，音标与编号可选',()=>{
  assert.equal(typeof C.detectColumns,'function');
  assert.deepEqual(C.detectColumns([['课程词表'],['English','中文释义','IPA','内容编号']]),
    {headerRow:1,english:0,chinese:1,ipa:2,contentId:3});
});
test('跳过空白行并保留 Excel 行号和前导零编号',()=>{
  const rows=[['英文','中文','音标','内容编号'],['road','道路','/rəʊd/','001'],['','','',''],['forest','森林','','001']];
  const result=C.parseRows(rows,C.detectColumns(rows));
  assert.equal(result.length,2); assert.equal(result[0].contentId,'001'); assert.equal(result[1].row,4);
});
test('缺少中文时报出对应行，不自动拼凑词义',()=>{
  assert.throws(()=>C.parseRows([['英文','中文'],['road','']],{headerRow:0,english:0,chinese:1,ipa:-1,contentId:-1}),/第2行.*中文/);
});
test('9个词按8个一页分成两组，末页只有1个词',()=>{
  const result=C.buildGroups(sample,8,{groups:[]});
  assert.deepEqual(result.groups.map(g=>g.entries.length),[8,1]);
  assert.deepEqual(result.groups.map(g=>g.id),['001','002']);
});
test('重复导入及音标补充沿用内容编号',()=>{
  const first=C.buildGroups(sample,8,{groups:[]});
  const again=C.buildGroups(sample.map(e=>({...e,ipa:'/x/'})),8,first.registry);
  assert.deepEqual(again.groups.map(g=>g.id),['001','002']);
  assert.equal(again.registry.groups.length,2);
});
test('只重新导入第二组仍保留002，而不按打印位置重编号',()=>{
  const first=C.buildGroups(sample,8,{groups:[]});
  assert.equal(C.buildGroups(sample.slice(8),8,first.registry).groups[0].id,'002');
});
test('显式编号冲突不能覆盖已有内容绑定',()=>{
  const first=C.buildGroups(sample.slice(0,8),8,{groups:[]});
  assert.throws(()=>C.buildGroups([{english:'new',chinese:'新',contentId:'001',row:2}],8,first.registry),/001.*(冲突|不同)/);
});
test('相同词组的显式编号不同也应阻止误编号',()=>{
  const first=C.buildGroups(sample.slice(0,8),8,{groups:[]});
  assert.throws(()=>C.buildGroups(sample.slice(0,8).map(e=>({...e,contentId:'099'})),8,first.registry),/001|099/);
});
test('显式编号每组超过容量时提示，不拆出重复编号',()=>{
  assert.throws(()=>C.buildGroups(sample.map(e=>({...e,contentId:'A01'})),8,{groups:[]}),/A01.*8/);
});
test('显式编号和自动编号混排不会抢占后面的预留编号',()=>{
  const result=C.buildGroups([...sample.slice(0,8),{...sample[8],contentId:'001'}],8,{groups:[]});
  assert.deepEqual(result.groups.map(g=>g.id),['002','001']);
});
test('导出词表含稳定编号和音标，能再次导入',()=>{
  const first=C.buildGroups(sample,8,{groups:[]});
  const rows=C.numberedRows(first.groups);
  assert.deepEqual(rows[0],['内容编号','英文','中文','音标']);
  const again=C.buildGroups(C.parseRows(rows,C.detectColumns(rows)),8,{groups:[]});
  assert.deepEqual(again.groups.map(g=>g.id),['001','002']);
});
test('非法容量和空词表在导出前拒绝',()=>{
  assert.throws(()=>C.buildGroups(sample,0,{groups:[]}),/每页/);
  assert.throws(()=>C.buildGroups([],8,{groups:[]}),/词/);
});
