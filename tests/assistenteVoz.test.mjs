// Assistente de voz do CRM (29/11/2026). A pergunta é entendida pelo próprio
// CRM, sem IA; a IA só entra como reserva para classificar o que o
// interpretador não entendeu. Tudo só leitura; financeiro só para admin.
import { test } from 'node:test';
import assert from 'node:assert';
import {
  interpretar, lerPeriodo, criarAssistenteVoz, paraFalar, dataFalada, dinheiroFalado, nomeCurto, lerClassificacao, promptClassificacao,
} from '../dist/services/assistenteVoz.js';

const HOJE = '2026-11-29'; // domingo

test('período: hoje, amanhã, semana que vem, dia da semana, dia N, mês', () => {
  assert.deepStrictEqual(lerPeriodo('o que tenho amanha', HOJE).de, '2026-11-30');
  assert.strictEqual(lerPeriodo('hoje', HOJE).ate, HOJE);
  const sq = lerPeriodo('semana que vem', HOJE);
  assert.deepStrictEqual([sq.de, sq.ate], ['2026-11-30', '2026-12-06']);
  assert.strictEqual(lerPeriodo('sexta feira', HOJE).de, '2026-12-04');
  assert.strictEqual(lerPeriodo('dia 15', HOJE).de, '2026-12-15'); // dia 15 já passou neste mês
  assert.strictEqual(lerPeriodo('dia 30', HOJE).de, '2026-11-30');
  const mes = lerPeriodo('este mes', HOJE);
  assert.deepStrictEqual([mes.de, mes.ate], ['2026-11-01', '2026-11-30']);
  const prox = lerPeriodo('mes que vem', HOJE);
  assert.deepStrictEqual([prox.de, prox.ate], ['2026-12-01', '2026-12-31']);
  assert.strictEqual(lerPeriodo('proximos 3 dias', HOJE).ate, '2026-12-02');
  assert.strictEqual(lerPeriodo('dia 31 de fevereiro', HOJE).rotulo, 'fevereiro'); // dia inexistente: vale o mês
  assert.strictEqual(lerPeriodo('qualquer coisa', HOJE), null);
});

test('interpreta perguntas soltas, do jeito que se fala', () => {
  const casos = [
    ['O que eu tenho amanhã?', 'agenda'],
    ['tenho audiência essa semana?', 'audiencias'],
    ['quais prazos vencem esta semana', 'prazos'],
    ['como está o caso da Maria Aparecida', 'caso'],
    ['teve andamento no processo do João?', 'andamento'],
    ['quanto tenho a receber este mês', 'a_receber'],
    ['quem está devendo', 'a_receber'],
    ['quais contas vencem amanhã', 'contas_pagar'],
    ['quantos clientes nós temos', 'numeros'],
    ['tem intimação para confirmar?', 'intimacoes'],
    ['bom dia', 'saudacao'],
    ['o que você sabe fazer', 'ajuda'],
    ['Maria Aparecida', 'caso'],
    ['amanhã', 'agenda'],
    ['blá blá', 'caso'], // sobra um "nome": vai procurar cliente
    ['como está minha semana?', 'semana'],
  ];
  for (const [frase, esperado] of casos) assert.strictEqual(interpretar(frase, HOJE).assunto, esperado, frase);
});

test('separa o nome do cliente das palavras do pedido', () => {
  assert.strictEqual(interpretar('como está o caso da Maria Aparecida?', HOJE).nome, 'maria aparecida');
  assert.strictEqual(interpretar('teve andamento no processo do João?', HOJE).nome, 'joao');
  assert.strictEqual(interpretar('quais prazos vencem amanhã', HOJE).nome, null);
  const r = interpretar('e os prazos dela?', HOJE);
  assert.strictEqual(r.referencia, true);
  assert.strictEqual(r.nome, null);
});

test('lê o número do processo mesmo falado com espaços', () => {
  const r = interpretar('andamento do processo 5001234 56 2026 8 08 0024', HOJE);
  assert.strictEqual(r.assunto, 'andamento');
  assert.strictEqual(r.numero, '50012345620268080024');
});

test('formatação para a voz', () => {
  assert.strictEqual(dataFalada('2026-11-30', HOJE), 'amanhã');
  assert.strictEqual(dataFalada('2026-12-02', HOJE), 'quarta, dia 2 de dezembro');
  assert.strictEqual(dataFalada('2026-11-29', HOJE), 'hoje');
  assert.strictEqual(dinheiroFalado(1234.5), '1.234 reais e 50 centavos');
  assert.strictEqual(dinheiroFalado(1), '1 real');
  assert.strictEqual(nomeCurto('Maria Aparecida da Silva'), 'Maria Aparecida');
  assert.strictEqual(nomeCurto('José de Paulo Silva'), 'José de Paulo');
});

