; ==========================================================================
; Guia — script do Inno Setup para gerar Guia-Setup.exe (Windows)
; --------------------------------------------------------------------------
; Como compilar (num PC Windows, uma vez):
;   1. Instale o Inno Setup 6 (grátis): https://jrsoftware.org/isinfo.php
;   2. Na pasta do projeto, rode: npm run build
;   3. Abra este arquivo no Inno Setup e clique em Compile (F9).
;   4. O instalador sai em instalador\saida\Guia-Setup.exe
; O instalador copia o projeto (sem node_modules/output), cria atalho
; "Guia" na Área de Trabalho apontando para iniciar-guia.bat, que na
; primeira execução instala as dependências sozinho.
; Requisito no PC do usuário: Node.js LTS (o .bat avisa e abre o download).
; ==========================================================================
#define AppName "Guia"
#define AppVersion "1.0"
#define AppPublisher "Guia — Tutoriais"

[Setup]
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher={#AppPublisher}
DefaultDirName={autopf}\Guia
DefaultGroupName=Guia
OutputDir=saida
OutputBaseFilename=Guia-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest

[Files]
Source: "..\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs; \
  Excludes: "node_modules\*,server\output\*,.git\*,instalador\saida\*"

[Icons]
Name: "{autodesktop}\Guia"; Filename: "{app}\iniciar-guia.bat"; WorkingDir: "{app}"; Comment: "Crie e leia tutoriais passo a passo"
Name: "{group}\Guia"; Filename: "{app}\iniciar-guia.bat"; WorkingDir: "{app}"

[Run]
Filename: "{app}\iniciar-guia.bat"; Description: "Abrir o Guia agora"; Flags: postinstall nowait skipifsilent
