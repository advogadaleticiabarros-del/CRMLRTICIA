// Ligação completa do Claude com o CRM (30/11/2026, pedido da Jessica:
// "quero produzir dentro do Claude e que ele vá para o CRM [...] ligação
// completa com todas as autorizações"). Decisões dela:
// - mensagem a cliente: o Claude envia só depois do "sim" na conversa;
// - excluir ou mexer em dinheiro: pergunta antes;
// - o resto (cadastrar, protocolar, prazo cumprido, tarefa, documento): faz sozinho.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  classificarPedidoClaude, rodarComoClaude, pedidoDoClaude, conferirEnvioDoClaude, ehChaveClaude,
} from '../dist/services/acessoClaude.js';

test('consultas passam direto, em qualquer rota', () => {
  assert.equal(classificarPedidoClaude('GET', '/api/financial/receitas').tipo, 'livre');
  assert.equal(classificarPedidoClaude('GET', '/api/users').tipo, 'livre');
});

test('trabalho do dia a dia passa direto: caso, prazo, tarefa, documento', () => {
  for (const [m, c] of [
    ['PATCH', '/api/cases/12/production-stage'], ['POST', '/api/cases/12/movements'],
    ['PATCH', '/api/deadlines/5/status'], ['POST', '/api/deadlines'], ['POST', '/api/tasks'],
    ['POST', '/api/tarefas/3/ok'], ['POST', '/api/documents'], ['PUT', '/api/clients/9'],
  ]) assert.equal(classificarPedidoClaude(m, c).tipo, 'livre', `${m} ${c}`);
});

test('excluir qualquer coisa pede confirmação', () => {
  assert.equal(classificarPedidoClaude('DELETE', '/api/cases/12').tipo, 'confirmar');
  assert.equal(classificarPedidoClaude('delete', '/api/documents/3').tipo, 'confirmar');
});

test('gravar no financeiro pede confirmação; ler não', () => {
  for (const c of ['/api/financial/x', '/api/receitas/1/baixa', '/api/parcelas/2', '/api/repasses',
    '/api/acordos/repasses/4/marcar-repassado', '/api/payments', '/api/cashflow', '/api/inadimplencias/1',
    '/api/bank-statement/importar', '/api/card-statement', '/api/dative/payments/1/receive', '/api/dative/cases/4/receber',
    '/api/auditoria-financeira/x'])
    assert.equal(classificarPedidoClaude('POST', c).tipo, 'confirmar', c);
  // o resto do Dativo (etapa, audiência) é trabalho do dia a dia
  assert.equal(classificarPedidoClaude('PATCH', '/api/dative/cases/4/etapa').tipo, 'livre');
});

test('usuários, backup e configurações do escritório pedem confirmação', () => {
  for (const c of ['/api/users/2', '/api/backup/run', '/api/office-settings', '/api/automation/x', '/api/retention/run'])
    assert.equal(classificarPedidoClaude('PUT', c).tipo, 'confirmar', c);
});

test('o Claude não mexe em login nem nas próprias chaves', () => {
  for (const [m, c] of [['POST', '/api/claude-chaves'], ['GET', '/api/claude-chaves'], ['POST', '/api/auth/change-password'],
    ['GET', '/api/auth/me'], ['POST', '/api/security/x']])
    assert.equal(classificarPedidoClaude(m, c).tipo, 'bloqueado', `${m} ${c}`);
});

test('caminho com truque (../, maiúscula, barra dupla) não escapa da regra', () => {
  assert.equal(classificarPedidoClaude('POST', '/api/x/../claude-chaves').tipo, 'bloqueado');
  assert.equal(classificarPedidoClaude('POST', '/API/Financial/x').tipo, 'confirmar');
  assert.equal(classificarPedidoClaude('POST', '//api//financial/x').tipo, 'confirmar');
  assert.equal(classificarPedidoClaude('POST', '/api/financial%2Fx').tipo, 'confirmar');
});

