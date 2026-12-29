import{initializeApp}from'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import{getAuth,onAuthStateChanged,signInWithPopup,GoogleAuthProvider,signInWithEmailAndPassword,createUserWithEmailAndPassword,updateProfile,sendEmailVerification,sendPasswordResetEmail,signOut}from'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import{getFirestore,initializeFirestore,collection,doc,getDoc,getDocs,query,where,orderBy,Timestamp,runTransaction,onSnapshot,serverTimestamp}from'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import{CAT_EMP,CAT_DIST,cent,soma,ativos,entradas,saidas,emprestimos,receitas,despesas,lucro,faltaJuros,ehDistribuicao,distribuicao,dividir,assinatura,resumo,porCliente,lerArquivo,norm,grupoDe,ITENS,podeVer,guardaT,soltaT,CAT_EST,ehEstorno,pagoDe,abertoDe,somaAberto,situacao,semParcial,hojeBR,pesoDe,PESOS,totaisDe,resumoCad,disponivelBanco,dividas,iguais,cc,NADA,pagaContrato,somaContrato,pagoContratos,passaContrato,usaSaldo}from'./calc.js';
import{ehCofre,senhaFraca,tranca,destranca,sha256}from'./cofre.js';

const CATS=['Inventário','Equipe','Alimentação','Transporte','Imposto/Nota','Empréstimo','Parcela','Sistema','Contador','Material','Outros'],INCAT=['Inventário'],FORMAS=['Pix','Dinheiro','Cartão','Boleto','Transferência','Outro'];
const PAPEIS={admin:'Administrador',editor:'Lançador',leitor:'Só ver'};
const $=id=>document.getElementById(id);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const opts=a=>a.map(c=>'<option>'+esc(c)+'</option>').join('');
const p2=n=>String(n).padStart(2,'0'),fmt=d=>d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate());
const hoje=()=>hojeBR(); // sempre a data do Brasil, a mesma do banco, seja qual for o fuso do aparelho
const brl=n=>n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const pct=x=>x.toFixed(1).replace('.',',')+'%';

const cfg=window.NC_FIN_CONFIG||{},AMB=cfg.ambiente==='teste'?'teste':'real';
let auth,db,eu=null,papel='',tab='painel',filt='todos',cliP='ano',MK='',S,arq=null,editId='',aberto='',hist=null,subs=[],subAcesso=null,telaLogin='entrar',aviso='',rascunho='',ocupado=false,impRep=false,editVer=0,ver=[],copia=null,consumo=null,passo=0;
const zera=()=>{S={tot:null,todos:[],dist:[],tx:[],budget:{},cad:lerCad({}),usuarios:[],pedidos:[],pronto:false};MK=hoje().slice(0,7);arq=null;editId='';aberto='';hist=null;consumo=null;if(copia)URL.revokeObjectURL(copia.u);copia=null;tab='painel'};
const lerCad=c=>({clientes:c.clientes||[],responsaveis:c.responsaveis||[],socios:c.socios||[],obrigacoes:c.obrigacoes||[],contratos:c.contratos||[],reserva:c.reserva||0,saldoInicial:c.saldoInicial||0});
zera();
const admin=()=>papel==='admin',edita=()=>admin()||papel==='editor';
const pode=item=>podeVer(papel,ver,item),grupos=()=>['entrada','saida','equipe','restrito'].filter(g=>pode(g==='restrito'?'lucro':g));
const novoId=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('');
rascunho=novoId();
const carimbo=()=>({alteradoPor:eu.uid,alteradoEm:serverTimestamp()});

/* ---------- consumo ---------- */
// Conta o que este aparelho pede ao Firebase. l = leituras, g = gravações, a = exclusões, r = leituras feitas pelas regras (aproximadas).
// O número oficial é o do console do Firebase. O dia vira à meia-noite da Califórnia, como no limite grátis.
const LIMITE={l:50000,g:20000,a:20000},diaUso=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
let uso={},usoSujo=false;
const guarda=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);localStorage.setItem(k,v)}catch(e){}return null};
function usoHoje(){const d=diaUso();if(uso.dia!==d){try{uso=JSON.parse(guarda('nc-fin-uso'))||{}}catch(e){uso={}}if(uso.dia!==d)uso={dia:d,l:0,g:0,a:0,r:0}}return uso}
function mede(k,n=1){usoHoje()[k]+=n;usoSujo=true;guarda('nc-fin-uso',JSON.stringify(uso))}
function ouve(r,ok,ruim){let um=true;mede('r');
  // Sem includeMetadataChanges, a confirmação do servidor pode não chegar quando o dado já estava na memória.
  return onSnapshot(r,{includeMetadataChanges:true},q=>{
    const n=q.docChanges?q.docChanges().length:1;if(!um&&!n)return;
    if(!q.metadata.fromCache){mede('l',um&&q.docs?Math.max(1,q.docs.length):n);um=false}
    ok(q)},ruim)}
