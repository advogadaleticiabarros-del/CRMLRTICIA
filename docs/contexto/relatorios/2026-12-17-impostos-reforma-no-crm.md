# Impostos da reforma (CBS/IBS) ligados a todos os recebimentos (17/12/2026)

## Pedido
Jessica, depois da pesquisa da reforma tributária e da decisão da Dra. ("vou fazer o CNPJ técnico e vou fazer o CNPJ unipessoal"): "Construa tudo, deve ser ligado em todas as áreas do CRM, tudo que envolve recebimentos."

## Feito
- **Regras puras** (`src/services/fiscal/regrasFiscais.ts`):
  - alíquotas por ano (2026 teste; 2027–2028 CBS 10,4% + IBS 0,1%; 2029+ estimada e trocável);
  - desconto de 30% (art. 127);
  - natureza do recebimento e data do fato gerador (art. 10; dativo no pagamento);
  - qual CNPJ recebe;
  - resumo por CNPJ com créditos, sucumbência à parte, aviso de recebimento sem NFS-e e alerta de lucros acima de R$ 50 mil;
  - calendário fiscal e planilha do contador.
- **Banco** (migration 202):
  - `fiscal_emitentes`, já com os 2 CNPJs. A sociedade começa sem data, então tudo fica na PF até a abertura;
  - `fiscal_classificacao`, só para correções manuais;
  - alíquotas trocáveis em `office_settings.fiscal_aliquotas`.
- **Ligação com todas as áreas:** a lista vem do A Receber (`montarAReceber`): lançamentos, propostas, contratos, parceria, acordos, êxito/RPV, sucumbência, dativo e correspondente.
- **Onde aparece:**
  - A Receber: CNPJ, imposto e "sem NFS-e" em cada linha;
  - Visão geral: "Imposto a reservar no mês";
  - Relatório do contador (DRE): seção de impostos e resultado depois deles;
  - aba nova **Impostos (reforma)**;
  - aviso mensal no WhatsApp do escritório, rotina `financeiro:impostos-mensal`.
- **Segurança:** `/api/fiscal` entrou na trava do Claude (gravar pede o "sim"); perfil fiscal e alíquotas só pelo administrador.
- **Documentação e processo:** manual 08 (seção nova e changelog), decision log e skill `impostos-reforma`.

## Verificado
- `tests/regrasFiscais.test.mjs`: 13 testes (cálculo de R$ 10.000 = R$ 735; CNPJ por natureza; fato gerador; correção manual; resumo com crédito e alerta; calendário; ligações; migration).
- `npm run build` ok; `npm run lint` com 0 erros; `npm run docs:api` com 7 rotas novas.
- `npm test`: 2.052 testes, 1 falha. A falha é em `extensaoClaude.test.mjs` (`crm_registrar_peticao`) e vem de trabalho em andamento de outra sessão no conector do Claude, não incluído neste commit.
- A conferência em produção, depois do deploy, está anotada no fim deste relatório.

## Decisões
- Calcular na hora a partir do A Receber, sem coluna nova nas tabelas financeiras (decision log de 17/12).
- Sucumbência calculada, mas "à parte", até o contador decidir.

## Pendente
- Dra./contador: CNPJ, data de abertura e regime da sociedade na aba; CNPJ técnico; sucumbência; revisar a cláusula de contrato.
- Emissão automática da NFS-e pelo Emissor Nacional: depende do certificado digital e do regime; hoje o CRM só controla o número da nota.

## Próxima sessão
Quando a sociedade abrir: preencher o perfil, conferir no A Receber que os novos contratos aparecem como "Sociedade" e passar os modelos de contrato, procuração e proposta para o nome da sociedade.
