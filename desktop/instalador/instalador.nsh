; Páginas do instalador guiado do CRM Jurídico (09/12/2026).
; Incluído pelo electron-builder (build.nsis.include em package.json).

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Bem-vindo ao CRM Jurídico"
  !define MUI_WELCOMEPAGE_TEXT "Este assistente vai instalar o CRM Jurídico do escritório Letícia Barros Advocacia neste computador.$\r$\n$\r$\nO programa abre o sistema numa janela própria, com ícone no menu Iniciar, na área de trabalho e perto do relógio. Os dados continuam no servidor do escritório; para entrar, use o mesmo e-mail e senha do CRM.$\r$\n$\r$\nFeche outras janelas do CRM antes de continuar e clique em Avançar."
  !insertmacro MUI_PAGE_WELCOME
!macroend