const semLer=()=>Object.assign(new Error('Sem conexão: não deu para ler os dados. Tente de novo.'),{rede:true});
async function leGrupo(r){let k;const q=await Promise.race([getDocs(r),new Promise((_,n)=>{k=setTimeout(()=>n(semLer()),20000)})]).finally(()=>clearTimeout(k));if(q.metadata.fromCache)throw semLer();mede('l',Math.max(1,q.docs.length));mede('r');return q}
async function enviaUso(){
  if(!cfg.medirConsumo||!papel||!usoSujo||ocupado||!navigator.onLine)return;
  let ap=guarda('nc-fin-aparelho');if(!ap){ap=novoId().slice(0,8);guarda('nc-fin-aparelho',ap)}
  try{const u={...usoHoje()};await grava(async x=>{x.set(doc(db,'consumo',u.dia+'_'+eu.uid+'_'+ap),{dia:u.dia,email:eu.email,l:u.l,g:u.g+1,a:u.a,r:u.r+1})});usoSujo=false}catch(e){console.error(e.code||e.message)}
}
const enviaUsoJa=()=>{const o=ocupado;ocupado=false;return enviaUso().finally(()=>{ocupado=o})};
setInterval(enviaUso,60000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')enviaUso()});

/* ---------- gravação ---------- */
// Toda gravação só vale com resposta do servidor. Sem internet ela falha na hora, em vez de ficar na fila sem avisar.
const semRede=()=>Object.assign(new Error('Sem conexão: não deu para confirmar. O que você digitou continua na tela. Quando a internet voltar, tente de novo: não vai duplicar.'),{rede:true});
// Conta leituras de cada tentativa e gravações só quando o servidor confirma.
async function umaTransacao(f){
  let n;const res=await runTransaction(db,t=>{n={g:0,a:0};return f({get:r=>{mede('l');return t.get(r)},set:(r,d)=>{n.g++;t.set(r,d)},update:(r,d)=>{n.g++;t.update(r,d)},delete:r=>{n.a++;t.delete(r)}})});
  mede('g',n.g);if(n.a)mede('a',n.a);mede('r',n.g>1?2:1);return res;
}
async function grava(f){
  if(!navigator.onLine)throw semRede();
  let r;const limite=new Promise((_,n)=>{r=setTimeout(()=>n(semRede()),20000)});
  // Se duas pessoas gravam juntas, as regras recusam a segunda. Relendo os dados, ou ela entra, ou o aviso certo aparece.
  const tentar=async()=>{for(let i=0;;i++)try{return await umaTransacao(f)}catch(e){if(e.code!=='permission-denied'||i===4)throw e;await new Promise(k=>setTimeout(k,150+Math.random()*250))}};
  try{return await Promise.race([tentar(),limite])}
  catch(e){throw['unavailable','deadline-exceeded'].includes(e.code)?semRede():e}
  finally{clearTimeout(r)}
}
async function umaVez(f){if(ocupado)return;ocupado=true;try{await f()}finally{ocupado=false}}

/* ---------- mensagens ---------- */
function erro(e){
  const c=e&&e.code||'';
  return{'permission-denied':'Você não tem permissão para fazer isso.','unavailable':'Sem conexão com o banco. Confira a internet.','resource-exhausted':'O limite de uso do Firebase foi atingido.',
  'auth/invalid-credential':'E-mail ou senha incorretos.','auth/wrong-password':'E-mail ou senha incorretos.','auth/user-not-found':'E-mail ou senha incorretos.','auth/invalid-email':'E-mail inválido.','auth/missing-password':'Informe a senha.','auth/email-already-in-use':'Este e-mail já tem conta. Toque em Entrar.','auth/weak-password':'Senha fraca. Use pelo menos 8 caracteres.','auth/password-does-not-meet-requirements':'A senha não atende às exigências. Use uma senha mais forte.','auth/too-many-requests':'Muitas tentativas. Espere alguns minutos.','auth/popup-blocked':'O navegador bloqueou a janela do Google. Libere e tente de novo.','auth/popup-closed-by-user':'A janela do Google foi fechada.','auth/cancelled-popup-request':'A janela do Google foi fechada.','auth/unauthorized-domain':'Este endereço não está autorizado no Firebase (Authentication, Domínios autorizados).','auth/operation-not-allowed':'Este tipo de login não está ligado no Firebase.','auth/user-disabled':'Esta conta foi desativada.','auth/network-request-failed':'Sem conexão. Confira a internet.'}[c]||(c?'Não deu certo ('+c+').':e&&e.message||'Não deu certo.');
}
async function tenta(f){await umaVez(async()=>{try{await f()}catch(e){alert(erro(e))}})}

/* ---------- entrada e acesso ---------- */
function telaEntrar(){
  const nova=telaLogin==='criar';
  return'<h1>NC Financeiro</h1><p class="sub">Acesso restrito a pessoas autorizadas.</p><div class="sec"><button class="btn" id="l-google">Entrar com Google</button><p class="sub" style="text-align:center;margin:12px 0">ou com e-mail e senha</p>'
  +(nova?'<div style="margin-bottom:10px"><label for="l-nome">Nome</label><input id="l-nome" maxlength="100" autocomplete="name"></div>':'')
  +'<div style="margin-bottom:10px"><label for="l-email">E-mail</label><input id="l-email" type="email" autocomplete="username"></div><div style="margin-bottom:12px"><label for="l-senha">Senha</label><input id="l-senha" type="password" autocomplete="'+(nova?'new-password':'current-password')+'"></div>'
  +'<button class="btn alt" id="l-ir">'+(nova?'Criar conta':'Entrar')+'</button><div class="sub" id="l-err" role="alert" style="margin-top:8px;color:var(--out)">'+esc(aviso)+'</div></div>'
  +'<button class="link" id="l-troca">'+(nova?'Já tenho conta':'Criar conta')+'</button>'+(nova?'':'<button class="link" id="l-esqueci">Esqueci a senha</button>');
}
const topo=()=>'<div class="topo"><span class="sub">'+esc(eu.email)+' · '+esc(PAPEIS[papel]||'sem acesso')+'</span><button class="link" id="sair">Sair</button></div>'+(S.tot&&S.tot.lote?'<p class="neg" id="andamento" role="status">Importação ou restauração em andamento: '+S.tot.qLote+' registro(s) gravado(s). As outras gravações esperam ela terminar.'+(admin()&&!ocupado?' Se foi interrompida, escolha o mesmo arquivo em Cadastros, Importar: ela continua de onde parou. <button class="chip" id="solta">Desistir por agora</button>':'')+'</p>':'')+(navigator.onLine?'':'<p class="neg" id="offline" role="status">Sem internet. Você vê os últimos dados carregados, mas não dá para salvar agora.</p>');
const telaVerificar=()=>topo()+'<h1>Confirme seu e-mail</h1><p>Enviamos um link para <b>'+esc(eu.email)+'</b>. Abra o link e depois toque no botão abaixo.</p><button class="btn" id="v-ok">Já confirmei</button><button class="btn alt" id="v-de-novo">Enviar o link de novo</button>';
const telaSemAcesso=()=>topo()+'<h1>Aguardando liberação</h1><p>Sua conta foi criada, mas ainda não tem acesso. Peça a um administrador para liberar em Cadastros.</p><div class="sec"><span class="sub">Código da sua conta</span><div class="cod" id="uid">'+esc(eu.uid)+'</div></div>';

function desliga(){subs.forEach(f=>f());subs=[]}
function liga(){
  desliga();
  const falha=e=>{console.error(e.code);if(e.code==='permission-denied'){desliga();papel='';zera();render()}};
  // "Só ver" pede ao banco só os grupos liberados. As regras recusam qualquer outro pedido.
  const partes={},gs=grupos(),chegou=q=>{
    S.todos=Object.values(partes).flat();S.tx=ativos(S.todos);hist=null;
    if(!S.pronto&&Object.keys(partes).length===(papel==='leitor'&&!pode('lucro')?gs.length:1)){S.pronto=true;const m=S.tx.map(t=>t.date.slice(0,7)).sort();if(m.length)MK=m[m.length-1]}
    render()};
  const junta=k=>q=>{if(q.metadata.fromCache&&!S.pronto)return;partes[k]=q.docs.map(d=>({...d.data(),id:d.id}));chegou()};
  if(pode('lucro'))subs.push(ouve(collection(db,'lancamentos'),junta('tudo'),falha));
  else{gs.forEach(g=>subs.push(ouve(query(collection(db,'lancamentos'),where('grupo','==',g)),junta(g),falha)));if(!gs.length)S.pronto=true}
  if(pode('lucro')){
    subs.push(ouve(collection(db,'distribuicoes'),q=>{S.dist=q.docs.map(d=>d.data()).sort((a,b)=>b.numero-a.numero);render()},falha));
    subs.push(ouve(doc(db,'config','totais'),d=>{S.tot=d.exists()?d.data():null;render()},falha));
    subs.push(ouve(doc(db,'config','cadastros'),d=>{S.cad=lerCad(d.exists()?d.data():{});S.cadVersao=d.exists()?d.data():null;hist=null;render()},falha));
  }
  if(pode('orcamento'))subs.push(ouve(doc(db,'config','orcamento'),d=>{S.budget=d.exists()?d.data().limites||{}:{};render()},falha));
  if(admin()){
    subs.push(ouve(collection(db,'usuarios'),q=>{S.usuarios=q.docs.map(d=>({...d.data(),uid:d.id}));render()},falha));
    subs.push(ouve(collection(db,'pedidos'),q=>{S.pedidos=q.docs.map(d=>({...d.data(),uid:d.id}));render()},falha));
  }
}
// O banco tem uma etiqueta fixa (real ou teste). App e banco de ambientes diferentes não funcionam juntos.
async function preparaBanco(){
  const ra=doc(db,'config','ambiente'),d=await getDoc(ra).catch(e=>{throw new Error(erro(e))});mede('l');mede('r');
  if(d.exists()){if(d.data().tipo!==AMB)throw new Error('Este banco é do ambiente "'+d.data().tipo+'" e este app está configurado como "'+AMB+'". Nada foi aberto, para não misturar os dados. Confira o config.js.');if(!admin())return}
  else if(!admin())throw new Error('O banco ainda não foi preparado. Peça a um administrador para abrir o app e depois atualize esta página.');
  const rt=doc(db,'config','totais'),t=await getDoc(rt).catch(e=>{throw new Error(erro(e))});mede('l');
  if(d.exists()&&t.exists())return;
  try{await grava(async x=>{const a=await x.get(ra),b=await x.get(rt),c=await x.get(refSaldo());if(!c.exists())x.set(refSaldo(),{mov:0,cp:{},ci:0});if(!a.exists())x.set(ra,{tipo:AMB});if(!b.exists())x.set(rt,{mov:0,ambiente:AMB,novos:[],mudou:'',regis:0,cancel:0,lote:'',qLote:0,inc:0,dist:0,emp:0,...Object.fromEntries(PESOS.map(k=>[k,0]))})})}
  catch(e){throw new Error(e.code==='permission-denied'?'As regras publicadas neste banco não são as do ambiente "'+AMB+'" desta versão. Publique o firestore.rules que veio no mesmo ZIP.':erro(e))}
}
async function pedeAcesso(){
  try{const r=doc(db,'pedidos',eu.uid);if(!(await getDoc(r)).exists())await grava(async x=>{x.set(r,{nome:(eu.displayName||'').slice(0,100),email:eu.email,em:serverTimestamp()})})}catch(e){console.error(e.code)}
}
function entrou(u){
  passo++;desliga();if(subAcesso){subAcesso();subAcesso=null}
  eu=u;papel='';ver=[];zera();
  if(!u||!u.emailVerified){render();return}
  $('app').innerHTML='<div class="empty">Carregando…</div>';
  subAcesso=ouve(doc(db,'usuarios',u.uid),d=>{
    if(!d.exists()&&d.metadata.fromCache){if(!papel)$('app').innerHTML=topo()+'<div class="empty">Sem conexão com o banco. Tentando de novo…</div>';return}
    const novo=d.exists()&&PAPEIS[d.data().papel]?d.data().papel:'';
    const nv=d.exists()&&Array.isArray(d.data().ver)?d.data().ver.slice().sort():[];
    if(novo&&novo===papel&&JSON.stringify(nv)===JSON.stringify(ver))return;
    papel=novo;ver=nv;desliga();zera();
    if(!papel){pedeAcesso();render();return}
    const vez=++passo;$('app').innerHTML=topo()+'<div class="empty">Carregando…</div>';
    preparaBanco().then(()=>{if(vez===passo&&papel){liga();render()}},e=>{if(vez!==passo)return;desliga();zera();document.querySelector('nav').hidden=true;$('app').innerHTML=topo()+'<div class="empty" id="ambiente-errado">'+esc(e.message)+'</div>'});
  },e=>{papel='';desliga();zera();$('app').innerHTML=topo()+'<div class="empty">'+esc(erro(e))+'</div>'});
}

/* ---------- telas originais ---------- */
const mesDe=t=>t.date.slice(0,7),doMes=k=>S.tx.filter(t=>mesDe(t)===k);
function meses(){const y=+MK.slice(0,4),r=[];for(let i=1;i<=12;i++)r.push({k:y+'-'+p2(i),l:new Date(y,i-1,1).toLocaleDateString('pt-BR',{month:'short'}).replace('.','')});return r}
function chart(){
  const data=meses().map(m=>{const x=doMes(m.k);return{l:m.l,i:entradas(x),o:saidas(x)}});
  const mx=Math.max(1,...data.map(d=>Math.max(d.i,d.o))),H=150,W=360,bw=11;
  let s='<svg viewBox="0 0 '+W+' '+(H+24)+'" width="100%" role="img" aria-label="Entradas e saídas por mês"><line x1="0" x2="'+W+'" y1="'+H+'" y2="'+H+'" stroke="var(--line)"/>';
  data.forEach((d,i)=>{const x=i*30+3,hi=d.i/mx*(H-8),ho=d.o/mx*(H-8);
    s+='<rect x="'+x+'" y="'+(H-hi)+'" width="'+bw+'" height="'+hi+'" rx="3" fill="var(--in)"/><rect x="'+(x+bw+1)+'" y="'+(H-ho)+'" width="'+bw+'" height="'+ho+'" rx="3" fill="var(--out)"/><text x="'+(x+bw+1)+'" y="'+(H+16)+'" text-anchor="middle" font-size="9" fill="var(--mut)">'+d.l+'</text>'});
  return s+'</svg>';
}
function marginChart(){
  const Z=100,W=360;let s='<svg viewBox="0 0 '+W+' 210" width="100%" role="img" aria-label="Margem de lucro por mês em porcentagem"><line x1="0" x2="'+W+'" y1="'+Z+'" y2="'+Z+'" stroke="var(--line)"/>';
  meses().forEach((m,i)=>{const x=i*30+4,l=doMes(m.k),rec=receitas(l);
    s+='<text x="'+(x+11)+'" y="206" text-anchor="middle" font-size="9" fill="var(--mut)">'+m.l+'</text>';
    if(rec>0){const mg=lucro(l)/rec*100,c=Math.max(-100,Math.min(100,mg)),hh=Math.abs(c)*0.8,y=c>=0?Z-hh:Z;
      s+='<rect x="'+x+'" y="'+y+'" width="22" height="'+hh+'" rx="3" fill="'+(mg>=0?'var(--in)':'var(--out)')+'"/><text x="'+(x+11)+'" y="'+(c>=0?y-4:y+hh+11)+'" text-anchor="middle" font-size="9" fill="var(--ink)">'+Math.round(mg)+'%</text>'}});
  return s+'</svg>';
}
function catChart(){
  const m=new Map();doMes(MK).forEach(t=>{if(t.type==='out')m.set(t.cat,(m.get(t.cat)||0)+t.val)});
  if(!m.size)return'<div class="empty">Sem saídas neste mês.</div>';
  const tot=saidas(doMes(MK));
  return[...m].sort((a,b)=>b[1]-a[1]).map(([c,v])=>{const pc=v/tot*100;return'<div style="padding:7px 0"><div class="row" style="border:0;padding:0"><div class="t"><b>'+esc(c)+'</b></div><div class="v">'+pct(pc)+' <span class="sub" style="font-weight:400">'+brl(v)+'</span></div></div><div class="bar"><i style="width:'+pc+'%"></i></div></div>'}).join('');
}
function mopts(){return[...new Set([MK,...S.tx.map(mesDe)])].sort().map(k=>'<option value="'+esc(k)+'"'+(k===MK?' selected':'')+'>'+esc(new Date(k+'-15T12:00:00').toLocaleDateString('pt-BR',{month:'long',year:'numeric'}))+'</option>').join('')}
const linha=(t,v,cls,sub)=>'<div class="row '+(cls||'')+'"><div class="t"><b style="white-space:normal">'+t+'</b>'+(sub?'<span class="sub" style="display:block">'+sub+'</span>':'')+'</div><div class="v">'+brl(v)+'</div></div>';
const menos=(t,v,sub)=>v?linha('− '+t,-v,'',sub):'';
function divisao(d){
  const s=S.cad.socios,inc=S.tot&&S.tot.inc,pend=[inc&&'uma restauração incompleta',d.parcialQtd&&d.parcialQtd+' pagamento(s) parcial(is) sem o valor pago',d.semContratoQtd&&d.semContratoQtd+' empréstimo(s) recebido(s) sem contrato',d.contratoQtd&&d.contratoQtd+' contrato(s) com valores a informar ou pagos a mais',d.semJurosQtd&&d.semJurosQtd+' parcela(s) sem juros informados',d.conferirQtd&&d.conferirQtd+' lançamento(s) a conferir',d.semValorQtd&&d.semValorQtd+' obrigação(ões) sem valor informado'].filter(Boolean);
  let h='<h2>Disponível para distribuição</h2><p class="sub">Posição de hoje, com todos os meses. Vale o menor entre o lucro a dividir e o caixa livre.</p><div class="sec">'
  +linha('Lucro contábil acumulado',d.lucroAcum)+menos('Despesas com data futura',d.futuras)+menos('Já distribuído às sócias',d.pago)+menos('Parte da empresa já separada',d.empresa)+menos('Parcelas sem juros informados',d.semJurosTotal,'descontadas inteiras até você informar')
  +linha('Lucro a dividir',d.lucroLivre,'tot')+'</div><div class="sec" style="margin-top:10px">'
  +linha('Saldo em caixa',d.caixa)+menos('Contas a pagar',d.pagar)+menos('Outras obrigações',d.outras)+menos('Empréstimos sem parcelas lançadas',d.descoberto)+menos('Parcelas de contratos ainda não lançadas',d.aLancar)+menos('Reserva mínima',d.reserva)+menos('Parte da empresa já separada',d.empresa)
  +linha('Caixa livre',d.caixaLivre,'tot')+'</div><div class="sec" style="margin-top:10px" id="disp">'+linha('Disponível'+(d.provisorio?' (provisório)':''),d.disponivel,'tot')
  +(d.provisorio?'<p class="sub neg" id="pend">Não é valor definitivo. Falta resolver: '+pend.join(', ')+'.</p><p class="sub" id="trava">A divisão abaixo é só uma simulação. O registro fica bloqueado até resolver tudo.</p>':'');
  if(!s.length)h+='<div class="empty">Cadastre as sócias em Cadastros para ver a divisão.</div>';
  else if(d.disponivel>0)h+=s.map(n=>linha(esc(n),d.parte)).join('')+linha('Empresa (fundo de caixa)',d.parteEmpresa)+(admin()&&!d.provisorio?'<button class="btn" id="distribui" style="margin-top:12px">Registrar distribuição</button>':'');
  else h+='<div class="empty">Sem lucro disponível para dividir agora.</div>';
  return h+'</div>'+(S.dist.length?'<h2>Distribuições registradas</h2><div class="sec" id="dists">'+S.dist.map(x=>{const l=partesDe(x),viva=!x.cancelada,meio=viva&&l.some(t=>t.cancelado||t.estornado);
    return'<div class="row'+(viva?'':' off')+'"><div class="t"><b>Nº '+x.numero+' · '+esc(x.data.split('-').reverse().join('/'))+'</b><span class="sub">'+(viva?meio?'<span class="neg">cancelamento incompleto</span> · ':'':'cancelada: '+esc(x.cancelada.motivo)+' · ')+(x.provisorio?'feita com valores provisórios · ':'')+x.socios.map((n,i)=>{const t=l.find(y=>y.id===x.lancamentos[i]);return esc(n)+' '+brl(x.parte)+(!t?'':t.estornado?' (pago e estornado)':t.cancelado?' (cancelado)':t.paid?' (pago)':t.part?' (pago '+brl(pagoDe(t))+')':'')}).join(' · ')+' · Empresa '+brl(x.empresa)+' · disponível no dia '+brl(x.calculo.disponivel||0)+' · por '+esc(x.origem||x.porEmail)+'</span></div><div class="v">'+brl(x.total)+'</div>'+(viva&&admin()?'<button class="chip" data-dc="'+x.numero+'">'+(meio?'Continuar cancelamento':'Cancelar')+'</button>':'')+'</div>'}).join('')+'</div>':'');
}
const partesDe=x=>x.lancamentos.map(id=>S.todos.find(t=>t.id===id)).filter(Boolean);
const dist=()=>{const d=distribuicao(S.todos,S.cad,hoje(),S.dist);if(S.tot&&(S.tot.inc||S.tot.lote))d.provisorio=true;return d};
// Quanto ainda se deve em cada contrato, com principal e juros separados.
function telaDividas(){
  const d=dividas(S.todos,S.cad),um=c=>'<div class="row"><div class="t"><b>'+esc(c.nome)+'</b><span class="sub">'+(c.completo?'Principal: deve '+brl(c.devePrincipal)+' de '+brl(c.principal)+' · Juros: deve '+brl(c.deveJuros)+' de '+brl(c.juros):(c.principal!==null?'Principal: deve '+brl(c.devePrincipal)+' de '+brl(c.principal)+' · ':'')+'Pago: principal '+brl(c.principalPago)+', juros '+brl(c.jurosPago))
    +(c.semSeparar?' · <span class="neg">'+brl(c.semSeparar)+' pagos sem os juros informados</span>':'')+(c.aLancar?' · parcelas ainda não lançadas '+brl(c.aLancar):'')+(c.excede?' · <span class="neg">pago ou lançado a mais que o contrato: confira</span>':'')+(c.recebido&&c.nome==='Sem contrato'?' · recebido '+brl(c.recebido):'')+'</span></div><div class="v">'+(c.deve===null?'<span class="neg">a informar</span>':brl(c.deve))+'</div></div>';
  const l=[...d.contratos,...(d.sem?[d.sem]:[])];
  return l.length?'<h2>Saldo devedor dos empréstimos</h2><p class="sub">Em pagamento parcial, os juros da parcela são quitados primeiro.'+(d.sem?' Para ver o saldo, cadastre o contrato em Cadastros e ligue os lançamentos a ele.':'')+'</p><div class="sec" id="dividas">'+l.map(um).join('')+'</div>':'';
}
// Painel de quem só vê uma parte: nada que dependa de valores não liberados.
function painelParcial(){
  if(!grupos().length)return'<h1>Painel</h1><div class="empty" id="nada">Nenhuma informação foi liberada para você ainda. Peça a um administrador para escolher o que você pode ver.</div>';
  const mo=doMes(MK),st=[];
  const cx=(n,v,c)=>st.push('<div class="stat"><span class="sub">'+n+'</span><b class="'+c+'">'+brl(v)+'</b></div>'),bloco=(g,n,a,c)=>{const x=mo.filter(t=>t.grupo===g);cx(n,soma(x),c);cx(a,somaAberto(S.tx.filter(t=>t.grupo===g)),c)};
  if(pode('entrada'))bloco('entrada','Entradas do mês','A receber','pos');
  if(pode('saida'))bloco('saida','Saídas do mês','A pagar','neg');
  if(pode('equipe'))bloco('equipe','Equipe no mês','Equipe a pagar','neg');
  return'<div style="margin-bottom:12px"><label for="selm">Mês do painel</label><select id="selm">'+mopts()+'</select></div><div class="stats">'+st.join('')+'</div><p class="sub" id="parcial">Visão parcial: '+grupos().map(g=>ITENS[g].toLowerCase()).join(', ')+'. Os totais somam só o que foi liberado para você.</p>'+(pode('saida')||pode('equipe')?'<h2>Saídas por categoria (% do que você vê)</h2><div class="sec">'+catChart()+'</div>':'');
}
function painel(){
  if(!pode('lucro'))return painelParcial();
  const pend=S.tx.filter(t=>!t.paid&&!t.estornado),D=dist(),cash=D.caixa,rec=somaAberto(pend.filter(t=>t.type==='in')),pag=D.pagar,mo=doMes(MK),res=lucro(mo),emp=emprestimos(mo),falta=mo.filter(faltaJuros),late=pend.filter(t=>t.date<hoje()).length;
  return'<div style="margin-bottom:12px"><label for="selm">Mês do painel</label><select id="selm">'+mopts()+'</select></div><div class="hero"><div class="sub">Saldo em caixa</div><div class="big '+(cash<0?'neg':'')+'">'+brl(cash)+'</div><div class="sub">Projetado após contas pendentes: <b>'+brl(cash+rec-pag)+'</b></div></div>'
  +'<div class="stats"><div class="stat"><span class="sub">A receber</span><b class="pos">'+brl(rec)+'</b></div><div class="stat"><span class="sub">A pagar</span><b class="neg">'+brl(pag)+'</b></div><div class="stat"><span class="sub">Lucro contábil do mês</span><b class="'+(res<0?'neg':'pos')+'" id="res">'+brl(res)+'</b></div><div class="stat"><span class="sub">Contas atrasadas</span><b>'+late+'</b></div></div>'
  +(emp>0?'<p class="sub">Empréstimos recebidos no mês: <b>'+brl(emp)+'</b>. Contam no saldo, mas não no lucro.</p>':'')
  +(falta.length?'<p class="sub neg" id="prov">Lucro provisório: '+falta.length+' parcela(s) de empréstimo do mês sem os juros informados ('+brl(soma(falta))+'). Corrija em Lançamentos, A conferir.</p>':'')
  +divisao(D)+telaDividas()+'<h2>Entradas e saídas por mês</h2><div class="sec"><div class="chart">'+chart()+'</div><div class="legend"><span><i class="dot" style="background:var(--in)"></i>Entradas</span><span><i class="dot" style="background:var(--out)"></i>Saídas</span></div></div><h2>Margem de lucro por mês (%)</h2><div class="sec"><div class="chart">'+marginChart()+'</div><div class="sub" style="margin-top:6px">Lucro contábil dividido pelas receitas do mês, sem empréstimos.</div></div><h2>Saídas por categoria (% do total)</h2><div class="sec">'+catChart()+'</div>';
}
function lanc(){
  const ed=editId?S.todos.find(t=>t.id===editId):null,mais=(l,v)=>opts(ed&&v&&!l.includes(v)?[...l,v]:l),aConf=t=>t.conferir||faltaJuros(t)||semParcial(t);
  const list=(filt==='canc'?S.todos.filter(t=>t.cancelado):S.tx).slice().sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:0).filter(t=>filt==='todos'||filt==='canc'||t.type===filt||(filt==='pend'&&!t.paid)||(filt==='conf'&&aConf(t)));
  const fl=[['todos','Todos'],['in','Entradas'],['out','Saídas'],['pend','Pendentes'],['conf','A conferir ('+S.tx.filter(aConf).length+')'],['canc','Cancelados']];let h='';
  if(edita())h='<h1>'+(ed?'Corrigir lançamento':'Novo lançamento')+'</h1><div class="sec" style="margin-top:12px"><div class="g2"><div><label for="f-type">Tipo</label><select id="f-type"><option value="in">Entrada</option><option value="out">Saída</option></select></div><div><label for="f-val">Valor (R$)</label><input id="f-val" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0,00"></div></div>'
  +'<div style="margin-bottom:10px"><label for="f-desc">Descrição</label><input id="f-desc" maxlength="200" placeholder="Ex.: Venda para cliente"></div>'
  +'<div class="g2"><div><label for="f-date">Vencimento</label><input id="f-date" type="date" value="'+hoje()+'"></div><div><label for="f-cat">Categoria</label><select id="f-cat">'+mais(CATS,ed&&ed.cat)+'</select></div></div>'
  +'<div style="margin-bottom:10px" id="bx-cont" hidden><label for="f-contrato">Contrato do empréstimo</label><select id="f-contrato"><option value="">Sem contrato</option>'+mais(S.cad.contratos.map(c=>c.nome),ed&&ed.contrato||(S.cad.contratos[0]||{}).nome)+'</select></div><div style="margin-bottom:10px" id="bx-juros" hidden><label for="f-juros">Juros e taxas incluídos no valor (R$)</label><input id="f-juros" type="number" inputmode="decimal" min="0" step="0.01" placeholder="Deixe vazio se ainda não souber"><span class="sub" id="f-princ"></span></div>'
  +'<div style="margin-bottom:12px"><label for="f-st">Situação</label><select id="f-st"><option value="1">Pago/recebido</option><option value="0">Pendente</option><option value="2">Parcial</option></select></div><div style="margin-bottom:12px" id="bx-pago" hidden><label for="f-pago">Valor já pago ou recebido (R$)</label><input id="f-pago" type="number" inputmode="decimal" min="0" step="0.01"><span class="sub" id="f-falta"></span></div><div class="g2"><div><label for="f-resp">Responsável</label><select id="f-resp">'+mais(['NC Inventário',...S.cad.responsaveis,'Outro'],ed&&ed.resp)+'</select></div><div><label for="f-forma">Forma de pagamento</label><select id="f-forma">'+mais(FORMAS,ed&&ed.forma)+'</select></div></div><div style="margin-bottom:10px"><label for="f-cli">Cliente (opcional)</label><select id="f-cli"><option value="">Pela descrição ou rateio</option>'+mais([...S.cad.clientes.map(c=>c.nome),'Outros'],ed&&ed.cli||'Outros')+'</select></div><div style="margin-bottom:12px"><label for="f-obs">Observação ou nº da nota</label><input id="f-obs" maxlength="300" placeholder="Ex.: NFS 000, loja, período"></div><div style="margin-bottom:12px"><label for="f-conf">Pendência para conferir depois (opcional)</label><input id="f-conf" maxlength="200" placeholder="Ex.: confirmar valor da nota"></div>'+(ed?'<div style="margin-bottom:12px"><label for="f-mot">Motivo da correção</label><input id="f-mot" maxlength="200" placeholder="Ex.: valor digitado errado"></div>':'')+'<button class="btn" id="f-add">'+(ed?'Salvar correção':'Adicionar lançamento')+'</button>'+(ed?'<button class="btn alt" id="f-desiste">Desistir</button>':'')+'<div class="sub" id="f-err" role="alert" style="margin-top:8px;color:var(--out)"></div><p class="sub" style="margin:8px 0 0">Dinheiro de empréstimo: use Entrada com a categoria Empréstimo, para não contar como lucro, e lance também as parcelas a pagar. Na parcela, informe os juros: só eles reduzem o lucro.</p></div>';
  h+='<h2>Histórico</h2><div class="seg">'+fl.map(f=>'<button data-f="'+f[0]+'" aria-pressed="'+(filt===f[0])+'">'+f[1]+'</button>').join('')+'</div><div class="sec">';
  if(!list.length)h+='<div class="empty">Nenhum lançamento aqui.'+(edita()?' Adicione o primeiro acima.':'')+'</div>';
  list.forEach(t=>{const inn=t.type==='in',late=!t.paid&&!t.estornado&&t.date<hoje();
    h+='<div class="row'+(t.cancelado?' off':'')+'"><div class="t"><b>'+esc(t.desc)+'</b><span class="sub">'+esc(t.cat)+' · '+esc(t.date.split('-').reverse().join('/'))+(t.cancelado?' · cancelado':late?' · atrasado':'')+(t.estornado?' · pago e estornado':semParcial(t)?' · <span class="neg">parcial sem o valor pago</span>':t.part?' · pago '+brl(pagoDe(t))+', falta '+brl(abertoDe(t)):'')+(t.contrato?' · '+esc(t.contrato):'')+(faltaJuros(t)?' · <span class="neg">juros não informados</span>':typeof t.juros==='number'?' · juros '+brl(t.juros):'')+(t.conferir&&!t.cancelado?' · <span class="neg">a conferir: '+esc(t.conferir)+'</span>':'')+(t.versao>1?' · alterado':'')+(t.lote?' · importado':'')+(t.resp?' · '+esc(t.resp):'')+(t.cli?' · '+esc(t.cli):'')+(t.obs?' · '+esc(t.obs):'')+'</span></div><div><div class="v '+(inn?'pos':'neg')+'">'+(inn?'+':'−')+brl(t.val)+'</div></div><button class="chip '+(t.paid?'ok':'')+'" data-p="'+esc(t.id)+'"'+(edita()&&!t.cancelado&&!t.estornado&&!ehEstorno(t)&&(admin()&&!t.paid||!ehDistribuicao(t))?'':' disabled')+'>'+(t.paid?(inn?'Recebido':'Pago'):t.part?'Parcial':(inn?'A receber':'A pagar'))+'</button>'+(pode('historico')?'<button class="x" data-m="'+esc(t.id)+'" aria-label="Opções do lançamento" aria-expanded="'+(aberto===t.id)+'">⋮</button>':'')+'</div>'+(aberto===t.id?detalhe(t):'')});
  return h+'</div>';
}
const NOMES={pago:'Valor pago até agora',contrato:'Contrato',estornado:'Estornado',contratos:'Contratos',type:'Tipo',desc:'Descrição',val:'Valor',date:'Vencimento',cat:'Categoria',paid:'Pago',part:'Parcial',resp:'Responsável',forma:'Forma',obs:'Observação',cli:'Cliente',juros:'Juros',cancelado:'Cancelado',conferir:'A conferir',clientes:'Clientes',responsaveis:'Responsáveis',socios:'Sócias',obrigacoes:'Obrigações',reserva:'Reserva mínima',saldoInicial:'Saldo inicial'};
const valor=(k,v)=>v==null||v===''?'vazio':v===true?'sim':v===false?'não':k==='type'?(v==='in'?'Entrada':'Saída'):['val','pago','juros','reserva','saldoInicial'].includes(k)?brl(v):k==='date'?v.split('-').reverse().join('/'):Array.isArray(v)?v.map(x=>typeof x==='string'?x:x.nome+(x.valor?' '+brl(x.valor):x.valor===null?' (sem valor)':'')+('principal'in x?' (principal '+(x.principal===null?'?':brl(x.principal))+', juros '+(x.juros===null?'?':brl(x.juros))+')':'')+(x.chaves&&x.chaves.length?' ('+x.chaves.join(', ')+')':'')).join('; ')||'vazio':String(v);
function telaHist(atual){
  if(!hist.l)return'<div class="sub">Carregando histórico…</div>';
  if(!hist.l.length)return'<div class="sub">Nenhuma alteração desde que foi criado.</div>';
  return hist.l.map((x,i)=>{const dep=i?hist.l[i-1].antes:atual;
    return'<div class="sub" style="padding:6px 0"><b>'+esc(x.em&&x.em.toDate?x.em.toDate().toLocaleString('pt-BR'):'')+'</b> · '+esc(x.porEmail)+' · '+esc(x.motivo)+Object.keys(NOMES).filter(k=>k in x.antes&&JSON.stringify(x.antes[k])!==JSON.stringify(dep[k])).map(k=>'<br>'+NOMES[k]+': '+esc(valor(k,x.antes[k]))+' → '+esc(valor(k,dep[k]))).join('')+'</div>'}).join('');
}
const detalhe=t=>'<div class="det">'+(ehDistribuicao(t)||ehEstorno(t)?'<p class="sub">'+(ehEstorno(t)?'Estorno registrado não muda.':'Para cancelar, use Distribuições registradas, no Painel. Se já foi paga, o app registra o estorno.')+'</p>':admin()?(t.cancelado?'':(t.conferir?'<button class="chip ok" data-ok="'+esc(t.id)+'">Marcar como conferido</button>':'')+'<button class="chip" data-ed="'+esc(t.id)+'">Corrigir</button>')+'<button class="chip" data-canc="'+esc(t.id)+'">'+(t.cancelado?'Reativar':'Cancelar lançamento')+'</button>':'')+'<button class="chip" data-h="'+esc(t.id)+'">Histórico</button>'+(hist&&hist.id===t.id?telaHist(t):'')+'</div>';
async function lerHist(caminho){const q=await leGrupo(collection(db,...caminho,'historico'));return q.docs.map(d=>({...d.data(),v:+d.id})).sort((a,b)=>b.v-a.v)}
function abreHist(id,caminho){hist={id,l:null};render();tenta(async()=>{try{const l=await lerHist(caminho);if(hist&&hist.id===id){hist.l=l;render()}}catch(e){hist=null;render();throw e}})}
function cli(){
  const tx=cliP==='mes'?doMes(MK):S.tx,Et=receitas(tx),Gt=despesas(tx),L=lucro(tx),r=porCliente(tx,S.cad.clientes);
  let h='<h1>Clientes</h1><div class="seg" style="margin-top:12px"><button data-c="ano" aria-pressed="'+(cliP==='ano')+'">Todo o período</button><button data-c="mes" aria-pressed="'+(cliP==='mes')+'">Mês do painel</button></div><div class="stats" style="margin:0 0 16px"><div class="stat"><span class="sub">Receitas</span><b class="pos">'+brl(Et)+'</b></div><div class="stat"><span class="sub">Despesas</span><b class="neg">'+brl(Gt)+'</b></div><div class="stat"><span class="sub">Lucro contábil</span><b class="'+(L<0?'neg':'pos')+'">'+brl(L)+'</b></div><div class="stat"><span class="sub">Margem</span><b>'+(Et?pct(L/Et*100):'—')+'</b></div></div><div class="sec">';
  if(!r.linhas.length)h+='<div class="empty">Sem lançamentos neste período.</div>';
  r.linhas.forEach(c=>{
    h+='<div style="padding:10px 0;border-bottom:1px solid var(--line)"><div class="row" style="border:0;padding:0"><div class="t"><b>'+esc(c.nome)+'</b><span class="sub">'+c.n+' lançamento(s)'+(c.emp?'':' · '+pct(c.parte)+' das receitas')+'</span></div>'+(c.emp?'<div class="v pos">'+brl(c.e)+'</div>':'<div><div class="v '+(c.lucro<0?'neg':'pos')+'">'+brl(c.lucro)+'</div><div class="sub" style="text-align:right">lucro · '+(c.e?pct(c.lucro/c.e*100):'—')+'</div></div>')+'</div>'+(c.emp?'<div class="sub">Não é venda: fica fora das receitas e do lucro.</div>':'<div class="sub" style="margin-top:4px">Entradas '+brl(c.e)+' · Gastos '+brl(c.gd+c.gr)+' (diretos '+brl(c.gd)+', rateio '+brl(c.gr)+')</div><div class="bar"><i style="width:'+c.parte+'%"></i></div>')+'</div>'});
  return h+'</div><p class="sub">Gasto direto: lançamento com cliente marcado ou reconhecido pela descrição. Dos empréstimos, só os juros contam. Os '+brl(r.rateio)+' restantes foram rateados pelo peso de cada cliente nas receitas.</p>';
}
function orc(){
  let h='<h1>Orçamento do mês</h1><p class="sub">Defina um limite mensal por categoria de saída e acompanhe quanto já foi usado.</p><div class="sec">';
  CATS.filter(c=>!INCAT.includes(c)).forEach(c=>{const lim=S.budget[c]||0,sp=soma(doMes(MK).filter(t=>t.type==='out'&&t.cat===c)),pc=lim?Math.min(100,sp/lim*100):0;
    h+='<div style="padding:10px 0;border-bottom:1px solid var(--line)"><div class="row" style="border:0;padding:0"><div class="t"><b>'+c+'</b><span class="sub">'+brl(sp)+' de '+(lim?brl(lim):'sem limite')+'</span></div><input type="number" inputmode="decimal" min="0" style="width:110px" data-b="'+c+'" value="'+(lim||'')+'" placeholder="Limite" aria-label="Limite de '+c+'"'+(edita()?'':' disabled')+'></div><div class="bar"><i class="'+(lim&&sp>lim?'over':'')+'" style="width:'+pc+'%"></i></div>'+(lim&&sp>lim?'<span class="sub neg">Acima do limite em '+brl(sp-lim)+'</span>':'')+'</div>'});
  return h+'</div>';
}

