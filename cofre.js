// Cópia de segurança criptografada: AES-256-GCM, com chave feita da senha por PBKDF2-SHA-256.
// Sem a senha não há como abrir. A senha nunca é guardada nem enviada.
const FMT='nc-financeiro-copia-criptografada',VOLTAS=600000,te=new TextEncoder();
// O ambiente (real ou teste) entra na autenticação: trocar a etiqueta do arquivo faz a abertura falhar.
const aad=o=>te.encode(o.v===1?FMT+'-1':FMT+'-2-'+o.ambiente);
const b64=u=>{let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)};
const de64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function chave(senha,sal,voltas,uso){
  const k=await crypto.subtle.importKey('raw',te.encode(senha.normalize('NFC')),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:sal,iterations:voltas},k,{name:'AES-GCM',length:256},false,[uso]);
}
export const ehCofre=o=>!!o&&o.formato===FMT;
export const senhaFraca=s=>s.length<12?'Use uma senha com pelo menos 12 caracteres.':new Set(s).size<5?'Use uma senha menos repetitiva.':'';
export async function tranca(texto,senha,ambiente='real'){
  const cab={formato:FMT,v:2,ambiente};
  const sal=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
  const d=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(cab)},await chave(senha,sal,VOLTAS,'encrypt'),te.encode(texto));
  return JSON.stringify({...cab,voltas:VOLTAS,sal:b64(sal),iv:b64(iv),dados:b64(new Uint8Array(d))});
}
export async function destranca(o,senha){
  if(!ehCofre(o)||![1,2].includes(o.v)||!Number.isInteger(o.voltas)||o.voltas<100000||o.voltas>5000000)throw new Error('Este arquivo não é uma cópia do NC Financeiro que o app saiba abrir.');
  try{return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:de64(o.iv),additionalData:aad(o)},await chave(senha,de64(o.sal),o.voltas,'decrypt'),de64(o.dados)))}
  catch(e){throw new Error('Senha errada ou arquivo alterado. Nada foi importado.')}
}
export const sha256=async t=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',te.encode(t))),b=>b.toString(16).padStart(2,'0')).join('');
