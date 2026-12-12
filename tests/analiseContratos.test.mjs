// Análise crítica dos contratos da peça bancária (11/12/2026, pedido da Jessica): só os últimos
// 5 anos entram no cálculo, refinanciamento que não acaba vira cadeia, e os pedidos saem dos dados.
// Ação de consumidor contra banco vai ao Juizado Especial (teto de 40 salários mínimos).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs';

if (!fs.existsSync(new URL('../dist/services/analiseContratos.js', import.meta.url))) {
  execSync('npx tsc', { cwd: new URL('..', import.meta.url), stdio: 'ignore' });
}
const { analisarContratos, corteDaPrescricao, tetoDoJuizado, avisoTetoJuizado } = await import('../dist/services/analiseContratos.js');
const { calcularPeca, parcelasNaJanela } = await import('../dist/services/pecaCalculos.js');
const { blocoCalculos, montarPromptRedacao, fichaVazia } = await import('../dist/services/pecaDossie.js');
const { regraEnderecamento, aplicarEnderecamento } = await import('../dist/services/enderecamentoPeca.js');

const HOJE = new Date(2026, 11, 11); // 11/12/2026
const meses = (de, ate) => { const l = []; for (let m = de; m <= ate;) { l.push(m); const [a, b] = m.split('-').map(Number); m = b === 12 ? `${a + 1}-01` : `${a}-${String(b + 1).padStart(2, '0')}`; } return l; };
const descontos = (contrato, de, ate, valor) => meses(de, ate).map((competencia) => ({ competencia, valor, contrato, fonte: 'HISCRE' }));

test('o corte dos 5 anos são os últimos 60 meses, contando o mês do cálculo', () => {
  assert.equal(corteDaPrescricao(HOJE), '2022-01');
  assert.equal(meses('2022-01', '2026-12').length, 60);
});

test('contrato antigo ainda ativo: só os últimos 5 anos entram; o resto vai para prescritos', () => {
  const c = { numero: '111', tipo: 'emprestimo_consignado', banco: 'Banco Alfa', parcela: 50, inicio_desconto: '2019-03', fim_desconto: '2027-02', n_parcelas: 96 };
  const r = calcularPeca({ contratos: [c], descontos: descontos('111', '2019-03', '2026-11', 50), hoje: HOJE, jaApurados: true, danoMoral: 10000 });
  assert.equal(r.indebito.porContrato[0].meses, 59); // 01/2022 a 11/2026
  assert.equal(r.indebito.total.restituir, 59 * 50 * 2);
  assert.equal(r.prescricao.corte, '2022-01');
  assert.equal(r.prescricao.meses, 34); // 03/2019 a 12/2021
  assert.ok(r.descontos.every((d) => d.competencia >= '2022-01'));
  assert.ok(r.avisos.some((a) => /34 desconto\(s\) anteriores a 01\/2022/.test(a)));
  const a = r.analise.contratos[0];
  assert.equal(a.situacao, 'ativo');
  assert.equal(a.prescricao, 'parcial');
  assert.ok(r.analise.pedidos.some((p) => /Tutela de urgência: suspender/.test(p)));
  assert.ok(r.analise.pedidos.some((p) => /Restituição em dobro.*dos que forem descontados no curso do processo/.test(p)));
  assert.ok(r.analise.pedidos.some((p) => /Dano moral de R\$ 10\.000,00/.test(p)));
});

test('contrato encerrado há mais de 5 anos: prescrito por inteiro, sem pedido, e a ação sem nada a restituir é sinalizada', () => {
  const c = { numero: '222', tipo: 'emprestimo_consignado', banco: 'Banco Beta', parcela: 80, inicio_desconto: '2016-01', fim_desconto: '2020-12', n_parcelas: 60, situacao: 'excluido' };
  const r = calcularPeca({ contratos: [c], descontos: descontos('222', '2016-01', '2020-12', 80), hoje: HOJE, jaApurados: true });
  assert.equal(r.indebito.total.restituir, 0);
  assert.equal(r.analise.contratos[0].prescricao, 'total');
  assert.equal(r.analise.semRestituicao, true);
  assert.ok(!r.analise.pedidos.some((p) => /222/.test(p)));
  assert.match(r.analise.alertas[0], /ATENÇÃO: todos os contratos/);
});

