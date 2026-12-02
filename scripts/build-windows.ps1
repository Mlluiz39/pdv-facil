#Requires -Version 5.1
<#
.SYNOPSIS
  Gera o instalador (NSIS) e o executável portátil do PDV Offline.

.DESCRIPTION
  Rode no próprio Windows: é o único jeito de o ícone, o nome do produto e as
  propriedades de versão serem embutidos no .exe (rcedit). Um build feito no
  Linux precisa de Wine para a mesma tarefa.

  A assinatura digital (que remove o aviso do SmartScreen) só acontece se
  houver certificado configurado: CSC_LINK e CSC_KEY_PASSWORD.

.PARAMETER Arch
  Arquitetura alvo: x64 (padrão, cobre Windows 10/11 x64 e Windows 11 ARM por
  emulação) ou arm64 (nativo em Windows on ARM).

.PARAMETER SkipInstall
  Pula o "npm ci" (use quando node_modules já está atualizado).

.EXAMPLE
  .\scripts\build-windows.ps1
  .\scripts\build-windows.ps1 -Arch arm64 -SkipInstall
#>
[CmdletBinding()]
param(
  [ValidateSet('x64', 'arm64')]
  [string]$Arch = 'x64',
  [switch]$SkipInstall
)

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

function Assert-Command([string]$Name, [string]$Hint) {
  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
    throw "Comando '$Name' nao encontrado. $Hint"
  }
}

Assert-Command 'node' 'Instale o Node.js 24 LTS: https://nodejs.org'
Assert-Command 'npm' 'O npm acompanha o Node.js.'

$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
Write-Host "PDV Offline $version - build Windows $Arch" -ForegroundColor Cyan
Write-Host "Node $(node --version) / npm $(npm --version)"

if (-not $SkipInstall) {
  Write-Host "`n-> npm ci" -ForegroundColor Cyan
  npm ci
}

# Os icones sao versionados; regenerar e opcional e exige Python.
if (Get-Command python3 -ErrorAction SilentlyContinue) {
  Write-Host "`n-> regenerando icones (npm run icons)" -ForegroundColor Cyan
  npm run icons
} else {
  Write-Host "`n-> Python 3 ausente: usando os icones versionados em build/" -ForegroundColor Yellow
}

Write-Host "`n-> electron-builder" -ForegroundColor Cyan
npx electron-builder --win nsis portable "--$Arch" --publish never
if ($LASTEXITCODE -ne 0) { throw "electron-builder falhou (codigo $LASTEXITCODE)." }

$exes = Get-ChildItem dist -Filter *.exe -ErrorAction SilentlyContinue
if (-not $exes) { throw 'Nenhum .exe gerado em dist.' }

Write-Host "`nArtefatos em dist\:" -ForegroundColor Green
$exes | ForEach-Object {
  $hash = (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower()
  '{0,-46} {1,9:N1} MB  sha256 {2}' -f $_.Name, ($_.Length / 1MB), $hash
}

Write-Host @"

Proximo passo: copie o .exe para a maquina de destino e execute.
Sem certificado de assinatura, o SmartScreen mostra "O Windows protegeu o
computador" na primeira execucao: clique em "Mais informacoes" e depois em
"Executar assim mesmo". O aplicativo nao acessa a internet.
"@ -ForegroundColor Yellow