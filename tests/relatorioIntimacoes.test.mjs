// Relatório diário de intimações (pedido da Dra., 13/11/2026: "por que as
// atualizações dos processos não chegam dessa forma para mim? De fácil
// entendimento, com prazo correto e me dando a data final?").
import { test } from 'node:test';
import assert from 'node:assert';
import { analisarPrazoIntimacao } from '../dist/services/prazoIntimacao.js';
import { montarRelatorio, pdfRelatorio, pdfRecorte, polosDasPartes } from '../dist/services/relatorioIntimacoes.js';

const item = (o) => ({
  movementId: o.id, numero: o.numero, tribunal: o.tribunal, orgao: o.orgao, classe: o.classe || null, tipo: 'Intimação',
  poloAtivo: o.ativo || [], poloPassivo: o.passivo || [], cliente: o.cliente || null, link: 'https://exemplo.jus.br/doc',
  texto: o.texto, resumo: o.resumo || null,
  analise: analisarPrazoIntimacao({ numeroProcesso: o.numero, tribunal: o.tribunal, orgao: o.orgao, classe: o.classe, tipo: o.tipo || 'Intimação', texto: o.texto, disponibilizacao: '2026-11-13' }),
});

const itens = [
  item({ id: 3, numero: '5014269-85.2026.4.02.5001', tribunal: 'TRF2', orgao: '7ª Turma Especializada', tipo: 'Ata de sessão de julgamento', texto: 'Deu provimento à apelação.', ativo: ['FULANO DE TAL'] }),
  item({ id: 1, numero: '5018345-55.2026.4.02.5001', tribunal: 'TRF2', orgao: '3º Juizado Especial de Vitória', texto: 'SENTENÇA. Julgo improcedente o pedido <b>.', ativo: ['CLIENTE TESTE'], cliente: 'Cliente Teste', resumo: 'Sentença que julga improcedente o pedido.' }),
  item({ id: 2, numero: '0001868-68.2024.5.17.0003', tribunal: 'TRT17', orgao: '3ª Vara do Trabalho de Vitória', texto: 'Homologo a conta de liquidação. Expeçam-se alvarás.', passivo: ['EMPRESA EXEMPLO LTDA'] }),
];

test('polos: A = ativo, P = passivo; sem polo vai para o ativo', () => {
  assert.deepStrictEqual(polosDasPartes([{ nome: 'Ana', polo: 'A' }, { nome: 'Emp', polo: 'P' }, { nome: 'Bia', polo: '' }]),
    { ativo: ['Ana', 'Bia'], passivo: ['Emp'] });
});

test('relatório: totais, ordem (prazo primeiro) e data limite + protocolar até', () => {
  const r = montarRelatorio(itens, { oab: '39948/ES', dataReferencia: '2026-11-13' });
  assert.deepStrictEqual(r.totais, { publicacoes: 3, processos: 3, prazos: 1, revisao: 1, semPrazo: 1, audiencias: 0 });
  assert.strictEqual(r.itens[0].movementId, 1, 'o prazo vem primeiro');
  assert.match(r.assunto, /13\/11\/2026/);
  assert.match(r.texto, /recurso inominado/i);
  assert.match(r.texto, /01\/12/);
  assert.match(r.texto, /Protocolar até 30\/11/);
  assert.match(r.html, /01\/12\/2026/);
  assert.doesNotMatch(r.html, /<b>\./, 'texto do tribunal é escapado no HTML');
});

test('planilha CSV: cabeçalho e uma linha por publicação, separador ;', () => {
  const r = montarRelatorio(itens, { oab: '39948/ES', dataReferencia: '2026-11-13' });
  const linhas = r.csv.replace(/^﻿/, '').trim().split('\r\n');
  assert.strictEqual(linhas.length, 4);
  assert.match(linhas[0], /^Nº;Situação;Prioridade;Processo;Cliente no CRM;Autor;Réu;/);
  assert.match(linhas[0], /;Último dia;Protocolar até;/);
  assert.match(linhas[1], /2026-12-01|01\/12\/2026/);
});

