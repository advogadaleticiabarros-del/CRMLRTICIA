// Peça gravada pelo Claude via API (11/12/2026, relato da Dra.): o CRM exigia "name" e recusava
// "title"; sem "folder" a peça ia para "outros"; gravada como .md, o kit não achava o texto.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';

if (!fs.existsSync(new URL('../dist/routes/documents.js', import.meta.url))) {
  execSync('npx tsc', { cwd: new URL('..', import.meta.url), stdio: 'ignore' });
}
const { pastaPadrao, textoDoArquivo } = await import('../dist/routes/documents.js');
const { classificarDocumento } = await import('../dist/services/loteProducao.js');

test('sem pasta válida, petição, peça e minuta vão para "processos"; o resto, para "outros"', () => {
  assert.equal(pastaPadrao(undefined, 'Petição Inicial — Fulana x Banco', null), 'processos');
  assert.equal(pastaPadrao(undefined, 'Inicial - Fulana x Banco Mercantil (minuta v1).md', null), 'processos');
  assert.equal(pastaPadrao(undefined, 'Qualquer nome', 'peca'), 'processos');
  assert.equal(pastaPadrao(undefined, 'Foto do RG', null), 'outros');
  assert.equal(pastaPadrao('contratos', 'Petição Inicial', null), 'contratos', 'pasta informada e válida vale');
  assert.equal(pastaPadrao('pasta-que-nao-existe', 'Iniciativa', null), 'outros');
});

test('arquivo .md/.txt vira também o texto do documento; PDF não', () => {
  const md = Buffer.from('# DOS FATOS\nTexto da peça.');
  assert.equal(textoDoArquivo(md, 'text/markdown', 'Peça.md'), '# DOS FATOS\nTexto da peça.');
  assert.equal(textoDoArquivo(md, null, 'peca.txt'), '# DOS FATOS\nTexto da peça.');
  assert.equal(textoDoArquivo(Buffer.from('%PDF'), 'application/pdf', 'x.pdf'), null);
  assert.equal(textoDoArquivo(null, 'text/plain', 'x.txt'), null);
});

test('"Inicial - Cliente x Banco" é reconhecida como petição inicial no kit', () => {
  assert.equal(classificarDocumento({ name: 'Inicial - Fulana x Banco Mercantil (minuta v3 - JEC).md', content: null, type: null }).tipo, 'peticao');
  assert.equal(classificarDocumento({ name: 'Petição Inicial — Fulana (v2)', content: null, type: null }).tipo, 'peticao');
  assert.notEqual(classificarDocumento({ name: 'Iniciais do cliente.pdf', content: null, type: null }).tipo, 'peticao');
});