/* ---------- cadastros (só administrador) ---------- */
const LIMITES={socios:6,obrigacoes:10,contratos:10};
const LISTAS={contratos:'Contratos de empréstimo',clientes:'Clientes',responsaveis:'Responsáveis',socios:'Sócias',obrigacoes:'Outras obrigações'};
const nomeDe=x=>typeof x==='string'?x:x.nome;
function lista(k,ajuda,extra){
  const a=S.cad[k];
  return'<h2>'+LISTAS[k]+'</h2><p class="sub">'+ajuda+'</p><div class="sec">'+(a.length?a.map((x,i)=>'<div class="row"><div class="t"><b>'+esc(nomeDe(x))+'</b>'+(x.chaves&&x.chaves.length?'<span class="sub">'+esc(x.chaves.join(', '))+'</span>':'')+'</div>'+(k==='obrigacoes'?'<button class="chip'+(x.valor?'':' neg')+'" data-ov="'+i+'">'+(x.valor?brl(x.valor):'Informar valor')+'</button>':k==='contratos'?'<button class="chip'+(x.principal===null||x.juros===null?' neg':'')+'" data-ct="'+i+'">'+(x.principal===null||x.juros===null?'Informar valores':brl(x.principal)+' + '+brl(x.juros))+'</button><button class="chip" data-lg="'+i+'">Ligar</button>':'')+'<button class="x" data-rm="'+k+'" data-i="'+i+'" aria-label="Remover '+esc(nomeDe(x))+'">×</button></div>').join(''):'<div class="empty">Nada cadastrado.</div>')
  +'<div style="margin:10px 0"><label for="n-'+k+'">Nome</label><input id="n-'+k+'" maxlength="80"></div>'+(extra||'')+'<button class="btn" data-add="'+k+'">Adicionar</button></div>';
}
const selPapel=(a,v)=>'<select '+a+' aria-label="Permissão" style="width:auto">'+Object.keys(PAPEIS).map(p=>'<option value="'+p+'"'+(p===v?' selected':'')+'>'+PAPEIS[p]+'</option>').join('')+'</select>';
function itensVer(u){
  const v=u.ver||[];
  return'<div class="det" data-de="'+esc(u.uid)+'">'+(v.length?'':'<p class="sub neg" style="margin:4px 0">Não vê nada ainda. Marque o que pode ver e salve.</p>')+Object.keys(ITENS).map(k=>'<label class="vera"><input type="checkbox" id="v-'+k+'-'+esc(u.uid)+'"'+(v.includes(k)?' checked':'')+'>'+ITENS[k]+'</label>').join('')
  +'<p class="sub" style="margin:4px 0 8px">Orçamento exige Saídas e Equipe, ou a visão completa. Histórico exige a visão completa.</p><button class="chip ok" data-sv="'+esc(u.uid)+'">Salvar permissões</button></div>';
}
async function salvaVer(uid){
  const u=S.usuarios.find(x=>x.uid===uid);if(!u)return;
  const v=Object.keys(ITENS).filter(k=>$('v-'+k+'-'+uid).checked),falta=v.filter(k=>!podeVer('leitor',v,k));
  if(falta.length)throw new Error('"'+ITENS[falta[0]]+'" precisa de outra opção marcada junto. Veja a explicação abaixo da lista.');
  if(v.includes('lucro')&&!confirm('Com a visão completa, '+(u.email||u.nome)+' vê todos os lançamentos, o caixa, o lucro e a distribuição. Salvar?'))return;
  await grava(async w=>{w.set(doc(db,'usuarios',uid),{papel:'leitor',nome:u.nome||'',email:u.email||'',ver:v,...carimbo()})});render(true);alert('Permissões salvas.');
}
function telaConsumo(){
  const u=usoHoje(),lin=(n,x)=>'<div class="row"><div class="t"><b>'+n+'</b><span class="sub">Leituras '+x.l.toLocaleString('pt-BR')+' (mais cerca de '+x.r.toLocaleString('pt-BR')+' das regras) · Gravações '+x.g.toLocaleString('pt-BR')+' · Exclusões '+x.a+'</span></div><div class="v">'+pct(Math.max((x.l+x.r)/LIMITE.l,x.g/LIMITE.g)*100)+'</div></div>';
  let h='<h2>Consumo do Firebase hoje</h2><p class="sub">Porcentagem do limite grátis do dia (50 mil leituras, 20 mil gravações). O contador é do app; o número oficial está no console do Firebase, em Firestore, Uso.</p><div class="sec" id="uso">'+lin('Este aparelho',u);
  if(cfg.medirConsumo){if(consumo){const t={l:0,g:0,a:0,r:0};consumo.forEach(x=>{for(const k in t)t[k]+=x[k]});h+=consumo.map(x=>lin(esc(x.email),x)).join('')+lin('Total de todos',t)}h+='<button class="btn alt" id="ve-uso" style="margin-top:12px">'+(consumo?'Atualizar':'Ver o consumo de todos')+'</button>'}
  return h+'</div>';
}
function cad(){
  const tem=new Set(S.usuarios.map(u=>u.uid)),ped=S.pedidos.filter(p=>!tem.has(p.uid));
  let h='<h1>Cadastros</h1>'+lista('clientes','Os lançamentos são ligados ao cliente pela descrição.','<div style="margin-bottom:10px"><label for="n-chaves">Reconhecer pela descrição (opcional)</label><input id="n-chaves" maxlength="300" placeholder="Ex.: loja a, *filial"><span class="sub">Separe por vírgula. A descrição precisa começar com a palavra; com * na frente, vale em qualquer lugar.</span></div>')
  +lista('responsaveis','Aparecem no campo Responsável dos lançamentos.')+lista('socios','O disponível é dividido em partes iguais entre estes nomes e a empresa. Não cadastre a empresa aqui.')
  +lista('obrigacoes','Dívidas futuras que ainda não estão em Lançamentos, como as próximas parcelas de um empréstimo. Ao lançar a parcela, diminua ou remova daqui. Se ainda não souber o valor, deixe vazio: fica como pendência.','<div style="margin-bottom:10px"><label for="n-valor">Valor total (R$), se já souber</label><input id="n-valor" type="number" inputmode="decimal" min="0" step="0.01"></div>')
  +lista('contratos','O total de cada empréstimo, separado em principal e juros, como está no contrato. Depois toque em Ligar para juntar os lançamentos dele. Se a mesma dívida estiver em Outras obrigações, remova de lá para não contar duas vezes.','<div class="g2"><div><label for="n-principal">Principal (R$)</label><input id="n-principal" type="number" inputmode="decimal" min="0" step="0.01"></div><div><label for="n-juros">Juros e taxas totais (R$)</label><input id="n-juros" type="number" inputmode="decimal" min="0" step="0.01"></div></div>')
  +'<h2>Caixa</h2><div class="sec"><div style="margin-bottom:10px"><label for="c-reserva">Reserva mínima que não pode ser dividida (R$)</label><input id="c-reserva" type="number" inputmode="decimal" min="0" step="0.01" value="'+S.cad.reserva+'"></div><div style="margin-bottom:12px"><label for="c-inicial">Saldo inicial, antes do primeiro lançamento (R$)</label><input id="c-inicial" type="number" inputmode="decimal" step="0.01" value="'+S.cad.saldoInicial+'"></div><button class="btn" id="c-salva">Salvar</button></div>'
  +'<h2>Alterações nos cadastros</h2><div class="sec"><button class="chip" id="c-hist">Histórico</button>'+(hist&&hist.id==='cadastros'?telaHist(S.cad):'')+'</div>';
  h+='<h2>Pessoas com acesso</h2><p class="sub">Administrador faz tudo. Lançador lança, muda a situação e define limites. Só ver não altera nada e enxerga só o que você marcar.</p><div class="sec">'
  +ped.map(p=>'<div class="row"><div class="t"><b>'+esc(p.nome||p.email)+'</b><span class="sub">'+esc(p.email)+' · pediu acesso</span></div>'+selPapel('id="pp-'+esc(p.uid)+'"','leitor')+'<button class="chip ok" data-lib="'+esc(p.uid)+'">Liberar</button><button class="x" data-neg="'+esc(p.uid)+'" aria-label="Recusar pedido">×</button></div>').join('')
  +S.usuarios.map(u=>'<div class="row"><div class="t"><b>'+esc(u.nome||u.email||'Administrador')+(u.uid===eu.uid?' (você)':'')+'</b><span class="sub">'+esc(u.uid===eu.uid?eu.email:u.email)+'</span></div>'+(u.uid===eu.uid?'<span class="sub">'+esc(PAPEIS[u.papel])+'</span>':selPapel('data-papel="'+esc(u.uid)+'"',u.papel)+'<button class="x" data-tira="'+esc(u.uid)+'" aria-label="Remover acesso">×</button>')+'</div>'+(u.papel==='leitor'?itensVer(u):'')).join('')+'</div>';
  h+='<h2>Dados</h2><div class="sec"><label for="arq">Importar lançamentos ou restaurar cópia</label><input id="arq" type="file" accept=".json,application/json"><div id="previa">'+previa()+'</div></div>'
  +'<h2>Cópia de segurança</h2><p class="sub">Sai criptografada, com lançamentos, cancelados, distribuições, cadastros e todo o histórico. Sem a senha ninguém abre, nem você: guarde a senha em lugar seguro, separada do arquivo.</p><div class="sec"><div style="margin-bottom:10px"><label for="k-1">Senha da cópia (12 caracteres ou mais)</label><input id="k-1" type="password" autocomplete="new-password"></div><div style="margin-bottom:12px"><label for="k-2">Repita a senha</label><input id="k-2" type="password" autocomplete="new-password"></div><button class="btn alt" id="exporta">Gerar cópia de segurança</button>'
  +(copia?'<a class="btn" id="baixa" href="'+copia.u+'" download="'+copia.n+'">Salvar arquivo da cópia</a><p class="sub" style="margin:8px 0 0">Cópia pronta: '+copia.q+' lançamento(s) e '+copia.h+' registro(s) de histórico.</p>':'')+'</div>'+telaConsumo();
  return h;
}
// "fora" = o que não entra: já existe por outro caminho ou parece repetido. Numa continuação, vale o que foi decidido no começo.
function novos(){
  const a=arq,meu=x=>x.lote===a.lote,ids=new Map(S.todos.map(t=>[t.id,t])),nd=new Map(S.dist.map(d=>[d.numero,d])),existe=a.lancamentos.filter(t=>ids.has(t.id)&&!meu(ids.get(t.id)));
  const base=a.lancamentos.filter(t=>!existe.includes(t)),sig=new Set(S.tx.filter(t=>!meu(t)).map(assinatura)),dentro=new Set();
  let rep=base.filter(t=>{if(t.cancelado||ehDistribuicao(t)||ehEstorno(t))return false;const k=assinatura(t);if(sig.has(k))return true;if(a.completo)return false;const ja=dentro.has(k);dentro.add(k);return ja});
  let previstos=impRep?base:base.filter(t=>!rep.includes(t));
  if(a.claim){const f=new Set(a.claim.fora);previstos=a.lancamentos.filter(t=>!f.has(t.id));rep=[]}
  return{rep,existe,previstos,entra:previstos.filter(t=>!ids.has(t.id)),fora:a.lancamentos.filter(t=>!previstos.includes(t)).map(t=>t.id),dists:a.distribuicoes.filter(d=>!nd.has(d.numero)||meu(nd.get(d.numero)))};
}
// Uma distribuição do arquivo com o mesmo número e conteúdo diferente do app nunca pode ser misturada.
const conflitoDist=a=>a.distribuicoes.find(d=>{const x=S.dist.find(y=>y.numero===d.numero);return x&&JSON.stringify([x.total,x.parte,x.empresa,x.socios,x.lancamentos])!==JSON.stringify([d.total,d.parte,d.empresa,d.socios,d.lancamentos])});
// O código do lote nasce do conteúdo. O mesmo conteúdo com outros códigos é recusado pelo banco.
async function identifica(a){
  const tipo=a.completo?'restauracao':'importacao';
  a.lote=await sha256(tipo+'\n'+a.lancamentos.map(assinatura).sort().join('\n')+'\n'+a.distribuicoes.length+(a.completo?'\n'+a.geradoEm:''));a.ids=await sha256(a.lancamentos.map(t=>t.id).sort().join('\n'));a.tipo=tipo;
  if(!navigator.onLine)throw semLer();
  const d=await getDoc(doc(db,'importacoes',a.lote));mede('l');a.claim=d.exists()&&d.data().ids===a.ids?d.data():null;
  return a;
}
function confereArquivo(a){
  if(AMB==='teste'&&!a.ficticio)throw new Error('Este é o ambiente de testes: só aceita arquivos com dados fictícios.');
  if(AMB!=='teste'&&a.ficticio)throw new Error('Este arquivo tem dados fictícios do ambiente de testes. Ele não entra no app de verdade.');
  const c=conflitoDist(a);if(c)throw new Error('A distribuição nº '+c.numero+' do arquivo é diferente da que já está no app. Nada foi importado, para não duplicar nem misturar lucros.');
  return a;
}
function previa(){
  if(!arq)return'';
  if(arq.erro)return'<p class="neg">'+esc(arq.erro)+'</p>';
  if(arq.cofre)return'<div style="margin:10px 0"><label for="k-abre">Senha desta cópia</label><input id="k-abre" type="password" autocomplete="off"></div><button class="btn" id="abre">Abrir cópia</button>'+(arq.aviso?'<p class="neg" role="alert">'+esc(arq.aviso)+'</p>':'');
  const{rep,existe,previstos,entra:nv}=novos(),at=ativos(nv),m=nv.map(mesDe).sort(),br=k=>k.split('-').reverse().join('/'),lim=fmt(new Date(Date.now()+366*864e5)),fut=nv.filter(t=>t.date>lim).length;
  return'<p><b>'+nv.length+'</b> lançamento(s) novo(s) e '+(existe.length+previstos.length-nv.length)+' que já existem e serão pulados.'+(arq.claim&&arq.claim.estado!=='concluida'?' <b>Continuação de uma importação interrompida.</b>':'')+(nv.length?'<br>De '+br(m[0])+' a '+br(m[m.length-1])+'.<br>Receitas '+brl(receitas(at))+' · Empréstimos '+brl(emprestimos(at))+' · Saídas '+brl(saidas(at))+(at.some(faltaJuros)?'<br>'+at.filter(faltaJuros).length+' parcela(s) de empréstimo sem juros informados.':''):'')+'<br>Cadastros que faltarem também entram.</p>'+(arq.completo?'<p>Cópia completa'+(arq.geradoEm?' de '+esc(new Date(arq.geradoEm).toLocaleString('pt-BR')):'')+': '+arq.distribuicoes.length+' distribuição(ões) e '+arq.completo.alteracoes+' registro(s) de histórico, com autores e datas originais.</p>'+(S.cadVersao&&arq.completo.cadReg?'<p class="sub">Os cadastros deste app já existem: o conteúdo é juntado, mas o histórico antigo dos cadastros só volta em um app vazio.</p>':''):'')
  +(rep.length?'<p class="neg">'+rep.length+' lançamento(s) têm a mesma data, valor e descrição de outros que já estão no app'+(impRep?' e vão entrar mesmo assim.':' e ficarão de fora.')+'</p><button class="chip" id="imp-rep">'+(impRep?'Deixar de fora':'Importar mesmo assim')+'</button>':'')
  +(fut?'<p class="neg">Atenção: '+fut+' lançamento(s) com data mais de um ano no futuro.</p>':'')+'<button class="btn" id="importa">Confirmar importação</button>';
}
// Grupos de 6, cada um inteiro ou nada. O banco soma cada grupo nos totais.
async function loteDe(itens,caminho,dados,lote,tam=6){
  let n=0;
  for(let i=0;i<itens.length;i+=tam){const g=itens.slice(i,i+tam);
    n+=await grava(async x=>{const T=await leTot(x,lote),rs=g.map(t=>doc(db,...caminho(t))),ds=await Promise.all(rs.map(q=>x.get(q))),novos=[],saldo=g.length===1&&!ds[0].exists()?await saldoContrato(x,T,null,dados(g[0])):null;ds.forEach((d,j)=>{if(!d.exists()){const v=calculado(dados(g[j]),T.mov+1);x.set(rs[j],v);novos.push({id:g[j].id,...v})}});if(novos.length)gravaTot(x,T,{novos,saldo});return novos.length})}
  return n;
}
// ---- totais ---- todo lançamento muda os totais na mesma gravação. As regras conferem a conta.
const refTot=()=>doc(db,'config','totais'),refSaldo=()=>doc(db,'config','saldos');
async function leTot(x,lote=''){
  const d=await x.get(refTot());if(!d.exists())throw new Error('O banco ainda não foi preparado. Um administrador precisa abrir o app primeiro.');
  const T=d.data();if(T.lote!==lote)throw new Error(T.lote?'Há uma importação ou restauração em andamento. Espere terminar e tente de novo.':'Esta importação foi encerrada em outra tela. Escolha o arquivo de novo.');
  return T;
}
function gravaTot(x,T,{novos=[],muda=null,regis=null,cancel=null,saldo=null,...resto}){
  const n={...T,mov:T.mov+1,novos:novos.map(t=>t.id),mudou:muda?muda.id:'',regis:regis?regis.numero:0,cancel:cancel?cancel.numero:0,qLote:T.lote?T.qLote+novos.length+(regis?1:0):0};
  for(const k of PESOS)n[k]=T[k]+novos.reduce((s,t)=>s+t.k[k],0)+(muda?muda.depois.k[k]-muda.antes.k[k]:0);
  if(regis&&!regis.cancelada){n.dist+=cc(regis.total);n.emp+=cc(regis.empresa)}
  if(cancel){n.dist-=cc(cancel.total);n.emp-=cc(cancel.empresa)}
  x.set(refTot(),{...n,...resto});if(saldo)x.set(refSaldo(),{...saldo,mov:n.mov});
}
// Confere o saldo do contrato antes de gravar. "ci" diz ao banco qual linha do cadastro olhar; ele refaz a conta.
async function saldoContrato(x,T,antes,depois){
  if(!usaSaldo(antes,T.lote)&&!usaSaldo(depois,T.lote))return null;
  let cp=(await x.get(refSaldo())).data().cp;if(pagaContrato(antes))cp=somaContrato(cp,antes,-1);
  const solta=t=>!!t&&t.type==='out'&&t.cat===CAT_EMP&&!t.contrato,nome=pagaContrato(depois),avulso=!T.lote&&solta(depois)&&!depois.cancelado&&pagoDe(depois)>(solta(antes)?pagoDe(antes):0);
  if(!nome&&!avulso)return{cp,ci:0};
  const d=await x.get(doc(db,'config','cadastros')),L=d.exists()?lerCad(d.data()).contratos:[];
  if(avulso){if(L.length)throw new Error('Escolha o contrato deste empréstimo. Sem ele, o app não consegue conferir o saldo devedor. Se ainda não existe, inclua em Cadastros.');return{cp,ci:0}}
  const ci=L.findIndex(c=>c.nome===nome);if(ci<0)throw new Error('O contrato "'+nome+'" não está em Cadastros.');
  const novo=somaContrato(cp,depois);if(passaContrato(L[ci],novo[nome]))throw new Error(avisoSaldo(L[ci],cp[nome]||NADA));
  return{cp:novo,ci};
}
const avisoSaldo=(c,v)=>{const f=(q,ja)=>typeof q==='number'?brl(Math.max(0,cc(q)-ja)/100):'valor a informar',P=typeof c.principal==='number',J=typeof c.juros==='number';
  return'O pagamento passa do saldo devedor do contrato "'+c.nome+'". Falta pagar: principal '+f(c.principal,v.p)+', juros '+f(c.juros,v.j)+(P&&J?', total '+f(c.principal+c.juros,v.t):'')+'. Nada foi gravado. Confira o valor e os juros da parcela, ou o contrato em Cadastros.'};
