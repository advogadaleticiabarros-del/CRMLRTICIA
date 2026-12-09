// Programa "CRM Jurídico" para Windows (29/11/2026): regras de navegação e preferências.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dentroDoCrm, podeAbrirFora, PERMISSOES_LIBERADAS, permitir, conferirPermissao, textoDaPonte, lerPreferencias } from '../desktop/regras.js';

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
  assert.deepEqual(lerPreferencias(''), { iniciarComWindows: true, ponteAtiva: true });
  assert.deepEqual(lerPreferencias('{"ponteAtiva":false}'), { iniciarComWindows: true, ponteAtiva: false });
  assert.deepEqual(lerPreferencias('{lixo'), { iniciarComWindows: true, ponteAtiva: true });
  assert.match(textoDaPonte('conectada'), /conectada/);
  assert.match(textoDaPonte(null), /iniciando/);
});
