// Espelho do WhatsApp — 22/12/2026. Números e textos FICTÍCIOS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { statusEntrega, lerAtualizacao, compararComCrm, motivoDaFalha } from '../dist/services/espelhoWhatsapp.js';

test('status: nomes da Uazapi viram um vocabulário só; desconhecido não é inventado', () => {
  assert.equal(statusEntrega('Read'), 'read'); assert.equal(statusEntrega('Delivered'), 'delivered'); assert.equal(statusEntrega('Played'), 'played');
  assert.equal(statusEntrega('Failed'), 'failed'); assert.equal(statusEntrega('Queued'), 'queued');
  assert.equal(statusEntrega('CONNECTED'), null); assert.equal(statusEntrega(''), null);
});

test('messages_update: lê ids e status; grupo e evento sem status são ignorados', () => {
  assert.deepEqual(lerAtualizacao({ EventType: 'messages_update', state: 'Read', event: { MessageIDs: ['a', 'b'], Type: 'Read' } }), { ids: ['a', 'b'], status: 'read' });
  assert.deepEqual(lerAtualizacao({ event: { MessageIDs: ['a'], Type: 'Delivered' } }), { ids: ['a'], status: 'delivered' });
  assert.equal(lerAtualizacao({ state: 'Read', event: { IsGroup: true, MessageIDs: ['a'] } }), null);
  assert.equal(lerAtualizacao({ state: 'Deleted', event: { MessageIDs: ['a'] } }), null);
  assert.equal(lerAtualizacao({ state: 'Read', event: { MessageIDs: null } }), null);
});

test('comparação: acha o que falta, em ordem, e status só anda para a frente', () => {
  const uaz = [
    { messageid: 'n2', messageTimestamp: 20, fromMe: true }, { messageid: 'n1', messageTimestamp: 10 },
    { messageid: 'g', isGroup: true }, { messageid: 'x', fromMe: true, status: 'Read' }, { messageid: 'y', fromMe: true, status: 'Sent' },
    { messageid: 'z', fromMe: false, status: 'Read' },
  ];
  const r = compararComCrm(uaz, new Map([['x', 'delivered'], ['y', 'read'], ['z', null]]));
  assert.deepEqual(r.faltam.map((m) => m.messageid), ['n1', 'n2']);
  assert.deepEqual(r.status, [{ id: 'x', status: 'read' }]);
});

test('falha de envio explica o motivo real, não "instância desconectada" para tudo', () => {
  assert.match(motivoDaFalha({ status: 463 }), /limitou o envio/);
  assert.match(motivoDaFalha({ message: 'WhatsApp disconnected' }), /desconectado/);
  assert.match(motivoDaFalha({ message: 'number is not on WhatsApp' }), /não tem WhatsApp/);
  assert.match(motivoDaFalha(null, '123456789012345'), /não mostra o número/);
  assert.match(motivoDaFalha({ message: 'fetch failed' }, '5527999990000'), /não respondeu/);
});

test('conversa longa mostra as mensagens mais recentes, e o webhook assina o evento que existe', () => {
  const rota = fs.readFileSync('src/routes/whatsapp-instance.ts', 'utf8');
  assert.match(rota, /ORDER BY w\.msg_time DESC, w\.id DESC LIMIT 300/);
  assert.doesNotMatch(rota, /ORDER BY w\.msg_time ASC, w\.id ASC LIMIT 300/);
  const src = fs.readFileSync('src/services/uazapiInstance.ts', 'utf8') + fs.readFileSync('src/services/espelhoWhatsapp.ts', 'utf8');
  assert.match(src, /'messages_update'/); assert.doesNotMatch(src, /\['messages', 'message_status'/);
});

test('espelho só lê e grava: nunca envia mensagem', () => {
  assert.doesNotMatch(fs.readFileSync('src/services/espelhoWhatsapp.ts', 'utf8'), /sendText|sendMedia|sendMenu|\/send\//);
});

test('ficha do cliente: avisos de todas as fontes, do mais novo para o mais antigo', async () => {
  const { avisosEnviados } = await import('../dist/services/visaoCliente.js');
  const r = avisosEnviados({
    fila: [{ context: 'audiencia', message: 'Sua audiência é amanhã', sent_at: '2026-12-10T10:00:00Z' }], dosAgentes: [{ agente: 'cobranca', texto: 'Parcela', decidido_em: '2026-12-12T10:00:00Z' }],
    portal: [{ body: 'Oi', created_at: '2026-12-11T10:00:00Z', read_at: null }], assinaturas: [{ name: 'Procuração', created_at: '2026-12-13T10:00:00Z', signed_at: '2026-12-14' }, { name: 'x', created_at: null }],
  });
  assert.deepEqual(r.map((a) => a.titulo), ['Documento para assinar', 'Cobrança', 'Mensagem no portal', 'Lembrete de audiência']);
  assert.equal(r[0].situacao, 'assinado'); assert.equal(r[2].situacao, 'não lida');
});