const calculado=(t,mov)=>{const u={...t,grupo:grupoDe(t),futuro:t.type==='in'&&t.date>hojeBR()};return{...u,k:pesoDe(u),mov}};
// Toda alteração lê o que está no banco, guarda a cópia no histórico e só então grava.
// "campos" pode ser uma função, que recebe o que está no banco agora: assim duas pessoas não se atropelam.
async function alteraEm(x,r,caminho,campos,motivo,vista){
  const d=await x.get(r);
  return()=>{
    if(!d.exists()){x.set(r,{...campos({}),lote:'',versao:1,...carimbo()});return}
    const antes=d.data();
    if(vista&&antes.versao!==vista)throw new Error('Este registro mudou agora há pouco, por você ou por outra pessoa. Confira os dados atuais e tente de novo.');
    x.set(doc(db,...caminho,'historico',String(antes.versao)),{antes,motivo:motivo.slice(0,200),por:eu.uid,porEmail:eu.email,em:serverTimestamp()});
    x.update(r,{...campos(antes),versao:antes.versao+1,...carimbo()});
  };
}
const mudouJa=()=>new Error('Este registro mudou agora há pouco, por você ou por outra pessoa. Confira os dados atuais e tente de novo.');
// Altera um lançamento, com histórico e totais. "junto" cria outro lançamento na mesma gravação (o estorno).
const alteraLanc=(t,campos,motivo,junto)=>grava(async x=>{
  const r=doc(db,'lancamentos',t.id),d=await x.get(r),T=await leTot(x);let est=null;
  if(junto&&(await x.get(doc(db,'lancamentos',junto.id))).exists())throw mudouJa();
  if(!d.exists()||d.data().versao!==t.versao)throw mudouJa();
  const antes=d.data(),depois=calculado({...antes,...campos},T.mov+1),saldo=await saldoContrato(x,T,antes,depois);
  x.set(doc(db,'lancamentos',t.id,'historico',String(antes.versao)),{antes,motivo:motivo.slice(0,200),por:eu.uid,porEmail:eu.email,em:serverTimestamp()});
  x.update(r,{...campos,grupo:depois.grupo,futuro:depois.futuro,k:depois.k,mov:depois.mov,versao:antes.versao+1,...carimbo()});
  if(junto){const{id,...e}=junto,v=calculado(novoLanc(e),T.mov+1);x.set(doc(db,'lancamentos',id),v);est={id,...v}}
  gravaTot(x,T,{muda:{id:t.id,antes,depois},novos:est?[est]:[],saldo});
});
// Pagamento ou recebimento, inteiro ou em partes. Cada parte fica no histórico.
async function paga(t){
  const nome='"'+t.desc+'" ('+brl(t.val)+')',ja=pagoDe(t),falta=abertoDe(t),ent=t.type==='in';
  if(t.paid){if(!confirm('Voltar '+nome+' para pendente? O valor '+(ent?'recebido':'pago')+' sai do caixa.'))return;return alteraLanc(t,situacao(t.val,0),'Voltou para pendente')}
  const p=prompt(nome+(semParcial(t)?'\nParcial antigo, sem valor informado. Digite o total já '+(ent?'recebido':'pago')+' (0 se nada foi '+(ent?'recebido':'pago')+'):':(ja?'\nJá '+(ent?'recebido':'pago')+': '+brl(ja)+'. Falta: '+brl(falta)+'.':'')+'\nValor '+(ent?'recebido':'pago')+' agora:'),semParcial(t)?'':falta.toFixed(2).replace('.',','));
  if(p===null)return;const v=numero(p);
  if(!(v>0||v===0&&semParcial(t)))throw new Error('Valor inválido. Exemplo: 1.500,00');
  if(v>falta)throw new Error('O valor passa do que falta ('+brl(falta)+').');
  return alteraLanc(t,situacao(t.val,cent(ja+v)),(ent?'Recebimento':'Pagamento')+' de '+brl(v));
}
// O cadastro também passa pelos totais: contrato, reserva e obrigação nunca mudam no meio de um pagamento ou distribuição.
const salvaCad=(muda,motivo,lote='')=>grava(async x=>{const cam=['config','cadastros'],T=await leTot(x,lote),cp=(await x.get(refSaldo())).data().cp,novo=!(await x.get(doc(db,...cam))).exists();
  const f=await alteraEm(x,doc(db,...cam),cam,antes=>{const c=lerCad(antes),n={...c,...muda(c)};
    for(const k of n.contratos){const v=cp[k.nome];if(v&&passaContrato(k,v))throw new Error('O contrato "'+k.nome+'" não pode ficar abaixo do que já foi pago nele: '+brl(v.t/100)+' (principal '+brl(v.p/100)+', juros '+brl(v.j/100)+').')}
    return{...n,...resumoCad(n)}},motivo);
  f();gravaTot(x,T,{saldo:novo?{cp,ci:0}:null})});