test('refinanciamento que não acaba: a cadeia vai até o contrato de origem, mesmo prescrito', () => {
  const contratos = [
    { numero: 'A1', tipo: 'emprestimo_consignado', banco: 'Banco Gama S.A.', parcela: 100, inicio_desconto: '2018-02', fim_desconto: '2020-05', n_parcelas: 72, situacao: 'excluido' },
    { numero: 'A2', tipo: 'emprestimo_consignado', origem: 'refinanciamento', banco: 'BANCO GAMA', parcela: 120, inicio_desconto: '2020-06', fim_desconto: '2023-03', n_parcelas: 84, situacao: 'excluido' },
    { numero: 'A3', tipo: 'emprestimo_consignado', origem: 'refinanciamento', banco: 'Banco Gama', parcela: 150, inicio_desconto: '2023-04', fim_desconto: '2030-03', n_parcelas: 84, situacao: 'ativo' },
  ];
  const ds = [...descontos('A1', '2018-02', '2020-05', 100), ...descontos('A2', '2020-06', '2023-03', 120), ...descontos('A3', '2023-04', '2026-11', 150)];
  const r = calcularPeca({ contratos, descontos: ds, hoje: HOJE, jaApurados: true });
  assert.equal(r.analise.cadeias.length, 1);
  assert.deepEqual(r.analise.cadeias[0].elos, ['A1', 'A2', 'A3']);
  assert.equal(r.analise.cadeias[0].ativa, true);
  assert.ok(r.analise.pedidos.some((p) => /Declaração de inexistência de relação jurídica, perante o Réu, quanto a: todos os contratos da cadeia de refinanciamento A1 → A2 → A3/.test(p)));
  assert.ok(r.analise.alertas.some((a) => /Refinanciamento que não acaba/.test(a)));
  assert.ok(r.analise.alertas.some((a) => /A1: encerrado em 05\/2020.*entra só no pedido de declaração de inexistência/.test(a)));
  // Só A2 (01/2022 a 03/2023) e A3 entram.
  assert.equal(r.indebito.total.descontado, 15 * 120 + 44 * 150);
  assert.ok(r.analise.pedidos.some((p) => /Tutela de urgência: suspender em 5 dias.*contrato nº A3.*novos descontos ou averbações/.test(p)));
  // A nulidade isolada só sai para o contrato de origem; os elos vão pela cadeia.
  assert.ok(!r.analise.pedidos.some((p) => /inexistência\/nulidade do contrato nº A3/.test(p)));
});

test('sem sinal de refinanciamento, contratos que se sucedem não viram cadeia', () => {
  const contratos = [
    { numero: 'B1', banco: 'Banco Delta', parcela: 60, inicio_desconto: '2022-01', fim_desconto: '2023-12', n_parcelas: 24 },
    { numero: 'B2', banco: 'Banco Delta', parcela: 60, inicio_desconto: '2024-01', fim_desconto: '2028-12', n_parcelas: 60 },
  ];
  const r = analisarContratos({ contratos, descontos: [], hoje: HOJE });
  assert.equal(r.cadeias.length, 0);
});

test('refinanciamento sem o contrato de origem nos documentos pede o HISCON completo', () => {
  const r = analisarContratos({ contratos: [{ numero: 'C9', tipo: 'refinanciamento', banco: 'Banco Ômega', parcela: 70, inicio_desconto: '2024-05', n_parcelas: 84 }], descontos: [], hoje: HOJE });
  assert.ok(r.alertas.some((a) => /C9: é refinanciamento, mas o contrato de origem não aparece/.test(a)));
});

test('conferências críticas: desconto depois do fim, desconto antes do contrato e valor liberado', () => {
  const c = { numero: 'D1', banco: 'Banco Sigma', data: '10/06/2023', valor_liberado: 3000, parcela: 90, inicio_desconto: '2023-03', fim_desconto: '2024-02', n_parcelas: 12, situacao: 'excluido' };
  const r = analisarContratos({ contratos: [c], descontos: descontos('D1', '2023-03', '2024-06', 90), hoje: HOJE });
  assert.ok(r.alertas.some((a) => /4 desconto\(s\) depois do fim do contrato \(02\/2024\)/.test(a)));
  assert.ok(r.alertas.some((a) => /começou \(03\/2023\) antes da data do contrato \(06\/2023\)/.test(a)));
  assert.ok(r.alertas.some((a) => /D1: crédito de R\$ 3\.000,00 sem a conta de destino.*dados de identificação do empréstimo \(Meu INSS\)/.test(a)));
});