test('reconhece a chave do Claude pelo formato', () => {
  assert.equal(ehChaveClaude('crm_abcdefghijklmnopqrstu'), true);
  assert.equal(ehChaveClaude('eyJhbGciOi.x.y'), false);
  assert.equal(ehChaveClaude(''), false);
});

test('fora de um pedido do Claude, o envio segue normal (telas, rotinas, agentes)', () => {
  assert.equal(pedidoDoClaude(), null);
  assert.doesNotThrow(() => conferirEnvioDoClaude({ destinoEhEquipe: false, canal: 'whatsapp' }));
});

test('pedido do Claude sem confirmação não envia a cliente; para a equipe, envia', async () => {
  await rodarComoClaude({ userId: 1, confirmado: false }, async () => {
    await Promise.resolve();
    assert.deepEqual(pedidoDoClaude(), { userId: 1, confirmado: false });
    assert.throws(() => conferirEnvioDoClaude({ destinoEhEquipe: false, canal: 'whatsapp' }), /confirm/i);
    assert.throws(() => conferirEnvioDoClaude({ destinoEhEquipe: false, canal: 'email' }), /confirm/i);
    assert.doesNotThrow(() => conferirEnvioDoClaude({ destinoEhEquipe: true, canal: 'whatsapp' }));
  });
});

test('pedido do Claude confirmado pela pessoa envia', async () => {
  await rodarComoClaude({ userId: 1, confirmado: true }, async () => {
    assert.doesNotThrow(() => conferirEnvioDoClaude({ destinoEhEquipe: false, canal: 'whatsapp' }));
  });
});

test('mapa da API para o Claude: índice curto e, por grupo, a trava de cada rota', async () => {
  const { filtrarMapaRotas } = await import('../dist/services/claudeConsultas.js');
  const md = [
    '## `/api/cases` · equipe · `src/routes/cases.ts`', '', '| Método | Caminho |', '|---|---|',
    '| GET | `/api/cases/:id` |', '| PATCH | `/api/cases/:id/production-stage` |', '| DELETE | `/api/cases/:id` |', '',
    '## `/api/receitas` · equipe · `src/routes/receitas.ts`', '', '| POST | `/api/receitas` |',
  ].join('\n');
  const indice = filtrarMapaRotas(md, '');
  assert.deepEqual(indice.grupos.map((g) => g.grupo), ['cases', 'receitas']);
  assert.equal(indice.grupos[0].rotas, undefined, 'o índice não lista as rotas');
  const casos = filtrarMapaRotas(md, '/api/cases');
  assert.deepEqual(casos.grupos[0].rotas.map((r) => r.trava), ['livre', 'livre', 'confirmar']);
  assert.equal(filtrarMapaRotas(md, 'receitas').grupos[0].rotas[0].trava, 'confirmar');
});

test('a marca do Claude some 2 min depois da resposta (rotina que ficou rodando não herda a trava)', async () => {
  let t = 1_000_000;
  await rodarComoClaude({ userId: 1, confirmado: false }, async (encerrar) => {
    assert.ok(pedidoDoClaude(), 'aberto: vale');
    t += 9 * 60_000;
    assert.ok(pedidoDoClaude(), 'pedido demorado, ainda aberto: vale');
    encerrar();
    t += 60_000;
    assert.ok(pedidoDoClaude(), '1 min depois da resposta: vale (envio em segundo plano)');
    t += 61_000;
    assert.equal(pedidoDoClaude(), null, 'passou de 2 min: a marca some');
    assert.doesNotThrow(() => conferirEnvioDoClaude({ destinoEhEquipe: false, canal: 'whatsapp' }));
  }, () => t);
});

test('pedido esquecido aberto perde a marca em 10 min', async () => {
  let t = 0;
  await rodarComoClaude({ userId: 1, confirmado: false }, async () => {
    t += 10 * 60_000 + 1;
    assert.equal(pedidoDoClaude(), null);
  }, () => t);
});
