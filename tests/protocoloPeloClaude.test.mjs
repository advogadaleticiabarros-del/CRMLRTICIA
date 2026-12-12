// Do "está pronta" ao protocolo pelo Claude (11/12/2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { lerZip } from '../extensao-claude/server/zip.js';
import { resumoDaMesa, pastaDoKit, gravarKit, prepararProtocolo, registrarProtocolo } from '../extensao-claude/server/protocolo.js';
import { FERRAMENTAS, FERRAMENTAS_CONECTOR } from '../extensao-claude/server/ferramentas.js';

async function zipDe(arquivos) {
  const z = new JSZip();
  for (const [n, t] of Object.entries(arquivos)) z.file(n, t);
  return z.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

test('lerZip abre o kit do JSZip (DEFLATE, nomes com acento)', async () => {
  const buf = await zipDe({ '00 - Petição inicial - Banco.docx': 'peça', '01 - Procuração - Cliente.pdf': 'x'.repeat(5000), 'LEIA-ME.txt': 'ordem' });
  const a = lerZip(buf);
  assert.deepEqual(a.map((x) => x.nome).sort(), ['00 - Petição inicial - Banco.docx', '01 - Procuração - Cliente.pdf', 'LEIA-ME.txt']);
  assert.equal(a.find((x) => x.nome.startsWith('01')).dados.toString(), 'x'.repeat(5000));
});

const lote = (etapas, extra = {}) => ({
  cliente: 'Cliente A', faltamComuns: [],
  acoes: etapas.map(([id, etapa]) => ({ id, reu: `Banco ${id}`, production_stage: etapa, peca: { nome: 'Petição', final: true }, kit: [{ nome: '01 - Procuração.pdf' }], faltam: [], ...extra })),
});

test('resumoDaMesa: a mesa só fica protocolada com todas as ações protocoladas', () => {
  const r = resumoDaMesa(lote([[1, 'protocolado'], [2, 'aguardando_protocolo']]), 1);
  assert.equal(r.mesa.todasProtocoladas, false);
  assert.deepEqual(r.mesa.pendentes.map((p) => p.id), [2]);
  assert.equal(resumoDaMesa(lote([[1, 'protocolado'], [2, 'concluido']]), 1).mesa.todasProtocoladas, true);
});

test('pastaDoKit tira caractere proibido; gravarKit não sai da pasta', async () => {
  assert.equal(path.basename(pastaDoKit('Kit Maria x Banco: Sul.zip', 'C:/base')), 'Protocolo - Maria x Banco Sul');
  // Regra 12 (11/12/2026): "Protocolo - {Cliente} x {Banco}", nunca terminando com ponto (sem o "S.A." do fim).
  assert.equal(path.basename(pastaDoKit('Kit Maria x Banco Mercantil do Brasil S.A..zip', 'C:/base')), 'Protocolo - Maria x Banco Mercantil do Brasil');
  assert.equal(path.basename(pastaDoKit('Kit Maria x Banco X S/A.zip', 'C:/base')), 'Protocolo - Maria x Banco X');
  assert.equal(path.basename(pastaDoKit('Kit Maria x Banco Y...zip', 'C:/base')), 'Protocolo - Maria x Banco Y');
  assert.match(pastaDoKit('Kit Maria x Banco.zip'), /Downloads[\\/]Protocolo - Maria x Banco$/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-'));
  const g = await gravarKit(dir, [{ nome: '../fora.txt', dados: Buffer.from('a') }, { nome: 'dentro.pdf', dados: Buffer.from('b') }]);
  assert.deepEqual(g.sort(), ['dentro.pdf', 'fora.txt']);
  assert.ok(fs.existsSync(path.join(dir, 'fora.txt')) && !fs.existsSync(path.join(dir, '..', 'fora.txt')));
});

function crmFalso(loteAtual, { semPeca = false, stage = 'revisao_inicial', entrada = null } = {}) {
  const chamadas = [];
  return {
    chamadas,
    api: async (m, c, o = {}) => {
      chamadas.push(`${m} ${c}${o.corpo?.stage ? ` ${o.corpo.stage}` : ''}`);
      if (m === 'GET' && c.startsWith('/api/lote/')) return semPeca ? lote([[5, stage]], { peca: null }) : loteAtual();
      if (m === 'PATCH') return { success: true, case_number: o.corpo.case_number || null, entrada_parceria: entrada };
      return { ok: true, id: 99 };
    },
    baixar: async () => ({ nome: 'Kit Cliente A x Banco 5.zip', dados: await zipDe({ '00 - Petição.docx': 'p', 'LEIA-ME.txt': 'l' }) }),
  };
}

test('preparar: guarda a final, padroniza, move para Aguardando protocolo e grava a pasta', async () => {
  let etapa = 'revisao_inicial';
  const crm = crmFalso(() => lote([[5, etapa], [6, 'criacao_inicial']]));
  const orig = crm.api; crm.api = async (m, c, o) => { const r = await orig(m, c, o); if (m === 'PATCH') etapa = o.corpo.stage; return r; };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prot-'));
  const r = await prepararProtocolo(crm, { cliente_id: 3, caso_id: 5, texto: 'PETIÇÃO\nTexto' }, { pasta: dir });
  assert.deepEqual(crm.chamadas, ['POST /api/lote/3/acao/5/versao-final', 'GET /api/lote/3', 'POST /api/lote/3/padronizar', 'PATCH /api/cases/5/production-stage aguardando_protocolo', 'GET /api/lote/3']);
  assert.equal(r.acao.etapa, 'Aguardando protocolo');
  assert.deepEqual(r.arquivos.sort(), ['00 - Petição.docx', 'LEIA-ME.txt']);
  assert.ok(fs.existsSync(path.join(dir, '00 - Petição.docx')));
  assert.deepEqual(r.mesa.pendentes.map((p) => p.id), [5, 6]);
});

test('preparar: ação já aguardando não volta de etapa; sem peça não segue', async () => {
  const crm = crmFalso(() => lote([[5, 'aguardando_protocolo']]));
  await prepararProtocolo(crm, { cliente_id: 3, caso_id: 5 }, null);
  assert.ok(!crm.chamadas.some((c) => c.startsWith('PATCH')));
  assert.ok(!crm.chamadas.some((c) => c.includes('versao-final')));
  await assert.rejects(prepararProtocolo(crmFalso(null, { semPeca: true }), { cliente_id: 3, caso_id: 5 }, null), /ainda não tem peça/);
});

test('registrar: protocola com o número, guarda o comprovante e conta o financeiro e a mesa', async () => {
  const crm = crmFalso(() => lote([[5, 'protocolado'], [6, 'aguardando_protocolo']]), { entrada: 130 });
  let guardou = false;
  const r = await registrarProtocolo(crm, { cliente_id: 3, caso_id: 5, numero_processo: '5000000-00.2026.8.08.0012', valor_causa: '1.000,00' }, async () => { guardou = true; return { ok: true }; });
  assert.ok(crm.chamadas.includes('PATCH /api/cases/5/production-stage protocolado'));
  assert.ok(guardou);
  assert.match(r.financeiro, /R\$ 130,00/);
  assert.equal(r.mesa.todasProtocoladas, false);
  await assert.rejects(registrarProtocolo(crm, { cliente_id: 3, caso_id: 5 }), /número do processo/);
});

test('as ferramentas existem na extensão e no conector (o conector sem disco)', () => {
  for (const lista of [FERRAMENTAS, FERRAMENTAS_CONECTOR]) for (const n of ['crm_preparar_protocolo', 'crm_registrar_protocolo']) assert.ok(lista.some((f) => f.nome === n), n);
  assert.ok(!('pasta' in FERRAMENTAS_CONECTOR.find((f) => f.nome === 'crm_preparar_protocolo').parametros));
  assert.ok('comprovante_texto' in FERRAMENTAS_CONECTOR.find((f) => f.nome === 'crm_registrar_protocolo').parametros);
});