test('juros: o pago a mais conta só as parcelas dos últimos 5 anos', () => {
  assert.equal(parcelasNaJanela({ inicio_desconto: '2020-01', parcelas_pagas: 60 }, '2022-01', HOJE), 36); // 01/2022 a 12/2024
  assert.equal(parcelasNaJanela({ inicio_desconto: '2023-01', parcelas_pagas: 10 }, '2022-01', HOJE), 10);
  assert.equal(parcelasNaJanela({ inicio_desconto: '2015-01', parcelas_pagas: 24 }, '2022-01', HOJE), 0);
  assert.equal(parcelasNaJanela({ parcelas_pagas: 24 }, '2022-01', HOJE), null);
  const r = calcularPeca({ contratos: [{ numero: 'J1', valor_liberado: 10000, n_parcelas: 84, parcela: 300, parcelas_pagas: 60, taxa_mensal: 4, taxa_media_mercado: 2, inicio_desconto: '2020-01' }], descontos: [], hoje: HOJE, jaApurados: true });
  assert.equal(r.juros[0].parcelasPagas, 36);
  assert.ok(!r.analise.pedidos.some((p) => /revis/i.test(p)), 'sem pedido de revisão');
  assert.ok(r.analise.alertas.some((a) => /J1: taxa de 4% a\.m\..*argumento de prática abusiva; NÃO peça revisão/.test(a)));
});

