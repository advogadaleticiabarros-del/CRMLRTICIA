// tests/travasDeSeguranca.test.mjs — travas permanentes da varredura de 23/12/2026.
//
// 1. Texto que vem de fora (nome de lead do formulário do site, nome que a pessoa usa
//    no WhatsApp, movimentação do tribunal, evento do Google) não pode entrar no HTML
//    da tela sem esc(): quem preenchesse o site com <img onerror=...> no nome rodava
//    código no navegador da equipe e levava a sessão (o token fica no localStorage).
// 2. Caractere de controle no código: o 0x08 (backspace) entrou no lugar de \b em duas
//    regex e as desligou sem erro nenhum (briefing de audiência e robô do PJe-JT).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const CAMPOS = 'name|title|description|client_name|case_number|process_number|message|nome|descricao|texto|resumo|notes|assunto|push_name|cliente';
// ${x.campo} ou ${x.campo || 'texto'} dentro de uma linha com HTML.
const CRU = new RegExp(String.raw`\$\{([a-zA-Z_]{1,12}\??\.(?:${CAMPOS}))(\s*\|\|\s*'[^'<]*')?\}`, 'g');
// Linhas em que o texto não vira HTML (janela de confirmação, aviso, nome de arquivo, título de janela).
const NAO_E_HTML = /confirm\(|toast\(|textContent|downloadCsv|uiConfirm\(|openModal\(|printBranded\(|title: `|downloadDocFile/;

function arquivosJs(pasta) {
  return fs.readdirSync(pasta).filter((n) => n.endsWith('.js')).map((n) => path.join(pasta, n));
}

test('tela: texto de fora não entra no HTML sem esc()', () => {
  const achados = [];
  for (const arq of arquivosJs(path.resolve('public'))) {
    fs.readFileSync(arq, 'utf8').split('\n').forEach((linha, i) => {
      if (!linha.includes('<') || NAO_E_HTML.test(linha)) return;
      for (const m of linha.matchAll(CRU)) achados.push(`${path.basename(arq)}:${i + 1} ${m[0]}`);
    });
  }
  assert.deepEqual(achados, [], `Use esc(...) nestes pontos:\n${achados.join('\n')}`);
});

test('tela: field() escapa o valor e as opções (todos os formulários passam por ele)', () => {
  const app = fs.readFileSync(path.resolve('public/app.js'), 'utf8');
  const corpo = app.slice(app.indexOf('function field(label, name'), app.indexOf('function field(label, name') + 1500);
  assert.match(corpo, /value="\$\{esc\(value \?\? ''\)\}"/);
  assert.match(corpo, /<textarea[^`]*\$\{esc\(value \|\| ''\)\}/);
  assert.match(corpo, /\$\{esc\(o\.t\)\}/);
  // E ninguém escapa antes de passar para field() (sairia "&amp;" na tela).
  const duplos = [];
  for (const arq of arquivosJs(path.resolve('public'))) {
    fs.readFileSync(arq, 'utf8').split('\n').forEach((linha, i) => {
      if (/field\([^)]*value: esc\(/.test(linha)) duplos.push(`${path.basename(arq)}:${i + 1}`);
    });
  }
  assert.deepEqual(duplos, [], `field() já escapa; tire o esc() de: ${duplos.join(', ')}`);
});

test('código sem caracteres de controle invisíveis', () => {
  const achados = [];
  const andar = (pasta) => {
    for (const e of fs.readdirSync(pasta, { withFileTypes: true })) {
      const p = path.join(pasta, e.name);
      if (e.isDirectory()) { if (e.name !== 'vendor' && e.name !== 'node_modules') andar(p); continue; }
      if (!/\.(ts|js|mjs)$/.test(e.name)) continue;
      fs.readFileSync(p, 'utf8').split('\n').forEach((linha, i) => {
        // eslint-disable-next-line no-control-regex
        if (/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(linha)) achados.push(`${path.relative(process.cwd(), p)}:${i + 1}`);
      });
    }
  };
  andar(path.resolve('src'));
  andar(path.resolve('public'));
  assert.deepEqual(achados, [], `Caractere de controle (troque por \\b ou pelo escape certo): ${achados.join(', ')}`);
});