const novoLanc=t=>({grupo:grupoDe(t),lote:'',type:t.type,desc:t.desc,val:t.val,date:t.date,cat:t.cat,paid:t.paid,part:t.part,pago:t.pago,estornado:!!t.estornado,contrato:t.contrato||'',resp:t.resp,forma:t.forma,obs:t.obs,cli:t.cli,juros:t.juros,cancelado:t.cancelado,conferir:t.conferir,versao:1,criadoPor:eu.uid,criadoEm:serverTimestamp(),...carimbo()});
// O código do lançamento nasce com o formulário: tentar de novo nunca cria um segundo.
async function lancaNovo(t){
  const id=rascunho,r=doc(db,'lancamentos',id);
  const igual=await grava(async x=>{const d=await x.get(r);if(d.exists())return Object.keys(t).every(k=>d.data()[k]===t[k]);const T=await leTot(x),v=calculado(novoLanc(t),T.mov+1),saldo=await saldoContrato(x,T,null,v);x.set(r,v);gravaTot(x,T,{novos:[{id,...v}],saldo});return true});
  rascunho=novoId();
  if(!igual)throw new Error('A tentativa anterior já tinha sido salva, com outros dados. Confira no histórico abaixo antes de lançar de novo.');
}
const numero=s=>{s=String(s).trim().replace(/^R\$\s*/,'');return/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(s)?parseFloat(s.replace(/\./g,'').replace(',','.')):/^\d+\.\d{1,2}$/.test(s)?parseFloat(s):NaN};
async function distribui(){
  // Receita que tinha data futura e já venceu passa a contar.
  for(const t of S.tx.filter(t=>t.futuro&&t.date<=hojeBR()))await alteraLanc(t,{},'A data da receita chegou');
  const D=dist(),s=S.cad.socios.slice();
  if(D.provisorio)throw new Error('Ainda há pendências que mudam o cálculo. Resolva todas antes de registrar.');
  const p=prompt('Valor total a dividir entre '+s.length+' sócia(s) e a empresa. Disponível: '+brl(D.disponivel),D.disponivel.toFixed(2).replace('.',','));
  if(p===null)return;
  const total=numero(p);
  if(!(total>0))throw new Error('Valor inválido. Exemplo: 1.500,00');
  if(total>D.disponivel)throw new Error('O valor passa do disponível ('+brl(D.disponivel)+').');
  const{parte,parteEmpresa}=dividir(total,s.length);
  if(!(parte>0))throw new Error('Valor pequeno demais para dividir.');
  if(!confirm(s.map(n=>n+': '+brl(parte)).join('\n')+'\nEmpresa: '+brl(parteEmpresa)+'\n\nRegistrar? As partes das sócias entram como contas a pagar.'))return;
  // Mesma divisão feita há pouco costuma ser engano: pede uma segunda confirmação.
  const lim=fmt(new Date(Date.now()-30*864e5)),perto=S.dist.find(x=>!x.cancelada&&(x.data===hoje()||x.data>=lim&&Math.abs(x.total-total)<0.01));
  if(perto&&!confirm('POSSÍVEL DUPLICIDADE: a distribuição nº '+perto.numero+', de '+brl(perto.total)+', já foi registrada em '+perto.data.split('-').reverse().join('/')+'. Registrar mais uma mesmo assim?'))return;
  const n=(S.dist.length?S.dist[0].numero:0)+1,ids=s.map((_,i)=>'dist-'+n+'-'+(i+1));
  const{parte:_a,parteEmpresa:_b,...calculo}=D;
  await grava(async x=>{
    const r=doc(db,'distribuicoes',String(n));
    if((await x.get(r)).exists())throw new Error('Outra distribuição foi registrada agora há pouco. Confira o Painel antes de fazer outra.');
    // Refaz a conta com o que está no banco agora. As regras conferem de novo na hora de aceitar.
    const T=await leTot(x),c=await x.get(doc(db,'config','cadastros')),cad=lerCad(c.exists()?c.data():{}),disp=disponivelBanco(T,cad,(await x.get(refSaldo())).data().cp);
    if(JSON.stringify(cad.socios)!==JSON.stringify(s))throw new Error('A lista de sócias mudou agora há pouco. Confira o Painel.');
    if(cc(total)>disp)throw new Error('O disponível mudou agora há pouco: '+brl(disp/100)+'. Confira o Painel e tente de novo.');
    const reg={numero:n,total,parte,empresa:parteEmpresa,socios:s,lancamentos:ids,calculo:{...calculo,disponivel:disp/100},provisorio:false,data:hoje(),origem:'',lote:'',mov:T.mov+1,cancelada:null,por:eu.uid,porEmail:eu.email,em:serverTimestamp()};
    x.set(r,reg);
    const novos=s.map((nome,i)=>({id:ids[i],v:calculado(novoLanc({type:'out',desc:'Distribuição nº '+n+' - '+nome,val:parte,date:hoje(),cat:CAT_DIST,...situacao(parte,0),resp:nome,forma:'',obs:'',cli:'',juros:null,cancelado:false,conferir:''}),T.mov+1)}));
    novos.forEach(z=>x.set(doc(db,'lancamentos',z.id),z.v));gravaTot(x,T,{regis:reg,novos:novos.map(z=>({id:z.id,...z.v}))});
  });
}
// Parte não paga é cancelada. Parte paga só sai com o estorno: o dinheiro precisa ter voltado ao caixa.
// O valor só volta a ficar disponível quando todas as partes estiverem resolvidas.
async function cancelaDist(n){
  const reg=S.dist.find(d=>d.numero===n),ps=partesDe(reg),vivas=ps.filter(t=>!t.cancelado&&!t.estornado),pagas=vivas.filter(t=>pagoDe(t)>0);
  const m=prompt('Cancelar a distribuição nº '+n+' ('+brl(reg.total)+')? Ela continua no histórico.'+(pagas.length?' Há '+pagas.length+' parte(s) já paga(s): para cada uma, o app vai perguntar se o dinheiro voltou ao caixa.':'')+' Escreva o motivo:');
  if(m===null)return;const mot=m.trim().slice(0,200);if(mot.length<3)throw new Error('Escreva o motivo.');
  // Pergunta tudo antes de gravar: sem todo o dinheiro de volta, nada é cancelado.
  for(const t of pagas)if(!confirm('ESTORNO: '+t.resp+' devolveu '+brl(pagoDe(t))+' e o dinheiro já está no caixa? Será registrada uma entrada com data de hoje.')){alert('Nada foi cancelado. A distribuição nº '+n+' continua valendo até o dinheiro de '+t.resp+' voltar ao caixa.');return}
  for(const t of vivas){const pg=pagoDe(t);
    if(!pg){await alteraLanc(t,{cancelado:true},mot);continue}
    await alteraLanc(t,{estornado:true},mot,{id:'est-'+t.id.slice(5),type:'in',desc:'Estorno da '+t.desc,val:pg,date:hoje(),cat:CAT_EST,...situacao(pg,pg),resp:t.resp,forma:'',obs:mot,cli:'',juros:null,cancelado:false,conferir:''});
  }
  await grava(async x=>{const r=doc(db,'distribuicoes',String(n)),d=await x.get(r),T=await leTot(x);if(d.data().cancelada)return;x.update(r,{cancelada:{motivo:mot,por:eu.uid,porEmail:eu.email,em:serverTimestamp()}});gravaTot(x,T,{cancel:d.data()})});
}
async function restaura(caminho,dados,lista,reg,lote){
  const r=doc(db,...caminho),lanc=caminho[0]==='lancamentos';
  return grava(async x=>{
    if((await x.get(r)).exists())return 0;
    const T=await leTot(x,lote),v={...dados,...soltaT(reg,Timestamp),lote},w=lanc?calculado(v,T.mov+1):v,saldo=lanc?await saldoContrato(x,T,null,w):{cp:(await x.get(refSaldo())).data().cp,ci:0};
    x.set(r,w);gravaTot(x,T,{novos:lanc?[{id:caminho[1],...w}]:[],saldo});
    for(const h of lista)x.set(doc(db,...caminho,'historico',String(h.v)),{antes:soltaT(h.antes,Timestamp),motivo:h.motivo,por:h.por,porEmail:h.porEmail,em:soltaT(h.em,Timestamp)});
    return 1});
}
// Abre o lote no banco (ou retoma um interrompido). Enquanto estiver aberto, só ele grava.
const abreLote=(a,previstos,fora)=>grava(async x=>{
  const r=doc(db,'importacoes',a.lote),d=await x.get(r),t=await x.get(refTot()),T=t.data();
  if(d.exists()&&d.data().ids!==a.ids)throw new Error('Este conteúdo já foi importado em '+d.data().em.toDate().toLocaleString('pt-BR')+' por '+d.data().porEmail+'. Nada foi importado de novo.');
  if(T.lote&&T.lote!==a.lote)throw new Error('Há outra importação em andamento. Termine aquela primeiro, com o mesmo arquivo dela.');
  const c=d.exists()?d.data():null;
  if(c&&c.estado==='concluida')return false;
  if(!c)x.set(r,{tipo:a.tipo,ids:a.ids,quantidade:a.lancamentos.length,geradoEm:a.geradoEm,ficticio:AMB==='teste',fora,entra:previstos,gravados:0,conferidos:0,estado:'andamento',inicio:serverTimestamp(),fim:null,por:eu.uid,porEmail:eu.email,em:serverTimestamp()});
  else x.update(r,{estado:'andamento',inicio:serverTimestamp(),fim:null});
  if(!T.lote)gravaTot(x,T,{lote:a.lote,qLote:c?c.gravados:0,inc:T.inc-(c&&c.estado==='interrompida'?1:0)});
  return true});
