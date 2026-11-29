# CRM Jurídico para Windows

Programa instalável do CRM (Electron). Ele faz três coisas:
- abre o CRM numa janela própria, com ícone no menu Iniciar e na área de trabalho;
- fica perto do relógio: fechar a janela só esconde, e "Sair" encerra;
- **no computador do escritório**, faz a ponte do TJES, mostrando o estado dela no ícone.

## Instalar
1. Abra `CRM Jurídico Setup 0.1.0.exe`. Sem certificado de assinatura, o Windows avisa "aplicativo desconhecido": clique em **Mais informações → Executar assim mesmo**.
2. Escolha a pasta, ou deixe a sugerida, e conclua. Ele cria o atalho "CRM Jurídico".
3. Entre no CRM normalmente, com e-mail e senha.

**Ponte do TJES:** só liga no computador que tem `%USERPROFILE%\.crm-ponte-escritorio.json` (o do escritório). No ícone perto do relógio aparece "Ponte do TJES: conectada" e a opção "Fazer a ponte do TJES neste computador". Nos outros computadores, o programa é só o CRM.

**Iniciar com o Windows:** vem ligado, abrindo escondido perto do relógio. Dá para desligar no menu do ícone.

## Segurança
- A janela só navega no endereço do CRM (https). Links de fora abrem no navegador normal, e só links web (`https`, `mailto`, `tel`). Nunca `file:` nem programas.
- A página roda isolada (`contextIsolation`, `sandbox`, sem `nodeIntegration`). Ela não acessa os arquivos do computador e só ganha notificações e a área de transferência.
- A ponte é o mesmo código de `scripts/ponte-escritorio/ponte.mjs` (função `rodarPonte`), copiado para o programa na hora de gerar. Ela só encaminha ao TJES.

## Gerar o instalador
```sh
cd desktop
npm install
npm run teste-rapido   # abre, carrega o CRM e fecha (conferência)
npm run instalador     # gera dist/CRM Jurídico Setup <versão>.exe
```
No terminal do VS Code, rode com `env -u ELECTRON_RUN_AS_NODE` antes do comando (o VS Code define essa variável e o Electron vira Node puro).

## Próximos passos
- Ponte do Obsidian dentro do programa (hoje é a tarefa "CRM - ponte do Obsidian").
- Atualização automática do programa.
- Configurar a extensão do Claude a partir do programa.
- Tarefas no próprio computador: OCR de prints e transcrição de áudio (WebAssembly/WebGPU).
- Certificado de assinatura de código, para o Windows não mostrar o aviso.
