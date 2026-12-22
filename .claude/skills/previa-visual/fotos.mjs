import {chromium} from 'playwright';import fs from 'fs';
const out=process.argv[2];fs.mkdirSync(out,{recursive:true});const so=process.argv[3]&&process.argv[3]!=='-'?process.argv[3].split(','):undefined;const vp=(process.argv[4]||'1440x900').split('x').map(Number);const tema=process.argv[5];
const b=await chromium.launch();const x=await b.newContext({viewport:{width:vp[0],height:vp[1]},locale:'pt-BR',timezoneId:'America/Sao_Paulo'});const p=await x.newPage();
await p.addInitScript(t=>{try{localStorage.setItem('crm_welcomed','1');if(t)localStorage.setItem('crm_theme',t)}catch{}},tema);
let erros=[];p.on('pageerror',e=>erros.push(e.message));p.on('response',r=>{if(r.status()>=500)erros.push(r.status()+' '+r.url().slice(21))});
await p.goto('http://127.0.0.1:3055/');await p.waitForTimeout(1500);if(!so||so.includes('login'))await p.screenshot({path:out+'/00-login.png'});
await p.fill('#login-email','ci@teste.local');await p.fill('#login-password','Ci-Teste-123456');await p.locator('#login-form').evaluate(f=>f.requestSubmit());await p.waitForTimeout(2500);
if(await p.locator('#termos-ok').count()){await p.check('#termos-ok');await p.click('#termos-aceitar');await p.waitForTimeout(1500)}
const fechar=async()=>{for(let i=0;i<3;i++){await p.keyboard.press('Escape');await p.waitForTimeout(150)}};
await p.waitForTimeout(1500);await p.screenshot({path:out+'/01-entrada.png'});await fechar();
const T=so||['hoje','dashboard','escritorio','intakes','leads','newsletter','clients','propostas','contratos','documentos','ia','leis','cases','producao','parcerias','monitor','fases','prazos','agenda','financeiro','whatsapp','controladoria','correspondente','dativo','advogados','config'];
for(const t of T){if(t=='login')continue;await p.evaluate(h=>{location.hash='#'+h},t);await p.waitForTimeout(1800);await fechar();
 const alt=await p.evaluate(()=>Math.min(document.documentElement.scrollHeight,2600));
 const L=await p.evaluate(()=>document.querySelector('.sidebar').offsetWidth);if(L!==(globalThis.L0??=L))console.log(t,'menu',L);await p.screenshot({path:`${out}/${t}.png`,fullPage:false});
 const abas=await p.locator('#page .tabs .tab').count();for(let i=1;i<Math.min(abas,12);i++){try{const a=p.locator('#page .tabs .tab').nth(i);if(!await a.isVisible())continue;const n=(await a.getAttribute('data-tab'))||i;await a.click({timeout:2000});await p.waitForTimeout(1400);await p.screenshot({path:`${out}/${t}--${n}.png`,fullPage:false})}catch{}}
}
console.log('menu',await p.evaluate(()=>document.querySelector('.sidebar').offsetWidth));console.log('erros',[...new Set(erros)].slice(0,12));await b.close();
