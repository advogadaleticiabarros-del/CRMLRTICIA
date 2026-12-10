# 10/12/2026: o que o Égide tem e o CRM não tinha

## Pedido
Jessica mandou o site do Égide (egidecontroladoria.com) e depois o e-mail do relatório diário que a Dra. recebe deles: "quero que meu CRM tenha isso também, tudo que esse tem". Também: "pegue a ideia e melhore para o nosso padrão".

## Comparação
O CRM já tinha:
- busca diária no DJEN pela OAB;
- relatório diário por e-mail e WhatsApp, com PDF, planilha e recorte;
- prioridade, providência, data limite e "protocolar até", com a conta aberta;
- audiência detectada indo para a agenda e o Google Agenda;
- histórico completo no CRM;
- acesso da equipe.

Faltavam:
1. audiência marcada em publicação antiga;
2. modalidade híbrida;
3. resumo do dia no topo do relatório, "faltam N dias" e o destaque das audiências;
4. e-mail em dia útil sem publicação;
5. link de agenda para assinar (.ics);
6. busca por variação de grafia do nome;
7. link direto para o processo no e-mail.

## Feito
- `audienciaDetectada.ts`:
  - `varrerAudienciasPendentes`, regra com dependências injetadas, e `varrerAudienciasPendentesNoBanco`;
  - a rotina `audiencia:varredura-antigas` roda todo dia às 6h50, nos últimos 18 meses;
  - campo `modalidade` (virtual/híbrida), que aparece no título.
- `relatorioIntimacoes.ts`:
  - resumo do dia, com prazos por data limite e audiências;
  - "faltam N dias corridos";
  - "já está na agenda do CRM";
  - critério e período;
  - audiência no quadro, no PDF e no WhatsApp, fora do bloco "sem prazo";
  - `avisaDiaSemPublicacao`.
- `relatorioIntimacoesJob.ts`:
  - marca a audiência que já está na agenda;
  - em dia útil sem publicação, manda só o e-mail.

## Verificado
- Testes novos: `tests/audienciaVarredura.test.mjs`, mais 4 em `tests/relatorioIntimacoes.test.mjs`.
- `npm test`: 1876 testes, 0 falhas. `npm run lint`: 0 erros. Build ok.
- Prévia do e-mail com dados fictícios, conferida em imagem.
- Em produção, antes da mudança, só leitura: 785 movimentações citam audiência sem registro; 4 têm audiência futura com data e hora (11/12, 14/12, 09/03 e 14/04). Essas não estavam na agenda pela detecção.

## Depois do deploy, em produção
- A varredura rodou: 785 lidas, 5 lançadas ou ligadas à agenda, entre elas 11/12 às 13h e 14/12 às 16h15.
- Erro achado ao comparar com o e-mail do Égide: audiências presenciais saíam "(virtual)", porque o texto tinha um aviso solto sobre videoconferência.
  - Corrigido: "presencial" dito perto da audiência vence (commit 978883f, com teste).
  - Ajustados os 3 eventos afetados (1137, 1154 e 1155): título "(presencial)" e local = fórum do processo. Nenhum estava no Google Agenda.

## Decisões
- Sem hora, a audiência continua fora da agenda, como antes: hora inventada é pior que nenhuma.
- Audiência passada não vai para a agenda.
- O e-mail de dia vazio não vai por WhatsApp, para não fazer barulho. Vai também no recesso, porque o DJEN continua.
- Não copiamos a "análise jurídica" longa por publicação do Égide, que é IA em todo item (custo); o "do que se trata" já cobre.

## Pendente
- Link de agenda assinável (.ics) com prazos e audiências, para Outlook e iPhone. O Google Agenda já sincroniza.
- Busca no DJEN por nome e variações de grafia, com sinalização para conferência.
- Endereço direto de um processo no CRM (rota no front), para o e-mail ter "Abrir o processo".

## Próxima sessão
Rodar a varredura de audiências em produção logo depois do deploy, se ainda não rodou. Depois, os 3 itens pendentes, se a Jessica quiser.
