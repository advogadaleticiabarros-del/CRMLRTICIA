# 09/12/2026 — TJES desligado e recursos sem andamento

## Pedido
Jessica: "me ajude a conectar nesses tribunais — além disso, não recebo nada que está em segundo grau, em recurso etc... preciso receber atualizações até o final do processo".

## O que encontrei (produção)
- Só um login de tribunal estava salvo, o do TJES PJe 1º grau, e estava **desligado** desde 29/11/2026 14h25.
- Erro gravado: "Erro ao realizar login via MNI. Stack must not be null". É uma falha interna do PJe, mas `ehRecusaDeLogin` tratava qualquer mensagem com "login" como senha recusada, e a rodada desliga o sistema nesse caso.
- DataJud (CNJ): o índice do TJES para a ação 5024848-57 (Turma Recursal) foi atualizado pela última vez em 20/07/2026; o do TRT17 não respondeu em 40 s. Além disso, o freio do 429 deixa passar só 3 a 7 consultas por dia. Último andamento vindo do DataJud: 08/11.
- Das 45 ações ativas em recurso (Recurso Inominado, Recurso Ordinário, Apelação, Agravo), 33 sem andamento nos últimos 30 dias. Só o DJEN (publicações pela OAB) seguia chegando.
- A rodada do MNI já consulta cada ação do TJES nos dois sistemas (1º e 2º grau/Turmas Recursais), desde que o login de cada um esteja salvo. O do 2º grau nunca foi salvo.

## Feito
- `src/services/mni/cliente.ts`: falha interna do tribunal (must not be null, NullPointer, Internal Server Error, erro interno, timeout) não é recusa de login; recusa real (loginFailed, senha, bloqueada, não cadastrado, inválido) continua desligando.
- Teste de regressão em `tests/mniTribunais.test.mjs` (falhou antes da correção, passa depois).
- Credencial do TJES 1º grau religada em produção depois do deploy.
- Runbook (incidente), manual 10 e ESTADO atualizados.

## Verificado
- `tests/mniTribunais.test.mjs`: 16/16. `npm test`: 1821 passaram, 0 falharam. `tsc --noEmit` sem erro. `npm run lint`: 0 erros.

## Decisões
- Não criei regra de "desligar depois de N falhas internas": falha interna do servidor não conta como tentativa de senha errada, e o erro fica visível na tela de Ligação com os tribunais.

## Pendente
- Dra.: salvar em Configurações → Ligação com os tribunais o PJe 2º grau do TJES, o eproc da JFES e o TRT17 (com a chave do autenticador). Computador do escritório ligado.
- Conferir a próxima rodada do MNI depois do religamento (se a falha interna continuar, o erro aparece de novo em `mni_credenciais.ultimo_erro`, sem desligar).
- TRF2 (apelação federal) e tribunais de fora do ES ainda sem ligação direta.

## Próxima sessão
Ler `mni_credenciais` (ativo, ultimo_ok_em, ultimo_erro) e `process_movements` com fonte `mni_tjes_pje2g` para ver se o recurso começou a chegar.