const fechaLote=(lote,estado,conferidos)=>grava(async x=>{const T=await leTot(x,lote);x.update(doc(db,'importacoes',lote),{estado,fim:serverTimestamp(),gravados:T.qLote,...(conferidos?{conferidos}:{})});gravaTot(x,T,{lote:'',qLote:0,inc:T.inc+(estado==='interrompida'?1:0)})});
// Leitura direta do servidor. getDoc e getDocs reaproveitam a tela aberta, que pode estar um instante atrasada.
const doServidor=(...cam)=>grava(x=>x.get(doc(db,...cam)));
// Relê tudo do servidor e compara com o arquivo, registro por registro. Só depois a importação é dada como concluída.
async function confereTudo(a,previstos,dists){
  const C=a.completo,ruins=[],pega=(o,m)=>Object.fromEntries(Object.keys(m).map(k=>[k,o[k]]));let n=0;
  const le=async c=>new Map((await leGrupo(query(collection(db,...c),orderBy('mov')))).docs.map(d=>[d.id,guardaT(d.data())]));
  const L=await le(['lancamentos']),D=await le(['distribuicoes']);
  const ve=(nome,tem,quer,tudo)=>{n++;if(!tem||!iguais(tudo?tem:pega(tem,quer),quer,tudo))ruins.push(nome)};
  const histo=async(nome,cam,quer)=>{const h=(await leGrupo(collection(db,...cam,'historico'))).docs.map(d=>({v:+d.id,...guardaT(d.data())})).sort((p,q)=>p.v-q.v);n+=quer.length-1;ve('histórico de '+nome,h,quer,true)};
  for(const t of previstos){const x=L.get(t.id);ve(t.desc,x,C?{...t,...C.reg[t.id]}:t)}
  const com=C?previstos.filter(t=>C.hist[t.id].length):[];
  for(let i=0;i<com.length;i+=10)await Promise.all(com.slice(i,i+10).map(t=>histo(t.desc,['lancamentos',t.id],C.hist[t.id])));
  for(const d of dists)ve('distribuição nº '+d.numero,D.get(String(d.numero)),d);
  const ids=new Set(previstos.map(t=>t.id));for(const[id,x]of L)if(x.lote===a.lote&&!ids.has(id))ruins.push('a mais: '+x.desc);
  const cd=await doServidor('config','cadastros'),cv=cd.exists()?guardaT(cd.data()):{};
  if(C&&C.cadReg&&cv.lote===a.lote&&cv.versao===C.cadReg.versao){ve('cadastros',cv,{...a.cadastros,...C.cadReg});if(C.hist.cadastros.length)await histo('cadastros',['config','cadastros'],C.hist.cadastros)}
  else for(const k in LISTAS)for(const y of a.cadastros[k]){n++;if(!(cv[k]||[]).some(z=>norm(nomeDe(z))===norm(nomeDe(y))))ruins.push('cadastro '+nomeDe(y))}
  const od=await doServidor('config','orcamento'),ol=od.exists()?od.data().limites||{}:{};for(const k in a.limites){n++;if(!(k in ol))ruins.push('limite '+k)}
  const td=(await doServidor('config','totais')).data(),soma=totaisDe([...L.values()],[...D.values()]);n++;if(Object.keys(soma).some(k=>soma[k]!==td[k]))ruins.push('totais do caixa');
  n++;if(!iguais((await doServidor('config','saldos')).data().cp,pagoContratos([...L.values()]),true))ruins.push('saldo dos contratos');
  if(ruins.length)throw new Error('A conferência final achou '+ruins.length+' diferença(s): '+ruins.slice(0,5).join('; ')+'. A importação continua aberta. Escolha o mesmo arquivo para tentar de novo.');
  return n;
}
async function importa(){
  const a=confereArquivo(arq),{entra,previstos,fora,dists}=novos(),C=a.completo,lote=a.lote;
  // Nada é gravado se alguma lista passar do limite do banco.
  const junto=k=>new Set([...S.cad[k],...a.cadastros[k]].map(z=>norm(nomeDe(z)))).size;
  for(const k in LIMITES)if(junto(k)>LIMITES[k])throw new Error('Em '+LISTAS[k]+', o arquivo e o app juntos têm '+junto(k)+' itens e o limite é '+LIMITES[k]+'. Nada foi importado.');
  if(dists.some(d=>d.socios.length>LIMITES.socios))throw new Error('O arquivo tem distribuição para mais de '+LIMITES.socios+' sócias, acima do limite. Nada foi importado.');
  // Nada é gravado se algum contrato do arquivo tiver mais pagamentos do que o valor dele.
  const cj=S.cad.contratos.concat(a.cadastros.contratos.filter(k=>!S.cad.contratos.some(z=>norm(z.nome)===norm(k.nome)))),cpf=pagoContratos([...S.todos,...entra]);
  for(const nome in cpf){const k=cj.find(z=>z.nome===nome);if(!k)throw new Error('O arquivo tem parcelas do contrato "'+nome+'", que não está nos cadastros. Nada foi importado.');if(passaContrato(k,cpf[nome]))throw new Error('No arquivo, os pagamentos do contrato "'+nome+'" somam '+brl(cpf[nome].t/100)+' e passam do valor do contrato. Nada foi importado.')}
  const abriu=previstos.length+dists.length>0&&await abreLote(a,previstos.length+dists.length,fora);
  let n=0,nh=0;
  if(abriu&&C&&C.cadReg&&await restaura(['config','cadastros'],{...a.cadastros,...resumoCad(a.cadastros)},C.hist.cadastros,C.cadReg,lote))nh+=C.hist.cadastros.length;
  else{
    const junta=(x,y)=>{const r=x.slice(),v=new Set(x.map(k=>norm(nomeDe(k))));y.forEach(k=>{const q=norm(nomeDe(k));if(!v.has(q)){v.add(q);r.push(k)}});return r};
    const mescla=c=>{const q={};for(const k in LISTAS)q[k]=junta(c[k],a.cadastros[k]);q.reserva=c.reserva||a.cadastros.reserva;q.saldoInicial=c.saldoInicial||a.cadastros.saldoInicial;return q};
    // O banco confere um contrato por vez, separado das obrigações.
    for(;;){const cd=await doServidor('config','cadastros'),at=lerCad(cd.exists()?cd.data():{}),n=mescla(at);mede('l');n.contratos=n.contratos.slice(0,at.contratos.length+1);if(n.contratos.length>at.contratos.length)n.obrigacoes=at.obrigacoes;
      if(JSON.stringify({...at,...n})===JSON.stringify(at))break;await salvaCad(()=>n,'Importação de arquivo',abriu?lote:'')}
  }
  if(abriu){
    for(const d of dists)await grava(async x=>{const r=doc(db,'distribuicoes',String(d.numero));if((await x.get(r)).exists())return;const T=await leTot(x,lote),v={...d,cancelada:soltaT(d.cancelada,Timestamp),em:soltaT(d.em,Timestamp),lote,mov:T.mov+1};x.set(r,v);gravaTot(x,T,{regis:v})});
    const cam=t=>['lancamentos',t.id],monta=t=>({...novoLanc(t),...(C?soltaT(C.reg[t.id],Timestamp):{}),lote}),tem=t=>C&&C.hist[t.id].length>0;
    // Ordem: comuns, partes de distribuição (precisam do registro) e estornos (precisam da parte).
    for(const[f,tam]of[[t=>!ehDistribuicao(t)&&!ehEstorno(t)&&!(t.contrato&&usaSaldo(t)),6],[t=>!!t.contrato&&usaSaldo(t),1],[ehDistribuicao,3],[ehEstorno,3]]){
      const g=entra.filter(f);n+=await loteDe(g.filter(t=>!tem(t)),cam,monta,lote,tam);
      for(const t of g.filter(tem))if(await restaura(cam(t),monta(t),C.hist[t.id],C.reg[t.id],lote)){n++;nh+=C.hist[t.id].length}
    }
  }
  if(Object.keys(a.limites).length)await salvaLimites(l=>({...a.limites,...l}));
  let fim='';if(abriu){const q=await confereTudo(a,previstos,dists);await fechaLote(lote,'concluida',q);fim=' Conferência final: '+q+' registro(s) iguais ao arquivo.'}
  arq=null;impRep=false;const m=S.tx.map(mesDe).sort();if(m.length)MK=m[m.length-1];render(true);
  alert(n+' lançamento(s) importado(s).'+(C?' '+nh+' registro(s) de histórico restaurado(s).':'')+fim);
}
const salvaLimites=muda=>grava(async x=>{const r=doc(db,'config','orcamento'),d=await x.get(r);x.set(r,{limites:muda(d.exists()?d.data().limites||{}:{}),...carimbo()})});
async function exporta(){
  const s1=$('k-1').value,s2=$('k-2').value,fraca=senhaFraca(s1);
  if(fraca)throw new Error(fraca);
  if(s1!==s2)throw new Error('As duas senhas não são iguais.');
  if(!navigator.onLine)throw semRede();
  if(!S.tot||S.tot.lote)throw new Error('Há uma importação em andamento. Espere terminar para gerar a cópia.');
  const soma=totaisDe(S.todos,S.dist);if(Object.keys(soma).some(k=>soma[k]!==S.tot[k]))throw new Error('Os dados ainda estão chegando. Espere alguns segundos e gere de novo.');
  const historico={},limpo=h=>guardaT(h);let nh=0;
  const com=S.todos.filter(t=>t.versao>1),fotoV=S.todos.map(t=>t.id+t.versao).join();
  for(let i=0;i<com.length;i+=10)await Promise.all(com.slice(i,i+10).map(async t=>{historico[t.id]=limpo(await lerHist(['lancamentos',t.id]))}));
  const cv=S.cadVersao;if(cv)historico.cadastros=limpo(await lerHist(['config','cadastros']));
  if(!navigator.onLine)throw semRede();
  if(fotoV!==S.todos.map(t=>t.id+t.versao).join()||cv!==S.cadVersao)throw new Error('Alguém alterou dados enquanto a cópia era feita. Gere de novo.');
  for(const k in historico)nh+=historico[k].length;
  const o={versao:6,ambiente:AMB,...(AMB==='teste'?{ficticio:true}:{}),geradoEm:new Date().toISOString(),conferencia:{...resumo(S.todos),historico:nh,distribuicoes:S.dist.length},distribuicoes:guardaT(S.dist.slice().reverse()),lancamentos:guardaT(S.todos),cadastros:cv?guardaT(cv):S.cad,limites:S.budget,historico};
  const texto=JSON.stringify(o);lerArquivo(texto); // só entrega uma cópia que o próprio app consegue restaurar
  const fechado=await tranca(texto,s1,AMB);
  if(await destranca(JSON.parse(fechado),s1)!==texto)throw new Error('A cópia não passou na conferência. Gere de novo.');
  if(copia)URL.revokeObjectURL(copia.u);
  copia={u:URL.createObjectURL(new Blob([fechado],{type:'application/json'})),n:'nc-financeiro-'+(AMB==='teste'?'TESTE-':'')+hoje()+'.json',q:S.todos.length,h:nh};
  $('k-1').value='';$('k-2').value='';render();$('baixa').click();
}
async function abreCopia(){
  const o=arq.cofre,k=$('k-abre').value;
  try{arq=await identifica(confereArquivo(lerArquivo(await destranca(o,k))))}catch(e){arq={cofre:o,aviso:e.message}}
  if($('k-abre'))$('k-abre').value='';render();
}