function repoFalso(extra = {}) {
  const chamadas = [];
  const reg = (nome, v) => async (...a) => { chamadas.push([nome, ...a]); return typeof v === 'function' ? v(...a) : v; };
  return {
    chamadas,
    repo: {
      clientes: reg('clientes', [{ id: 1, name: 'Maria Aparecida da Silva' }, { id: 2, name: 'João Pedro Lima' }, { id: 3, name: 'Maria José Souza' }]),
      agenda: reg('agenda', [{ data: '2026-11-30', hora: '14:00', tipo: 'audiencia', titulo: 'Audiência de conciliação', local: 'Vitória' }]),
      prazos: reg('prazos', (de) => (de < HOJE ? [] : [{ data: '2026-12-01', descricao: 'Contestação', processo: '123', cliente: 'João Pedro Lima' }])),
      casosDoCliente: reg('casosDoCliente', (id) => [{ caso_id: 10 + id, titulo: 'Ação trabalhista', cliente: 'x', processos: ['0001'], prazos_abertos: 1 }]),
      resumoCaso: reg('resumoCaso', (id) => ({ caso_id: id, titulo: 'Ação trabalhista', etapa: 'protocolado', situacao: 'ativo', prazos_abertos: [{ descricao: 'Réplica', vence_em: '2026-12-03' }], ultimas_movimentacoes: [{ data: '2026-11-27', titulo: 'Juntada de contestação' }] })),
      andamento: reg('andamento', [{ processo: '0001', cliente: 'João Pedro Lima', movimentos: [{ data: '2026-11-28', titulo: 'Conclusos', resumo: 'Processo concluso para sentença' }] }]),
      processosPorNumero: reg('processosPorNumero', [{ client_id: 2, case_id: 12, cliente: 'João Pedro Lima', numero: '0001' }]),
      aReceber: reg('aReceber', { aReceber: 1500, qtd: 2, vencidoTotal: 300, vencidos: [{ cliente: 'X', valor: 300, vencimento: '2026-11-10' }], proximos: [] }),
      contasAPagar: reg('contasAPagar', [{ descricao: 'Aluguel', valor: 1200, vencimento: '2026-11-30', vencida: false }]),
      numeros: reg('numeros', { clientes: 120, casos_ativos: 90, prazos_pendentes: 14, prazos_atrasados: 1, intimacoes_a_confirmar: 3, audiencias_7_dias: 2 }),
      intimacoes: reg('intimacoes', { total: 87, itens: [1, 2, 3, 4].map((n) => ({ data: '2026-11-25', processo: String(n), cliente: `Cliente ${n}`, resumo: null })) }),
      ...extra,
    },
  };
}

const ADMIN = { id: 1, role: 'admin', name: 'Letícia Barros' };
const ESTAG = { id: 5, role: 'estagiario' };

test('agenda de amanhã responde do banco, sem IA', async () => {
  let ia = 0;
  const { repo } = repoFalso();
  const perguntar = criarAssistenteVoz({ repo, hoje: () => HOJE, classificarComIa: async () => { ia++; return null; } });
  const r = await perguntar('o que eu tenho amanhã?', ADMIN);
  assert.strictEqual(r.entendeu, 'crm');
  assert.match(r.fala, /Amanhã você tem 1 item/);
  assert.match(r.fala, /14h/);
  assert.strictEqual(ia, 0);
});

test('caso pelo nome com erro de fala e memória da conversa ("e os prazos dela?")', async () => {
  const { repo } = repoFalso();
  const perguntar = criarAssistenteVoz({ repo, hoje: () => HOJE });
  const r = await perguntar('como está o caso da Maira Aparecida', ADMIN);
  assert.match(r.fala, /Maria Aparecida/);
  assert.match(r.fala, /Réplica/);
  assert.deepStrictEqual(r.contexto, { cliente_id: 1, caso_id: 11 });
  assert.strictEqual(r.links[0].id, 11);
  const r2 = await perguntar('e os prazos dela?', ADMIN, r.contexto);
  assert.match(r2.fala, /Maria Aparecida tem 1 prazo aberto/);
});

test('nome ambíguo: pergunta de quem se fala', async () => {
  const { repo } = repoFalso();
  const r = await criarAssistenteVoz({ repo, hoje: () => HOJE })('caso da Maria', ADMIN);
  assert.match(r.fala, /mais de uma pessoa/);
  assert.strictEqual(r.detalhes.length, 2);
});

test('andamento pelo número do processo', async () => {
  const { repo, chamadas } = repoFalso();
  const r = await criarAssistenteVoz({ repo, hoje: () => HOJE })('andamento do processo 0001234-56.2026.8.08.0024', ADMIN);
  assert.match(r.fala, /concluso para sentença/);
  assert.ok(chamadas.some((c) => c[0] === 'processosPorNumero' && c[1] === '00012345620268080024'));
});

test('financeiro só para admin', async () => {
  const { repo, chamadas } = repoFalso();
  const perguntar = criarAssistenteVoz({ repo, hoje: () => HOJE });
  const neg = await perguntar('quanto tenho a receber este mês', ESTAG);
  assert.match(neg.fala, /só aparecem para a administradora/);
  assert.ok(!chamadas.some((c) => c[0] === 'aReceber'));
  const ok = await perguntar('quanto tenho a receber este mês', ADMIN);
  assert.match(ok.fala, /1\.500 reais a receber/);
  assert.match(ok.fala, /Em atraso: 300 reais/);
});

