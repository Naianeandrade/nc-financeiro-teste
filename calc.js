// Contas do NC Financeiro. Sem tela e sem banco, para poder testar sozinho.
export const CAT_EMP='Empréstimo';
export const LOAN='Empréstimos e cartão';
export const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export const CAT_DIST='Distribuição de lucros';
export const CAT_EST='Estorno de distribuição';
export const cent=n=>Math.round((n+Number.EPSILON)*100)/100;
export const soma=a=>cent(a.reduce((s,t)=>s+t.val,0));
// Lançamento cancelado continua guardado, mas não entra em nenhuma conta.
export const ativos=a=>a.filter(t=>!t.cancelado);
export const ehEmprestimo=t=>t.type==='in'&&t.cat===CAT_EMP;   // dinheiro emprestado que entrou
export const ehParcela=t=>t.type==='out'&&t.cat===CAT_EMP;     // pagamento de empréstimo
export const ehDistribuicao=t=>t.type==='out'&&t.cat===CAT_DIST;
// O grupo separa o que cada pessoa "Só ver" pode receber do banco. As regras conferem este valor.
export const grupoDe=t=>t.cat===CAT_EMP||t.cat===CAT_DIST||t.cat===CAT_EST?'restrito':t.type==='in'?'entrada':t.cat==='Equipe'?'equipe':'saida';
export const ehEstorno=t=>t.cat===CAT_EST;                    // dinheiro de distribuição que voltou ao caixa
// ---- pago até agora ---- pago:null = parcial sem valor informado (só em arquivo antigo).
export const pagoDe=t=>typeof t.pago==='number'?t.pago:t.pago===null?0:t.paid?t.val:0;
export const semParcial=t=>t.pago===null||t.pago===undefined&&!t.paid&&!!t.part;
export const abertoDe=t=>t.estornado?0:cent(t.val-pagoDe(t));
export const somaPago=a=>cent(a.reduce((s,t)=>s+pagoDe(t),0));
export const somaAberto=a=>cent(a.reduce((s,t)=>s+abertoDe(t),0));
export const situacao=(val,pago)=>({pago,paid:pago===val,part:pago===null||pago>0&&pago<val});
export const faltaJuros=t=>ehParcela(t)&&typeof t.juros!=='number';
// Quanto a saída pesa no lucro: parcela só pelos juros, distribuição nada, o resto inteiro.
export const despesaDe=t=>t.type!=='out'||ehDistribuicao(t)?0:ehParcela(t)?t.juros||0:t.val;
export const entradas=a=>soma(a.filter(t=>t.type==='in'));
export const saidas=a=>soma(a.filter(t=>t.type==='out'));
export const emprestimos=a=>soma(a.filter(ehEmprestimo));
export const receitas=a=>soma(a.filter(t=>t.type==='in'&&!ehEmprestimo(t)&&!ehEstorno(t)));
export const despesas=a=>cent(a.reduce((s,t)=>s+despesaDe(t),0));
export const juros=a=>cent(a.filter(ehParcela).reduce((s,t)=>s+despesaDe(t),0));
// 1) LUCRO CONTÁBIL: receitas menos despesas, pagas ou não.
export const lucro=a=>cent(receitas(a)-despesas(a));
// 2) SALDO EM CAIXA: tudo que entrou menos tudo que saiu, só o que já foi pago.
export const saldo=(a,inicial=0)=>cent(inicial+somaPago(a.filter(t=>t.type==='in'))-somaPago(a.filter(t=>t.type==='out')));
// 3) DISPONÍVEL PARA DISTRIBUIÇÃO: o menor entre o lucro ainda não dividido e o caixa livre.
// "registros" são as distribuições já gravadas; nada aqui usa valor estimado.
export const dividir=(total,n)=>{const parte=n?Math.floor(cent(total*100)/(n+1)+1e-9)/100:0;return{parte,parteEmpresa:cent(total-parte*n)}};
// Data do Brasil (UTC-3), a mesma que as regras do banco usam.
export const hojeBR=(agora=Date.now())=>new Date(agora-108e5).toISOString().slice(0,10);
export const cc=x=>Math.round(x*100); // centavos inteiros: o banco soma sem erro de arredondamento
// O que cada lançamento pesa nos totais guardados no banco. As regras refazem esta conta e recusam se não bater.
// l = lucro, x = caixa menos o que falta pagar, pc = parcelas de contratos, f = pendências que travam a distribuição.
// São só quatro para caber no limite de contas por gravação do Firestore.
export const PESOS=['l','x','pc','f'],FALTA=1e13;
export function pesoDe(t){
  const z={l:0,x:0,pc:0,f:0};if(t.cancelado)return z;
  const v=cc(t.val),pg=cc(pagoDe(t)),ent=t.type==='in',emp=t.cat===CAT_EMP;
  z.l=(ent?(emp||ehEstorno(t)||t.futuro?0:v):-cc(despesaDe(t)))||0;
  z.x=(ent?pg:t.estornado?-pg:-v)||0;
  z.pc=!ent&&emp&&t.contrato?v:0;
  z.f=(emp&&(ent?!t.contrato:typeof t.juros!=='number')?1:0)+(t.conferir?1:0)+(semParcial(t)?1:0);
  return z;
}
export const somaPesos=a=>{const s={};for(const k of PESOS)s[k]=a.reduce((x,t)=>x+pesoDe(t)[k],0);return s};
// ---- pago em cada contrato ---- t = total pago, p = principal, j = juros, em centavos; l = parcelas lançadas, pagas ou não. Num parcial, os juros vêm primeiro.
// O banco guarda esta soma por contrato e recusa pagamento acima do que falta. Parcela sem juros informados só conta no total.
export const NADA={t:0,p:0,j:0,l:0};
export const pagaContrato=t=>!!t&&ehParcela(t)&&!t.cancelado&&!!t.contrato?t.contrato:'';
export function somaContrato(cp,t,s=1){
  const n=pagaContrato(t);if(!n)return cp;
  const tem=typeof t.juros==='number',g=cc(pagoDe(t)),j=tem?Math.min(g,cc(t.juros)):0,a=cp[n]||NADA,v={t:a.t+s*g,p:a.p+s*(tem?g-j:0),j:a.j+s*j,l:a.l+s*cc(t.val)},r={...cp};
  if(v.t||v.l)r[n]=v;else delete r[n];return r;
}
export const pagoContratos=todos=>todos.reduce((c,t)=>somaContrato(c,t),{});
export const passaContrato=(c,v)=>{const P=typeof c.principal==='number'?cc(c.principal):Infinity,J=typeof c.juros==='number'?cc(c.juros):Infinity;return v.p>P||v.j>J||v.t>P+J};
// Lançamento de empréstimo sai com o saldo dos contratos na mesma gravação. Só arquivo antigo, sem contrato, entra sem ele.
export const usaSaldo=(t,lote='')=>!!t&&t.cat===CAT_EMP&&!(lote&&!t.contrato);
export const totaisDe=(todos,regs)=>{const v=regs.filter(d=>!d.cancelada);return{...somaPesos(todos),dist:v.reduce((s,d)=>s+cc(d.total),0),emp:v.reduce((s,d)=>s+cc(d.empresa),0)}};
// Valor não informado soma FALTA (10 trilhões): um número impossível, que trava a distribuição.
export const resumoCad=c=>{const n=v=>typeof v==='number',s=(l,f)=>l.reduce((a,x)=>a+f(x),0);return{nomes:c.contratos.map(x=>x.nome),
  outras:s(c.obrigacoes,o=>n(o.valor)?cc(o.valor):FALTA),devido:s(c.contratos,x=>n(x.principal)&&n(x.juros)?cc(x.principal)+cc(x.juros):FALTA)}};
