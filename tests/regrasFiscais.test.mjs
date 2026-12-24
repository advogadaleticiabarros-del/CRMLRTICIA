// Reforma tributária (17/12/2026): imposto a reservar em cada recebimento,
// com os dois bolsos da Dra. (pessoa física com CNPJ técnico e sociedade).
import { test } from 'node:test';
import assert from 'node:assert';
import {
  aliquotasDoAno, naturezaDoItem, fatoGerador, emitentePadrao, calcularTributos,
  classificar, resumirMes, calendarioFiscal, linhaContador,
} from '../dist/services/fiscal/regrasFiscais.js';

const PF = { id: 1, tipo: 'pf', nome: 'Dra. (pessoa física)', regime: 'pf_regular', reducao30: true, inicio: '2027-01-01' };
const SOC = { id: 2, tipo: 'sociedade', nome: 'Sociedade individual', regime: 'simples_regular', reducao30: true, inicio: '2027-02-01' };
const SOC_SEM_DATA = { ...SOC, inicio: null };

test('alíquotas: 2026 teste, 2027 CBS 10,4% + IBS 0,1% (Res. Senado 61/2026), 2029 estimada, ajuste do administrador', () => {
  assert.strictEqual(aliquotasDoAno(2026).teste, true);
  const a = aliquotasDoAno(2027);
  assert.deepStrictEqual([a.cbs, a.ibs, a.teste, a.estimativa], [10.4, 0.1, false, false]);
  assert.strictEqual(aliquotasDoAno(2029).estimativa, true);
  assert.strictEqual(aliquotasDoAno(2029, { 2029: { ibs: 1.8 } }).ibs, 1.8);
  assert.strictEqual(aliquotasDoAno(2029, { 2029: { ibs: 1.8 } }).estimativa, false);
  assert.strictEqual(aliquotasDoAno(2025).cbs, 0);
});

test('natureza pela origem e pela descrição', () => {
  assert.strictEqual(naturezaDoItem({ fonte: 'dativo_caso', id: 1, valor: 1 }), 'dativo');
  assert.strictEqual(naturezaDoItem({ fonte: 'correspondente', id: 1, valor: 1 }), 'correspondente');
  assert.strictEqual(naturezaDoItem({ fonte: 'lancamento', id: 1, valor: 1, descricao: 'Honorário sucumbencial — acordo' }), 'sucumbencia');
  assert.strictEqual(naturezaDoItem({ fonte: 'lancamento', id: 1, valor: 1, descricao: 'Entrada parceria INFINITY LAW — X' }), 'entrada_parceria');
  assert.strictEqual(naturezaDoItem({ fonte: 'lancamento', id: 1, valor: 1, descricao: 'Êxito (30% sobre R$ 2.000)' }), 'exito');
  assert.strictEqual(naturezaDoItem({ fonte: 'lancamento', id: 1, valor: 1, descricao: 'Reembolso de custas' }), 'reembolso');
  assert.strictEqual(naturezaDoItem({ fonte: 'exito', id: 1, valor: 1, descricao: 'RPV' }), 'exito');
  assert.strictEqual(naturezaDoItem({ fonte: 'contrato', id: 1, valor: 1, descricao: '1/5 — Honorários contratuais' }), 'contratual');
});

test('fato gerador: dativo só no pagamento; demais, o primeiro entre vencimento e pagamento', () => {
  assert.strictEqual(fatoGerador({ fonte: 'dativo', id: 1, valor: 1, vencimento: '2027-01-10', recebido: false }, 'dativo'), null);
  assert.strictEqual(fatoGerador({ fonte: 'dativo', id: 1, valor: 1, recebido: true, pago_em: '2027-03-02' }, 'dativo'), '2027-03-02');
  assert.strictEqual(fatoGerador({ fonte: 'contrato', id: 1, valor: 1, vencimento: '2027-02-10', recebido: true, pago_em: '2027-01-30' }, 'contratual'), '2027-01-30');
  assert.strictEqual(fatoGerador({ fonte: 'contrato', id: 1, valor: 1, vencimento: '2027-02-10', recebido: true, pago_em: '2027-02-20' }, 'contratual'), '2027-02-10');
  assert.strictEqual(fatoGerador({ fonte: 'contrato', id: 1, valor: 1, vencimento: new Date('2027-04-05T03:00:00Z') }, 'contratual'), '2027-04-05');
});

