// Auditor visual: percorre todas as telas e abas em várias larguras e acusa defeitos medidos.
// Uso: node auditar.mjs <pasta-saida> [rotas,separadas] [larguras ex: 1536x864,390x844] [fotos=1]
import {chromium} from 'playwright';import fs from 'fs';
const out=process.argv[2]||'aud';fs.mkdirSync(out,{recursive:true});
const so=process.argv[3]&&process.argv[3]!=='-'?process.argv[3].split(','):null;
const VPS=(process.argv[4]&&process.argv[4]!=='-'?process.argv[4]:'1536x864,1920x1080,1080x1920,820x1180,390x844').split(',').map(v=>v.split('x').map(Number));
const fotos=process.argv[5]==='1';
const T=so||['hoje','dashboard','escritorio','intakes','leads','newsletter','clients','propostas','contratos','documentos','ia','leis','cases','producao','parcerias','monitor','fases','prazos','agenda','financeiro','whatsapp','controladoria','correspondente','dativo','advogados','config'];
const b=await chromium.launch();const relat=[];
const medir=()=>{const o=[];const W=document.documentElement.clientWidth;const vis=e=>{const r=e.getBoundingClientRect();const s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none'};
 const nome=e=>{let s=e.tagName.toLowerCase();if(e.id)s+='#'+e.id;const c=[...e.classList].slice(0,3).join('.');if(c)s+='.'+c;return s};
 const txt=e=>(e.innerText||'').replace(/\s+/g,' ').trim().slice(0,50);
 if(document.documentElement.scrollWidth>W+1)o.push(['rola-lateral-pagina','html',document.documentElement.scrollWidth+'>'+W]);
 const pg=document.querySelector('#page')||document.body;
 for(const e of pg.querySelectorAll('*')){if(!vis(e))continue;const s=getComputedStyle(e);const r=e.getBoundingClientRect();
  // passa da tela
  if(r.right>W+2&&!e.closest('.table-scroll,.kanban,.kanban-fases,.tabs,[data-rola],.wa-lista,.kanban-wrap,.tbl-wrap,.dat-quadro,.card,.ev-wrap')){const p=e.parentElement;if(p&&p.getBoundingClientRect().right<=W+2)o.push(['passa-da-tela',nome(e),txt(e)])}
  // texto cortado sem reticências
  const temTexto=[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());
  if(temTexto&&(s.overflowX==='hidden'||s.overflow==='hidden'||s.overflowX==='clip')&&e.scrollWidth>e.clientWidth+2&&s.textOverflow!=='ellipsis')o.push(['texto-cortado',nome(e),txt(e)]);
  // texto vaza da caixa (overflow visible)
  if(temTexto&&s.overflowX==='visible'&&e.scrollWidth>e.clientWidth+4&&e.clientWidth>0&&s.whiteSpace==='nowrap'){const p=e.parentElement;if(p){const pr=p.getBoundingClientRect();if(r.left+e.scrollWidth>pr.right+3)o.push(['texto-vaza',nome(e),txt(e)])}}
  // rolagem lateral dentro de cartão pequeno
  if((s.overflowX==='auto'||s.overflowX==='scroll')&&e.scrollWidth>e.clientWidth+2&&r.width<420&&!e.matches('.tabs,.kanban,.kanban-fases'))o.push(['rolagem-em-caixa-pequena',nome(e),txt(e)]);
  // faixa colorida em cartão
  for(const lado of ['Top','Left']){const w=parseFloat(s['border'+lado+'Width']);const c=s['border'+lado+'Color'];const outro=parseFloat(s[lado==='Top'?'borderBottomWidth':'borderRightWidth']);if(w>=2&&w>outro&&!/0\)$|transparent/.test(c)&&r.width>60&&r.height>24&&!e.matches('.tab,.spinner,input,select,textarea,.nav-item'))o.push(['faixa-colorida-'+lado.toLowerCase(),nome(e),c])}
  for(const ps of ['::before','::after']){const q=getComputedStyle(e,ps);if(q.content&&q.content!=='none'&&(q.position==='absolute')){const bw=parseFloat(q.width),bh=parseFloat(q.height);const bg=q.backgroundColor;if(!/0\)$|transparent/.test(bg)&&((bh>0&&bh<=5&&bw>40)||(bw>0&&bw<=5&&bh>20)))o.push(['faixa-colorida-pseudo',nome(e)+ps,bg])}}
  // maiúscula espaçada
  if(temTexto&&s.textTransform==='uppercase'&&parseFloat(s.letterSpacing)>0.3)o.push(['maiuscula-espacada',nome(e),txt(e)]);
  // fonte pequena demais
  if(temTexto&&parseFloat(s.fontSize)<11)o.push(['fonte-<11px',nome(e),txt(e)+' '+s.fontSize]);
  // degradê
  if(/gradient/.test(s.backgroundImage)&&r.width>40)o.push(['degrade',nome(e),'']);
 }
 // textos de cara de sistema
 const T=pg.innerText||'';const pad=[[/\b\d+[.,]\d+d\b|~\d+[.,]?\d*d\b/g,'abrev-dias'],[/\w\(s\)/g,'plural-(s)'],[/\p{Extended_Pictographic}/gu,'emoji'],[/\b[a-z]+_[a-z_]+\b/g,'codigo-do-banco'],[/undefined|null|NaN|\[object/g,'valor-quebrado']];
 for(const [re,n] of pad){const m=[...T.matchAll(re)];if(m.length)o.push([n,'texto',[...new Set(m.map(x=>T.slice(Math.max(0,x.index-30),x.index+x[0].length+15).replace(/\s+/g,' ')))].slice(0,4).join(' | ')])}
 // botão flutuante cobrindo algo clicável
 const y0=scrollY;scrollTo(0,document.documentElement.scrollHeight);
 const fab=[...document.querySelectorAll('body *')].filter(e=>{const s=getComputedStyle(e);return s.position==='fixed'&&vis(e)&&e.getBoundingClientRect().width<120&&e.getBoundingClientRect().bottom>innerHeight-140});
 for(const f of fab){const fr=f.getBoundingClientRect();for(const c of pg.querySelectorAll('button,a,input,select')){if(!vis(c)||f.contains(c))continue;const q=c.getBoundingClientRect();if(q.right>fr.left&&q.left<fr.right&&q.bottom>fr.top&&q.top<fr.bottom){o.push(['flutuante-cobre',nome(f),txt(c)||nome(c)]);break}}}
 scrollTo(0,y0);return o};