/* ---------- desenho ---------- */
// Quando chega dado novo do banco, o que a pessoa está digitando é mantido.
const abas={painel:()=>true,lanc:()=>grupos().length>0,cli:()=>pode('lucro'),orc:()=>pode('orcamento'),cad:admin};
function render(limpa){
  const a=$('app'),nav=document.querySelector('nav'),guarda={},foco=document.activeElement&&a.contains(document.activeElement)?document.activeElement.id:'';
  // Campos de digitar e de escolher arquivo continuam sendo os mesmos na página: o cursor e o arquivo escolhido não se perdem.
  const campos={};
  if(!limpa)a.querySelectorAll('input[id],select[id]').forEach(e=>{if(e.tagName==='INPUT'&&e.type!=='checkbox')campos[e.id]=e;else if(e.id!=='selm')guarda[e.id]=e.type==='checkbox'?e.checked:e.value});
  const er=!limpa&&$('f-err')?$('f-err').textContent:'';
  nav.hidden=!papel;
  if(!eu)a.innerHTML=telaEntrar();
  else if(!eu.emailVerified)a.innerHTML=telaVerificar();
  else if(!papel)a.innerHTML=telaSemAcesso();
  else if(!S.pronto)a.innerHTML=topo()+'<div class="empty">Carregando…</div>';
  else{if(!abas[tab]())tab='painel';a.innerHTML=topo()+({painel,lanc,cli,orc,cad})[tab]()}
  for(const id in guarda){const e=$(id);if(e)typeof guarda[id]==='boolean'?e.checked=guarda[id]:e.value=guarda[id]}
  for(const id in campos){const e=$(id);if(e&&e.type===campos[id].type)e.replaceWith(campos[id])}
  if(er&&$('f-err'))$('f-err').textContent=er; // aviso não some quando chega dado novo
  ajusta();
  if(foco&&$(foco))$(foco).focus({preventScroll:true});
  nav.querySelectorAll('button').forEach(b=>{b.hidden=!!papel&&!abas[b.dataset.t]();if(b.dataset.t===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
}

// Campo de juros só aparece em pagamento de empréstimo.
function ajusta(){
  const b=$('bx-juros');if(!b)return;
  $('bx-cont').hidden=$('f-cat').value!==CAT_EMP;$('bx-pago').hidden=$('f-st').value!=='2';const vt=parseFloat($('f-val').value),pt=parseFloat($('f-pago').value);$('f-falta').textContent=pt>0&&pt<vt?'Falta: '+brl(vt-pt):'';
  b.hidden=!($('f-type').value==='out'&&$('f-cat').value===CAT_EMP);
  const v=parseFloat($('f-val').value),j=parseFloat($('f-juros').value);
  $('f-princ').textContent=!b.hidden&&v>0&&j>=0&&j<=v?'Principal: '+brl(v-j)+' (não reduz o lucro)':'';
}
function corrige(t){
  editId=t.id;editVer=t.versao;aberto='';render(true);
  const v={'f-type':t.type,'f-val':t.val,'f-desc':t.desc,'f-date':t.date,'f-cat':t.cat,'f-st':t.paid?'1':t.part?'2':'0','f-resp':t.resp,'f-forma':t.forma,'f-cli':t.cli,'f-obs':t.obs,'f-conf':t.conferir,'f-pago':t.part&&t.pago!=null?t.pago:'','f-contrato':t.contrato||'','f-juros':t.juros==null?'':t.juros};
  for(const k in v)$(k).value=v[k];
  ajusta();window.scrollTo(0,0);
}

/* ---------- ações ---------- */
async function login(b){
  const er=$('l-err'),v=id=>$(id)?$(id).value.trim():'';
  if(b.id==='l-troca'){telaLogin=telaLogin==='criar'?'entrar':'criar';aviso='';render();return}
  er.textContent='';b.disabled=true;
  try{
    if(b.id==='l-google')await signInWithPopup(auth,new GoogleAuthProvider());
    else if(b.id==='l-esqueci'){if(!v('l-email')){er.textContent='Escreva seu e-mail acima e toque de novo.';return}await sendPasswordResetEmail(auth,v('l-email'));er.textContent='Se houver conta com este e-mail, o link para trocar a senha foi enviado.'}
    else if(telaLogin==='criar'){
      if(!v('l-nome')){er.textContent='Informe seu nome.';return}
      if($('l-senha').value.length<8){er.textContent='Use uma senha com pelo menos 8 caracteres.';return}
      const nome=v('l-nome'),r=await createUserWithEmailAndPassword(auth,v('l-email'),$('l-senha').value);
      await updateProfile(r.user,{displayName:nome});await sendEmailVerification(r.user);
    }else await signInWithEmailAndPassword(auth,v('l-email'),$('l-senha').value);
  }catch(e){if($('l-err'))$('l-err').textContent=erro(e)}finally{b.disabled=false}
}
async function adiciona(){
  const v=parseFloat($('f-val').value),ds=$('f-desc').value.trim(),er=$('f-err');
  er.textContent='';
  if(!ds){er.textContent='Informe uma descrição.';return}
  if(!(v>0&&v<1e9)){er.textContent='Informe um valor maior que zero.';return}
  const st=$('f-st').value,cat=$('f-cat').value,type=$('f-type').value,parc=type==='out'&&cat===CAT_EMP,jt=$('f-juros').value;
  let juros=null;
  if(parc&&jt!==''){juros=parseFloat(jt);if(!(juros>=0&&juros<=v)){er.textContent='Os juros precisam ficar entre zero e o valor da parcela.';return}}
  if(cent(v)!==v||juros!==null&&cent(juros)!==juros){er.textContent='Use no máximo duas casas decimais.';return}
  let pago=st==='1'?v:0;
  if(st==='2'){pago=parseFloat($('f-pago').value);if(!(pago>0&&pago<v)||cent(pago)!==pago){er.textContent='Informe quanto já foi pago: maior que zero e menor que o valor total.';return}}
  const t={type,desc:ds,val:v,date:$('f-date').value||hoje(),cat,...situacao(v,pago),contrato:cat===CAT_EMP?$('f-contrato').value:'',resp:$('f-resp').value,forma:$('f-forma').value,obs:$('f-obs').value.trim(),cli:$('f-cli').value,juros,conferir:$('f-conf').value.trim()};
  const ed=editId&&S.todos.find(x=>x.id===editId),mot=ed?$('f-mot').value.trim():'';
  if(ed&&mot.length<3){er.textContent='Escreva o motivo da correção.';return}
  if(!ed&&S.tx.some(x=>x.id!==rascunho&&assinatura(x)===assinatura(t))&&!confirm('Já existe um lançamento com a mesma data, valor e descrição: "'+ds+'" ('+brl(v)+'). Lançar outro mesmo assim?'))return;
  await umaVez(async()=>{
    $('f-add').disabled=true;
    try{if(ed)await alteraLanc({id:ed.id,versao:editVer},t,mot);else await lancaNovo({...t,cancelado:false,estornado:false});editId='';render(true)}
    catch(e){if($('f-err')){$('f-err').textContent=erro(e);$('f-err').scrollIntoView({block:'center'})}if($('f-add'))$('f-add').disabled=false}
  });
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button');if(!b||b.disabled)return;const d=b.dataset;
  if(b.id.startsWith('l-')){login(b);return}
  if(b.id==='sair'){aviso='';telaLogin='entrar';signOut(auth);return}
  if(b.id==='v-ok'){tenta(async()=>{await auth.currentUser.reload();if(!auth.currentUser.emailVerified){alert('O e-mail ainda não foi confirmado.');return}await auth.currentUser.getIdToken(true);entrou(auth.currentUser)});return}
  if(b.id==='v-de-novo'){tenta(async()=>{await sendEmailVerification(auth.currentUser);alert('Link enviado.')});return}
  if(d.t){tab=d.t;editId='';aberto='';hist=null;render();window.scrollTo(0,0);return}
  if(d.c){cliP=d.c;render();return}
  if(d.f){filt=d.f;render();return}
  if(d.p){const t=S.tx.find(x=>x.id===d.p);if(t)tenta(()=>paga(t));return}
  if(d.m){aberto=aberto===d.m?'':d.m;hist=null;render();return}
  if(d.h){abreHist(d.h,['lancamentos',d.h]);return}
  if(b.id==='c-hist'){abreHist('cadastros',['config','cadastros']);return}
  if(d.ed){const t=S.todos.find(x=>x.id===d.ed);if(t)corrige(t);return}
  if(b.id==='f-desiste'){editId='';render(true);return}
  if(d.canc){const t=S.todos.find(x=>x.id===d.canc);if(!t)return;
    const m=prompt((t.cancelado?'Reativar':'Cancelar')+' "'+t.desc+'" ('+brl(t.val)+')? '+(t.cancelado?'':'Ele sai das contas, mas continua guardado. ')+'Escreva o motivo:');
    if(m===null)return;if(m.trim().length<3){alert('Escreva o motivo.');return}
    aberto='';hist=null;tenta(()=>alteraLanc(t,{cancelado:!t.cancelado},m.trim().slice(0,200)));return}
  if(d.ok){const t=S.todos.find(x=>x.id===d.ok);if(t&&confirm('Marcar "'+t.desc+'" como conferido? Pendência: '+t.conferir)){aberto='';hist=null;tenta(()=>alteraLanc(t,{conferir:''},'Conferido'))}return}
  if(b.id==='distribui'){tenta(distribui);return}
  if(d.dc){tenta(()=>cancelaDist(+d.dc));return}
  if(d.ov){const o=S.cad.obrigacoes[+d.ov],p=prompt('Valor que falta pagar de "'+o.nome+'" (vazio = ainda não sei):',o.valor?o.valor.toFixed(2).replace('.',','):'');if(p===null)return;const v=p.trim()===''?null:numero(p);if(v!==null&&!(v>0)){alert('Valor inválido. Exemplo: 1.500,00');return}tenta(()=>salvaCad(c=>({obrigacoes:c.obrigacoes.map(y=>y.nome===o.nome?{...y,valor:v}:y)}),'Obrigação: '+o.nome));return}
  if(b.id==='solta'){if(confirm('Desistir por agora? O que já entrou fica, o app volta a aceitar lançamentos, mas nenhuma distribuição pode ser registrada até a importação ser terminada com o mesmo arquivo.'))tenta(()=>fechaLote(S.tot.lote,'interrompida'));return}
  if(d.ct){const o=S.cad.contratos[+d.ct],per=(n,v)=>{const p=prompt(n+' de "'+o.nome+'", como está no contrato (vazio = ainda não sei):',v===null?'':v.toFixed(2).replace('.',','));if(p===null)return;if(p.trim()==='')return null;const x=numero(p);if(!(x>=0)){alert('Valor inválido. Exemplo: 1.500,00');return}return x};
    const P=per('Principal',o.principal);if(P===undefined)return;const J=per('Juros e taxas totais',o.juros);if(J===undefined)return;tenta(()=>salvaCad(c=>({contratos:c.contratos.map(y=>y.nome===o.nome?{...y,principal:P,juros:J}:y)}),'Contrato: '+o.nome));return}
  if(d.lg){const o=S.cad.contratos[+d.lg],p=prompt('Ligar lançamentos ao contrato "'+o.nome+'".\nEscreva uma palavra que aparece na descrição deles:',o.nome);if(!p||!p.trim())return;
    const l=S.tx.filter(t=>t.cat===CAT_EMP&&!t.contrato&&norm(t.desc).includes(norm(p)));if(!l.length){alert('Nenhum lançamento de empréstimo sem contrato tem essa palavra.');return}
    if(confirm('Ligar '+l.length+' lançamento(s) a "'+o.nome+'"?\n\n'+l.slice(0,15).map(t=>(t.type==='in'?'+ ':'- ')+t.desc+' '+brl(t.val)).join('\n')+(l.length>15?'\n…':'')))tenta(async()=>{const ja=(await doServidor('config','saldos')).data().cp,cp=l.reduce((c,t)=>somaContrato(c,{...t,contrato:o.nome}),ja);if(cp[o.nome]&&passaContrato(o,cp[o.nome]))throw new Error(avisoSaldo(o,ja[o.nome]||NADA).replace('O pagamento passa','Estes lançamentos passam').replace('gravado','ligado'));for(const t of l)await alteraLanc(t,{contrato:o.nome},'Ligado ao contrato '+o.nome);alert(l.length+' lançamento(s) ligado(s).')});return}
  if(b.id==='imp-rep'){impRep=!impRep;$('previa').innerHTML=previa();return}
  if(b.id==='c-salva'){const rs=parseFloat($('c-reserva').value)||0,si=parseFloat($('c-inicial').value)||0;if(rs<0){alert('A reserva não pode ser negativa.');return}tenta(async()=>{await salvaCad(()=>({reserva:rs,saldoInicial:si}),'Caixa: reserva e saldo inicial');alert('Salvo.')});return}
  if(b.id==='f-add'){adiciona();return}
  if(d.add){const k=d.add,n=$('n-'+k).value.trim();if(!n){alert('Informe o nome.');return}
    if(LIMITES[k]&&S.cad[k].length>=LIMITES[k]){alert('O limite é de '+LIMITES[k]+' nesta lista.');return}
    const co=k==='contratos',nv=i=>$(i).value===''?null:parseFloat($(i).value),cv=co?{nome:n,principal:nv('n-principal'),juros:nv('n-juros')}:null;if(co&&[cv.principal,cv.juros].some(v=>v!==null&&!(v>=0))){alert('Valor inválido.');return}
    if(S.cad[k].some(x=>norm(nomeDe(x))===norm(n))){alert('Este nome já está cadastrado.');return}
    const ch=k==='clientes'?$('n-chaves').value.split(',').map(x=>x.trim()).filter(Boolean):null;
    const ob=k==='obrigacoes',vl=ob&&$('n-valor').value!==''?parseFloat($('n-valor').value):null;if(vl!==null&&!(vl>0)){alert('Valor inválido.');return}
    if(k==='socios'&&/^(empresa|fundo de caixa)/.test(norm(n))){alert('A parte da empresa já é separada automaticamente.');return}
    tenta(async()=>{await salvaCad(c=>c[k].some(x=>norm(nomeDe(x))===norm(n))?{}:{[k]:[...c[k],co?cv:ch?{nome:n,chaves:ch}:ob?{nome:n,valor:vl}:n]},LISTAS[k]+': incluiu '+n);$('n-'+k).value='';if(ch)$('n-chaves').value='';if(ob)$('n-valor').value='';if(co){$('n-principal').value='';$('n-juros').value=''}});return}
  if(d.rm){const x=S.cad[d.rm][+d.i];if(x&&d.rm==='contratos'&&S.todos.some(t=>t.contrato===x.nome)){alert('Há lançamentos ligados a este contrato. Em Corrigir, passe cada um para outro contrato antes de remover.');return}
    if(x&&confirm('Remover "'+nomeDe(x)+'" do cadastro? Os lançamentos não são apagados.'))tenta(()=>salvaCad(c=>({[d.rm]:c[d.rm].filter(y=>nomeDe(y)!==nomeDe(x))}),LISTAS[d.rm]+': removeu '+nomeDe(x)));return}
  if(d.lib){const p=S.pedidos.find(x=>x.uid===d.lib),r=$('pp-'+d.lib).value;if(p&&confirm('Liberar '+p.email+' como '+PAPEIS[r]+'?'))tenta(()=>grava(async w=>{w.set(doc(db,'usuarios',p.uid),{papel:r,nome:p.nome,email:p.email,ver:[],...carimbo()});w.delete(doc(db,'pedidos',p.uid))}));return}
  if(d.neg){tenta(()=>grava(async w=>{w.delete(doc(db,'pedidos',d.neg))}));return}
  if(d.tira){const u=S.usuarios.find(x=>x.uid===d.tira);if(u&&confirm('Remover o acesso de '+(u.email||u.nome)+'?'))tenta(()=>grava(async w=>{w.delete(doc(db,'usuarios',u.uid))}));return}
  if(b.id==='importa'){b.disabled=true;b.textContent='Importando…';tenta(importa).then(()=>render());return}
  if(d.sv){tenta(()=>salvaVer(d.sv));return}
  if(b.id==='abre'){b.disabled=true;b.textContent='Abrindo…';tenta(abreCopia);return}
  if(b.id==='ve-uso'){tenta(async()=>{await enviaUsoJa();consumo=(await leGrupo(query(collection(db,'consumo'),where('dia','==',diaUso())))).docs.map(x=>x.data());render()});return}
  if(b.id==='exporta'){b.textContent='Gerando…';tenta(exporta).then(()=>{if($('exporta'))$('exporta').textContent='Gerar cópia de segurança'})}
});
document.addEventListener('change',async e=>{
  const t=e.target,d=t.dataset;
  if(['f-type','f-cat','f-st'].includes(t.id)){ajusta();return}
  if(t.id==='selm'){MK=t.value;render();return}
  if(d.b){const v=Math.max(0,parseFloat(t.value)||0);tenta(()=>salvaLimites(l=>({...l,[d.b]:v}))).then(()=>render());return}
  if(d.papel){const u=S.usuarios.find(x=>x.uid===d.papel),r=t.value;if(u&&confirm('Mudar '+(u.email||u.nome)+' para '+PAPEIS[r]+'?'))await tenta(()=>grava(async w=>{w.set(doc(db,'usuarios',u.uid),{papel:r,nome:u.nome||'',email:u.email||'',ver:[],...carimbo()})}));render();return}
  if(t.id==='arq'&&t.files[0]){try{if(t.files[0].size>3e7)throw new Error('Arquivo grande demais.');const x=await t.files[0].text();let o=null;try{o=JSON.parse(x)}catch(e){}if(ehCofre(o)&&o.v>1&&o.ambiente!==AMB)throw new Error('Esta cópia é do ambiente "'+o.ambiente+'" e não abre aqui.');arq=ehCofre(o)?{cofre:o}:await identifica(confereArquivo(lerArquivo(x)))}catch(x){arq={erro:x.message}}impRep=false;if($('previa'))$('previa').innerHTML=previa()}
});
document.addEventListener('input',e=>{if(['f-val','f-juros','f-pago'].includes(e.target.id))ajusta()});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.target.id==='l-senha'||e.target.id==='l-email'))$('l-ir').click();if(e.key==='Enter'&&e.target.id==='k-abre')$('abre').click()});

