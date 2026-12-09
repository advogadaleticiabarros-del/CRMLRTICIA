# 09/12/2026 — Todos os tribunais ligados ao CRM

## Pedido
Jessica: "então ligue tudo, eu preciso de todos os tribunais" (continuação de "não recebo nada que está em segundo grau").

## Levantamento (produção)
Fora TJES (119) e TRT17 (30): 32 da Justiça Federal do ES (1º grau e Turma Recursal, já atendidos pelo eproc JFES), 2 apelações no TRF2, 2 no TRT9, 1 no TRT4, 1 no TST, 1 no TJPR e 1 no TJMG (câmara criminal).

## Feito
- `src/services/mni/sistemas.ts`: novos sistemas `eproc_trf2`, `trt9_pje1g/2g`, `trt4_pje1g/2g`, `tst_pje`. TRF2 atende todo número 4.02; TST atende todo número trabalhista.
- `src/services/pjeJt/clientePjeJt.ts`: robô genérico (endereço e sigla do tribunal por sistema; antes só TRT17).
- `scripts/ponte-escritorio/ponte.mjs`: lista fechada de sites agora inclui TRT9, TRT4 e TST (só leitura; POST só no login nacional). Reinstalada no computador do escritório.
- `src/services/termometroCasos.ts` e `centralAndamentos.ts`: novos tribunais como ligáveis e com etiqueta de fonte.
- Texto da tela: o mesmo login do PJe-JT serve nos 4 tribunais do trabalho.

## Verificado
- TRF2: chamada sem login ao serviço oficial devolveu a mesma resposta do eproc da JFES ("Senha ou usuário Inválidos" para CPF fictício).
- TRT9, TRT4 e TST: a tela de login redireciona para o mesmo login nacional do TRT17 (client_id `pje-trt9-1g`, `pje-trt4-1g`, `pje-tst-3g`), também pelo Node da ponte.
- Testes novos ou ajustados: `mniSistemasTodos` (4), `mniPonteEscritorio` (16), `pjeJt` (14), `termometroCasos`, `centralAndamentos`. `npm test`: 1826 passaram, 0 falharam. `tsc` sem erro; lint 0 erros.

## Decisões
- Robô do PJe-JT reaproveitado em vez de pedir credenciamento a cada TRT (decision log).
- TJPR (Projudi) e TJMG criminal sem ligação direta: seguem pelo DJEN.

## Pendente
- Dra.: salvar os logins em Configurações → Ligação com os tribunais (computador do escritório ligado).
- O robô do PJe-JT nunca rodou com login real; conferir a primeira rodada de cada tribunal do trabalho.

## Próxima sessão
Conferir `mni_credenciais` e `process_movements` por fonte (`mni_eproc_trf2`, `mni_trt9_*`, `mni_tst_pje`) depois que os logins forem salvos.