for(const [w,h] of VPS){const tag=w+'x'+h;const x=await b.newContext({viewport:{width:w,height:h},locale:'pt-BR',timezoneId:'America/Sao_Paulo',isMobile:w<500,hasTouch:w<900});const p=await x.newPage();
 const erros=[];let rotaAtual='';p.on('pageerror',e=>erros.push(rotaAtual+': '+e.message+' '+(e.stack||'').split(String.fromCharCode(10))[1]));
 await p.addInitScript(()=>{try{localStorage.setItem('crm_welcomed','1')}catch{}});
 await p.goto('http://127.0.0.1:3055/');await p.waitForTimeout(1200);
 relat.push({tag,rota:'login',d:await p.evaluate(medir)});
 await p.fill('#login-email','ci@teste.local');await p.fill('#login-password','Ci-Teste-123456');await p.locator('#login-form').evaluate(f=>f.requestSubmit());await p.waitForTimeout(2500);
 if(await p.locator('#termos-ok').count()){await p.check('#termos-ok');await p.click('#termos-aceitar');await p.waitForTimeout(1200)}
 const fechar=async()=>{for(let i=0;i<3;i++){await p.keyboard.press('Escape');await p.waitForTimeout(120)}};await p.waitForTimeout(1200);await fechar();
 for(const t of T){rotaAtual=t;await p.evaluate(h=>{location.hash='#'+h},t);await p.waitForTimeout(1600);await fechar();
  relat.push({tag,rota:t,d:await p.evaluate(medir)});if(fotos)await p.screenshot({path:`${out}/${tag}-${t}.png`});
  const abas=await p.locator('#page .tabs .tab').count();
  for(let i=1;i<Math.min(abas,14);i++){try{const a=p.locator('#page .tabs .tab').nth(i);if(!await a.isVisible())await a.scrollIntoViewIfNeeded();const n=(await a.getAttribute('data-tab'))||String(i);await a.click({timeout:2000});await p.waitForTimeout(1300);relat.push({tag,rota:t+'/'+n,d:await p.evaluate(medir)});if(fotos)await p.screenshot({path:`${out}/${tag}-${t}--${n}.png`})}catch(e){}}
 }
 relat.push({tag,rota:'_erros',d:[...new Set(erros)].map(e=>['erro-js','',e.slice(0,140)])});await x.close();}
fs.writeFileSync(out+'/relatorio.json',JSON.stringify(relat,null,1));
// resumo: por tipo, quantas telas e exemplos
const por={};for(const r of relat)for(const [k,el,t] of r.d){(por[k]??={});const ch=el+' :: '+t;(por[k][ch]??=new Set()).add(r.tag+' '+r.rota)}
for(const k of Object.keys(por).sort()){const ents=Object.entries(por[k]);console.log(`\n## ${k} (${ents.length})`);for(const [ch,s] of ents.slice(0,40))console.log('  ',ch.slice(0,110),' @',[...s].slice(0,4).join(', '),s.size>4?`(+${s.size-4})`:'')}
await b.close();
