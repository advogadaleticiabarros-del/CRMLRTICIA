# 12/12/2026 — OAB 39948/ES no TRT17, 2º grau e recursos

## Pedido
"No TRT 17 procure tudo que tenha a OAB 39948-ES, inclusive segundo grau e recursais."

## Feito
- Consulta ao DJEN público (`comunicaapi.pje.jus.br`) por `numeroOab=39948&ufOab=ES`, nos tribunais TRT17 e TST
  (recurso de revista e agravo sobem ao TST com o número de origem).
- Resultado: 259 publicações no TRT17 e 2 no TST, agrupadas em **30 processos**:
  - 9 com passagem pelo 2º grau do TRT17 (`instancia=2`);
  - 1 no TST (agravo em recurso de revista, origem TRT9);
  - os demais só na vara (1º grau).
- Conferência pela busca do nome ("LETICIA ELIAS BARROS"): mesmo total. "LETICIA BARROS" só traz homônimas de outros
  estados (PI e PE).
- Skill nova `.claude/skills/consultar-oab-tribunal/` com o script `buscar.mjs`, que repete a consulta para qualquer
  tribunal.

## Verificado
- O script reproduziu os números da consulta manual (259 + 2 publicações, 30 processos).

## Decisões
- Nada foi gravado no CRM: o pedido era de busca.

## Pendente
- Cruzar a lista com `legal_processes` (o acesso SSH ao banco de produção foi negado nesta sessão) e cadastrar os que
  faltarem, com o "sim" da Jessica.
- Limite do DJEN: só aparece processo que teve publicação com a OAB (no TRT17, a partir de 2024). Para o acervo
  completo, falta o robô do PJe-JT com o login da Dra. ou a consulta nacional do PDPJ.
- Processo que sobe ao TST: decisão de 10/12 manteve a decisão agravada e mandou intimar para contraminuta e
  contrarrazões.

## Próxima sessão
- Rodar `node .claude/skills/consultar-oab-tribunal/buscar.mjs --tribunais TRT17,TST` e cruzar com o CRM.