test('qual CNPJ recebe: dativo, sucumbência e RPV na pessoa física; contrato novo na sociedade depois da abertura', () => {
  const em = [PF, SOC];
  const it = { fonte: 'contrato', id: 1, valor: 100 };
  assert.strictEqual(emitentePadrao(it, 'contratual', em, '2027-01-15').id, 1, 'antes da abertura: PF');
  assert.strictEqual(emitentePadrao(it, 'contratual', em, '2027-02-01').id, 2, 'depois: sociedade');
  assert.strictEqual(emitentePadrao({ fonte: 'dativo', id: 1, valor: 1 }, 'dativo', em, '2027-05-01').id, 1);
  assert.strictEqual(emitentePadrao({ fonte: 'lancamento', id: 1, valor: 1 }, 'sucumbencia', em, '2027-05-01').id, 1);
  assert.strictEqual(emitentePadrao({ fonte: 'exito', id: 1, valor: 1 }, 'exito', em, '2027-05-01').id, 1);
  assert.strictEqual(emitentePadrao(it, 'contratual', [PF, SOC_SEM_DATA], '2027-05-01').id, 1, 'sociedade sem data ainda não recebe');
});

test('cálculo 2027: R$ 10.000 com desconto de 30% = CBS 728,00 + IBS 7,00', () => {
  const t = calcularTributos({ valor: 10000, natureza: 'contratual', emitente: PF, data: '2027-03-10' });
  assert.deepStrictEqual([t.cbs, t.ibs, t.total, t.incide], [728, 7, 735, 'sim']);
  const sem = calcularTributos({ valor: 10000, natureza: 'contratual', emitente: { ...PF, reducao30: false }, data: '2027-03-10' });
  assert.strictEqual(sem.total, 1050);
});

test('quando não reserva: reembolso, Simples no DAS, nanoempreendedor, 2026 teste, sem data', () => {
  assert.strictEqual(calcularTributos({ valor: 500, natureza: 'reembolso', emitente: PF, data: '2027-03-10' }).incide, 'nao');
  const das = calcularTributos({ valor: 500, natureza: 'contratual', emitente: { ...SOC, regime: 'simples_das' }, data: '2027-03-10' });
  assert.deepStrictEqual([das.incide, das.total], ['no_das', 0]);
  assert.strictEqual(calcularTributos({ valor: 500, natureza: 'contratual', emitente: { ...PF, regime: 'nao_contribuinte' }, data: '2027-03-10' }).total, 0);
  const t26 = calcularTributos({ valor: 1000, natureza: 'contratual', emitente: PF, data: '2026-12-10' });
  assert.deepStrictEqual([t26.incide, t26.total], ['teste', 0]);
  assert.strictEqual(calcularTributos({ valor: 500, natureza: 'dativo', emitente: PF, data: null }).incide, 'nao');
});

test('sucumbência fica em separado (controversa), com o valor calculado', () => {
  const t = calcularTributos({ valor: 1000, natureza: 'sucumbencia', emitente: PF, data: '2027-03-10' });
  assert.strictEqual(t.incide, 'controverso');
  assert.strictEqual(t.total, 73.5);
});

test('correção manual vence a regra automática', () => {
  const it = { fonte: 'contrato', id: 7, valor: 1000, vencimento: '2027-03-10', recebido: true, pago_em: '2027-03-10' };
  const auto = classificar(it, [PF, SOC], null);
  assert.strictEqual(auto.emitente.id, 2);
  const man = classificar(it, [PF, SOC], { emitente_id: 1, natureza: 'reembolso', nfse_numero: '123' });
  assert.deepStrictEqual([man.emitente.id, man.emitente_auto, man.natureza, man.natureza_auto, man.nfse_numero, man.tributos.incide], [1, false, 'reembolso', false, '123', 'nao']);
});

