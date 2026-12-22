import {chromium} from 'playwright';import fs from 'fs';const out=process.argv[2];fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch();const er=[];
const alvo=[['dashboard','producao'],['dativo',''],['financeiro','extrato'],['dashboard','financeiro'],['monitor','termometro']];
for(const [w,h,n,tema] of [[1536,864,'pc'],[820,1180,'tablet'],[390,844,'cel'],[1536,864,'escuro','escuro']]){
 const x=await b.newContext({viewport:{width:w,height:h},locale:'pt-BR',isMobile:n==='cel',hasTouch:n!=='pc'});const p=await x.newPage();p.on('pageerror',e=>er.push(n+' '+e.message));p.on('response',r=>{if(r.status()>=500)er.push(r.status()+r.url())});
 await p.addInitScript(t=>{try{localStorage.setItem('crm_welcomed','1');if(t)localStorage.setItem('crm_theme',t)}catch{}},tema);
 await p.goto('http://127.0.0.1:3055/');await p.addStyleTag({content:'#rd-raiz{display:none!important}'});await p.fill('#login-email','ci@teste.local');await p.fill('#login-password','Ci-Teste-123456');await p.locator('#login-form').evaluate(f=>f.requestSubmit());await p.waitForTimeout(3500);for(let i=0;i<3;i++){await p.keyboard.press('Escape');await p.waitForTimeout(150)}
 for(const [r,a] of (n==='escuro'?alvo.filter(t=>['financeiro','termometro'].includes(t[1])):alvo)){await p.evaluate(q=>location.hash='#'+q,r);await p.waitForTimeout(1300);if(a){const t=p.locator(`#page .tabs [data-tab="${a}"]`).first();await t.click({timeout:4000}).catch(()=>er.push('aba '+a))}await p.waitForTimeout(1500);
  const H=await p.evaluate(()=>document.documentElement.scrollHeight);for(let y=0;y<H;y+=h*.7){await p.evaluate(v=>scrollTo(0,v),y);await p.waitForTimeout(180)}await p.waitForTimeout(1200);
  const v=await p.evaluate(()=>{const o=[];const W=document.documentElement.clientWidth;if(document.documentElement.scrollWidth>W)o.push('rola lateral');document.querySelectorAll('crm-grafico,crm-barras').forEach(e=>{const q=e.getBoundingClientRect();if(q.right>W+1&&!e.closest('.table-scroll,table'))o.push('passa da tela');if(e.classList.contains('aguarda')&&q.width)o.push('nao animou')});return [...new Set(o)].join()});if(v)er.push(`${n} ${r}/${a}: ${v}`);
  await p.evaluate(()=>scrollTo(0,0));const els=p.locator('#page');await els.screenshot({path:`${out}/${n}-${r}-${a||'geral'}.png`}).catch(()=>{});}
 if(n==='pc'){await p.evaluate(()=>location.hash='#dashboard');await p.waitForTimeout(1200);await p.locator('#page .tabs [data-tab=financeiro]').click();await p.waitForTimeout(2500);const g=p.locator('crm-grafico').first();await g.scrollIntoViewIfNeeded();await p.waitForTimeout(1500);const q=await g.boundingBox();await p.mouse.move(q.x+q.width*.7,q.y+q.height*.5);await p.waitForTimeout(400);await p.screenshot({path:out+'/dica.png'})}
}
console.log(er.join('\n')||'sem erros');await b.close();