test('PDFs do relatório e do recorte são gerados', async () => {
  const r = montarRelatorio(itens, { oab: '39948/ES', dataReferencia: '2026-11-13' });
  const a = await pdfRelatorio(r);
  const b = await pdfRecorte(r);
  assert.strictEqual(a.subarray(0, 4).toString(), '%PDF');
  assert.strictEqual(b.subarray(0, 4).toString(), '%PDF');
  assert.ok(a.length > 1500);
  const paginas = (buf) => (buf.toString('latin1').match(/\/Type\s*\/Page(?!s)/g) || []).length;
  assert.ok(paginas(a) <= 2, `o rodapé não pode criar páginas em branco (veio ${paginas(a)})`);
  assert.strictEqual(paginas(b), 3, 'recorte: uma página por publicação');
});

test('dia sem publicação: relatório vazio não quebra', () => {
  const r = montarRelatorio([], { oab: '39948/ES', dataReferencia: '2026-11-13' });
  assert.strictEqual(r.totais.publicacoes, 0);
  assert.match(r.texto, /nenhuma publica/i);
});

test('e-mail que não sai diz o motivo (13/11: "não chegou nenhum e-mail")', async () => {
  const { motivoFalhaEmail } = await import('../dist/services/relatorioIntimacoes.js');
  assert.strictEqual(motivoFalhaEmail([], 0), 'nenhum usuário admin/advogado ativo com e-mail cadastrado');
  assert.match(motivoFalhaEmail([{ ok: false, skipped: true }], 1), /não está configurado no servidor/);
  assert.match(motivoFalhaEmail([{ ok: false, error: 'Resend HTTP 403: domain not verified' }], 1), /Resend HTTP 403/);
  assert.strictEqual(motivoFalhaEmail([{ ok: true }, { ok: false, error: 'x' }], 2), null, 'se um chegou, não é falha');
});

test('dia útil sem publicação: e-mail diz que nada foi encontrado (10/12/2026, como o Égide)', async () => {
  const { avisaDiaSemPublicacao } = await import('../dist/services/relatorioIntimacoes.js');
  assert.strictEqual(avisaDiaSemPublicacao('2026-12-10'), true, 'quinta-feira');
  assert.strictEqual(avisaDiaSemPublicacao('2026-12-12'), false, 'sábado');
  assert.strictEqual(avisaDiaSemPublicacao('2026-12-25'), false, 'Natal');
  assert.strictEqual(avisaDiaSemPublicacao('2027-01-08'), true, 'recesso: o DJEN continua, o aviso também');
  const r = montarRelatorio([], { oab: '39948/ES', dataReferencia: '2026-12-10' });
  assert.match(r.html, /Nenhuma publicação nova/);
  assert.match(r.assunto, /nenhuma publicação/i);
});

// Estrutura do relatório (10/12/2026, refeito: "o mais bem estruturado
// possível, sem cara de IA, inclusive os anexos").
test('próximas datas no topo: prazos e audiências juntos, em ordem de data', () => {
  const aud = item({ id: 9, numero: '5031368-96.2026.8.08.0012', tribunal: 'TJES', orgao: '1º Juizado Especial Cível',
    texto: 'Decisão. Designo audiência UNA presencial para 04/02/2027 às 17:10.', ativo: ['AUTORA TESTE'], cliente: 'Autora Teste' });
  aud.audienciaNaAgenda = true;
  const r = montarRelatorio([...itens, aud], { oab: '39948/ES', dataReferencia: '2026-11-13' });
  assert.match(r.html, /Próximas datas/);
  const i01 = r.html.indexOf('01/12'), i04 = r.html.indexOf('04/02');
  assert.ok(i01 > 0 && i04 > i01, 'o prazo de 01/12 vem antes da audiência de 04/02');
  assert.match(r.html, /Audiência de una, presencial, às 17h10\. Já está na agenda\./);
  assert.match(r.html, /quinta-feira, 4 de fevereiro de 2027, às 17h10/);
  assert.match(r.texto, /\*Próximas datas\*/);
  assert.match(r.texto, /04\/02 \(qui\) · Autora Teste · Audiência de una, presencial, às 17h10/);
  assert.equal(r.totais.audiencias, 1);
  assert.match(r.html, /Audiências <span[^>]*>\(1\)/, 'a audiência tem seção própria');
});

