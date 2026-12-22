# 22/12/2026: programa CRM Jurídico atualizado para a 0.3.0 no computador do escritório

## Pedido
Jessica: "atualize o meu CRM instalado no PC para a última versão".

## Feito
- Conferido: instalada a **0.2.1 para todos os usuários** (`C:\Program Files\crm-juridico-desktop`). A última publicada em `/programa-windows/latest.yml` é a **0.3.0** (11/12). O instalador local `desktop/dist/CRM-Juridico-Instalador-0.3.0.exe` tem o mesmo sha512 do publicado.
- Programa fechado e 0.2.1 desinstalada sem telas (`Uninstall CRM Jurídico.exe /allusers /S`, com permissão de administrador).
- 0.3.0 instalada sem telas só para o usuário (`/S /currentuser`), em `%LOCALAPPDATA%\Programs\crm-juridico-desktop`.
- Nenhum código mudou.

## Verificado
- Registro do Windows mostra só "CRM Jurídico 0.3.0" (por usuário).
- O programa abriu com a janela "CRM Jurídico — Advocacia Letícia B..."; atalho na área de trabalho criado.
- `%USERPROFILE%\.crm-ponte-escritorio.json` continua no lugar, então a ponte do TJES segue ligada dentro do programa.

## Decisões
- Instalação por usuário (e não para todos), porque a atualização automática da 0.3.0 precisa disso para não pedir administrador a cada versão.

## Pendente
- A tarefa do Windows "CRM - ponte do TJES" **continua rodando** junto com a ponte do programa (duas pontes, pendente desde 10/12). Desligar só com o "sim" da Jessica.
- Outros computadores com a versão antiga: mesmo procedimento.

## Próxima sessão
- Próximas versões chegam sozinhas (a cada 4 h, aplicadas com a janela escondida). Para conferir a versão: menu do ícone perto do relógio.
