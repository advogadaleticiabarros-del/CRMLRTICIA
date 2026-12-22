// Casos extremos para o auditor visual: nomes longos, valores altos, parceria, lotes.
import mysql from 'mysql2/promise';
const e=process.env;if(!e.DB_NAME.endsWith('_ci')||e.DB_PORT!=='3399')process.exit(1);
const c=await mysql.createConnection({host:e.DB_HOST,port:+e.DB_PORT,user:e.DB_USER,password:e.DB_PASSWORD,database:e.DB_NAME});
const q=async(s,a)=>{try{const[r]=await c.query(s,a);return r}catch(x){console.log('falha',x.message.slice(0,120));return {}}};
const D=n=>new Date(Date.now()+n*864e5).toISOString().slice(0,10);
const nomes=['INACIA POLONINI MORELI SCHEIDEGER DE ALBUQUERQUE','MARIA DE LOURDES OLIVEIRA NASCIMENTO RANGEL','Genilson Da Conceição Teste','MARINETE FARIAS PULCINO EXEMPLO'];
const ids=(await q('SELECT id FROM clients ORDER BY id DESC LIMIT 4')).map(r=>r.id).reverse();if(0)for(const n of nomes){const r=await q('INSERT INTO clients SET ?',[{name:n,tipo:'PF',cpf_cnpj:'11857527739',phone:'28999795448',status:'ativo',created_by:1}]);ids.push(r.insertId)}
const bancos=['Banco Mercantil do Brasil S.A.','Banco BMG S.A.','Banco C6 Consignado S.A.','Facta Financeira S.A. Crédito','BANCO CETELEM S.A.'];
const est=['em_analise','separacao_documentos','revisao_inicial','aguardando_protocolo'];
for(let i=0;i<16;i++){await q('INSERT INTO cases SET ?',[{user_id:1,client_id:ids[i%4],title:`Ação declaratória de inexistência de débito x ${bancos[i%5]}`,legal_area:'consumidor',phase:'inicial',status:'ativo',production_stage:est[i%4],partner_id:1,valor_causa:48765.43,created_at:D(-40-i)}])}
if(0)for(let i=0;i<8;i++)await q('INSERT INTO cashflow_entries SET ?',[{user_id:1,type:'entrada',category:'Honorários',description:'Honorários de êxito — acordo homologado em execução trabalhista com parcelamento longo '+i,amount:18750.55+i*1000,due_date:D(i*7-20),status:i<3?'realizado':'previsto',paid_at:i<3?D(i*7-20):null,client_id:ids[i%4],escopo:'empresa',banco:'Banco Teste'}]);
console.log('ok extremo');await c.end();
