// Ponte do Obsidian no programa para Windows (29/12/2026): só uma ponte escreve no cofre.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { avaliarTrava, rodarPonteObsidian } from '../scripts/ponte-obsidian/ponte.mjs';

test('trava: livre, minha, ocupada e velha', () => {
  const agora = 1_000_000;
  assert.equal(avaliarTrava(null, 'eu', agora), 'livre');
  assert.equal(avaliarTrava({ dono: 'eu', em: agora }, 'eu', agora), 'minha');
  assert.equal(avaliarTrava({ dono: 'tarefa', em: agora - 60_000 }, 'eu', agora), 'ocupada');
  assert.equal(avaliarTrava({ dono: 'tarefa', em: agora - 4 * 60_000 }, 'eu', agora), 'livre', 'dona parou de renovar');
  assert.equal(avaliarTrava({ lixo: 1 }, 'eu', agora), 'livre');
});

test('com outra ponte trabalhando, esta espera e não mexe no cofre', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ponte-obs-'));
  const cofre = path.join(dir, 'cofre'); fs.mkdirSync(cofre);
  const arqTrava = path.join(dir, 'trava.json');
  fs.writeFileSync(arqTrava, JSON.stringify({ dono: 'tarefa-do-windows', em: Date.now() }));
  const estados = [];
  const p = rodarPonteObsidian({ servidor: 'http://127.0.0.1:9', token: 't', cofre }, { aoMudar: (e) => estados.push(e.estado), registrar: () => {}, arqTrava, eu: 'programa' });
  await new Promise((r) => setTimeout(r, 300));
  p.parar();
  assert.deepEqual(estados, ['esperando']);
  assert.equal(JSON.parse(fs.readFileSync(arqTrava, 'utf8')).dono, 'tarefa-do-windows', 'não roubou nem apagou a trava da outra');
  assert.deepEqual(fs.readdirSync(cofre), []);
});

test('trava livre: pega, trabalha (servidor com erro) e solta ao parar', async () => {
  const srv = http.createServer((_q, r) => { r.statusCode = 500; r.end('{}'); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const servidor = 'http://127.0.0.1:' + srv.address().port;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ponte-obs-'));
  const cofre = path.join(dir, 'cofre'); fs.mkdirSync(cofre);
  const arqTrava = path.join(dir, 'trava.json');
  const estados = [];
  const p = rodarPonteObsidian({ servidor, token: 't', cofre }, { aoMudar: (e) => estados.push(e.estado), registrar: () => {}, arqTrava, eu: 'programa' });
  for (let i = 0; i < 50 && !estados.length; i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(JSON.parse(fs.readFileSync(arqTrava, 'utf8')).dono, 'programa');
  p.parar();
  srv.close();
  assert.equal(fs.existsSync(arqTrava), false, 'soltou a trava');
  assert.deepEqual(estados, ['erro'], 'servidor com erro: avisa e tenta de novo depois');
});
