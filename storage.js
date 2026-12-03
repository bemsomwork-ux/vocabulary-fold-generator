(function(root){
  'use strict';
  let db;
  function request(req){return new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
  function transaction(stores,callback){return new Promise((resolve,reject)=>{const tx=db.transaction(stores,'readwrite');tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(tx.error||new Error('本地保存失败。'));try{callback(tx);}catch(error){tx.abort();reject(error);}});}
  async function init(seed){
    if(!root.indexedDB)throw new Error('当前浏览器不支持保存词表，请使用Chrome或Edge的普通窗口。');
    db=await new Promise((resolve,reject)=>{const req=root.indexedDB.open('vocabulary-fold-generator',1);req.onupgradeneeded=()=>{req.result.createObjectStore('imports',{keyPath:'id'});req.result.createObjectStore('meta');};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(new Error('请关闭其他旧版本工具标签页后重试。'));});
    let registry=await request(db.transaction('meta').objectStore('meta').get('registry'));
    if(!registry){registry=structuredClone(seed);await transaction(['meta'],tx=>tx.objectStore('meta').put(registry,'registry'));}
    return registry;
  }
  async function list(){const records=await request(db.transaction('imports').objectStore('imports').getAll());return records.sort((a,b)=>b.importedAt-a.importedAt);}
  async function get(id){return request(db.transaction('imports').objectStore('imports').get(id));}
  async function save(record,registry){await transaction(['imports','meta'],tx=>{tx.objectStore('imports').put(record);tx.objectStore('meta').put(registry,'registry');});}
  async function saveRegistry(registry){await transaction(['meta'],tx=>tx.objectStore('meta').put(registry,'registry'));}
  async function remove(ids){await transaction(['imports'],tx=>ids.forEach(id=>tx.objectStore('imports').delete(id)));}
  root.FoldStore={init,list,get,save,saveRegistry,remove};
})(typeof globalThis!=='undefined'?globalThis:this);
