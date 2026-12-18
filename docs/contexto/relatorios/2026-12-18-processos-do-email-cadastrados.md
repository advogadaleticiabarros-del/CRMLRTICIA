# 18/12/2026 — Processos do e-mail do tribunal cadastrados

## Pedido
Pelo print do quadro "Processos que chegam por e-mail do tribunal e não estão no CRM" (9 itens), a Jessica
perguntou se cadastrar duplicaria o processo. Depois pediu: "faça isso e tire da lista".

## Feito
- **Duplicidade:** conferida no código. A lista, o `POST /api/processes` e o `confirmarAcaoNova` comparam o número
  só pelos dígitos, então cadastrar não duplica.
- **Clientes:** descobertos para cada número.
  - **Demandas dativas pelo número (5):** 27, 34, 12, 2 e 20. Os processos de família estão em segredo e o MNI
    responde "não encontrado".
  - **Partes pelo MNI do TJES e pelo DJEN (3):** os clientes já existiam. Dois foram pré-cadastrados pela varredura
    de e-mail e um é cliente ativo.
- **Gravação:** 8 processos cadastrados (223 a 230), com monitoramento ligado e fonte `email_tribunal`.
  - Os de família estão marcados como sigilosos.
  - As 5 demandas dativas foram ligadas pelo `legal_process_id`.
- **Ignorado:** 1 e-mail, do 5039677-15.2025.4.02.5001 (Justiça Federal, INSS). O advogado é outro e a parte não é
  cliente.
- **Skill nova:** `cadastrar-processos-do-email`, com o script `cadastrar.js`. Ele simula antes, grava tudo numa
  transação e não duplica.
- **Manual:** `docs/manual/10-monitoramento.md` atualizado (texto e changelog) e copiado para o espelho do Obsidian.

## Verificado
- A simulação e a gravação deram o mesmo resultado.
- Depois da gravação, `processosSemCadastroPorEmail()` na produção voltou 0 itens.

## Decisões
- 5019672-27.2026.8.08.0024: primeiro foi ligado à cliente que a varredura pré-cadastrou a partir do Push. A Jessica
  corrigiu: essa pessoa é a parte contrária, e a cliente é a outra parte (cliente 44).
  - O processo foi religado à cliente 44.
  - A ficha pré-cadastrada (122) ficou `inativo`, com a observação "PARTE CONTRÁRIA". Não foi apagada.
  - A skill agora avisa que o pré-cadastro da varredura pode ser a parte contrária.
- "Tirar da lista" o que não é da Dra. muda o status do e-mail para `ignorado` e não apaga nada. Dá para desfazer.

## Pendente
- Decidir se apaga a ficha 122 (parte contrária, hoje inativa).
- Os clientes pré-cadastrados como "prospecto" continuam assim: decidir se viram ativos.

## Próxima sessão
- Se o quadro voltar a encher, usar a skill `cadastrar-processos-do-email`.
