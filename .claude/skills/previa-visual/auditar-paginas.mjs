// Auditor das páginas avulsas (links que o cliente abre) e das janelas (modais) do CRM.
// Usa as mesmas medições do auditar.mjs. Uso: node auditar-paginas.mjs <pasta> <links.json> [larguras] [fotos=1]
// links.json: { "assinar": "/assinar.html?token=...", ... } (gerados na cópia de teste).
import {chromium} from 'playwright';import fs from 'fs';
const out=process.argv[2]||'aud-paginas';fs.mkdirSync(out,{recursive:true});
const LINKS=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
const VPS=(process.argv[4]&&process.argv[4]!=='-'?process.argv[4]:'1536x864,1080x1920,820x1180,390x844').split(',').map(v=>v.split('x').map(Number));
const fotos=process.argv[5]==='1';
const fonte=fs.readFileSync(new URL('./auditar.mjs',import.meta.url),'utf8');
const ini=fonte.indexOf('const medir=');const fim=fonte.indexOf('\nfor(const [w,h] of VPS)');
const medirSrc=fonte.slice(ini,fim).replace("document.querySelector('#page')||document.body","document.querySelector(window.__raiz||'#page')||document.body");
const medir=new Function(medirSrc+';return medir;')();
// Janelas: rota, botão que abre, nome
const JANELAS=[['clients','[data-ficha]','ficha-cliente'],['clients','#new-client','novo-cliente'],['cases','[data-case]','detalhe-processo'],['cases','#new-case','novo-processo'],
 ['intakes','#new-intake','novo-atendimento'],['leads','#new-lead','novo-lead'],['prazos','#new-deadline','novo-prazo'],['prazos','#new-task','nova-tarefa'],
 ['propostas','#new-proposta, #page .page-header .btn-gold','nova-proposta'],['financeiro?tab=receitas','#new-receita','nova-receita'],['financeiro?tab=receitas','#new-award','rpv-alvara-acordo'],
 ['dativo','#page .page-header .btn-gold','novo-dativo'],['agenda','#page .page-header .btn-gold','novo-compromisso'],['contratos','#page .page-header .btn-gold','novo-contrato']];
const b=await chromium.launch();const relat=[];
for(const [w,h] of VPS){const tag=w+'x'+h;
 const x=await b.newContext({viewport:{width:w,height:h},locale:'pt-BR',timezoneId:'America/Sao_Paulo',isMobile:w<500,hasTouch:w<900});const p=await x.newPage();
 const erros=[];let onde='';p.on('pageerror',e=>erros.push(onde+': '+e.message));
 await p.addInitScript(()=>{try{localStorage.setItem('crm_welcomed','1')}catch{}});
 // 1) páginas avulsas, sem login
 for(const [nome,url] of Object.entries(LINKS)){onde=nome;await p.goto('http://127.0.0.1:3055'+url);await p.waitForTimeout(2200);
  relat.push({tag,rota:'pagina/'+nome,d:await p.evaluate((src)=>{window.__raiz='body';return new Function(src+';return medir;')()()},medirSrc)});
  if(fotos)await p.screenshot({path:`${out}/${tag}-pagina-${nome}.png`,fullPage:true});}
 // 2) janelas dentro do CRM
 await p.goto('http://127.0.0.1:3055/');await p.waitForTimeout(1200);
 await p.fill('#login-email','ci@teste.local');await p.fill('#login-password','Ci-Teste-123456');await p.locator('#login-form').evaluate(f=>f.requestSubmit());await p.waitForTimeout(2500);
 if(await p.locator('#termos-ok').count()){await p.check('#termos-ok');await p.click('#termos-aceitar');await p.waitForTimeout(1200)}
 const fechar=async()=>{for(let i=0;i<3;i++){await p.keyboard.press('Escape');await p.waitForTimeout(150)}};await fechar();
 for(const [rota,botao,nome] of JANELAS){onde='janela/'+nome;try{
  await p.evaluate(r=>{location.hash='#'+r},rota);await p.waitForTimeout(2000);await fechar();
  const bt=p.locator(botao).first();if(!await bt.count()){relat.push({tag,rota:'janela/'+nome,d:[['sem-botao',botao,'']]});continue}
  await bt.scrollIntoViewIfNeeded();await bt.click({timeout:3000});await p.waitForTimeout(2200);
  const aberto=await p.evaluate(()=>{const m=document.querySelector('#modal');return m&&!m.classList.contains('hidden')});
  if(!aberto){relat.push({tag,rota:'janela/'+nome,d:[['janela-nao-abriu',botao,'']]});continue}
  relat.push({tag,rota:'janela/'+nome,d:await p.evaluate((src)=>{window.__raiz='#modal .modal-card';const r=new Function(src+';return medir;')()();window.__raiz=null;return r},medirSrc)});
  if(fotos)await p.screenshot({path:`${out}/${tag}-janela-${nome}.png`});
  await fechar();}catch(e){relat.push({tag,rota:'janela/'+nome,d:[['falha-auditor','',String(e.message).slice(0,80)]]})}}
 relat.push({tag,rota:'_erros',d:[...new Set(erros)].map(e=>['erro-js','',e.slice(0,160)])});await x.close();}
fs.writeFileSync(out+'/relatorio.json',JSON.stringify(relat,null,1));
const por={};for(const r of relat)for(const [k,el,t] of r.d){(por[k]??={});const ch=el+' :: '+t;(por[k][ch]??=new Set()).add(r.tag+' '+r.rota)}
for(const k of Object.keys(por).sort()){const ents=Object.entries(por[k]);console.log(`\n## ${k} (${ents.length})`);for(const [ch,s] of ents.slice(0,30))console.log('  ',ch.slice(0,120),' @',[...s].slice(0,4).join(', '),s.size>4?`(+${s.size-4})`:'')}
await b.close();