test('resumo do mês por CNPJ: reservar, créditos, sem nota, sucumbência à parte e alerta de lucros', () => {
  const em = [PF, SOC];
  const itens = [
    classificar({ fonte: 'contrato', id: 1, valor: 10000, vencimento: '2027-03-05', recebido: true, pago_em: '2027-03-05' }, em, null),
    classificar({ fonte: 'contrato', id: 2, valor: 60000, vencimento: '2027-03-06', recebido: true, pago_em: '2027-03-06' }, em, { nfse_numero: '9' }),
    classificar({ fonte: 'dativo', id: 3, valor: 1000, recebido: true, pago_em: '2027-03-07' }, em, null),
    classificar({ fonte: 'lancamento', id: 4, valor: 2000, descricao: 'Honorários de sucumbência', vencimento: '2027-03-08', recebido: true, pago_em: '2027-03-08' }, em, null),
    classificar({ fonte: 'contrato', id: 5, valor: 999, vencimento: '2027-04-01' }, em, null),
  ];
  const r = resumirMes(itens, '2027-03', em, [{ id: 1, valor: 1000, data: '2027-03-02', emitente_id: 2 }]);
  const pf = r.emitentes.find((e) => e.emitente.id === 1);
  const soc = r.emitentes.find((e) => e.emitente.id === 2);
  assert.strictEqual(pf.reservar, 73.5, 'só o dativo; sucumbência fica fora');
  assert.strictEqual(pf.sucumbencia_controversa, 147);
  assert.strictEqual(soc.credito_estimado, 105);
  assert.strictEqual(soc.reservar, 5145 - 105);
  assert.strictEqual(soc.sem_nfse, 1);
  assert.strictEqual(soc.alerta_lucros, true);
  assert.strictEqual(r.total_reservar, 73.5 + 5040);
});

test('calendário: cancelamento do Simples, CNPJ técnico, prazo da sociedade nova e fechamentos mensais', () => {
  const ev = calendarioFiscal('2026-12-17', [PF, { ...SOC, inicio: '2027-01-10' }], 3);
  assert.strictEqual(ev[0].data, '2026-12-20');
  assert.ok(ev.some((e) => e.data === '2027-01-01'));
  assert.ok(ev.some((e) => e.data === '2027-03-11' && /Simples/.test(e.titulo)));
  assert.ok(ev.some((e) => e.data === '2027-02-01' && /01\/2027/.test(e.titulo)));
  assert.ok(!ev.some((e) => e.data < '2026-12-17'));
});

test('linha do contador sem ; quebrando colunas', () => {
  const x = classificar({ fonte: 'contrato', id: 1, valor: 10, descricao: 'a;b', vencimento: '2027-03-05' }, [PF], null);
  const l = linhaContador(x);
  assert.strictEqual(l.length, 14);
  assert.ok(!l.join('').includes(';'));
});

// Ligações (pedido: "ligado em todas as áreas do CRM, tudo que envolve recebimentos")
import fs from 'node:fs';
test('imposto ligado ao A Receber, Visão geral, fechamento do mês, trava do Claude e rotina mensal', () => {
  const fin = fs.readFileSync('src/routes/financial.ts', 'utf8');
  assert.match(fin, /anotarFiscal\(lista\)/);
  assert.match(fin, /imposto_mes: imposto/);
  assert.match(fin, /resultado_apos_impostos/);
  const fiscal = fs.readFileSync('src/services/fiscal/fiscalMysql.ts', 'utf8');
  assert.match(fiscal, /montarAReceber\(\)/, 'a lista vem do A Receber (todas as fontes)');
  assert.match(fiscal, /caixaConta\('ce'\)/, 'despesas seguem a regra única do caixa');
  assert.match(fs.readFileSync('src/services/acessoClaude.ts', 'utf8'), /'\/api\/fiscal'/);
  assert.match(fs.readFileSync('src/app.ts', 'utf8'), /'\/api\/fiscal',\s+authenticate, requireStaff, requireFinanceiro, fiscalRoutes/);
  assert.match(fs.readFileSync('src/crons/index.ts', 'utf8'), /financeiro:impostos-mensal/);
  const app = fs.readFileSync('public/app.js', 'utf8');
  assert.match(app, /data-tab="impostos"/);
  assert.match(app, /x\.fiscal && x\.fiscal\.cnpj/);
  assert.match(fs.readFileSync('public/index.html', 'utf8'), /\/impostos\.js/);
});

test('migration cria os dois CNPJs sem ponto e vírgula dentro do conteúdo', () => {
  const sql = fs.readFileSync('migrations/202_fiscal_reforma.sql', 'utf8');
  const semComentario = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
  const partes = semComentario.split(';').map((x) => x.trim()).filter(Boolean);
  assert.strictEqual(partes.length, 4);
  assert.match(sql, /'pf', 'Dra\. Letícia/);
  assert.match(sql, /'sociedade', 'Sociedade individual de advocacia', 'simples_das', 1, NULL/);
});
