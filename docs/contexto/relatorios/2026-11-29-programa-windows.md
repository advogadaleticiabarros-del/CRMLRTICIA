# 29/11/2026: programa CRM Jurídico para Windows

## Pedido
Jessica: "quero poder instalar o sistema no pc, não só abrir uma página da web" e "o que podemos fazer com webassembly e web gpu". Plano aprovado: "sim, vamos fazer".

## Feito
- `desktop/` (Electron 45.5, electron-builder 26.18):
  - `main.js`: janela, bandeja, iniciar com o Windows e a ponte;
  - `regras.js`: navegação só no CRM, permissões e preferências;
  - ícone gerado de `public/logo.png`.
- `scripts/ponte-escritorio/ponte.mjs`: o laço da ponte virou `rodarPonte({ servidor, token, aoMudar, f })`, reaproveitado pelo programa. A tarefa do Windows continua chamando o mesmo laço.
- Instalador NSIS (em português, escolha da pasta, atalhos) em `desktop/dist/`, fora do git.
- Docs: `desktop/README.md`, manual `16-ferramentas-acessos.md` e `17-decision-log.md` (por que Electron).

## Verificado
- Testes: `tests/ponteLaco.test.mjs` (2: atende só o TJES, devolve a resposta, avisa "conectada"; endereço fora da lista não é chamado) e `tests/programaDesktop.test.mjs` (4: navegação, links externos, permissões, preferências). Suíte completa: 1708 passaram, 0 falhas. Lint sem erros.
- Teste rápido, no modo de desenvolvimento e no programa empacotado: abre, carrega `https://crm.advogadaleticiabarros.com.br/` com o título do CRM e fecha.
- **Achado no teste:** o empacotado se cadastrava para iniciar com o Windows mesmo no teste rápido. Corrigido; removi as duas entradas que o teste criou em `HKCU\...\Run` e conferi que a versão nova não mexe mais na inicialização.
- **Não verificado:** a instalação pelo `.exe` e a ponte chegando a "conectada" pelo programa (o primeiro contato espera até 25 s, e o teste rápido fecha antes).

## Decisões e porquês
- Electron, porque as pontes já são Node; detalhes no decision log.
- O programa não guarda dados: abre o CRM do servidor.
- A ponte só liga onde existe `%USERPROFILE%\.crm-ponte-escritorio.json`.

## Pendente
- **Jessica:** instalar; quando o ícone mostrar "Ponte do TJES: conectada", desligar a tarefa do Windows "CRM - ponte do TJES" (duas pontes não quebram nada, só duplicam o log).
- Próximas etapas: ponte do Obsidian no programa, atualização automática, configuração do Claude, OCR e transcrição locais, e certificado de assinatura.

## Próxima sessão
Confirmar a instalação e a ponte "conectada". Seguir com a ponte do Obsidian e a atualização automática (electron-updater, publicando no GitHub Releases ou no próprio CRM).
