(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FoldCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const normalize = value => String(value == null ? '' : value).normalize('NFC').trim().replace(/\s+/g, ' ');
  const header = value => normalize(value).toLowerCase().replace(/[\s_\-()（）/]/g, '');
  const aliases = {
    english: ['英文','英语','单词','英文原词','英文单词','英语单词','英文词组','词组','english','word','words','vocabulary'],
    chinese: ['中文','汉语','释义','中文释义','中文意思','汉语意思','意思','翻译','chinese','meaning','translation','definition'],
    ipa: ['音标','英式音标','国际音标','ipa','phonetic','phonetics','pronunciation'],
    contentId: ['内容编号','固定编号','分组编号','页序号','编号','contentid','groupid','pageid','id']
  };
  function detectColumns(rows) {
    if (!Array.isArray(rows)) throw new Error('没有可读取的表格数据。');
    let best = null, bestScore = -1;
    rows.slice(0,15).forEach((row,headerRow) => {
      const values = Array.isArray(row) ? row.map(header) : [];
      const result = {headerRow};
      for (const [key,names] of Object.entries(aliases)) result[key] = values.findIndex(v=>names.includes(v));
      const score = (result.english>=0?4:0)+(result.chinese>=0?4:0)+(result.ipa>=0?1:0)+(result.contentId>=0?1:0);
      if (score>bestScore) {best=result; bestScore=score;}
    });
    return best || {headerRow:0,english:-1,chinese:-1,ipa:-1,contentId:-1};
  }
  function normalizeId(value) {
    const id = normalize(value);
    if (!id) return '';
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,23}$/.test(id)) throw new Error(`内容编号「${id}」请使用不超过24位的字母、数字、点、下划线或短横线。`);
    return /^\d+$/.test(id) ? id.padStart(3,'0') : id;
  }
  function parseRows(rows, mapping) {
    if (!mapping || !Number.isInteger(mapping.english) || mapping.english<0) throw new Error('请选择英文列。');
    if (!Number.isInteger(mapping.chinese) || mapping.chinese<0) throw new Error('请选择中文列。');
    const selected = ['english','chinese','ipa','contentId'].map(k=>mapping[k]).filter(n=>n>=0);
    if (new Set(selected).size!==selected.length) throw new Error('不同字段不能使用同一列，请检查列对应关系。');
    const entries=[];
    for (let i=mapping.headerRow+1;i<rows.length;i++) {
      const r=rows[i]||[];
      const english=normalize(r[mapping.english]),chinese=normalize(r[mapping.chinese]);
      const ipa=mapping.ipa>=0?normalize(r[mapping.ipa]):'';
      const contentId=mapping.contentId>=0?normalizeId(r[mapping.contentId]):'';
      if (![english,chinese,ipa,contentId].some(Boolean)) continue;
      if (!english) throw new Error(`第${i+1}行缺少英文，请补齐或删除该空行。`);
      if (!chinese) throw new Error(`第${i+1}行缺少中文释义，请补齐后重新导入。`);
      if (english.length>250 || chinese.length>250 || ipa.length>350) throw new Error(`第${i+1}行内容过长，请把句子拆成较短的词组。`);
      entries.push({english,chinese,ipa,contentId,row:i+1});
    }
    if (!entries.length) throw new Error('没有找到词条，请检查表头所在行及英文、中文列。');
    if (entries.length>2000) throw new Error('一次最多导入2000条词汇，请分批导入。');
    return entries;
  }
  function contentKey(entries) {
    return JSON.stringify(entries.map(e=>[normalize(e.english),normalize(e.chinese)]));
  }
  function validateRegistry(registry) {
    if (!registry || !Array.isArray(registry.groups)) throw new Error('编号记录格式异常，请通过带编号的Excel恢复。');
    const ids=new Map(),keys=new Map();
    for (const group of registry.groups) {
      const id=normalizeId(group.id);
      if (!id || !Array.isArray(group.entries) || !group.entries.length) throw new Error('编号记录不完整，请通过带编号的Excel恢复。');
      const key=contentKey(group.entries);
      if ((ids.has(id)&&ids.get(id)!==key)||(keys.has(key)&&keys.get(key)!==id)) throw new Error('编号记录存在内容冲突，不能自动覆盖。');
      ids.set(id,key);keys.set(key,id);
    }
    return {ids,keys};
  }
  function mergeRegistries(existing, seed) {
    const registry=JSON.parse(JSON.stringify(existing));
    const {ids,keys}=validateRegistry(registry);validateRegistry(seed);
    for(const group of seed.groups){
      const id=normalizeId(group.id),key=contentKey(group.entries);
      if(keys.has(key))continue;
      if(ids.has(id)&&ids.get(id)!==key)throw new Error(`内置内容编号 ${id} 与本地编号冲突，请先导出已保存词表备份。`);
      registry.groups.push(JSON.parse(JSON.stringify(group)));ids.set(id,key);keys.set(key,id);
    }
    return registry;
  }
  function buildGroups(entries, capacity, inputRegistry) {
    capacity=Number(capacity);
    if (![6,8,10,12].includes(capacity)) throw new Error('每页词数请选择6、8、10或12。');
    if (!Array.isArray(entries)||!entries.length) throw new Error('没有可生成的词汇。');
    const registry=JSON.parse(JSON.stringify(inputRegistry||{groups:[]}));
    const {ids,keys}=validateRegistry(registry);
    const reserved=new Set(entries.map(e=>normalizeId(e.contentId)).filter(Boolean));
    const units=[],explicit=new Map();let pending=[];
    const flush=()=>{for(let i=0;i<pending.length;i+=capacity)units.push({requestedId:'',entries:pending.slice(i,i+capacity)});pending=[];};
    for(const original of entries){
      if(!normalize(original.english)||!normalize(original.chinese))throw new Error(`第${original.row||'?'}行英文或中文不完整。`);
      const e={...original,english:normalize(original.english),chinese:normalize(original.chinese),ipa:normalize(original.ipa)};
      const id=normalizeId(e.contentId);
      if(!id){pending.push(e);continue;}
      flush();
      if(!explicit.has(id)){const unit={requestedId:id,entries:[]};explicit.set(id,unit);units.push(unit);}
      explicit.get(id).entries.push(e);
    }
    flush();
    const taken=new Set([...ids.keys(),...reserved]);
    let next=Math.max(0,...Array.from(taken).filter(x=>/^\d+$/.test(x)).map(Number))+1;
    const groups=[];
    for(const unit of units){
      if(unit.entries.length>capacity)throw new Error(`内容编号 ${unit.requestedId} 有${unit.entries.length}条，超过每页${capacity}条；请调整每页词数或在Excel中拆成不同编号。`);
      const key=contentKey(unit.entries),known=keys.get(key);let id=unit.requestedId;
      if(id&&ids.has(id)&&ids.get(id)!==key)throw new Error(`内容编号 ${id} 与已保存的内容不同，发生冲突；请更换新编号。`);
      if(id&&known&&known!==id)throw new Error(`这组词已经绑定内容编号 ${known}，不能改为 ${id}。`);
      if(!id)id=known;
      if(!id){while(taken.has(String(next).padStart(3,'0')))next++;id=String(next++).padStart(3,'0');}
      taken.add(id);
      if(!ids.has(id)){registry.groups.push({id,entries:unit.entries.map(e=>({english:e.english,chinese:e.chinese}))});ids.set(id,key);keys.set(key,id);}
      groups.push({id,entries:unit.entries.map(e=>({...e,contentId:id}))});
    }
    return {groups,registry};
  }
  function numberedRows(groups){
    return [['内容编号','英文','中文','音标'],...groups.flatMap(g=>g.entries.map(e=>[g.id,e.english,e.chinese,e.ipa||'']))];
  }
  return {normalize,normalizeId,detectColumns,parseRows,contentKey,validateRegistry,mergeRegistries,buildGroups,numberedRows};
});
