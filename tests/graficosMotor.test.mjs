// Motor dos gráficos (public/graficos.js) — 22/12/2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = {
  esc: (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
  money: (n) => `R$ ${Number(n).toFixed(2)}`,
};
vm.createContext(ctx);
vm.runInContext(`${fs.readFileSync('public/graficos.js', 'utf8')}; this.g = { graficoEscala, graficoCurto, graficoCurva, graficoMeses, barraPartes };`, ctx);
const { graficoEscala, graficoCurto, graficoCurva, graficoMeses, barraPartes } = ctx.g;

test('eixo: degraus redondos, sempre com o zero, e cobre negativo', () => {
  const e = graficoEscala([12500, 3000]);
  assert.equal(e.min, 0); assert.ok(e.max >= 12500); assert.ok(e.passos.includes(0));
  const n = graficoEscala([-300, 700]);
  assert.ok(n.min <= -300 && n.max >= 700 && n.passos.includes(0));
  assert.ok(Number.isFinite(graficoEscala([0, 0]).max), 'só zeros não quebra');
});

test('número curto do eixo', () => {
  assert.equal(graficoCurto(12500), '12,5 mil'); assert.equal(graficoCurto(-2000), '-2 mil'); assert.equal(graficoCurto(40), '40');
});

test('curva suave não passa do valor real: pico e vale ficam nos pontos', () => {
  const ys = [...graficoCurva([[0, 100], [50, 20], [100, 80]]).matchAll(/[\d.]+,([\d.-]+)/g)].map((m) => Number(m[1]));
  assert.ok(Math.min(...ys) >= 20 && Math.max(...ys) <= 100);
});

test('sem valores mostra aviso; com valores leva tabela para leitor de tela e escapa o texto', () => {
  assert.match(graficoMeses([{ label: 'jan', v: [0] }]), /Sem dados/);
  assert.match(graficoMeses([]), /Sem dados/);
  const h = graficoMeses([{ label: '<b>jan</b>', v: [10] }], { titulo: 'Teste', dinheiro: true });
  assert.match(h, /<crm-grafico/); assert.match(h, /R\$ 10\.00/); assert.doesNotMatch(h, /<b>jan/);
});

test('barra em partes: dica com quantidade e %, botão só quando é clicável', () => {
  const h = barraPartes([{ n: 3, cor: 'red', rotulo: 'A favor', attrs: 'data-x="1"' }, { n: 1, cor: 'blue', rotulo: 'Contra' }, { n: 0, cor: 'x', rotulo: 'Nada' }], { titulo: 'TJES' });
  assert.match(h, /TJES · A favor: 3 de 4 \(75%\)/); assert.equal((h.match(/<button/g) || []).length, 1); assert.doesNotMatch(h, /Nada/);
});