test('cada prazo diz quantos dias faltam, contados do dia do relatório', () => {
  const r = montarRelatorio(itens, { oab: '39948/ES', dataReferencia: '2026-11-13' });
  assert.match(r.html, /faltam \d+ dias/);
});

test('o topo diz a OAB, o período e que nada se repete', () => {
  const r = montarRelatorio(itens, { oab: '39948/ES', dataReferencia: '2026-11-13' });
  assert.match(r.html, /OAB 39948\/ES: 3 publicações novas no Diário de Justiça Eletrônico \(DJEN\), disponibilizadas em 13\/11\/2026/);
  assert.match(r.html, /O que já veio em relatórios anteriores não se repete/);
});

test('sem cara de IA: sem emojis, sem rótulos em caixa alta, sem juridiquês no rótulo', () => {
  const r = montarRelatorio(itens, { oab: '39948/ES', dataReferencia: '2026-11-13' });
  const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  assert.doesNotMatch(r.texto, emoji);
  assert.doesNotMatch(r.html, emoji);
  for (const termo of ['POLO ATIVO', 'POLO PASSIVO', 'PROVIDÊNCIA', 'REVISÃO HUMANA', 'inteiro teor', 'DO QUE SE TRATA'])
    assert.ok(!r.html.includes(termo), termo);
  assert.match(r.html, /O que aconteceu/);
  assert.match(r.html, /O que fazer/);
});

test('número do processo formatado, nome padronizado e vara sem repetir', () => {
  const x = item({ id: 20, numero: '50314867220268080012', tribunal: 'Cariacica - Comarca da Capital - 2º Juizado Especial Cível',
    orgao: 'Cariacica - Comarca da Capital - 2º Juizado Especial Cível', texto: 'SENTENÇA. Julgo improcedente.', ativo: ['GERALDO RAMOS DA SILVA'] });
  const r = montarRelatorio([x], { oab: '39948/ES', dataReferencia: '2026-11-13' });
  assert.match(r.html, /5031486-72\.2026\.8\.08\.0012/);
  assert.match(r.html, /Geraldo Ramos da Silva/);
  assert.match(r.html, /TJES · Cariacica - Comarca da Capital - 2º Juizado Especial Cível/);
  assert.equal((r.html.match(/2º Juizado Especial Cível/g) || []).length, 2, 'aparece uma vez na agenda e uma no cartão, nunca repetida na mesma linha');
});

test('sem resumo da IA, "o que aconteceu" pula o cabeçalho do tribunal', async () => {
  const { trechoDoAto } = await import('../dist/services/relatorioIntimacoes.js');
  const t = 'ESTADO DO ESPÍRITO SANTO PODER JUDICIÁRIO Juízo de Cariacica - Comarca da Capital Rua Meridional, 1000, Fórum, CEP: 29151-230 Telefone:(27) 3246-5500 PROCESSO Nº 5000000-00.2026.8.08.0012 DECISÃO Defiro a gratuidade. Designo audiência.';
  assert.match(trechoDoAto(t), /^DECISÃO Defiro a gratuidade/);
});

