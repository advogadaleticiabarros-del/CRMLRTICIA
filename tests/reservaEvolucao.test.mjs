// tests/reservaEvolucao.test.mjs
// Reserva (RDB) da Dra. — pedido da Jessica (21/12/2026): "ano passado
// finalizamos o ano com uma reserva de 15000, construa um gráfico de
// evolução [...] vamos estabelecer meta e supermeta".
// O extrato só mostra aplicações e resgates; o saldo vem de pontos
// informados (fim de 2025 e hoje). O rendimento entre dois pontos é o que
// sobra depois das aplicações e resgates, espalhado a uma taxa constante.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evolucaoReserva, taxaPorDia } from '../dist/services/reservaService.js';

const saldos = [
  { data: '2025-12-31', valor: 15000 },
  { data: '2026-12-21', valor: 27800 },
];
const fluxos = [
  { data: '2026-03-10', valor: 5000 },   // aplicação
  { data: '2026-06-15', valor: -1000 },  // resgate
  { data: '2026-09-01', valor: 5897.41 },
];

test('a curva passa exatamente pelos saldos informados', () => {
  const ev = evolucaoReserva({ saldos, fluxos, ate: '2026-12' });
  assert.equal(ev.meses[0].mes, '2025-12');
  assert.equal(ev.meses[0].saldo, 15000);
  const dez = ev.meses.find((m) => m.mes === '2026-12');
  assert.equal(dez.saldo, 27800);
  assert.equal(dez.informado, true);
});

test('o rendimento do período é o saldo final menos o inicial e o que foi aplicado', () => {
  const ev = evolucaoReserva({ saldos, fluxos, ate: '2026-12' });
  const rend = ev.meses.reduce((s, m) => s + m.rendimento, 0);
  assert.ok(Math.abs(rend - (27800 - 15000 - 9897.41)) < 0.05, `rendimento ${rend}`);
  const aplicado = ev.meses.reduce((s, m) => s + m.aplicado - m.resgatado, 0);
  assert.ok(Math.abs(aplicado - 9897.41) < 0.001);
});

test('o saldo só cresce pelo rendimento entre as movimentações', () => {
  const ev = evolucaoReserva({ saldos, fluxos, ate: '2026-12' });
  const fev = ev.meses.find((m) => m.mes === '2026-02');
  assert.ok(fev.saldo > 15000 && fev.saldo < 15500, `fev ${fev.saldo}`);
  assert.equal(fev.aplicado, 0);
});

test('taxa por dia: dinheiro parado que cresce 10% em 365 dias', () => {
  const r = taxaPorDia({ inicio: '2025-01-01', fim: '2026-01-01', saldoInicial: 1000, saldoFinal: 1100, fluxos: [] });
  assert.ok(Math.abs(Math.pow(1 + r, 365) - 1.1) < 1e-6);
});

test('sem saldo informado não inventa curva', () => {
  const ev = evolucaoReserva({ saldos: [], fluxos, ate: '2026-12' });
  assert.equal(ev.meses.length, 0);
});

test('meta e supermeta vêm junto, com quanto falta', () => {
  const ev = evolucaoReserva({ saldos, fluxos, ate: '2026-12', metas: [
    { tipo: 'meta', data: '2027-12-31', valor: 40000 },
    { tipo: 'supermeta', data: '2027-12-31', valor: 50000 },
  ] });
  assert.equal(ev.saldo_atual, 27800);
  assert.equal(ev.metas.find((m) => m.tipo === 'meta').falta, 12200);
  assert.equal(ev.metas.find((m) => m.tipo === 'supermeta').falta, 22200);
});

test('só a administração grava saldo, meta e supermeta; a tela desenha o gráfico', async () => {
  const fs = await import('node:fs');
  const rota = fs.readFileSync('src/routes/bankStatement.ts', 'utf8');
  assert.match(rota, /router\.post\('\/reserva'[\s\S]*?role !== 'admin'/);
  const app = fs.readFileSync('public/app.js', 'utf8');
  assert.match(app, /function graficoReserva\(/);
  assert.match(app, /renderReserva\(\$\('#ext-reserva'\)\)/);
  const mig = fs.readFileSync('migrations/203_reserva.sql', 'utf8');
  assert.match(mig, /ENUM\('saldo','meta','supermeta'\)/);
});
