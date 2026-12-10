# 10/12/2026: relatório de intimações refeito e prazos falsos corrigidos

## Pedido
Jessica perguntou se os relatórios estavam bem organizados, com contexto, resumo correto, passo a passo e sem juridiquês. Depois: "faça o que for necessário para ficar o mais bem estruturado possível, sem cara de IA, inclusive os anexos".

## O que a conferência achou (relatório real de 10/12 comparado com o Égide)
- **Prazos falsos:** o relatório dizia 7 prazos, o Égide 3. A regra pegava o primeiro "N dias" do texto, de quem fosse. O "não havendo resposta em 3 dias, cite-se" virava prazo nosso; "cite-se a requerida em 15 dias" também.
- **Audiências não lidas:** 2 de 4 não eram reconhecidas (formato de ficha "DATA: … HORA: …" e "comparecer à audiência no dia").
- **Processo suspenso:** dado como "audiência designada" ou "réplica"; esta vinha da lista de documentos.
- **Nomes vistos como empresa:** "Santos", "Mendes" e "Melo" (o "SA" e o "ME" casavam com S.A. e ME).
- **Texto:** vara repetida, número sem formatação, cabeçalho cru do tribunal como resumo e juridiquês nos rótulos.

## Feito
- **`prazoIntimacao.ts`:**
  - prazo escrito só vale se dirigido a nós (`destinoDoPrazo`, `fraseAntes`, `poloDoCliente`); condicional, relato antigo e "depois de outro ato" ficam de fora;
  - processo suspenso vem primeiro;
  - "audiência designada" só com audiência futura;
  - textos em linguagem simples, com a base legal separada.
- **`audienciaDetectada.ts`:** formato de ficha e "no dia"; forma pelo trecho perto da audiência; link só de sala de vídeo.
- **`djen.ts` (`isCompanyName`):** siglas curtas só como palavra inteira.
- **`relatorioIntimacoes.ts` reescrito:**
  - e-mail com Próximas datas e seções Prazos, Audiências, Ler com atenção e Só acompanhar;
  - WhatsApp na mesma ordem;
  - planilha com colunas em português simples;
  - PDF do relatório com cabeçalho do escritório e o PDF do texto completo;
  - sem emojis; números formatados; nomes padronizados.
- **Anexos com nome legível:** "Intimacoes DD-MM-AAAA - relatorio.pdf / - planilha.csv / - texto completo.pdf".
- **`monitoringService` e o job do relatório** passam o lado do cliente para a regra.

## Verificado
- `npm test`: 1924 testes, 0 falhas. Lint: 0 erros.
- Relatório gerado com as 12 publicações reais de 10/12: 2 prazos, 4 audiências, 2 suspensos e 3 para ler. Bate com o Égide item a item.
  - Única diferença: último dia do recurso ordinário, 25/01 (nosso, pela Lei 11.419) contra 22/01 (Égide, que começa um dia antes). O nosso "protocolar até" é 22/01.
- E-mail e PDFs conferidos em imagem.
- 68 frases reais de "prazo escrito" (90 dias) conferidas uma a uma com a regra nova.

## Decisões
- Prazo sem destinatário claro continua prazo, com aviso: perder um prazo é pior do que conferir um a mais.
- Sem cliente no CRM, presume que a Dra. é a autora (maioria dos casos).

## Pendente
- A Dra. precisa conferir no eproc se houve manifestação sobre o laudo da Elizangela: o prazo de 5 dias venceu em 07/12, e o CRM tinha anotado 16/02.
- O e-mail real de amanhã (11/12, 7h25) é o primeiro no formato novo.