test('IA só entra quando o CRM não entende, e só para classificar', async () => {
  const recebido = [];
  const { repo } = repoFalso();
  const perguntar = criarAssistenteVoz({
    repo, hoje: () => HOJE,
    classificarComIa: async (p, h) => { recebido.push([p, h]); return { assunto: 'numeros' }; },
  });
  const r = await perguntar('me passa um raio x geral', ADMIN); // "raio x geral" vira nome; sem cliente parecido
  // Interpretador achou "nome" (caso); como não há cliente, não chama IA para isso: responde que não achou.
  assert.ok(r.fala.length > 0);
  const r2 = await perguntar('qual é a boa?', ADMIN);
  assert.deepStrictEqual(recebido.at(-1), ['qual é a boa?', HOJE]);
  assert.strictEqual(r2.entendeu, 'ia');
  assert.match(r2.fala, /120 clientes/);
});

test('IA fora do ar não derruba a resposta', async () => {
  const { repo } = repoFalso();
  const r = await criarAssistenteVoz({ repo, hoje: () => HOJE, classificarComIa: async () => { throw new Error('sem cota'); } })('qual é a boa?', ADMIN);
  assert.strictEqual(r.entendeu, 'nao');
  assert.match(r.fala, /Não entendi/);
});

test('leitura da classificação da IA descarta lixo', () => {
  assert.deepStrictEqual(lerClassificacao('{"assunto":"prazos","de":"2026-12-01","ate":"2026-12-05","nome":null,"numero":null}'),
    { assunto: 'prazos', periodo: { de: '2026-12-01', ate: '2026-12-05', rotulo: 'no período', explicito: true } });
  assert.strictEqual(lerClassificacao('{"assunto":"apagar_tudo"}'), null);
  assert.strictEqual(lerClassificacao('não sei'), null);
  assert.strictEqual(lerClassificacao('{"assunto":"caso","nome":"Ana","numero":"12"}').numero, undefined);
  assert.ok(!promptClassificacao('x', HOJE).includes('cliente_id'));
});

test('pergunta vazia', async () => {
  const { repo } = repoFalso();
  const r = await criarAssistenteVoz({ repo, hoje: () => HOJE })('   ', ADMIN);
  assert.match(r.fala, /Não ouvi/);
});

test('no domingo, "esta semana" é a semana que começa (achado em produção)', () => {
  const p = lerPeriodo('prazos desta semana', '2026-11-29'); // domingo
  assert.deepStrictEqual([p.de, p.ate], ['2026-11-29', '2026-12-06']);
  const q = lerPeriodo('esta semana', '2026-12-02'); // quarta
  assert.strictEqual(q.ate, '2026-12-06');
  assert.strictEqual(lerPeriodo('esta semana', '2026-12-05').ate, '2026-12-13'); // sábado
});

test('intimações: fala o total, não o tamanho da lista (achado em produção)', async () => {
  const { repo } = repoFalso();
  const r = await criarAssistenteVoz({ repo, hoje: () => HOJE })('tem intimação para confirmar?', ADMIN);
  assert.match(r.fala, /^87 intimações esperam confirmação/);
});

test('a voz não lê nº de processo nem o nome entre parênteses', () => {
  assert.strictEqual(paraFalar('Recurso inominado — protocolar até 30/11/2026 (Dra. Paula) — 5018345-55.2026.4.02.5001'), 'Recurso inominado, protocolar até 30/11/2026');
  assert.strictEqual(paraFalar('Audiência BSL'), 'Audiência BSL');
});

test('"minha semana" no domingo conta a semana que começa, e intimações dizem quantas faltam do total', async () => {
  const { repo, chamadas } = repoFalso();
  const perguntar = criarAssistenteVoz({ repo, hoje: () => HOJE });
  await perguntar('como está minha semana?', ADMIN);
  assert.ok(chamadas.some((c) => c[0] === 'agenda' && c[1] === HOJE && c[2] === '2026-12-06'));
  const r = await perguntar('tem intimação para confirmar?', ADMIN);
  assert.match(r.fala, /E mais 84\./);
});

test('transcrição: descarta o que o Whisper inventa no silêncio', async () => {
  const { transcricaoValida } = await import('../dist/services/assistenteVoz.js');
  assert.strictEqual(transcricaoValida('Legendas pela comunidade Amara.org'), null);
  assert.strictEqual(transcricaoValida('Obrigado.'), null);
  assert.strictEqual(transcricaoValida('  '), null);
  assert.strictEqual(transcricaoValida(' O que eu tenho amanhã? '), 'O que eu tenho amanhã?');
});

test('palavra de ativação sai do começo da pergunta', async () => {
  const { semPalavraDeAtivacao } = await import('../dist/services/assistenteVoz.js');
  assert.strictEqual(semPalavraDeAtivacao('Ravena, o que eu tenho amanhã?'), 'o que eu tenho amanhã?');
  assert.strictEqual(semPalavraDeAtivacao('Ei Ravenna. Quanto tenho a receber?'), 'Quanto tenho a receber?');
  assert.strictEqual(semPalavraDeAtivacao('O que a Ravena faz?'), 'O que a Ravena faz?');
});
