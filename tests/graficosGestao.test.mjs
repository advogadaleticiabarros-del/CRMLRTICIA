// Gráficos de gestão — 22/12/2026. Números FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { montarCaixa, diasPorEtapa, temposDativo } from '../dist/services/graficosGestao.js';

const mes = (m, ep, er, sp, sr) => ({ mes: m, entrada_previsto: ep, entrada_realizado: er, saida_previsto: sp, saida_realizado: sr });
const cx = {
  meses: [mes('2026-11', 900, 1000, 400, 300), mes('2026-12', 2000, 500, 800, 700), mes('2027-01', 1500, 0, 600, 0)],
  porMes: {
    '2026-11': { 'entrada:honorario_parcela': 600, 'entrada:dativo': 300, 'entrada:lanc_receita': 100, 'saida:software': 300 },
    '2026-12': { 'entrada:correspondente': 500, 'saida:software': 200, 'saida:impostos': 500 },
  },
};

test('caixa: passado mostra o realizado, com a sobra; futuro só entra no "a receber"', () => {
  const r = montarCaixa(cx, '2026-12');
  assert.deepEqual(r.fluxo, [
    { mes: '2026-11', entrou: 1000, saiu: 300, sobrou: 700 },
    { mes: '2026-12', entrou: 500, saiu: 700, sobrou: -200 },
  ]);
  // No mês atual conta só o que ainda falta entrar; mês já passado não aparece.
  assert.deepEqual(r.a_receber, [{ mes: '2026-12', valor: 1500 }, { mes: '2027-01', valor: 1500 }]);
});

test('caixa: cada origem na sua frente, e a soma das frentes bate com o que entrou', () => {
  const r = montarCaixa(cx, '2026-12');
  assert.deepEqual(r.origem[0], { mes: '2026-11', clientes: 600, parceria: 100, dativo: 300, correspondente: 0 });
  assert.equal(r.origem[1].correspondente, 500);
  for (const [i, o] of r.origem.entries()) {
    assert.equal(o.clientes + o.parceria + o.dativo + o.correspondente, r.fluxo[i].entrou);
  }
  assert.deepEqual(r.destino, [{ categoria: 'software', total: 500 }, { categoria: 'impostos', total: 500 }].sort((a, b) => b.total - a.total || a.categoria.localeCompare(b.categoria)));
});

test('dias por etapa: média entre uma mudança e a próxima; etapa atual conta até hoje', () => {
  const nota = (case_id, dia, de, para) => ({ case_id, created_at: `2026-12-${dia}T12:00:00Z`, text: `Movido na esteira: ${de} → ${para}` });
  const r = diasPorEtapa([
    nota(1, '01', '— (início)', 'Separação de documentos'), nota(1, '05', 'Separação de documentos', 'Criação da inicial'), nota(1, '07', 'Criação da inicial', 'Protocolado'),
    nota(2, '01', '— (início)', 'Separação de documentos'), nota(2, '11', 'Separação de documentos', 'Protocolado'),
    { case_id: 2, created_at: '2026-12-02T12:00:00Z', text: 'Cliente mandou o RG' },
  ], new Date('2026-12-21T12:00:00Z'));
  assert.deepEqual(r, [{ etapa: 'Separação de documentos', dias: 7, casos: 2 }, { etapa: 'Criação da inicial', dias: 2, casos: 1 }]);
});

test('dias por etapa: protocolado não conta; etapa em aberto conta até hoje', () => {
  const r = diasPorEtapa([{ case_id: 1, created_at: new Date('2026-12-11T12:00:00Z'), text: 'Movido na esteira: — (início) → Revisão da inicial' }], new Date('2026-12-21T12:00:00Z'));
  assert.deepEqual(r, [{ etapa: 'Revisão da inicial', dias: 10, casos: 1 }]);
});

test('tempo do dativo: média por passo, ignorando data que falta ou está invertida', () => {
  const r = temposDativo([
    { nomeacao_date: '2026-01-01', certidao_date: '2026-01-31', eflow_protocolo_date: '2026-02-10', decisao_pagamento_date: null, sefaz_lista_date: null },
    { nomeacao_date: '2026-01-01', certidao_date: '2026-02-20', eflow_protocolo_date: '2026-02-01', decisao_pagamento_date: null, sefaz_lista_date: null },
  ]);
  assert.deepEqual(r, [{ passo: 'Da nomeação à certidão', dias: 40, demandas: 2 }, { passo: 'Da certidão ao protocolo', dias: 10, demandas: 1 }]);
});