test('teto do Juizado: 40 salários mínimos do ano; acima dele, a Dra. decide', () => {
  assert.equal(tetoDoJuizado(2026).teto, 64840);
  assert.equal(tetoDoJuizado(2027).conferir, true);
  assert.equal(avisoTetoJuizado(50000, '2026-12'), null);
  assert.match(avisoTetoJuizado(70000, '2026-12'), /passa do teto do Juizado Especial \(40 salários mínimos = R\$ 64\.840,00/);
  const c = { numero: 'T1', banco: 'Banco Teto', parcela: 700, inicio_desconto: '2022-01', fim_desconto: '2030-01', n_parcelas: 96 };
  const r = calcularPeca({ contratos: [c], descontos: descontos('T1', '2022-01', '2026-11', 700), hoje: HOJE, jaApurados: true, danoMoral: 10000 });
  assert.match(blocoCalculos(r), /TETO DO JUIZADO/);
});

test('o bloco de cálculos e o prompt levam prescrição, análise, pedidos e a regra de consumo', () => {
  const c = { numero: '111', tipo: 'emprestimo_consignado', banco: 'Banco Alfa', parcela: 50, inicio_desconto: '2019-03', fim_desconto: '2027-02', n_parcelas: 96 };
  const calculo = calcularPeca({ contratos: [c], descontos: descontos('111', '2019-03', '2026-11', 50), hoje: HOJE, jaApurados: true, danoMoral: 10000 });
  const b = blocoCalculos(calculo);
  assert.match(b, /dos últimos 5 anos, de 01\/2022 em diante/);
  assert.match(b, /PRESCRITOS \(não pedir\): 34 desconto/);
  assert.match(b, /ANÁLISE DOS CONTRATOS/);
  assert.match(b, /PEDIDOS QUE OS DADOS EXIGEM/);
  const ficha = { ...fichaVazia(), contratos: [{ ...c, data: null, valor_liberado: null, n_parcelas: 96, parcelas_pagas: null, taxa_mensal: null, taxa_media_mercado: null, situacao: null, fonte: 'HISCON' }] };
  const prompt = montarPromptRedacao({ qualificacao: 'Fulana', area: 'consumidor', advogada: 'Dra.', casos: [{ id: 1, titulo: 'X' }], partesContrarias: [], ficha, calculo, fontesTexto: '', escolha: { estrategia: null, modelos: [], teses: [], motivo: null }, modelos: [], teses: [], fundamentos: '', relato: '' });
  assert.match(prompt, /RELAÇÃO DE CONSUMO E JUIZADO/);
  assert.match(prompt, /Súmula 479/);
  assert.match(prompt, /JUIZADO ESPECIAL CÍVEL DA COMARCA/);
});

test('consumidor: endereçamento no Juizado, e "vara cível" escrita pela IA vira Juizado', () => {
  assert.match(regraEnderecamento('consumidor'), /nunca à vara cível/);
  assert.equal(aplicarEnderecamento('EXCELENTÍSSIMO SENHOR DOUTOR JUIZ DE DIREITO DA ___ VARA CÍVEL DA COMARCA DE SERRA – ES\n\nFulana', 'consumidor').split('\n')[0],
    'AO DOUTO JUÍZO DO ___º JUIZADO ESPECIAL CÍVEL DA COMARCA DE SERRA – ES');
  // Outras áreas não mudam.
  assert.match(aplicarEnderecamento('AO DOUTO JUÍZO DA 2ª VARA CÍVEL DE VITÓRIA – ES', 'familia'), /VARA CÍVEL/);
});

// ── Meu INSS, conta do crédito e margem (Jessica, 11/12/2026) ───────────────
const { documentoNoMeuInss, eventosNoTexto } = await import('../dist/services/analiseContratos.js');
const { parseFichaDeFatos } = await import('../dist/services/pecaDossie.js');

test('Meu INSS: contrato antes de 17/04/2023 fica indisponível, não se pede à advogada e o banco apresenta', () => {
  assert.equal(documentoNoMeuInss({ data: '16/04/2023' }), 'indisponivel');
  assert.equal(documentoNoMeuInss({ data: '17/04/2023' }), 'disponivel');
  assert.equal(documentoNoMeuInss({ inicio_desconto: '2022-08' }), 'indisponivel');
  assert.equal(documentoNoMeuInss({ inicio_desconto: '2023-05' }), 'desconhecido');
  assert.equal(documentoNoMeuInss({ inicio_desconto: '2024-02' }), 'disponivel');
  const r = analisarContratos({ contratos: [
    { numero: 'M1', banco: 'Banco Alfa', data: '10/02/2022', parcela: 40, inicio_desconto: '2022-03', n_parcelas: 84 },
    { numero: 'M2', banco: 'Banco Alfa', data: '05/09/2024', parcela: 40, inicio_desconto: '2024-10', n_parcelas: 84 },
  ], descontos: [], hoje: HOJE });
  assert.equal(r.contratos[0].documento, 'indisponivel');
  assert.equal(r.contratos[1].documento, 'disponivel');
  assert.ok(r.alertas.some((a) => /M1: anteriores a 17\/04\/2023.*Não pedir de novo à advogada/.test(a)));
  assert.ok(r.pedidos.some((p) => /Inversão do ônus da prova.*em especial dos contratos M1, anteriores a 17\/04\/2023.*HISCON/.test(p)));
});

test('conta do crédito: na conta do benefício avisa e pede o extrato; em outra conta aponta fraude', () => {
  const pag = [{ banco: 'Banco do Brasil', agencia: '1234', conta: '55667-8', desde: '2020-01', ate: '2024-06' }, { banco: 'Caixa', desde: '2024-07' }];
  const mesmo = analisarContratos({ contratos: [{ numero: 'K1', banco: 'Banco Alfa', data: '10/05/2023', valor_liberado: 5000, parcela: 120, inicio_desconto: '2023-06', n_parcelas: 84, conta_credito: { banco: 'BANCO DO BRASIL S.A.', agencia: '1234', conta: '556678' } }], descontos: [], hoje: HOJE, contexto: { pagamentoBeneficio: pag } });
  assert.ok(mesmo.alertas.some((a) => /ATENÇÃO — Contrato K1: o crédito de R\$ 5\.000,00 caiu na conta do próprio benefício.*extrato dessa conta de 05\/2023 a 07\/2023/.test(a)));
  const outro = analisarContratos({ contratos: [{ numero: 'K2', banco: 'Banco Alfa', data: '10/09/2024', valor_liberado: 3000, parcela: 90, inicio_desconto: '2024-10', n_parcelas: 84, conta_credito: { banco: 'Banco Digital X', conta: '999' } }], descontos: [], hoje: HOJE, contexto: { pagamentoBeneficio: pag } });
  assert.ok(outro.alertas.some((a) => /K2: o crédito de R\$ 3\.000,00 foi para Banco Digital X.*NÃO é a conta do benefício na época \(Caixa\)/.test(a)));
  const semConta = analisarContratos({ contratos: [{ numero: 'K3', banco: 'Banco Alfa', data: '10/02/2022', valor_liberado: 2000, parcela: 60, inicio_desconto: '2022-03', n_parcelas: 84 }], descontos: [], hoje: HOJE, contexto: { pagamentoBeneficio: pag } });
  assert.ok(semConta.alertas.some((a) => /K3: crédito de R\$ 2\.000,00 em 02\/2022; a conta de destino só aparece no comprovante da TED.*Banco do Brasil/.test(a)));
});

test('margem: retenção de portabilidade nos documentos e bancos averbando na mesma época são relatados', () => {
  const ev = eventosNoTexto('=== HISCON.pdf ===\nnada\n=== Declaracao.pdf ===\nO Banco Beta emitiu DECLARAÇÃO DE RETENÇÃO DE PORTABILIDADE em 03/03/2024 para o contrato 77.');
  assert.equal(ev.length, 1);
  assert.equal(ev[0].fonte, 'Declaracao.pdf');
  const r = analisarContratos({
    contratos: [{ numero: 'P1', banco: 'Banco Alfa', parcela: 100, inicio_desconto: '2024-03', n_parcelas: 84 }],
    descontos: [], hoje: HOJE,
    contexto: { eventosMargem: ev, outrosContratos: [{ numero: 'P9', banco: 'Banco Beta', parcela: 100, inicio_desconto: '2024-04', n_parcelas: 84 }, { numero: 'P8', banco: 'Banco Gama', tipo: 'rmc', inicio_desconto: '2024-03' }] },
  });
  assert.ok(r.alertas.some((a) => /Retenção de portabilidade, em "Declaracao\.pdf"/.test(a)));
  assert.ok(r.alertas.some((a) => /Disputa pela mesma margem: o contrato P1 \(Banco Alfa\).*P9 \(Banco Beta\)/.test(a)));
  assert.ok(!r.alertas.some((a) => /P8/.test(a)), 'cartão não disputa a margem do empréstimo');
});

test('a leitura traz a conta do crédito, o banco pagador do benefício e os eventos de margem', () => {
  const f = parseFichaDeFatos(JSON.stringify({
    contratos: [{ numero: '1', banco: 'Banco Alfa', conta_credito: { banco: 'Caixa', agencia: '0001', conta: '123-4' } }],
    pagamento_beneficio: [{ banco: 'Caixa', agencia: '0001', desde: '01/2021', ate: '12/2024', fonte: 'HISCRE' }],
    eventos_margem: [{ tipo: 'retencao_portabilidade', data: '03/03/2024', bancos: ['Banco Beta'], texto: 'retida', fonte: 'X' }],
  }));
  assert.deepEqual(f.contratos[0].conta_credito, { banco: 'Caixa', agencia: '0001', conta: '123-4' });
  assert.equal(f.pagamento_beneficio[0].desde, '2021-01');
  assert.equal(f.eventos_margem[0].bancos[0], 'Banco Beta');
});

test('dados reais do HISCON: excluído antes do 1º desconto e excluído antes do fim previsto', () => {
  const r = analisarContratos({ contratos: [
    { numero: 'N1', banco: 'Banco Alfa', parcela: 50, inicio_desconto: '2025-10', fim_desconto: '2025-09', situacao: 'excluido' },
    { numero: 'N2', banco: 'Banco Alfa', parcela: 80, inicio_desconto: '2024-03', fim_desconto: '2031-02', situacao: 'excluido' },
  ], descontos: [], hoje: HOJE });
  assert.ok(r.alertas.some((a) => /N1: averbado e excluído antes do 1º desconto/.test(a)));
  assert.ok(!r.pedidos.some((p) => /N1/.test(p)), 'nada descontado, nada a pedir');
  const n2 = r.contratos.find((c) => c.contrato === 'N2');
  assert.equal(n2.situacao, 'encerrado');
  assert.equal(n2.fim, null, 'o fim previsto (2031) não é o fim real');
  assert.equal(n2.prescricao, 'nenhuma');
});

test('pedidos: só a lista fechada da Dra., na ordem, sem subsidiário que admita o contrato', () => {
  const c = { numero: '111', tipo: 'emprestimo_consignado', banco: 'Banco Alfa', parcela: 50, inicio_desconto: '2023-03', fim_desconto: '2029-02', n_parcelas: 72 };
  const r = calcularPeca({ contratos: [c], descontos: descontos('111', '2023-03', '2026-11', 50), hoje: HOJE, jaApurados: true, danoMoral: 10000 });
  const inicio = r.analise.pedidos.map((p) => p.split(/[ :(]/)[0]);
  assert.deepEqual(inicio, ['Gratuidade', 'Tutela', 'Citação', 'Inversão', 'Declaração', 'Restituição', 'Dano', 'Condenação']);
  for (const p of r.analise.pedidos) assert.doesNotMatch(p, /revis|compensa|ainda que|subsidi|nulidade/i);
  const prompt = blocoCalculos(r);
  assert.doesNotMatch(prompt, /pago a mais em/);
});
