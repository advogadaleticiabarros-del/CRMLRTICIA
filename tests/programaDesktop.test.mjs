// Programa "CRM Jurídico" para Windows (29/11/2026): regras de navegação e preferências.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dentroDoCrm, podeAbrirFora, PERMISSOES_LIBERADAS, permitir, conferirPermissao, textoDaPonte, lerPreferencias, criarAvisoDaPonte, podeAplicarAtualizacao, enderecoDasAtualizacoes, textoDoObsidian, enderecoDoConector, passosDoClaude, CLAUDE_DESKTOP } from '../desktop/regras.js';

const CRM = 'https://crm.advogadaleticiabarros.com.br';

test('a janela só navega no CRM (https, mesmo endereço)', () => {
  assert.equal(dentroDoCrm(`${CRM}/#/clientes`, CRM), true);
  assert.equal(dentroDoCrm('https://crm.advogadaleticiabarros.com.br.golpe.com/', CRM), false);
  assert.equal(dentroDoCrm('http://crm.advogadaleticiabarros.com.br/', CRM), false, 'sem https não');
  assert.equal(dentroDoCrm('https://pje.tjes.jus.br/', CRM), false);
  assert.equal(dentroDoCrm('lixo', CRM), false);
});

test('fora do CRM, só links web comuns vão para o navegador', () => {
  assert.equal(podeAbrirFora('https://pje.tjes.jus.br/'), true);
  assert.equal(podeAbrirFora('mailto:x@y.com'), true);
  assert.equal(podeAbrirFora('file:///C:/Windows/system32/cmd.exe'), false);
  assert.equal(podeAbrirFora('javascript:alert(1)'), false);
  assert.equal(podeAbrirFora('ms-settings:'), false);
});

test('a página não ganha câmera, localização nem acesso a arquivos', () => {
  for (const p of ['media', 'geolocation', 'openExternal', 'fileSystem', 'hid', 'serial', 'usb']) assert.equal(PERMISSOES_LIBERADAS.has(p), false, p);
  assert.equal(PERMISSOES_LIBERADAS.has('notifications'), true);
});

// 09/12/2026: o assistente de voz do CRM precisa do microfone dentro do programa.
test('microfone liberado só no CRM e só áudio (câmera nunca)', () => {
  assert.equal(permitir('media', { mediaTypes: ['audio'], requestingUrl: `${CRM}/` }, CRM), true);
  assert.equal(permitir('media', { mediaTypes: ['video'], requestingUrl: `${CRM}/` }, CRM), false, 'câmera não');
  assert.equal(permitir('media', { mediaTypes: ['audio', 'video'], requestingUrl: `${CRM}/` }, CRM), false, 'áudio + câmera não');
  assert.equal(permitir('media', { mediaTypes: [], requestingUrl: `${CRM}/` }, CRM), false, 'sem tipo não');
  assert.equal(permitir('media', { mediaTypes: ['audio'], requestingUrl: 'https://golpe.com/' }, CRM), false, 'outro site não');
  assert.equal(permitir('notifications', { requestingUrl: `${CRM}/` }, CRM), true);
  assert.equal(permitir('notifications', { requestingUrl: 'https://golpe.com/' }, CRM), false);
  assert.equal(permitir('geolocation', { requestingUrl: `${CRM}/` }, CRM), false);
  assert.equal(permitir('media', undefined, CRM), false, 'sem detalhes não derruba');
});

test('conferência rápida de permissão (check): microfone sim, câmera não', () => {
  assert.equal(conferirPermissao('media', `${CRM}/`, { mediaType: 'audio' }, CRM), true);
  assert.equal(conferirPermissao('media', `${CRM}/`, { mediaType: 'video' }, CRM), false);
  assert.equal(conferirPermissao('media', 'https://golpe.com/', { mediaType: 'audio' }, CRM), false);
  assert.equal(conferirPermissao('notifications', `${CRM}/`, {}, CRM), true);
  assert.equal(conferirPermissao('geolocation', `${CRM}/`, {}, CRM), false);
});

test('preferências: padrão seguro e arquivo estragado não derruba', () => {
  assert.deepEqual(lerPreferencias(''), { iniciarComWindows: true, ponteAtiva: true, obsidianAtiva: true });
  assert.deepEqual(lerPreferencias('{"ponteAtiva":false}'), { iniciarComWindows: true, ponteAtiva: false, obsidianAtiva: true });
  assert.deepEqual(lerPreferencias('{lixo'), { iniciarComWindows: true, ponteAtiva: true, obsidianAtiva: true });
  assert.match(textoDaPonte('conectada'), /conectada/);
  assert.match(textoDaPonte(null), /iniciando/);
});

