# Build para Windows — gerar o instalador que roda em qualquer máquina

Este documento responde duas perguntas práticas: **qual arquivo eu mando para a loja?**
e **como esse arquivo é gerado sem depender da máquina de desenvolvimento?**

---

## 1. Resposta curta

O instalador `PDV-Offline-<versão>-x64.exe` cobre praticamente qualquer máquina
Windows em uso hoje:

| Máquina de destino | Roda? | Como |
|---|:--:|---|
| Windows 11 x64 | ✅ | build `x64` (padrão) |
| Windows 10 x64 | ✅ | build `x64` (padrão) |
| Windows 11 ARM64 (Snapdragon, Surface) | ✅ | build `x64`, rodando em emulação |
| Windows 11 ARM64, nativo | ✅ | build `arm64` (opcional, mais leve/rápido) |
| Windows 10 ARM64 | ⚠️ | só emula x86 — use o build `arm64` |
| Windows 7 / 8 / 8.1 | ❌ | Electron 44+ exige Windows 10 |
| Windows 32 bits (x86) | ❌ | Electron 44 removeu os binários `ia32` |

Consequências diretas:

- **Não existe build para Windows 7/8/8.1 nem 32 bits.** Reativar isso exigiria
  descer para o Electron 43 (fim de vida em janeiro/2027) — não vale a pena para
  um sistema que precisa ser mantido.
- **Um único instalador x64 já atende todo mundo** porque o Windows 11 ARM roda
  programas x64 por emulação. O build `arm64` é um extra de desempenho.

