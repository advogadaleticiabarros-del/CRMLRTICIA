# 09/12/2026: instalador guiado do programa CRM Jurídico para Windows

## Pedido
Jessica: "quero poder instalar esse CRM no computador como um programa mesmo, não quero como atalho na web, quero que seja um instalador guiado". Depois: "como ficarão as atualizações desse app?".

## Feito
- O programa já existia desde 29/11 (`desktop/`, Electron). Ele ganhou a versão 0.2.0:
  - **instalador guiado** (NSIS): boas-vindas, Termos de Uso para aceitar (os mesmos de `public/termos.html`), para quem instalar, pasta, progresso e "Executar o CRM Jurídico". Usa a logo do escritório na lateral e no topo. Arquivos em `desktop/instalador/`;
  - o instalador agora se chama `CRM-Juridico-Instalador-<versão>.exe`;
  - **microfone** liberado para o assistente de voz, só áudio e só vindo do CRM (`permitir` e `conferirPermissao` em `desktop/regras.js`). Câmera, localização e arquivos continuam negados. Sem isso, a voz não funcionava dentro do programa: o reconhecimento do Chrome não existe no Electron, e o plano B (gravar e mandar ao servidor) precisa do microfone.
- Docs: `desktop/README.md` (instalar, atualizar, telas do instalador) e `docs/manual/16-ferramentas-acessos.md`, com o espelho do Obsidian.

## Verificado
- TDD: 2 testes novos em `tests/programaDesktop.test.mjs` (microfone só áudio e só do CRM; câmera nunca; outro site nunca). Falharam antes e passaram depois: 8 de 8 com `ponteLaco`. Lint sem erros (avisos antigos fora de `desktop/`).
- Instalador gerado (122 MB). Programa empacotado no teste rápido: carregou `https://crm.advogadaleticiabarros.com.br/` com o título do CRM.
- Neste computador a 0.1.0 estava instalada para todos os usuários (`C:\Program Files\crm-juridico-desktop`). O instalador novo reconheceu isso como atualização: pulou as perguntas e foi direto para "Concluir" (comportamento padrão do electron-builder). Versão registrada: 0.2.0. Atalhos na área de trabalho pública e no menu Iniciar.
- Programa instalado: abre, "fechar" esconde perto do relógio, e clicar de novo no ícone traz a janela de volta.
- **Falso alarme registrado:** abrir o programa pelo terminal do VS Code faz ele sair na hora, porque o VS Code define `ELECTRON_RUN_AS_NODE`. Quem clica no ícone não tem isso. Para testar pelo terminal, use `env -u ELECTRON_RUN_AS_NODE`.
- **Não verificado:** as telas de boas-vindas e Termos numa instalação nova. Este computador só fez atualização, e não desinstalei para não tirar o programa da Jessica. O microfone também não foi testado falando de verdade.

## Decisões
- Atualização por cima pula as perguntas. É o padrão e evita incomodar quem já aceitou.
- Termos no instalador iguais aos do CRM, para não criar um texto jurídico novo.

## Pendente
- Testar a instalação nova num computador sem o programa (ou depois de desinstalar), conferindo as telas.
- **Atualização automática do programa** (electron-updater, servindo o instalador pelo próprio CRM). Hoje: as telas do CRM chegam sozinhas a cada deploy, e o programa em si precisa de um instalador novo aberto por cima.
- Certificado de assinatura, para o Windows não mostrar "aplicativo desconhecido".

## Próxima sessão
Se a Jessica aprovar, fazer a atualização automática e a página de download do instalador dentro do CRM.
