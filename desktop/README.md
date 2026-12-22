# CRM Jurídico para Windows

Programa instalável do CRM (Electron). Ele faz três coisas:
- abre o CRM numa janela própria, com ícone no menu Iniciar e na área de trabalho;
- fica perto do relógio: fechar a janela só esconde, e "Sair" encerra;
- **no computador do escritório**, faz as pontes do TJES e do Obsidian, mostrando o estado delas no ícone;
- **"Ligar o Claude ao CRM…"** no menu do ícone: copia o endereço do conector (`/mcp`), mostra o passo a passo e abre o Claude Desktop (ou a página de download).

## Instalar
1. Abra `CRM-Juridico-Instalador-<versão>.exe`. Sem certificado de assinatura, o Windows avisa "aplicativo desconhecido": clique em **Mais informações → Executar assim mesmo**.
2. Siga o assistente: boas-vindas → Termos de Uso (aceitar) → pasta → instalar → **Executar o CRM Jurídico**. Ele cria o atalho "CRM Jurídico" na área de trabalho e no menu Iniciar, e aparece em Configurações → Aplicativos para desinstalar.
3. Entre no CRM normalmente, com e-mail e senha.

**Atualizar:** não precisa reinstalar. As telas do CRM chegam a cada deploy. O programa em si (desde a 0.3.0) procura versão nova no servidor do CRM a cada 4 h, baixa sozinho e reinicia para aplicar só com a janela escondida no relógio: de madrugada (2h às 5h) ou quando a atualização espera há mais de 24 h. Com a janela aberta, nunca; aí ela entra ao sair pelo ícone ou pelo item **"Reiniciar e atualizar"** do menu do ícone, que mostra também a versão instalada.

**Para quem instalou a 0.1.0 ou a 0.2.x:** a 0.3.0 é a última instalação manual. Ela instala só para o usuário (sem pedir administrador). Se a versão antiga foi instalada "para todos os usuários", desinstale-a antes em Configurações → Aplicativos → CRM Jurídico (as preferências e a configuração da ponte ficam).

**Ponte do TJES:** só liga no computador que tem `%USERPROFILE%\.crm-ponte-escritorio.json` (o do escritório). No ícone perto do relógio aparece "Ponte do TJES: conectada" e a opção "Fazer a ponte do TJES neste computador". Nos outros computadores, o programa é só o CRM.

**Ponte do Obsidian (0.4.0):** só liga onde existe `%USERPROFILE%\.crm-ponte-obsidian.json`. Enquanto a tarefa antiga do Windows "CRM - ponte do Obsidian" estiver rodando, o programa espera ("a tarefa antiga do Windows está cuidando"); desligue a tarefa no Agendador de Tarefas e o programa assume em até 10 min. Uma trava garante que só uma ponte escreve no cofre.

**Iniciar com o Windows:** vem ligado, abrindo escondido perto do relógio. Dá para desligar no menu do ícone.

## Segurança
- A janela só navega no endereço do CRM (https). Links de fora abrem no navegador normal, e só links web (`https`, `mailto`, `tel`). Nunca `file:` nem programas.
- A página roda isolada (`contextIsolation`, `sandbox`, sem `nodeIntegration`). Ela não acessa os arquivos do computador e só ganha notificações, a área de transferência e o **microfone** (só áudio e só vindo do CRM, para o assistente de voz; câmera e localização continuam negadas). Regras em `regras.js` (`permitir`, `conferirPermissao`).
- A ponte é o mesmo código de `scripts/ponte-escritorio/ponte.mjs` (função `rodarPonte`), copiado para o programa na hora de gerar. Ela só encaminha ao TJES.

## Gerar o instalador
```sh
cd desktop
npm install
npm run teste-rapido   # abre, carrega o CRM e fecha (conferência)
npm run instalador     # gera dist/CRM-Juridico-Instalador-<versão>.exe
```
As telas do instalador ficam em `instalador/`: `instalador.nsh` (boas-vindas), `termos.txt` (Termos de Uso, tirados de `public/termos.html`; refaça se os termos mudarem), `lateral.bmp` (164×314) e `topo.bmp` (150×57). Suba a `version` do `package.json` a cada instalador novo.

## Publicar uma versão nova (os programas instalados se atualizam sozinhos)
```sh
npm run instalador
CRM_VPS=<usuário@servidor> CRM_VPS_CHAVE=<chave ssh> npm run publicar
```
Envia o instalador, o blockmap e por último o `latest.yml` para `/home/crmapp/programa-windows` na VPS, que o CRM serve em `/programa-windows/`. Os programas instalados pegam a versão nova em até 4 h (o blockmap faz baixar só o que mudou). Acessos no arquivo local, fora do git.
No terminal do VS Code, rode com `env -u ELECTRON_RUN_AS_NODE` antes do comando (o VS Code define essa variável e o Electron vira Node puro).

## Próximos passos
- Tarefas no próprio computador: OCR de prints e transcrição de áudio (WebAssembly/WebGPU).
- Certificado de assinatura de código, para o Windows não mostrar o aviso.