// Mesma conta que as regras fazem na hora de aceitar uma distribuição (em centavos).
export function disponivelBanco(T,cad,cp={}){
  if(cad.contratos.some(c=>cp[c.nome]&&cp[c.nome].l>cc(c.principal||0)+cc(c.juros||0)))return 0;
  const c=resumoCad(cad);if(T.lote||T.inc||T.f||c.outras>=FALTA||c.devido>=FALTA)return 0;
  return Math.max(0,Math.min(T.l-T.dist,T.x+cc(cad.saldoInicial||0)-c.outras-Math.max(0,c.devido-T.pc)-cc(cad.reserva||0)-T.emp));
}
// Saldo devedor de cada contrato. Num pagamento parcial, os juros da parcela são quitados primeiro.
export function dividas(todos,cad){
  const a=ativos(todos),um=(nome,P,J,l)=>{
    const parc=l.filter(ehParcela),x={nome,principal:P,juros:J,principalPago:0,jurosPago:0,semSeparar:0,parcelas:cent(parc.reduce((s,t)=>s+t.val,0)),recebido:somaPago(l.filter(ehEmprestimo)),qtd:parc.length,semJurosQtd:parc.filter(faltaJuros).length};
    for(const t of parc){const pg=pagoDe(t);if(faltaJuros(t))x.semSeparar=cent(x.semSeparar+pg);else{const j=Math.min(pg,t.juros);x.jurosPago=cent(x.jurosPago+j);x.principalPago=cent(x.principalPago+pg-j)}}
    x.completo=typeof P==='number'&&typeof J==='number';
    x.devePrincipal=typeof P==='number'?cent(P-x.principalPago):null;x.deveJuros=typeof J==='number'?cent(J-x.jurosPago):null;
    x.deve=x.completo?cent(P+J-x.principalPago-x.jurosPago-x.semSeparar):null;
    x.aLancar=x.completo?Math.max(0,cent(P+J-x.parcelas)):0;
    x.excede=x.completo&&(x.parcelas>cent(P+J)||x.devePrincipal<0||x.deveJuros<0);
    return x};
  const emp=a.filter(t=>t.cat===CAT_EMP),nomes=new Set(cad.contratos.map(c=>c.nome)),sem=emp.filter(t=>!nomes.has(t.contrato));
  return{contratos:cad.contratos.map(c=>um(c.nome,c.principal,c.juros,emp.filter(t=>t.contrato===c.nome))),sem:sem.length?um('Sem contrato',null,null,sem):null};
}
export function distribuicao(todos,cad0,hoje,registros=[]){
  const cad={contratos:[],...cad0},a=ativos(todos);
  const ate=a.filter(t=>t.date<=hoje),lucroAcum=lucro(ate),futuras=despesas(a.filter(t=>t.date>hoje));
  const vivas=registros.filter(d=>!d.cancelada),empresa=cent(vivas.reduce((s,d)=>s+d.empresa,0)),pago=cent(vivas.reduce((s,d)=>s+d.total,0)-empresa);
  const semJuros=a.filter(faltaJuros),semJurosTotal=soma(semJuros),dv=dividas(todos,cad);
  const conferirQtd=a.filter(t=>t.conferir).length,parcialQtd=a.filter(semParcial).length,nomes=new Set(cad.contratos.map(c=>c.nome)),semContratoQtd=a.filter(t=>ehEmprestimo(t)&&!nomes.has(t.contrato)||t.contrato&&!nomes.has(t.contrato)).length;
  const semValorQtd=cad.obrigacoes.filter(o=>typeof o.valor!=='number').length,contratoQtd=dv.contratos.filter(c=>!c.completo||c.excede).length;
  const lucroLivre=cent(lucroAcum-futuras-pago-empresa-semJurosTotal);
  const caixa=saldo(a,cad.saldoInicial||0),pagar=somaAberto(a.filter(t=>t.type==='out'));
  const outras=cent(cad.obrigacoes.reduce((s,o)=>s+(o.valor||0),0)),reserva=cad.reserva||0;
  // Emprestado sem contrato e sem parcela lançada: só o principal das parcelas conta como devolução.
  const solto=a.filter(t=>!t.contrato),descoberto=Math.max(0,cent(emprestimos(solto)-solto.filter(ehParcela).reduce((s,t)=>s+t.val-(t.juros||0),0)-outras));
  const aLancar=cent(dv.contratos.reduce((s,c)=>s+c.aLancar,0));
  const caixaLivre=cent(caixa-pagar-outras-descoberto-aLancar-reserva-empresa);
  const disponivel=Math.max(0,Math.min(lucroLivre,caixaLivre));
  return{lucroAcum,futuras,pago,empresa,semJurosQtd:semJuros.length,semJurosTotal,conferirQtd,parcialQtd,semContratoQtd,semValorQtd,contratoQtd,provisorio:!!(semJuros.length||conferirQtd||semValorQtd||parcialQtd||semContratoQtd||contratoQtd),lucroLivre,caixa,pagar,outras,descoberto,aLancar,reserva,caixaLivre,disponivel,...dividir(disponivel,cad.socios.length)};
}
// Dois lançamentos com a mesma assinatura provavelmente são o mesmo.
export const assinatura=t=>[t.type,t.date,t.val.toFixed(2),norm(t.desc).replace(/\s+/g,' ')].join('|');
export const resumo=a=>({quantidade:a.length,soma:soma(a)});
// Palavra normal: a descrição começa com ela. Com * na frente: aparece em qualquer lugar.
export function achaCliente(desc,clientes){
  const d=norm(desc);
  for(const c of clientes)for(const k of(c.chaves&&c.chaves.length?c.chaves:[c.nome])){
    const solto=String(k).trim().startsWith('*'),p=norm(solto?String(k).trim().slice(1):k);
    if(p&&(solto?d.includes(p):d.startsWith(p)))return c.nome;
  }
  return'';
}
export function porCliente(tx,clientes){
  const E=new Map(),G=new Map(),N=new Map(),mais=(m,k,v)=>m.set(k,(m.get(k)||0)+v);
  let rateio=0;
  tx.forEach(t=>{
    if(ehEstorno(t))return;
    if(t.type==='in'){const c=ehEmprestimo(t)?LOAN:t.cli||achaCliente(t.desc,clientes)||'Outros';mais(E,c,t.val);mais(N,c,1)}
    else{const v=despesaDe(t),g=t.cli||achaCliente(t.desc,clientes);if(!v)return;if(g)mais(G,g,v);else rateio+=v}
  });
  const base=receitas(tx),nomes=[...E.keys()].sort((a,b)=>E.get(b)-E.get(a));
  [...G.keys()].forEach(c=>{if(!nomes.includes(c))nomes.push(c)});
  return{rateio,linhas:nomes.map(nome=>{
    const emp=nome===LOAN,e=E.get(nome)||0,gd=G.get(nome)||0,gr=!emp&&base>0?rateio*e/base:0;
    return{nome,emp,e,gd,gr,n:N.get(nome)||0,lucro:e-gd-gr,parte:!emp&&base>0?e/base*100:0};
  })};
}
// Itens de "Só ver". "lucro" é a visão completa; os outros liberam só uma parte.
export const ITENS={entrada:'Entradas',saida:'Saídas (sem equipe e sem empréstimos)',equipe:'Pagamentos de equipe',lucro:'Visão completa: caixa, lucro, clientes, empréstimos e distribuição',orcamento:'Orçamento',historico:'Histórico de alterações'};
export function podeVer(papel,ver,item){
  if(papel==='admin'||papel==='editor')return true;
  if(papel!=='leitor')return false;
  const v=new Set(ver||[]),tudo=v.has('lucro');
  if(item==='orcamento')return v.has(item)&&(tudo||v.has('saida')&&v.has('equipe'));
  if(item==='historico')return v.has(item)&&tudo;
  return tudo||v.has(item);
}
// Datas do banco viram texto no arquivo sem perder precisão.
export const guardaT=v=>Array.isArray(v)?v.map(guardaT):v&&typeof v==='object'?(typeof v.toDate==='function'?{$t:[v.seconds,v.nanoseconds]}:Object.fromEntries(Object.entries(v).map(([k,x])=>[k,guardaT(x)]))):v;
export const soltaT=(v,T)=>Array.isArray(v)?v.map(x=>soltaT(x,T)):v&&typeof v==='object'?(Array.isArray(v.$t)?new T(v.$t[0],v.$t[1]):Object.fromEntries(Object.entries(v).map(([k,x])=>[k,soltaT(x,T)]))):v;
// Confere se o histórico de um registro está inteiro: uma cópia para cada versão anterior, em ordem.
const ehData=x=>!!x&&Array.isArray(x.$t)&&Number.isInteger(x.$t[0])&&Number.isInteger(x.$t[1]);
function confereHist(nome,reg,lista){
  const ruim=()=>{throw new Error('Histórico incompleto ou inválido: '+nome+'.')},tx=(v,m)=>typeof v==='string'&&v.length<=m;
  if(!reg||!Number.isInteger(reg.versao)||reg.versao<1||!tx(reg.alteradoPor,128)||!ehData(reg.alteradoEm))ruim();
  const l=Array.isArray(lista)?lista.slice().sort((a,b)=>a.v-b.v):[];
  if(l.length!==reg.versao-1)ruim();
  return l.map((h,i)=>{if(!h||h.v!==i+1||!h.antes||h.antes.versao!==i+1||!tx(h.motivo,200)||!tx(h.por,128)||!tx(h.porEmail,200)||!ehData(h.em))ruim();return{v:h.v,antes:h.antes,motivo:h.motivo,por:h.por,porEmail:h.porEmail,em:h.em}});
}
// Confere um arquivo de lançamentos antes de importar. Lança erro se algo estiver errado.
export function lerArquivo(texto){
  let o;try{o=JSON.parse(texto)}catch(e){throw new Error('O arquivo não é um JSON válido.')}
  const L=o&&o.lancamentos;
  if(!Array.isArray(L))throw new Error('O arquivo não tem a lista de lançamentos.');
  const vistos=new Set(),txt=(v,m)=>typeof v==='string'?v.slice(0,m):'';
  const lancamentos=L.map((t,i)=>{
    const ruim=m=>{throw new Error('Lançamento '+(i+1)+': '+m)};
    if(!t||typeof t!=='object')ruim('formato inválido.');
    if(t.type!=='in'&&t.type!=='out')ruim('tipo inválido.');
    if(typeof t.val!=='number'||!(t.val>0&&t.val<1e9))ruim('valor inválido.');
    if(!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(t.date))ruim('data inválida.');
    if(!txt(t.desc,1))ruim('sem descrição.');
    const id=typeof t.id==='number'?'imp-'+t.id:t.id;
    if(typeof id!=='string'||!/^[A-Za-z0-9-]{1,64}$/.test(id))ruim('código inválido.');
    const juros=t.juros==null?null:t.juros;
    if(juros!==null&&(typeof juros!=='number'||!(juros>=0&&juros<=t.val)||t.type!=='out'||t.cat!==CAT_EMP))ruim('juros inválidos.');
    if(cent(t.val)!==t.val||juros!==null&&cent(juros)!==juros)ruim('valor com mais de duas casas decimais.');
    // Arquivos antigos não têm o valor pago: pago = tudo, pendente = nada, parcial = desconhecido (vira pendência).
    const pago=t.pago===undefined?(t.paid===true?t.val:t.part===true?null:0):t.pago;
    if(pago!==null&&(typeof pago!=='number'||!(pago>=0&&pago<=t.val)||cent(pago)!==pago))ruim('valor pago inválido.');
    if(t.cat===CAT_EST&&(t.type!=='in'||!/^est-\d+-\d+$/.test(id)))ruim('estorno inválido.');
    if(t.cat===CAT_DIST&&t.type!=='out')ruim('distribuição de lucros precisa ser saída.');
    if(vistos.has(id))ruim('código repetido.');vistos.add(id);
    return{id,type:t.type,desc:txt(t.desc,200),val:t.val,date:t.date,cat:txt(t.cat,40)||'Outros',...situacao(t.val,pago),estornado:t.estornado===true,contrato:t.cat===CAT_EMP?txt(t.contrato,80):'',resp:txt(t.resp,80),forma:txt(t.forma,40),obs:txt(t.obs,300),cli:txt(t.cli,80),juros,cancelado:t.cancelado===true,conferir:txt(t.conferir,200)};
  });
  if(o.conferencia){const q=resumo(lancamentos);if(q.quantidade!==o.conferencia.quantidade||q.soma!==o.conferencia.soma)throw new Error('A cópia está incompleta ou foi alterada: os totais não batem.')}
  const D=o.distribuicoes===undefined?[]:o.distribuicoes;
  if(!Array.isArray(D))throw new Error('Lista de distribuições inválida.');
  const distribuicoes=D.map((d,i)=>{
    const n=v=>typeof v==='number'&&v>=0&&v<1e9;
    if(!d||d.numero!==i+1||!n(d.total)||!n(d.parte)||!n(d.empresa)||!Array.isArray(d.socios)||!Array.isArray(d.lancamentos)||!d.socios.length||d.socios.length!==d.lancamentos.length||Math.abs(d.parte*d.socios.length+d.empresa-d.total)>0.005||typeof d.data!=='string')throw new Error('Distribuição '+(i+1)+' inválida.');
    return{numero:d.numero,total:d.total,parte:d.parte,empresa:d.empresa,socios:d.socios.map(x=>txt(x,80)),lancamentos:d.lancamentos.map(x=>txt(x,64)),calculo:d.calculo&&typeof d.calculo==='object'&&typeof d.calculo.disponivel==='number'?d.calculo:{disponivel:d.total},provisorio:d.provisorio===true,data:d.data.slice(0,10),origem:txt(d.origem,200),cancelada:d.cancelada&&typeof d.cancelada==='object'?d.cancelada:null};
  });
  if(distribuicoes.length&&!(o.versao>=5))throw new Error('Distribuições só entram por uma cópia de segurança completa.');
  for(const t of lancamentos)if(t.cat===CAT_DIST&&!distribuicoes.some(d=>d.lancamentos.includes(t.id)))throw new Error('Há distribuição de lucros sem o registro dela: '+t.desc);
  const porId=new Map(lancamentos.map(t=>[t.id,t]));
  for(const t of lancamentos)if(t.cat===CAT_EST){const d=porId.get('dist-'+t.id.slice(4));if(!d||!d.estornado||pagoDe(d)!==t.val)throw new Error('Estorno sem a distribuição paga correspondente: '+t.desc)}
  for(const t of lancamentos)if(t.estornado&&!porId.has('est-'+t.id.slice(5)))throw new Error('Distribuição estornada sem o registro do estorno: '+t.desc);
  // Cópia completa (versão 5 em diante): traz autores, datas e todo o histórico.
  let completo=null;
  if(o.versao>=5){
    const H=o.historico||{},hist={},reg={};let n=0;
    L.forEach((t,i)=>{const id=lancamentos[i].id;hist[id]=confereHist(lancamentos[i].desc,t,H[id]);n+=hist[id].length;
      if(typeof t.criadoPor!=='string'||!ehData(t.criadoEm))throw new Error('Lançamento '+(i+1)+': sem autor ou data de criação.');
      reg[id]={versao:t.versao,criadoPor:t.criadoPor,criadoEm:t.criadoEm,alteradoPor:t.alteradoPor,alteradoEm:t.alteradoEm}});
    D.forEach((d,i)=>{if(typeof d.por!=='string'||typeof d.porEmail!=='string'||!ehData(d.em))throw new Error('Distribuição '+(i+1)+': sem autor ou data.');Object.assign(distribuicoes[i],{por:d.por,porEmail:d.porEmail,em:d.em});
      // Na versão 5 o cancelamento ficava só nas partes. A data e o autor vêm da última mudança delas.
      const ps=L.filter(t=>d.lancamentos.includes(t.id)),fim=ps.every(t=>t.cancelado||t.estornado);
      if(o.versao<6&&ps.length&&fim)distribuicoes[i].cancelada={motivo:'Cancelada na versão anterior',por:ps[0].alteradoPor,porEmail:'',em:ps[0].alteradoEm};
      const c=distribuicoes[i].cancelada;if(c&&(!fim||typeof c.motivo!=='string'||typeof c.por!=='string'||typeof c.porEmail!=='string'||!ehData(c.em)))throw new Error('Distribuição '+(i+1)+': cancelamento inválido.')});
    let cadReg=null;if(o.cadastros&&o.cadastros.versao){cadReg={versao:o.cadastros.versao,alteradoPor:o.cadastros.alteradoPor,alteradoEm:o.cadastros.alteradoEm};hist.cadastros=confereHist('cadastros',cadReg,H.cadastros);n+=hist.cadastros.length}
    if(!o.conferencia||o.conferencia.historico!==n||o.conferencia.distribuicoes!==distribuicoes.length)throw new Error('A cópia está incompleta ou foi alterada: o histórico não bate.');
    completo={hist,reg,cadReg,alteracoes:n};
  }
  const c=o.cadastros||{},nomes=a=>Array.isArray(a)?a.filter(x=>typeof x==='string'&&x.trim()).map(x=>x.trim().slice(0,80)):[];
  const limites={};
  if(o.limites&&typeof o.limites==='object')for(const[k,v]of Object.entries(o.limites))if(typeof v==='number'&&v>=0)limites[k.slice(0,40)]=v;
  return{completo,versao:o.versao||0,ficticio:o.ficticio===true,geradoEm:txt(o.geradoEm,40),lancamentos,distribuicoes,limites,cadastros:{
    clientes:Array.isArray(c.clientes)?c.clientes.filter(x=>x&&typeof x.nome==='string'&&x.nome.trim()).map(x=>({nome:x.nome.trim().slice(0,80),chaves:nomes(x.chaves)})):[],
    responsaveis:nomes(c.responsaveis),socios:nomes(c.socios).filter(x=>norm(x)!=='fundo de caixa'),
    obrigacoes:Array.isArray(c.obrigacoes)?c.obrigacoes.filter(x=>x&&typeof x.nome==='string'&&x.nome.trim()&&(x.valor==null||typeof x.valor==='number'&&x.valor>0)).map(x=>({nome:x.nome.trim().slice(0,80),valor:x.valor==null?null:x.valor})):[],
    contratos:Array.isArray(c.contratos)?c.contratos.filter(x=>x&&typeof x.nome==='string'&&x.nome.trim()).map(x=>{const n=v=>typeof v==='number'&&v>=0&&v<1e9&&cent(v)===v?v:null;return{nome:x.nome.trim().slice(0,80),principal:n(x.principal),juros:n(x.juros)}}):[],
    reserva:typeof c.reserva==='number'&&c.reserva>=0?c.reserva:0,saldoInicial:typeof c.saldoInicial==='number'?c.saldoInicial:0}};
}
// Compara, registro por registro, o que está no arquivo com o que ficou no banco. Campos calculados pelo app ficam de fora.
const FORA=new Set(['id','lote','mov','k','futuro','outras','devido','nomes']);
const ordena=v=>Array.isArray(v)?v.map(ordena):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,ordena(v[k])])):v;
export const iguais=(a,b,tudo)=>{const f=o=>JSON.stringify(ordena(tudo?o:Object.fromEntries(Object.entries(o).filter(([k])=>!FORA.has(k)))));return f(a)===f(b)};