for(const ev of['online','offline'])addEventListener(ev,()=>{if(eu)render()});
addEventListener('beforeunload',e=>{if(ocupado||$('f-desc')&&$('f-desc').value.trim())e.preventDefault()});

/* ---------- início ---------- */
if(!cfg.apiKey||!cfg.projectId||Object.values(cfg).includes('COLE_AQUI'))$('app').innerHTML='<h1>NC Financeiro</h1><p>Falta configurar o Firebase. Preencha o arquivo <b>config.js</b> seguindo o INSTRUCOES.txt.</p>';
// Travas para nunca ligar o app no projeto errado.
else if(/inventario/i.test(cfg.projectId))$('app').innerHTML='<h1>NC Financeiro</h1><p>Este endereço de projeto parece ser do NC Inventário. O NC Financeiro precisa de um projeto Firebase só dele.</p>';
else if([[cfg.authDomain,/^(.+)\.(firebaseapp\.com|web\.app)$/],[cfg.storageBucket,/^(.+)\.(appspot\.com|firebasestorage\.app)$/]].some(([v,x])=>{const m=x.exec(v||'');return m&&m[1]!==cfg.projectId})||cfg.messagingSenderId&&/^1:\d+:/.test(cfg.appId||'')&&cfg.appId.split(':')[1]!==String(cfg.messagingSenderId))$('app').innerHTML='<h1>NC Financeiro</h1><p>O config.js mistura dados de projetos diferentes. Copie de novo todos os valores do mesmo projeto Firebase.</p>';
else if(!['real','teste'].includes(cfg.ambiente))$('app').innerHTML='<h1>NC Financeiro</h1><p>Falta informar o ambiente no config.js: "real" ou "teste".</p>';
else if((cfg.ambiente==='teste')!==/teste/i.test(cfg.projectId))$('app').innerHTML='<h1>NC Financeiro</h1><p>O ambiente do config.js ('+esc(cfg.ambiente)+') não combina com o projeto <b>'+esc(cfg.projectId)+'</b>. O projeto de testes precisa ter "teste" no nome, e o de verdade não pode ter.</p>';
else{
  if(AMB==='teste'){$('faixa').hidden=false;document.title='TESTE - NC Financeiro'}
  const fb=initializeApp(cfg,'nc-financeiro-'+AMB);auth=getAuth(fb);auth.languageCode='pt-BR';
  // Safari e todo navegador de iPhone usam o motor WebKit, que às vezes retém a resposta em tempo real. O modo abaixo evita isso.
  const webkit=/AppleWebKit/.test(navigator.userAgent)&&!/Chrome|Chromium|Edg\//.test(navigator.userAgent);
  db=webkit?initializeFirestore(fb,{experimentalForceLongPolling:true}):getFirestore(fb);
  /*TESTE*/
  onAuthStateChanged(auth,entrou);
}