test('empresa e ente público ficam como vieram; pessoa em maiúsculas vira nome próprio', async () => {
  const { nomeProprio, numeroCnj, siglaTribunal } = await import('../dist/services/relatorioIntimacoes.js');
  assert.equal(nomeProprio('MARIA DAS DORES DE SOUZA'), 'Maria das Dores de Souza');
  assert.equal(nomeProprio('BANCO EXEMPLO S.A.'), 'BANCO EXEMPLO S.A.');
  assert.equal(nomeProprio('INSTITUTO NACIONAL DO SEGURO SOCIAL - INSS'), 'INSTITUTO NACIONAL DO SEGURO SOCIAL - INSS');
  assert.equal(numeroCnj('00002128420265170010'), '0000212-84.2026.5.17.0010');
  assert.equal(siglaTribunal('00002128420265170010', null), 'TRT17');
  assert.equal(siglaTribunal('50313350920268080012', 'Tribunal de Justiça do ES'), 'TJES');
  assert.equal(siglaTribunal('50228196920264025001', null), 'TRF2');
});

test('botão "Abrir o processo no CRM" leva ao endereço direto do processo', () => {
  const comId = itens.map((i, k) => ({ ...i, processId: 40 + k }));
  const r = montarRelatorio(comId, { oab: '39948/ES', dataReferencia: '2026-11-13', urlCrm: 'https://crm.exemplo.com.br' });
  assert.match(r.html, /href="https:\/\/crm\.exemplo\.com\.br\/#monitor\?processo=4\d"/);
  assert.match(r.html, /Abrir o processo no CRM/);
  assert.match(r.csv, /https:\/\/crm\.exemplo\.com\.br\/#monitor\?processo=4\d/);
});

test('publicação achada pelo nome vem marcada para conferir', () => {
  const r = montarRelatorio([{ ...itens[0], achadoPorNome: 'nome da Dra. sem número de OAB' }], { oab: '39948/ES', dataReferencia: '2026-11-13' });
  assert.match(r.html, /veio pela busca do nome da Dra\. \(nome da Dra\. sem número de OAB\)/i);
  assert.match(r.texto, /pelo nome da Dra\./i);
});

test('publicações com o nome da Dra. em processo fora do CRM saem numa seção para conferir', async () => {
  const paraConferir = [{ numero: '08000000020268080001', tribunal: 'TJES', orgao: '1ª Vara Cível', tipo: 'Intimação', disponibilizacao: '2026-11-13',
    advogado: 'LETICIA E BARROS', motivo: 'nome da Dra. sem número de OAB', link: 'https://exemplo.jus.br/x' }];
  const r = montarRelatorio([], { oab: '39948/ES', dataReferencia: '2026-11-13', paraConferir });
  assert.match(r.html, /Com o nome da Dra\., sem a OAB dela/);
  assert.match(r.html, /0800000-00\.2026\.8\.08\.0001/);
  assert.match(r.texto, /\*Para conferir\*/);
  assert.match(r.assunto, /1 para conferir/);
  const pdf = await pdfRelatorio(r);
  assert.strictEqual(pdf.subarray(0, 4).toString(), '%PDF');
});

test('PDF com prazo, audiência e achado pelo nome não abre página em branco', async () => {
  const aud = item({ id: 9, numero: '5031368-96.2026.8.08.0012', tribunal: 'TJES', orgao: '1º Juizado Especial Cível',
    texto: 'Decisão. Designo audiência UNA presencial para 04/02/2027 às 17:10.', ativo: ['AUTORA TESTE'], cliente: 'Autora Teste' });
  const r = montarRelatorio([...itens.map((i, k) => ({ ...i, processId: k + 1 })), aud, { ...itens[1], movementId: 77, achadoPorNome: 'nome da Dra. sem número de OAB' }],
    { oab: '39948/ES', dataReferencia: '2026-11-13' });
  const pdf = await pdfRelatorio(r);
  const paginas = (pdf.toString('latin1').match(/\/Type\s*\/Page(?!s)/g) || []).length;
  assert.ok(paginas >= 1 && paginas <= 3, `veio ${paginas}`);
});