// 10/12/2026: o aviso "a ponte do TJES perdeu a conexão" saía a cada piscada
// (deploy do CRM, Wi-Fi caindo 30 s) e parecia que o TJES caía o tempo todo.
test('aviso da ponte: queda curta (deploy, Wi-Fi) não avisa nada', () => {
  let t = 0;
  const aviso = criarAvisoDaPonte({ toleranciaMs: 5 * 60_000, agora: () => t });
  assert.equal(aviso.avaliar('conectada'), null);
  assert.equal(aviso.avaliar('sem_contato'), null);
  t = 2 * 60_000;
  assert.equal(aviso.avaliar('sem_contato'), null, 'ainda dentro da tolerância');
  assert.equal(aviso.avaliar('conectada'), null, 'voltou sem ter avisado: nada a dizer');
});

test('aviso da ponte: queda longa avisa uma vez e avisa quando volta', () => {
  let t = 0;
  const aviso = criarAvisoDaPonte({ toleranciaMs: 5 * 60_000, agora: () => t });
  aviso.avaliar('conectada');
  aviso.avaliar('sem_contato');
  t = 5 * 60_000;
  assert.equal(aviso.avaliar('sem_contato'), 'caiu');
  t = 9 * 60_000;
  assert.equal(aviso.avaliar('sem_contato'), null, 'não repete');
  assert.equal(aviso.avaliar('conectada'), 'voltou');
  assert.equal(aviso.avaliar('conectada'), null);
});

test('aviso da ponte: a contagem recomeça a cada queda', () => {
  let t = 0;
  const aviso = criarAvisoDaPonte({ toleranciaMs: 5 * 60_000, agora: () => t });
  aviso.avaliar('sem_contato');
  t = 4 * 60_000; aviso.avaliar('conectada');
  t = 6 * 60_000;
  assert.equal(aviso.avaliar('sem_contato'), null, 'nova queda começa agora, não em t=0');
  t = 10 * 60_000;
  assert.equal(aviso.avaliar('sem_contato'), null);
  t = 11 * 60_000;
  assert.equal(aviso.avaliar('sem_contato'), 'caiu');
});

test('aviso da ponte: desligar a ponte de propósito não gera "voltou"', () => {
  let t = 0;
  const aviso = criarAvisoDaPonte({ toleranciaMs: 60_000, agora: () => t });
  aviso.avaliar('sem_contato');
  t = 60_000;
  assert.equal(aviso.avaliar('sem_contato'), 'caiu');
  assert.equal(aviso.avaliar('desligada'), null);
  assert.equal(aviso.avaliar('conectada'), null);
});

// 11/12/2026: atualização automática do programa, sem reinstalar.
test('atualização só reinicia o programa com a janela escondida', () => {
  const madrugada = new Date(2026, 11, 11, 3, 0);
  const tarde = new Date(2026, 11, 11, 15, 0);
  assert.equal(podeAplicarAtualizacao({ janelaVisivel: true, agora: madrugada, baixadaEm: 0 }), false, 'janela aberta nunca');
  assert.equal(podeAplicarAtualizacao({ janelaVisivel: false, agora: madrugada, baixadaEm: madrugada.getTime() }), true, 'madrugada, escondida');
  assert.equal(podeAplicarAtualizacao({ janelaVisivel: false, agora: tarde, baixadaEm: tarde.getTime() - 60_000 }), false, 'de dia, recém-baixada: espera');
  assert.equal(podeAplicarAtualizacao({ janelaVisivel: false, agora: tarde, baixadaEm: tarde.getTime() - 25 * 3600_000 }), true, 'esperando há mais de 24 h');
  assert.equal(podeAplicarAtualizacao({ janelaVisivel: false, agora: tarde }), false, 'nada baixado');
});

test('atualizações vêm do próprio servidor do CRM', () => {
  assert.equal(enderecoDasAtualizacoes(CRM), `${CRM}/programa-windows/`);
  assert.equal(enderecoDasAtualizacoes(`${CRM}/`), `${CRM}/programa-windows/`);
});

// 29/12/2026: ponte do Obsidian e ligação do Claude a partir do programa.
test('Obsidian: preferência própria e texto do ícone', () => {
  assert.equal(lerPreferencias('{"obsidianAtiva":false}').obsidianAtiva, false);
  assert.match(textoDoObsidian('ok', Date.UTC(2026, 11, 29, 15, 0)), /em dia \(\d{2}:\d{2}\)/);
  assert.match(textoDoObsidian('esperando'), /tarefa antiga/);
  assert.match(textoDoObsidian(undefined), /iniciando/);
});

test('Claude: endereço do conector e passo a passo', () => {
  assert.equal(enderecoDoConector(`${CRM}/`), `${CRM}/mcp`);
  const p = passosDoClaude(CRM);
  assert.match(p, /Conectores/);
  assert.ok(p.includes(`${CRM}/mcp`));
  assert.match(p, /Privacidade/);
  assert.ok(CLAUDE_DESKTOP.download.startsWith('https://claude.ai/'));
});
