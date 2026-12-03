(function(){
  'use strict';
  const C=window.FoldCore,R=window.FoldRenderer,S=window.FoldStore;
  const $=id=>document.getElementById(id);
  const seed=C.mergeRegistries(window.FOLD_SEED,window.FOLD_BUILTIN_SEED||{groups:[]});
  const state={registry:structuredClone(seed),groups:[],scenes:[],entries:[],page:0,capacity:8,showIpa:true,busy:false,dbReady:false,candidate:null,activeSource:null,activeRecord:null,history:[],printPrepared:false};
  const ipaLookup=new Map([...(window.FOLD_BATCHES||[]).flatMap(b=>b.entries),...window.FOLD_SAMPLE].filter(e=>e.ipa).map(e=>[e.english.toLowerCase(),e.ipa]));
  const fieldIds={english:'englishColumn',chinese:'chineseColumn',ipa:'ipaColumn',contentId:'idColumn'};
  function message(value,error=false){$('message').textContent=value;$('message').classList.toggle('error',error);}
  function updateButtons(){
    for(const el of document.querySelectorAll('button,select,input'))el.disabled=state.busy;
    $('previousPage').disabled=state.busy||state.page===0;$('nextPage').disabled=state.busy||state.page>=state.groups.length-1;
    for(const id of ['exportAll','exportCurrent','exportWorkbook','printCurrent','printAll'])$(id).disabled=state.busy||!state.groups.length;
    $('deleteHistory').disabled=state.busy||!$('historyList').querySelector('input:checked');
    $('historyButton').disabled=state.busy||!state.dbReady;
  }
  function busy(value){state.busy=value;updateButtons();}
  const pause=()=>new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
  function settings(){return {capacity:state.capacity,showIpa:state.showIpa};}
  function render(){
    clearPrint();
    const group=state.groups[state.page];if(!group)return;
    $('previewPaper').innerHTML=R.renderSvg(state.scenes[state.page]);$('previewPaper').setAttribute('aria-busy','false');
    $('currentId').textContent=group.id;$('pageIndicator').textContent=`${state.page+1} / ${state.groups.length}`;
    $('pageContent').textContent=`当前页 ${group.entries.length} 个词条`;
    $('wordSummary').textContent=`${state.entries.length}个词条 · ${state.groups.length}页`;
    updateButtons();
  }
  function populateSheets(){
    $('sheetSelect').replaceChildren();state.candidate.sheets.forEach((sheet,i)=>$('sheetSelect').add(new Option(sheet.name,String(i))));
    $('sheetSelect').value=String(state.candidate.selectedSheet||0);
  }
  function currentSheet(){return state.candidate.sheets[Number($('sheetSelect').value)||0];}
  function setMapping(mapping){
    $('headerRow').value=String(mapping.headerRow+1);const rows=currentSheet().rows;
    const count=Math.max(...rows.slice(0,Math.min(15,rows.length)).map(r=>r.length),2);
    const labels=rows[mapping.headerRow]||[];
    for(const [key,id]of Object.entries(fieldIds)){
      $(id).replaceChildren(new Option('不使用','-1'));
      for(let i=0;i<count;i++)$(id).add(new Option(`${window.XLSX.utils.encode_col(i)} · ${String(labels[i]||'无表头').slice(0,25)}`,String(i)));
      $(id).value=String(mapping[key]??-1);
    }
  }
  function getMapping(){const m={headerRow:Number($('headerRow').value)-1};for(const [key,id]of Object.entries(fieldIds))m[key]=Number($(id).value);return m;}
  async function refreshHistory(){
    if(!state.dbReady)return;state.history=await S.list();$('historyCount').textContent=String(state.history.length);renderHistory();
  }
  async function commit(entries,capacity,showIpa,candidate,mapping){
    const built=C.buildGroups(entries,capacity,state.registry);
    const scenes=built.groups.map(g=>R.layout(g,{capacity,showIpa}));
    let record=null;
    if(!candidate.isDemo){
      record={id:candidate.recordId||(crypto.randomUUID?.()||`${Date.now()}-${Math.random().toString(36).slice(2)}`),filename:candidate.filename,
        importedAt:candidate.importedAt||Date.now(),sheets:candidate.sheets,selectedSheet:candidate.selectedSheet||0,mapping,capacity,showIpa,
        wordCount:entries.length,pageCount:built.groups.length,contentIds:built.groups.map(g=>g.id)};
      if(!state.dbReady)throw new Error('当前无法保存词表，请使用Chrome或Edge普通窗口重新打开工具后再导入。');
      await S.save(record,built.registry);candidate.recordId=record.id;candidate.importedAt=record.importedAt;
    }else if(state.dbReady)await S.saveRegistry(built.registry);
    state.registry=built.registry;state.groups=built.groups;state.scenes=scenes;state.entries=entries;state.page=0;state.capacity=capacity;state.showIpa=showIpa;state.activeRecord=record;
    state.candidate=candidate;candidate.mapping=mapping;state.activeSource=structuredClone(candidate);
    $('capacity').value=String(capacity);$('showIpa').checked=showIpa;
    $('fileName').textContent=candidate.filename;$('saveState').textContent=record?'已保存':candidate.isPreset?'内置批次':'示例';
    $('batchSelect').value=candidate.presetId||'';
    populateSheets();setMapping(mapping);
    const missing=entries.filter(e=>!e.ipa).length;
    render();await refreshHistory();
    message(`${record?'已自动保存词表。':candidate.isPreset?'已载入教材批次。':'示例已就绪。'}${missing?` ${missing}条未提供音标，可在Excel补充。`:'预览与PDF使用同一版式。'}`);
  }
  async function applyCandidate(){
    state.candidate.selectedSheet=Number($('sheetSelect').value)||0;
    const mapping=getMapping();const entries=C.parseRows(currentSheet().rows,mapping).map(e=>({...e,ipa:e.ipa||ipaLookup.get(e.english.toLowerCase())||''}));
    await commit(entries,Number($('capacity').value),$('showIpa').checked,state.candidate,mapping);
  }
  async function safeAction(action){if(state.busy)return;busy(true);try{await pause();await action();}catch(error){message(error.message||'操作未完成，请检查词表。',true);}finally{busy(false);}}
  async function importFile(file){
    if(!file)return;if(!/\.(xlsx|xls|csv)$/i.test(file.name))throw new Error('请选择Excel（.xlsx/.xls）或CSV文件。');
    if(file.size>10*1024*1024)throw new Error('文件超过10MB，请删除不需要的工作表或分批导入。');
    message('正在读取词表…');const workbook=window.XLSX.read(await file.arrayBuffer(),{type:'array',dense:true});
    const sheets=workbook.SheetNames.map(name=>{
      const sheet=workbook.Sheets[name];const range=sheet['!ref']?window.XLSX.utils.decode_range(sheet['!ref']):null;
      if(range&&(range.e.r>10000||range.e.c>200))throw new Error(`工作表「${name}」范围过大，请只保留词汇区域。`);
      return {name,rows:window.XLSX.utils.sheet_to_json(sheet,{header:1,defval:'',blankrows:true,raw:false,range:0})};
    });
    if(!sheets.length)throw new Error('文件中没有工作表。');
    state.candidate={filename:file.name,sheets,selectedSheet:0,isDemo:false};populateSheets();const mapping=C.detectColumns(sheets[0].rows);setMapping(mapping);
    if(mapping.english<0||mapping.chinese<0)$('mappingDetails').open=true;
    await applyCandidate();
  }
  async function loadDemo(){
    const rows=[['英文','中文','音标'],...window.FOLD_SAMPLE.map(e=>[e.english,e.chinese,e.ipa])];
    state.candidate={filename:'示例词表 · 视频前8词',sheets:[{name:'词表',rows}],isDemo:true,presetId:'demo',selectedSheet:0};populateSheets();const mapping=C.detectColumns(rows);setMapping(mapping);
    $('capacity').value='8';$('showIpa').checked=true;await applyCandidate();
  }
  async function loadBatch(id){
    const batch=window.FOLD_BATCHES.find(b=>b.id===id);if(!batch)throw new Error('找不到这个内容批次。');
    const rows=[['英文','中文','音标'],...batch.entries.map(e=>[e.english,e.chinese,e.ipa])];
    state.candidate={filename:batch.name,sheets:[{name:'词表',rows}],isDemo:true,isPreset:true,presetId:id,selectedSheet:0};
    populateSheets();setMapping(C.detectColumns(rows));$('capacity').value=String(batch.capacity);$('showIpa').checked=true;await applyCandidate();
  }
  function writeWorkbook(rows,filename){const wb=window.XLSX.utils.book_new(),ws=window.XLSX.utils.aoa_to_sheet(rows);ws['!cols']=[{wch:16},{wch:33},{wch:28},{wch:40}];window.XLSX.utils.book_append_sheet(wb,ws,'词表');window.XLSX.writeFile(wb,filename,{compression:true});}
  async function exportPdf(currentOnly){
    const groups=currentOnly?[state.groups[state.page]]:state.groups;
    const pdf=await R.createPdf(groups,settings(),p=>message(`正在导出 ${p.done} / ${p.total} 页…`));
    pdf.save(currentOnly?`五栏折页_${groups[0].id}.pdf`:`五栏折页_${groups[0].id}${groups.length>1?'_等'+groups.length+'组':''}.pdf`);
    message(`已导出${groups.length}页PDF，打印请选择A4横向、实际大小100%。`);
  }
  function clearPrint(){state.printPrepared=false;$('printRoot').replaceChildren();}
  function appendPrintScene(scene){
    const sheet=document.createElement('section');sheet.className='print-sheet';sheet.dataset.contentId=scene.id;sheet.innerHTML=R.renderSvg(scene);$('printRoot').append(sheet);
  }
  async function printPages(currentOnly){
    if(typeof window.print!=='function')throw new Error('当前浏览器不支持打印，请先导出PDF再打印。');
    clearPrint();const scenes=currentOnly?[state.scenes[state.page]]:state.scenes;
    if(!scenes.length)throw new Error('没有可打印的页面。');
    try{
      for(let i=0;i<scenes.length;i++){appendPrintScene(scenes[i]);if(i%4===0){message(`正在准备打印 ${i+1} / ${scenes.length} 页…`);await pause();}}
      state.printPrepared=true;message(`打印${scenes.length}页：选择A4横向、100%，关闭页眉页脚。`);
      await pause();window.print();
    }catch(error){clearPrint();throw error;}
  }
  function renderHistory(){
    const list=$('historyList');list.replaceChildren();$('selectAllHistory').checked=false;
    if(!state.history.length){const p=document.createElement('p');p.className='empty-history';p.textContent='还没有导入记录，成功导入后会自动保存在这里。';list.append(p);updateButtons();return;}
    for(const record of state.history){
      const row=document.createElement('div');row.className='history-row';
      const check=document.createElement('input');check.type='checkbox';check.value=record.id;check.setAttribute('aria-label',`选择 ${record.filename}`);check.addEventListener('change',updateButtons);
      const copy=document.createElement('div');copy.className='history-copy';const strong=document.createElement('strong');strong.textContent=record.filename;
      const detail=document.createElement('p');detail.textContent=`${record.wordCount}词 · ${record.pageCount}页 · ${new Date(record.importedAt).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})}`;
      copy.append(strong,detail);const open=document.createElement('button');open.type='button';open.className='button secondary';open.textContent='打开';
      open.addEventListener('click',()=>{ $('historyDialog').close();safeAction(async()=>{
        const saved=await S.get(record.id);if(!saved)throw new Error('这份词表已被删除。');
        state.candidate={...saved,recordId:saved.id,isDemo:false};populateSheets();$('capacity').value=String(saved.capacity);$('showIpa').checked=saved.showIpa;setMapping(saved.mapping);await applyCandidate();
      });});row.append(check,copy,open);list.append(row);
    }updateButtons();
  }
  $('fileInput').addEventListener('change',event=>{const file=event.target.files?.[0];safeAction(()=>importFile(file));event.target.value='';});
  for(const name of ['dragenter','dragover'])$('dropZone').addEventListener(name,event=>{event.preventDefault();$('dropZone').classList.add('dragover');});
  for(const name of ['dragleave','drop'])$('dropZone').addEventListener(name,event=>{event.preventDefault();$('dropZone').classList.remove('dragover');});
  $('dropZone').addEventListener('drop',event=>safeAction(()=>importFile(event.dataTransfer.files?.[0])));
  $('demoButton').addEventListener('click',()=>safeAction(loadDemo));
  $('batchSelect').addEventListener('change',()=>safeAction(async()=>{const id=$('batchSelect').value;try{if(id==='demo')await loadDemo();else if(id)await loadBatch(id);}catch(error){$('batchSelect').value=state.activeSource?.presetId||'';throw error;}}));
  $('templateButton').addEventListener('click',()=>safeAction(()=>writeWorkbook([['内容编号','英文','中文','音标'],...window.FOLD_SAMPLE.map(e=>['',e.english,e.chinese,e.ipa])],'五栏折页_Excel模板.xlsx')));
  $('sheetSelect').addEventListener('change',()=>safeAction(async()=>{const mapping=C.detectColumns(currentSheet().rows);setMapping(mapping);await applyCandidate();}));
  $('headerRow').addEventListener('change',()=>{const mapping=getMapping();mapping.headerRow=Math.min(14,Math.max(0,mapping.headerRow||0));setMapping(mapping);});
  $('applyMapping').addEventListener('click',()=>safeAction(applyCandidate));
  for(const id of ['capacity','showIpa'])$(id).addEventListener('change',()=>safeAction(async()=>{
    try{const source=structuredClone(state.activeSource);await commit(state.entries,Number($('capacity').value),$('showIpa').checked,source,source.mapping);}
    catch(error){$('capacity').value=String(state.capacity);$('showIpa').checked=state.showIpa;throw error;}
  }));
  $('previousPage').addEventListener('click',()=>{if(state.page>0){state.page--;render();}});$('nextPage').addEventListener('click',()=>{if(state.page<state.groups.length-1){state.page++;render();}});
  $('exportAll').addEventListener('click',()=>safeAction(()=>exportPdf(false)));$('exportCurrent').addEventListener('click',()=>safeAction(()=>exportPdf(true)));
  $('printCurrent').addEventListener('click',()=>safeAction(()=>printPages(true)));$('printAll').addEventListener('click',()=>safeAction(()=>printPages(false)));
  window.addEventListener('beforeprint',()=>{if(!state.printPrepared&&state.scenes.length){clearPrint();appendPrintScene(state.scenes[state.page]);state.printPrepared=true;}});
  window.addEventListener('afterprint',()=>{if(state.printPrepared){clearPrint();message('打印窗口已关闭，可继续使用词表。');}});
  $('exportWorkbook').addEventListener('click',()=>safeAction(()=>{writeWorkbook(C.numberedRows(state.groups),'五栏折页_带编号词表.xlsx');message('已导出带编号词表，换电脑导入时也能保留原编号。');}));
  $('historyButton').addEventListener('click',()=>safeAction(async()=>{await refreshHistory();$('historyDialog').showModal();}));$('closeHistory').addEventListener('click',()=>$('historyDialog').close());
  $('selectAllHistory').addEventListener('change',event=>{for(const box of $('historyList').querySelectorAll('input'))box.checked=event.target.checked;updateButtons();});
  $('deleteHistory').addEventListener('click',()=>safeAction(async()=>{
    const ids=Array.from($('historyList').querySelectorAll('input:checked'),box=>box.value);if(!ids.length)return;await S.remove(ids);
    if(state.activeRecord&&ids.includes(state.activeRecord.id)){state.activeRecord=null;state.activeSource={...state.activeSource,recordId:null,isDemo:true};state.candidate=structuredClone(state.activeSource);$('saveState').textContent='未保存';}
    await refreshHistory();message(`已删除${ids.length}份导入记录。`);
  }));
  async function start(){
    busy(true);try{await pause();R.getFonts();try{state.registry=C.mergeRegistries(await S.init(seed),seed);await S.saveRegistry(state.registry);state.dbReady=true;$('storageStatus').textContent='当前浏览器 · 自动保存';}catch(error){$('storageStatus').textContent='本地保存不可用';message(error.message,true);}
      $('batchSelect').add(new Option('自行导入 / 已保存词表',''));for(const batch of window.FOLD_BATCHES)$('batchSelect').add(new Option(`${batch.name} · ${batch.entries.length}条`,batch.id));$('batchSelect').add(new Option('示例 · 视频前8词','demo'));
      await loadBatch(window.FOLD_BATCHES[0].id);if(!state.dbReady)message('当前浏览器无法保存导入内容，请用Chrome或Edge的普通窗口打开工具。',true);
    }catch(error){message(error.message,true);$('previewPaper').textContent='预览未能加载，请重新打开完整HTML文件。';}finally{busy(false);}
  }
  start();
})();
