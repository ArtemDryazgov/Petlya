// Limit data to this installation path, even on hosts sharing one origin.
const dbName='petlya-v1:'+new URL('./',import.meta.url).pathname;
let opening;
function db(){return opening??=new Promise((ok,no)=>{
 const r=indexedDB.open(dbName,1);
 r.onupgradeneeded=()=>r.result.createObjectStore('data');
 r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);r.onblocked=()=>no(new Error('IndexedDB blocked'));
}).catch(e=>{opening=undefined;throw e;});}
async function action(mode,fn){const d=await db();return new Promise((ok,no)=>{
 const t=d.transaction('data',mode),r=fn(t.objectStore('data'));t.oncomplete=()=>ok(r.result);t.onabort=t.onerror=()=>no(t.error||r.error);
});}
export const get=k=>action('readonly',s=>s.get(k));
export const put=(k,v)=>action('readwrite',s=>s.put(v,k));
