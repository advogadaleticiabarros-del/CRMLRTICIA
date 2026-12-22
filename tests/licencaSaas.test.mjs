// tests/licencaSaas.test.mjs — licença do CRM vendido como assinatura (22/12/2026)
import { test } from 'node:test';
import assert from 'node:assert';
import { criarLicencaSaas, rotaGravaSemLicenca } from '../dist/services/licencaSaas.js';

const H = 3600e3, DIA = 24 * H;
const ENV = { SAAS_LICENCA_URL: 'https://central.exemplo', SAAS_LICENCA_CHAVE: 'satl_teste' };
const LIC = { situacao: 'ativo', pode_gravar: true, aviso: null, plano: { codigo: 'profissional', nome: 'Profissional' },
  limites: { usuarios: 5, ia_chamadas_mes: 100, whatsapp_numeros: 1 }, recursos: ['ia', 'whatsapp'] };

function montar({ env = ENV, respostas = [], uso = 0 } = {}) {
  let agora = Date.parse('2027-01-10T12:00:00Z');
  const chamadas = [];
  const fila = [...respostas];
  const lic = criarLicencaSaas({
    env,
    agora: () => agora,
    contarUsoIaMes: async () => uso,
    contarUsuarios: async () => 3,
    versao: '9.9.9',
    enviar: async (url, op) => {
      chamadas.push({ url, op });
      const r = fila.shift();
      if (r instanceof Error) throw r;
      return r || { status: 500, dados: {} };
    },
  });
  return { lic, chamadas, passar: ms => { agora += ms; } };
}

test('sem chave no .env é o modo casa: tudo liberado, sem limite, sem chamar a Central', async () => {
  const { lic, chamadas } = montar({ env: {} });
  await lic.atualizar();
  const a = lic.atual();
  assert.equal(a.modo, 'casa'); assert.equal(a.pode_gravar, true); assert.equal(a.limites, null);
  assert.equal(lic.cotaIa(1e9), null);
  assert.equal(chamadas.length, 0);
});

test('consulta a Central com a chave e o uso, e guarda a licença', async () => {
  const { lic, chamadas } = montar({ respostas: [{ status: 200, dados: LIC }], uso: 42 });
  await lic.atualizar();
  assert.equal(chamadas[0].url, 'https://central.exemplo/api/licenca');
  assert.equal(chamadas[0].op.headers['X-Licenca'], 'satl_teste');
  assert.equal(chamadas[0].op.headers['X-Satelis'], '1');
  assert.deepEqual(JSON.parse(chamadas[0].op.body), { ia_chamadas_mes: 42, usuarios: 3, versao: '9.9.9' });
  const a = lic.atual();
  assert.equal(a.modo, 'saas'); assert.equal(a.situacao, 'ativo'); assert.equal(a.limites.ia_chamadas_mes, 100);
});

test('licença em só leitura bloqueia a gravação', async () => {
  const { lic } = montar({ respostas: [{ status: 200, dados: { ...LIC, situacao: 'bloqueado', pode_gravar: false, aviso: 'Acesso suspenso.' } }] });
  await lic.atualizar();
  assert.equal(lic.atual().pode_gravar, false);
  assert.equal(lic.atual().aviso, 'Acesso suspenso.');
});

test('chave recusada (401) vira só leitura', async () => {
  const { lic } = montar({ respostas: [{ status: 401, dados: { erro: 'Chave de licença inválida' } }] });
  await lic.atualizar();
  assert.equal(lic.atual().pode_gravar, false);
  assert.match(lic.atual().aviso, /chave de licença/i);
});

test('Central fora do ar: mantém a última licença por até 7 dias, depois fica só leitura', async () => {
  const { lic, passar } = montar({ respostas: [{ status: 200, dados: LIC }, new Error('rede'), new Error('rede')] });
  await lic.atualizar();
  passar(6 * DIA); await lic.atualizar();
  assert.equal(lic.atual().pode_gravar, true);
  passar(2 * DIA); await lic.atualizar();
  assert.equal(lic.atual().pode_gravar, false);
  assert.match(lic.atual().aviso, /sem contato/i);
});

test('sem nunca ter falado com a Central: deixa trabalhar por 7 dias a partir do início', async () => {
  const { lic, passar } = montar({ respostas: [new Error('rede')] });
  await lic.atualizar();
  assert.equal(lic.atual().pode_gravar, true);
  assert.equal(lic.atual().situacao, 'verificando');
  passar(8 * DIA);
  assert.equal(lic.atual().pode_gravar, false);
});

test('cota de IA: bloqueia ao chegar no limite do plano', async () => {
  const { lic } = montar({ respostas: [{ status: 200, dados: LIC }] });
  await lic.atualizar();
  assert.equal(lic.cotaIa(99), null);
  assert.match(lic.cotaIa(100), /limite de 100 chamadas de IA/i);
});

test('rotas que gravam mesmo em só leitura: login, webhooks, pontes e a própria licença', () => {
  for (const p of ['/api/auth/login', '/api/public/whatsapp', '/api/mni-ponte/x', '/api/obsidian-ponte/y', '/api/licenca']) assert.equal(rotaGravaSemLicenca(p), true, p);
  for (const p of ['/api/clients', '/api/cases/3', '/api/finance']) assert.equal(rotaGravaSemLicenca(p), false, p);
});

test('o .env pode ser carregado depois da criação (lê as variáveis na hora)', async () => {
  const env = {};
  const { lic } = montar({ env, respostas: [{ status: 200, dados: LIC }] });
  assert.equal(lic.modoCasa(), true);
  Object.assign(env, ENV);
  assert.equal(lic.modoCasa(), false);
  await lic.atualizar();
  assert.equal(lic.atual().modo, 'saas');
});
