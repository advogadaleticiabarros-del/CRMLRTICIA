// tests/lotePasta.test.mjs — enviar uma pasta inteira para os documentos do cliente (30/11/2026)
import { test } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const js = fs.readFileSync(path.resolve('public/loteCliente.js'), 'utf8');
const ctx = { window: {} };
vm.runInNewContext(js, ctx);
const arquivosDaPasta = (fs) => JSON.parse(JSON.stringify(ctx.window.__lotePasta.arquivosDaPasta(fs)));
const MB = 1024 * 1024;
const f = (rel, size = 1000) => ({ name: rel.split('/').pop(), webkitRelativePath: rel, size });

test('pega os documentos da pasta e das subpastas', () => {
  const r = arquivosDaPasta([f('Lucia/RG.pdf'), f('Lucia/bancos/extrato.PNG'), f('Lucia/procuracao.docx')]);
  assert.deepStrictEqual(r.enviar.map((x) => x.name), ['RG.pdf', 'extrato.PNG', 'procuracao.docx']);
  assert.strictEqual(r.ignorados.length, 0);
});

test('pula arquivo oculto, do sistema, temporário do Word e formato não aceito', () => {
  const r = arquivosDaPasta([
    f('Lucia/.DS_Store'), f('Lucia/desktop.ini'), f('Lucia/Thumbs.db'), f('Lucia/~$procuracao.docx'),
    f('Lucia/.oculta/x.pdf'), f('Lucia/audio.mp3'), f('Lucia/RG.pdf'),
  ]);
  assert.deepStrictEqual(r.enviar.map((x) => x.name), ['RG.pdf']);
  // os de sistema somem calados; só o formato não aceito é avisado
  assert.deepStrictEqual(r.ignorados.map((x) => x.nome), ['audio.mp3']);
});

test('avisa arquivo maior que 15 MB e pula cópia repetida (mesmo nome e tamanho)', () => {
  const r = arquivosDaPasta([f('L/grande.pdf', 16 * MB), f('L/RG.pdf', 500), f('L/copia/RG.pdf', 500), f('L/b/RG.pdf', 700)]);
  assert.deepStrictEqual(r.enviar.map((x) => x.webkitRelativePath), ['L/RG.pdf', 'L/b/RG.pdf']);
  assert.deepStrictEqual(r.ignorados.map((x) => [x.nome, x.motivo]), [['grande.pdf', 'maior que 15 MB'], ['RG.pdf', 'repetido na pasta']]);
});

test('a tela tem o botão de pasta (webkitdirectory) e envia para o cliente, sem ação', () => {
  assert.match(js, /webkitdirectory/);
  assert.match(js, /data-acao="pasta"/);
  assert.match(js, /client_id: clientId/);
});
