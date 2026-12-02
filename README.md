# PDV Offline — Windows 11 (v1.2.2)

[![Repositório](https://img.shields.io/badge/GitHub-Mlluiz39%2Fpdv--facil-181717?logo=github)](https://github.com/Mlluiz39/pdv-facil)
[![Baixar](https://img.shields.io/badge/Baixar-instalador%20v1.2.2-d9622b)](https://github.com/Mlluiz39/pdv-facil/releases/latest)

**Baixar:** [PDV-Offline-1.2.2-x64.exe](https://github.com/Mlluiz39/pdv-facil/releases/download/v1.2.2/PDV-Offline-1.2.2-x64.exe) (instalador) · [PDV-Offline-Portatil-1.2.2-x64.exe](https://github.com/Mlluiz39/pdv-facil/releases/download/v1.2.2/PDV-Offline-Portatil-1.2.2-x64.exe) (portátil)

Sistema de ponto de venda **100% local** para Windows 11: vendas, caixa, estoque, clientes, usuários, histórico, relatórios e comprovante em bobina de 80 mm.
Aplicativo desktop (Electron) com **banco SQLite na própria máquina** — não precisa de internet, servidor, Docker ou conta em nuvem.

O visual segue a referência de design em `~/Downloads/apresentacao_sistema_pdv.html`: fundo creme quente (`#f7f2ea`), cartões brancos arredondados, terracota (`#d9622b`) como cor de ação, verde (`#1f7a4d`) para confirmações e chips pastel por categoria.

---

## 1. Como instalar no Windows 11

> **Compatibilidade:** Windows 10 e Windows 11, 64 bits. No Windows 11 ARM o `.exe` x64 roda em emulação (ou use o build `arm64`). Windows 7/8/8.1 e Windows 32 bits **não** são suportados pelo Electron 45. A máquina de destino não precisa de Node, .NET, Visual C++ nem banco de dados instalado. Detalhes em [BUILD.md](BUILD.md).

### Opção A — Instalador (recomendado)

1. Copie `dist/PDV-Offline-1.2.2-x64.exe` para o Windows.
2. Execute e conclua a instalação (não exige administrador; instala no perfil do usuário).
3. Abra pelo atalho **PDV Offline** na área de trabalho ou no menu Iniciar.

Os dados ficam em:

```
%APPDATA%\PDV Offline\data\pdv.db
```

### Opção B — Portátil (pendrive / sem instalar)

1. Copie `dist/PDV-Offline-Portatil-1.2.2-x64.exe` para a pasta desejada (ou pendrive).
2. Execute. Na primeira vez o app cria uma pasta `data\` **ao lado do executável**, com o banco dentro.

Assim o PDV inteiro (programa + dados) viaja junto e pode ser copiado para outra máquina.

> Ao trocar de máquina, copie a pasta `data\` inteira — ela contém o banco e o log do SQLite.

> **Aviso do Windows (SmartScreen):** o instalador não é assinado digitalmente (não há certificado de code signing nesta build). Na primeira execução o Windows pode exibir *"O Windows protegeu o computador"* — clique em **Mais informações → Executar assim mesmo**. O aplicativo não acessa a internet.

### Primeiro acesso

| Usuário | Senha | Perfil |
|---|---|---|
| `admin` | `admin` | Administrador |
| `operador` | `1234` | Operador |

**Troque as duas senhas no primeiro dia**: clique no seu nome (barra lateral) → *Trocar minha senha*.

O banco já vem com um catálogo de demonstração (32 produtos com código de barras válido, 7 categorias, 5 clientes) para o sistema poder ser testado de imediato.
Para começar do zero: *Configurações → Banco de dados local → Limpar dados* (digite `APAGAR`; um backup é gerado antes).

---

## 2. Rotina de operação

1. **Abrir o caixa** (`Caixa → Abrir caixa`) informando o fundo de troco.
2. **Vender** (`Frente de caixa`): escaneie o código de barras ou digite o nome, ajuste quantidades, aplique desconto e finalize.
3. **Fechar o caixa** (`Caixa → Fechar caixa`): digite o valor contado na gaveta e o sistema mostra sobra ou falta.

Sangrias e suprimentos ficam registrados com motivo, usuário, data e hora. O saldo esperado é sempre calculado a partir das movimentações:

```
saldo esperado = fundo de troco + vendas em dinheiro + suprimentos − sangrias − cancelamentos
```

### Perfis de acesso

| Ação | Administrador | Operador |
|---|:--:|:--:|
| Registrar vendas, vincular clientes | ✅ | ✅ |
| Abrir / movimentar / fechar caixa | ✅ | ✅ |
| Cadastrar e editar clientes | ✅ | ✅ |
| Consultar produtos, histórico e relatórios | ✅ | ✅ |
| Cadastrar/editar produtos e ajustar estoque | ✅ | — |
| Cancelar venda | ✅ | — |
| Gerenciar usuários e configurações | ✅ | — |
| Exportar CSV, backup e limpeza do banco | ✅ | — |

O cancelamento só é permitido **enquanto o caixa da venda estiver aberto**, com motivo obrigatório, devolução do estoque e estorno no caixa — tudo registrado em auditoria.

---

## 3. Atalhos de teclado

| Tecla | Ação |
|---|---|
| `F1` | Painel |
| `F2` | Frente de caixa (foca a busca) |
| `F3` | Caixa |
| `F4` | Finalizar a venda em andamento |
| `F5` | Histórico de vendas |
| `F6` / `F7` | Produtos / Clientes |
| `F8` / `F9` | Relatórios / Configurações |
| `F11` | Tela cheia |
| `Ctrl + P` | Imprimir |
| `Esc` | Fechar diálogo |
| `Enter` (com leitor) | Adiciona o produto lido na venda ou abre o cadastro |

Na frente de caixa: `Enter` na busca adiciona o primeiro resultado (ou o código de barras exato), `+`/`−` ajustam a quantidade pelo seletor e `Ctrl + Enter` também finaliza.

---

## 4. Leitor de código de barras (USB)

Leitores USB de código de barras (EAN-13, Code-128, QR com leitor 2D, etiquetas internas) funcionam **sem driver**: eles se comportam como um teclado — "digitam" o código e enviam Enter. O PDV já está preparado para isso.

**Configuração recomendada no leitor** (feita pelos códigos de configuração que vêm no manual do aparelho):

| Ajuste | Valor |
|---|---|
| Modo | Keyboard wedge / HID (padrão de fábrica) |
| Sufixo (suffix) | `Enter` / `CR` — obrigatório |
| Prefixo | nenhum |
| Layout de teclado | ABNT2 / pt-BR (o mesmo do Windows) |
| Enter após leitura | ativado |

### Dois caminhos de uso

**1. Cadastrar o que já existe na loja (Produtos → F6)**

No topo da tela existe o cartão **“Cadastro rápido com leitor”**:

1. Clique em **Focar leitura** (ou dentro do campo).
2. Passe o leitor no produto.
3. Se o código é novo, o formulário abre **com o código já preenchido** — digite nome, preço e quantidade, salve.
4. Depois de salvar, o foco volta para o campo de leitura: **passe para o próximo produto e repita**.

Se o código já estiver no catálogo, o produto existente abre para edição (não duplica).
Códigos aceitos: **6 a 64 caracteres** (números, letras, `-`, `.` e `_`).

> Se a loja tem centenas de itens, dá para cadastrar em bloco: passe o leitor, digite nome e preço, Enter no preço e grave — são ~5 segundos por produto. Produtos também podem ser exportados em CSV (Produtos → Exportar CSV) para você manter a lista organizada.

**2. Cadastrar no meio da venda (Frente de caixa → F2)**

1. Escaneie o produto no campo de busca.
2. Se o código já existe: o item entra no carrinho na hora.
3. Se **não** existe: o sistema avisa e (para administradores) oferece **“Cadastrar e adicionar”** — preencha nome/preço/estoque e o produto é criado e já entra na venda.

### Regras e limites

- **Perfil Operador** pode vender com leitor, mas **não cadastra produtos** (a criação é restrita ao Administrador). Se quiser liberar para operadores, é a única regra que precisa ser alterada no serviço `src/services/products.js`.
- Códigos duplicados são recusados com mensagem clara (`O código ... já está cadastrado para "..."`).
- O mesmo código pode ser digitado à mão no campo de busca (útil quando a etiqueta está danificada).
- Se o leitor estiver enviando o código “picado” (sem Enter no final), o campo de busca também aceita digitar `Enter` manualmente ao final.

---

## 5. O que dá (e o que não dá) para tirar de um código de barras

Um código de barras de varejo (EAN-13) carrega **apenas o GTIN — o identificador do produto**:

```
789 10003 15507
└──┘ └───────┘ └─┘
país  item       dígito verificador
```

| Informação | Existe no código? | Como o sistema trata |
|---|---|---|
| Identificador do produto (GTIN) | **Sim** | chave do cadastro e da venda |
| Dígito verificador | **Sim** | validado a cada leitura; evita erro de digitação/etiqueta danificada |
| País de registro (prefixo GS1) | **Sim** (ex.: `789`/`790` = Brasil) | exibido como etiqueta no cadastro |
| Faixa de uso (loja/balança, cupom, livro, caixa) | **Sim** (faixas 02x, 2xx, 981-984, 978-979, GTIN-14) | avisa o operador o que é o código |
| Nome do produto | **Não** | digitado no cadastro (ou importado/consultado) |
| Preço | **Não — nunca** | é decisão da loja (gôndola + sistema) |
| Peso/validade/lote | **Só** em etiquetas de balança/interno, com o layout do seu equipamento | detectado como “uso interno da loja” |

Ou seja: o código **poupa digitação do identificador**, mas não entrega nome nem preço. O que o sistema faz com isso hoje:

1. **Valida na hora** — ao escanear/digitar no cadastro, aparece `EAN-13 • Brasil • válido`; se o dígito não fecha, mostra `dígito verificador inválido` e pede confirmação antes de gravar (etiqueta danificada / erro de leitura).
2. **Explica o tipo de etiqueta** — `uso interno da loja (200–299)`, `peso variável`, `cupom`, `ISBN (livro)`, `GTIN-14 (caixa/fardo)`. Cupom e código de caixa são recusados na venda com mensagem clara.
3. **Cadastro em sequência** — escaneou → nome → Enter → preço → Enter → foco volta ao leitor.
4. **Cadastro direto na venda** — código desconhecido abre o formulário já preenchido e o item entra no carrinho.

### De onde viria nome e preço, se você quiser automatizar

Isso **não está no código**: vem de uma base de dados. Opções reais:

| Fonte | O que entrega | Observação |
|---|---|---|
| Sua planilha/fornecedor (XML da NF-e) | nome, preço de compra, unidade, quantidade | melhor caminho para carga inicial; posso implementar importação de XML/CSV |
| GS1 Brasil — Consulta GTIN / GEPIR | empresa fabricante (razão social) | exige cadastro/consulta junto à GS1; não traz nome comercial nem preço |
| Bases comerciais (Cosmos/Bluesoft, EAN-Search) | nome, marca, categoria, às vezes preço de referência | APIs pagas, exigem token e **internet** |
| Open Food Facts (grátis, aberta) | nome, marca, quantidade, categoria de alimentos | boa cobertura em produtos industrializados; **exige internet** |

O PDV foi feito para funcionar **offline** (nada de internet por padrão). Se quiser, eu adiciono uma **consulta opcional** — botão “Buscar nome pela internet” no cadastro, desligada por padrão, com aviso e cache local — ou uma **importação de planilha/XML da nota fiscal** para carregar o catálogo de uma vez. As duas coisas são offline-friendly (a importação é 100% local).

---

## 6. Comprovante (impressora térmica 80 mm)

- Modelo **não fiscal**, com dados da loja, itens, totais, pagamento, troco, operador e cliente.
- Botão **Imprimir** abre a janela do Windows já com layout de bobina 80 mm (`@page size: 80mm auto`).
- Na janela de impressão escolha a impressora térmica (EPSON, Daruma, Elgin, Bematech), papel **80 mm** e escala **100%**.
- Reimpressão: *Histórico → clique na venda → Imprimir comprovante*.

Ajuste nome da loja, CNPJ, endereço, telefone, slogan e mensagem de rodapé em **Configurações → Dados da loja / Comprovante**.

---

## 7. Relatórios e exportação

- **Painel**: vendas do dia e do mês, ticket médio, últimos 7 dias, formas de pagamento, produtos mais vendidos e alertas de estoque baixo.
- **Relatórios**: faturamento, ticket médio, lucro estimado (com base no custo), descontos, cancelamentos, série diária, mix de pagamentos, desempenho por operador, produtos vendidos com lucro, melhores clientes e movimentação de estoque.
- **Exportar CSV**: vendas (por período), produtos e caixas — arquivos abertos no Excel com `;` e acentuação correta.

---

## 8. Backup e segurança dos dados

- **Backup**: *Configurações → Banco de dados local → Fazer backup* gera uma cópia consistente (`VACUUM INTO`).
- Guarde o arquivo fora da máquina (pendrive/nuvem). Também é possível copiar `data\pdv.db` com o app fechado.
- O banco usa `journal_mode=WAL` e `synchronous=FULL`: uma venda só é confirmada depois de gravada em disco.
- Senhas são guardadas com **scrypt** e salt individual; nunca saem do banco local. A interface não tem acesso a Node, sistema de arquivos ou SQL — só a métodos IPC autorizados.
- Toda movimentação de estoque e cancelamento registra usuário, data/hora e motivo (tabela `audit_log`).

---

## 9. Arquitetura do projeto

```
electron/            processo principal (janela, IPC, protocolo app://, backup, CSV)
  main.js            lifecycle, banco, hooks de impressão/backup, menu e atalhos
  preload.js         ponte segura (contextBridge) — única API exposta à interface
src/
  db/                conexão SQLite (node:sqlite), migrações versionadas, seeds
  services/          regras de negócio: auth, products, customers, cash, sales, reports, settings
  util/              dinheiro (centavos), datas locais, senhas (scrypt), constantes
ui/                  interface (HTML/CSS/JS módulos ES, sem build step)
  css/               tokens (paleta do design), base, componentes, layout, impressão
  js/views/          telas: login, painel, venda, caixa, histórico, produtos, clientes,
                     usuários, relatórios, configurações, comprovante
scripts/             ícones, verificação de sintaxe, probe CDP e teste e2e
tests/               testes de integração dos serviços (node:test)
data/                banco local criado em tempo de execução (não versionado)
```

Decisões técnicas relevantes:

- **SQLite nativo do Node 24** (`node:sqlite`) — nenhum módulo nativo para compilar, o que torna o empacotamento para Windows simples e estável.
- **Dinheiro em centavos (INTEGER)** em todo o sistema, evitando erro de arredondamento.
- **Venda transacional**: venda, itens, baixa de estoque e movimentação de caixa entram juntos ou não entram.
- **Histórico imutável**: cada item de venda guarda nome/preço/custo do momento da venda.
- **Interface sem framework** (módulos ES + helpers de DOM): carrega instantâneo, funciona offline e é fácil de manter.
- **Origem `app://pdv/`** servida pelo processo principal com CSP restritiva; nada remoto é carregado.

---

## 10. Publicação no GitHub

O código-fonte vive no repositório. **Os instaladores não ficam no Git** (cada `.exe` tem ~110 MB e o GitHub limita arquivos a 100 MB): publique-os como *Release* no GitHub ou distribua pelo pendrive/Google Drive.

```bash
git clone git@github.com:Mlluiz39/pdv-facil.git
cd pdv-facil
npm install
npm run dist:win     # gera os .exe em dist/ (recomendado: rodar no Windows)
```

Os instaladores desta versão já estão publicados em
**https://github.com/Mlluiz39/pdv-facil/releases/tag/v1.2.2**.

Para publicar uma nova versão:

```bash
npm run dist:win
gh release create v1.3.0 dist/PDV-Offline-1.3.0-x64.exe dist/PDV-Offline-Portatil-1.3.0-x64.exe \
  --title "PDV Offline 1.3.0" --notes "descreva as mudanças"
```

Alternativa sem depender da sua máquina: `git tag v1.3.0 && git push origin v1.3.0` — o workflow `.github/workflows/build-windows.yml` compila x64 e ARM64 no Windows e publica a Release com os checksums.

## 11. Desenvolvimento

```bash
npm install          # dependências (Electron + electron-builder)
npm start            # roda o app em modo desenvolvimento
npm test             # testes de integração dos serviços (19 testes)
npm run test:ui      # teste ponta a ponta da interface (precisa do app com CDP)
npm run check        # verifica sintaxe de todos os módulos JS
npm run icons        # regenera os ícones PNG (script Python sem dependências)
npm run dist:win     # gera instalador NSIS + executável portátil em dist/
```

Para rodar o teste de interface:

```bash
# terminal 1 — app com DevTools Protocol aberto
DISPLAY=:1 ./scripts/dev-app.sh --fresh     # Linux; no Windows: npm run dev

# terminal 2
npm run test:ui
```

O teste e2e (`scripts/e2e.mjs`) percorre login, painel, abertura de caixa, venda completa com desconto e troco, histórico, comprovante, cadastro de produto/cliente/usuário, ajuste de estoque, cancelamento, fechamento de caixa e checagens de layout (overflow, alvo de clique WCAG, erros de console).

### Gerar o instalador com ícone personalizado

O `.exe` recebe ícone, nome do produto e propriedades de versão pelo `rcedit`, que roda nativamente no Windows (no Linux, via Wine). O caminho oficial é compilar no Windows — localmente ou pelo workflow do GitHub Actions:

```powershell
npm ci
npm run dist:win        # x64: instalador + portátil
npm run dist:win:arm64  # opcional: Windows on ARM nativo
```

Compatibilidade, assinatura digital e checklist de instalação em máquina limpa: [BUILD.md](BUILD.md).

---

## 12. Fidelidade ao layout de referência (medido, não "no olho")

O PDF `Apresentação • PDV Offline.pdf` é uma apresentação impressa: as telas entram nele como **imagens**, então não há código para copiar. A reconstrução foi feita por **medição programática** dessas imagens (paleta, posições, tamanhos, vãos, alturas de texto) e cada medida foi aplicada no CSS e conferida no app renderizado em 1366×900.

Scripts usados (todos no repositório):

| Script | Função |
|---|---|
| `scripts/analyze-screen.py` | mapa de cores da tela em grade legível |
| `scripts/segment-screen.py` | segmenta cartões/barras e lista posições e tamanhos |
| `scripts/measure-ui.py` | mede barra superior, menu, margens e altura de texto |
| `scripts/compare-screens.py` | compara referência × app célula a célula (concordância %) |
| `scripts/capture-screen.mjs` | captura a tela do app em viewport exato |
| `scripts/measure-app.mjs` | mede o app renderizado e compara com a referência |

### Medidas da referência × app

| Medida | Referência | App | Δ |
|---|---|---|---|
| Altura da barra superior | 78 px | 78 px | 0 |
| Largura útil do conteúdo | 1230 px | 1230 px | 0 |
| Margem esquerda | 69 px | 69 px | 0 |
| Cartão de indicador | 183 × 288 px | 183 × 288 px | 0 |
| Bloco pastel interno | 162 px | 162 px | 0 |
| Vão entre cartões | 15 px | 15 px | 0 |
| Coluna lateral direita | 429 px | 429 px | 0 |
| Coluna esquerda (venda) | 705 px | 705 px | 0 |
| Coluna direita (venda) | 504 px | 504 px | 0 |
| Vão entre colunas (venda) | 20 px | 20 px | 0 |

Concordância estrutural célula a célula (grade de 96×64): **~57%**, com todas as famílias de cor dentro de ±10% da referência. Reproduza com:

```bash
node scripts/capture-screen.mjs dashboard /tmp/meu-painel.png 1366 900
python3 scripts/compare-screens.py ~/Downloads/00_be49b710.png /tmp/meu-painel.png
node scripts/measure-app.mjs 1366 900
```

### O que é fiel e o que não é

**Fiel (medido e aplicado):** navegação em barra superior (sem menu lateral), alturas, margens, grade de 4 colunas, tamanho dos cartões, coluna lateral, duas colunas da venda, paleta (creme `#f7f2ea`, branco, terracota `#d9622b`, verde `#1f7a4d`), sequência de tons pastel dos indicadores, ícones em SVG de traço, cantos e sombras suaves.

**Não recuperável a partir de uma imagem (limite físico do PDF):** o texto literal de cada botão, o formato exato dos ícones originais, a família tipográfica exata e os estados de hover/foco. Nesses pontos foi usada a nomenclatura da própria apresentação ("Frente de caixa", "Controle operacional", "Gestão do negócio") e linguagem simples, adequada a quem tem pouca familiaridade com computadores.

> Se o projeto original dessas telas existir (HTML/React/Figma), dá para portar 1:1 — inclusive textos e ícones — substituindo o CSS medido pelo CSS de origem.

---

## 13. Verificação desta build

| Verificação | Resultado |
|---|---|
| Testes de integração e utilitários (`npm test`) | 35/35 |
| Teste ponta a ponta da interface, modo desenvolvimento (`npm run test:ui`) | 38/38 |
| Medidas da interface × referência (10 medidas) | 10/10 dentro da tolerância |
| Sintaxe de todos os módulos JS (`npm run check`) | 43/43 |
| Paleta renderizada vs. referência (`#f7f2ea`, `#ffffff`, terracota, chips pastel) | compatível |

O teste e2e percorre: login, painel, abertura de caixa, venda com desconto e troco, histórico, comprovante 80 mm, cadastro de produto/cliente/usuário, cadastro rápido pelo leitor (código novo e repetido), cadastro de código lido durante a venda, ajuste de estoque auditado, cancelamento com motivo, fechamento de caixa e checagens de layout (overflow horizontal, alvo mínimo WCAG de 24 px, erros de console).

## 14. Observações e limites

- O comprovante é **não fiscal** (sem integração SEFAZ/NFC-e).
- O sistema é **monousuário por instalação**: um banco, uma máquina. Para várias lojas, use uma cópia por loja.
- Leitor de código de barras funciona como teclado (USB/HID), sem driver.
- A licença da fonte Inter (SIL Open Font License) está em `ui/assets/fonts/` — redistribuição permitida mantendo o aviso.
