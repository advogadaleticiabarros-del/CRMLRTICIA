---
name: programa-windows
description: Gerar, testar e publicar versão nova do programa "CRM Jurídico" para Windows (desktop/, Electron) e cuidar das pontes do TJES e do Obsidian dentro dele. Use quando pedirem "atualiza o programa", "versão nova do programa", "o programa não abre", "a ponte do TJES/Obsidian caiu" ou para instalar o programa num computador.
---

# Programa CRM Jurídico para Windows

## Onde fica cada coisa
- Código: `desktop/`. `main.js` cuida da janela, do ícone, das pontes, do Claude e da atualização. `regras.js` tem as regras testáveis, testadas em `tests/programaDesktop.test.mjs`.
- Pontes: `scripts/ponte-escritorio/ponte.mjs` (`rodarPonte`, TJES) e `scripts/ponte-obsidian/ponte.mjs` (`rodarPonteObsidian`, com trava). O `npm run preparar` copia as duas para `desktop/ponte/`.
- Atualização: o programa baixa de `https://crm.advogadaleticiabarros.com.br/programa-windows/latest.yml` a cada 4 h e aplica com a janela escondida.
- Configurações das pontes, só no computador do escritório: `%USERPROFILE%\.crm-ponte-escritorio.json` e `%USERPROFILE%\.crm-ponte-obsidian.json`.

## Versão nova, passo a passo
1. Subir a `version` em `desktop/package.json`.
2. Na raiz, rodar `npm run lint` e `npm test`.
3. Em `desktop/`, rodar `env -u ELECTRON_RUN_AS_NODE npm run teste-rapido`. Tem que imprimir `TESTE: carregou https://crm...`. O teste usa uma pasta de dados própria e roda mesmo com o programa instalado aberto. Ele não liga a ponte do Obsidian e não mexe na inicialização do Windows.
4. Rodar `env -u ELECTRON_RUN_AS_NODE npm run instalador`, que gera `dist/CRM-Juridico-Instalador-<versão>.exe` e `latest.yml`.
5. Testar o empacotado com `env -u ELECTRON_RUN_AS_NODE "dist/win-unpacked/CRM Jurídico.exe" --teste-rapido`.
6. Publicar com `CRM_VPS=root@179.199.128.68 CRM_VPS_CHAVE=~/.ssh/id_ed25519_crmvps npm run publicar`. Os instalados se atualizam em até 4 h.
7. Guardar o instalador na aba de instaladores do projeto, no Satelis Central (skill `satelis-central`).

## O que pede o "sim" da Jessica
- Publicar a versão, porque todos os programas instalados se atualizam sozinhos.
- Mexer nas tarefas do Windows ("CRM - ponte do TJES" e "CRM - ponte do Obsidian") ou nas configurações de energia. O filtro de permissões costuma barrar; nesses casos, passe o passo a passo para ela.

## Cuidados
- **No terminal do VS Code, sempre use `env -u ELECTRON_RUN_AS_NODE`.** Sem isso, o Electron vira Node puro e dá o erro "does not provide an export named BrowserWindow".
- **Ponte do Obsidian:** enquanto a tarefa antiga do Windows rodar, o programa espera. A cópia da tarefa fica em `%LOCALAPPDATA%\crm-ponte-obsidian\ponte.mjs` e não conhece a trava. Nunca rode duas pontes do Obsidian sem a trava.
- **Duas pontes do TJES** (tarefa e programa) não quebram nada, só duplicam o log. A tarefa pode ser desligada depois que o ícone mostrar "conectada".
- **Teste empacotado sem `--teste-rapido`** cadastra o programa para iniciar com o Windows apontando para a pasta de teste. Se acontecer, remova `br.com.orbit.crmjuridico` de `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`.

## Como conferir
- No computador do escritório: passe o mouse no ícone perto do relógio e veja "Ponte do TJES: conectada" e "Obsidian: em dia". No CRM, Configurações → Ligação com os tribunais mostra a ponte conectada.
- Versão instalada: menu do ícone → "Versão x.y.z".