Referências: [plataformas suportadas pelo Electron](https://github.com/electron/electron/blob/v45.6.0/README.md)
e [Electron 44 removeu 32 bits](https://github.com/electron/electron/pull/51816).

---

## 2. Por que o build tem que rodar no Windows

O `electron-builder` aplica no `.exe` o ícone, o nome do produto, a versão e a
descrição usando o `rcedit`, que só funciona nativamente no Windows (no Linux,
via Wine). Sem essa etapa o executável fica com o ícone padrão do Electron e
aparece como *Electron* no Explorer e no Gerenciador de Tarefas.

Essa etapa já foi desligada no passado (`signAndEditExecutable: false`). Agora
está ligada de novo, então:

- build no **Windows**: ícone e propriedades embutidos, sem dependências extras;
- build no **Linux**: precisa de Wine (o `scripts/build-windows.sh` cuida disso);
- `npm run pack:win` / `./scripts/build-windows.sh --dir` (pasta `win-unpacked`, só para conferir): funciona sem Wine,
  apenas sem o ícone embutido.

---

## 3. Como gerar

### 3.1 No Windows (recomendado)

```powershell
npm ci                 # instala Electron + electron-builder
npm run dist:win       # instalador + portátil x64
npm run dist:win:arm64 # instalador + portátil ARM64 (opcional)
```

Ou, com verificação de pré-requisitos e checksums:

```powershell
.\scripts\build-windows.ps1
.\scripts\build-windows.ps1 -Arch arm64 -SkipInstall
```

Saída em `dist\`:

| Arquivo | Para que serve |
|---|---|
| `PDV-Offline-<versão>-x64.exe` | instalador NSIS (assistente: escolhe usuário ou máquina) |
| `PDV-Offline-Portatil-<versão>-x64.exe` | executável único, sem instalar, dados ao lado |
| `PDV-Offline-<versão>-arm64.exe` | instalador nativo para Windows on ARM |
| `PDV-Offline-Portatil-<versão>-arm64.exe` | portátil nativo para Windows on ARM |

### 3.2 No Linux/macOS (Wine)

```bash
npm ci
./scripts/build-windows.sh          # instalador + portátil
./scripts/build-windows.sh --dir    # só win-unpacked, sem Wine
```

O script usa um Wine portátil se não houver Wine no sistema (variável
`WINE_PORTABLE_DIR`). O resultado é funcional, mas o build no Windows é o
caminho oficial.

### 3.3 No GitHub Actions (sem depender da sua máquina)

O workflow `.github/workflows/build-windows.yml` roda em `windows-latest`:

- **manual**: aba *Actions* → *Build Windows* → *Run workflow* (artefatos ficam
  disponíveis no fim da execução, por 90 dias);
- **a cada push na `main`**: compila x64 e ARM64 só como verificação, sem publicar;
- **por tag**: `git tag v1.2.2 && git push origin v1.2.2` publica uma Release com
  os quatro arquivos e os `SHA256SUMS-*.txt`.

Antes de compilar, o workflow roda `npm test` em Ubuntu — build quebrado por
teste vermelho não gera instalador.

---

## 4. Assinatura digital e o aviso do SmartScreen

Um `.exe` baixado da internet ganha a marca *Mark of the Web*; sem assinatura, o
Windows exibe **"O Windows protegeu o computador"** no primeiro duplo clique.
Isso **não é vírus**: é o SmartScreen sem reputação do arquivo.

**Sem certificado (situação atual):** oriente o cliente a clicar em
*Mais informações → Executar assim mesmo*. O aviso aparece só na instalação — o
app já instalado abre pelo atalho sem aviso. Antivírus de terceiros podem
bloquear o instalador; nesse caso é possível [enviar o arquivo à Microsoft](https://www.microsoft.com/en-us/wdsi/filesubmission)
para análise.

**Com certificado:** o executável passa a mostrar o nome do publicador. As opções
realistas em 2026:

| Opção | Custo aproximado | Observações |
|---|---|---|
| [Azure Artifact Signing](https://learn.microsoft.com/azure/trusted-signing/) (ex-Trusted Signing) | ~US$ 10/mês | assinatura em nuvem, sem token físico; exige 3 anos de histórico fiscal verificável da empresa |
| Certificado OV (Sectigo, DigiCert, SSL.com…) | ~US$ 100–400/ano | exige token físico ou HSM em nuvem; reputação cresce com o volume de downloads |
| Certificado EV | mais caro | historicamente dava reputação imediata; a Microsoft não garante mais esse efeito |

Referência oficial: [SmartScreen reputation for Windows app developers](https://learn.microsoft.com/windows/apps/package-and-deploy/smartscreen-reputation).

Para assinar, configure os secrets do repositório e o workflow já usa:

```text
CSC_LINK          # certificado .pfx em base64, ou URL/secret do Azure Key Vault
CSC_KEY_PASSWORD  # senha do .pfx
```

Em build local, as mesmas variáveis de ambiente funcionam no PowerShell.

---

## 5. Instalação na máquina de destino

O instalador é **assistente** (`oneClick: false`) e pergunta o modo:

| Modo | Onde instala | Precisa de administrador? |
|---|---|---|
| Só para mim (padrão) | `%LOCALAPPDATA%\Programs\PDV Offline` | não |
| Para todos os usuários | `C:\Program Files\PDV Offline` | sim |

Os dados ficam sempre no perfil do usuário que usa o PDV:

```text
%APPDATA%\PDV Offline\data\pdv.db
```

O modo portátil grava em `<pasta do .exe>\data\`. Nesse caso **não deixe o
executável em pasta somente leitura** (`Program Files`, CD, unidade de rede sem
permissão de escrita) — o banco não poderia ser criado.

Instalar uma versão nova por cima da anterior **preserva os dados**, e
desinstalar **não apaga** o banco (`deleteAppDataOnUninstall: false`).

---

## 6. O que não é necessário na máquina de destino

| Item | Necessário? |
|---|:--:|
| Node.js / npm | ❌ |
| .NET Framework / Visual C++ Redistributable | ❌ |
| SQL Server, MySQL, Docker | ❌ (SQLite fica dentro do app) |
| Internet | ❌ |
| Permissão de administrador | ❌ no modo "só para mim" |
| Leitor de código de barras | opcional (USB/HID, funciona como teclado) |

---

## 7. Checklist de aceite em máquina limpa

Faça isso em uma VM ou em um Windows recém-instalado, **sem Node instalado**:

1. Copiar o `.exe` por pendrive e executar.
2. Passar pelo SmartScreen (*Mais informações → Executar assim mesmo*).
3. Instalar no modo "só para mim", sem credenciais de administrador.
4. Abrir pelo atalho da área de trabalho; entrar com `admin` / `admin`.
5. Abrir caixa, registrar uma venda, finalizar e imprimir o comprovante.
6. Fechar o app, reiniciar a máquina, abrir de novo: a venda continua lá.
7. Configurações → *Banco de dados local*: conferir caminho do banco e tamanho.
8. Desinstalar e reinstalar: os dados devem continuar em `%APPDATA%`.

Se o passo 6 falhar, verifique se o antivírus colocou o banco em quarentena.

---

## 8. Problemas comuns

| Sintoma | Causa provável | Ação |
|---|---|---|
| "O Windows protegeu o computador" | SmartScreen, app sem assinatura | *Mais informações → Executar assim mesmo* |
| "Este aplicativo foi bloqueado por política" | Smart App Control / política da empresa | precisa de assinatura ou liberação pelo administrador |
| Instalador não abre | máquina Windows 7/8 ou 32 bits | não suportado pelo Electron 45 |
| Antivírus apaga o instalador | falso positivo em NSIS sem assinatura | restaurar e enviar para análise da Microsoft |
| Portátil abre e fecha na primeira execução | pasta do `.exe` sem permissão de escrita | mover para uma pasta do usuário |
| `npm run dist:win` falha no Linux | Wine ausente | usar `scripts/build-windows.sh` |
| Ícone aparece como Electron no `.exe` | build feito fora do Windows ou sem Wine | gerar no Windows (ou instalar Wine) |