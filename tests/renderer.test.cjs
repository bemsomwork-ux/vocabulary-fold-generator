const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
global.window=global;global.opentype=require('../libs/opentype.min.js');global.jspdf=require('../libs/jspdf.umd.min.js');
require('../libs/noto-sans-sc-bold-data.js');
for(const [k,n]of [['FOLD_LATIN_REGULAR_BASE64','NotoSans-Regular.ttf'],['FOLD_LATIN_BOLD_BASE64','NotoSans-Bold.ttf']])global[k]=fs.readFileSync(path.join(__dirname,'../libs',n)).toString('base64');
const file=path.join(__dirname,'../renderer.js');const R=fs.existsSync(file)?require(file):{};
const sample={id:'001',entries:Array.from({length:8},(_,i)=>({english:i?'forest':'road',chinese:i?'森林':'道路',ipa:i?'/ˈfɒrɪst/':'/rəʊd/',row:i+2}))};
test('A4横向、顶部记录与编号、三个空白练习栏',()=>{
  assert.equal(typeof R.layout,'function');const s=R.layout(sample,{capacity:8,showIpa:true});
  assert.equal(s.width,297);assert.equal(s.height,210);assert.equal(s.rows.length,8);
  assert.ok(s.texts.some(t=>t.value==='内容编号 001'&&t.y<15));
  assert.ok(s.texts.some(t=>t.value==='/rəʊd/'&&t.role==='ipa'));
  assert.equal(s.texts.filter(t=>t.y>25&&t.x>118).length,0);
});
test('长词组按完整单词换行，并增加对应书写格',()=>{
  const g=structuredClone(sample);g.entries[0]={english:'fall into the swimming pool',chinese:'掉进游泳池',ipa:'/fɔːl ˈɪntuː ðə ˈswɪmɪŋ puːl/',row:2};
  const s=R.layout(g,{capacity:8,showIpa:true});const row=s.rows[0];
  assert.ok(row.englishLines.length>1);assert.equal(row.englishLines.join(' '),g.entries[0].english);
  assert.ok(row.writingSets>=2);assert.ok(row.height>s.rows[1].height);
  assert.equal(s.texts.filter(t=>t.role==='ipa').slice(0,2).map(t=>t.value).join(' '),g.entries[0].ipa);
  assert.ok(s.texts.every(t=>t.x>=0&&t.x<=297&&t.y>=0&&t.y<=210));
});
test('空音标可导出，未填满的末页保留空行',()=>{
  const s=R.layout({id:'002',entries:[{english:'one',chinese:'一',ipa:''}]},{capacity:8});
  assert.equal(s.rows.length,8);assert.equal(s.texts.filter(t=>t.role==='ipa').length,0);
});
test('关闭音标仅影响显示，不修改源词条',()=>{
  const s=R.layout(sample,{capacity:8,showIpa:false});assert.equal(s.texts.filter(t=>t.role==='ipa').length,0);assert.equal(sample.entries[0].ipa,'/rəʊd/');
});
test('矢量PDF的页数与内容组一致',async()=>{
  const pdf=await R.createPdf([sample,{...sample,id:'002'}],{capacity:8});assert.equal(pdf.getNumberOfPages(),2);
  const bytes=pdf.output('arraybuffer');assert.ok(bytes.byteLength>10000);
});
