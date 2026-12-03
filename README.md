# PDV Fácil · caixa simples e offline

Um sistema de **ponto de venda** feito para quem nunca usou um programa de caixa.
A tela principal mostra **fotos dos produtos**, o total fica grande e o pagamento é feito em poucos toques.

<img src="docs/img/vender.png" alt="Tela de venda com produtos, carrinho e botão Receber" width="900">

- Funciona **sem internet**.
- Os dados ficam no seu computador.
- Vende em **dinheiro, Pix, débito e crédito**, com cálculo de troco.
- Abre e fecha caixa, registra retiradas e reforços de troco.
- Cadastra produtos **com foto** (do computador ou imagem pronta).
- Imprime **cupom em bobina de 80 mm**.
- Mostra o resumo do dia, o histórico de vendas e o estoque baixo.

---

## 1. Como abrir o sistema

Você só precisa fazer isso uma vez. Depois é só abrir o atalho/navegador.

### Opção A — Com Docker (mais fácil)

1. Instale o **Docker Desktop** e deixe-o aberto.
2. Abra o terminal na pasta do projeto.

> **Dica no Windows:** abra a pasta do projeto no Explorador de Arquivos, clique na barra de endereço, digite `cmd` e pressione **Enter**. O terminal já abre na pasta certa.

3. Execute:

```bash
docker compose up --build -d
```

4. Abra o navegador em:

**http://localhost:3000**

Pronto. Na primeira vez podem aparecer os dados de demonstração (12 produtos e o usuário administrador).

Para **parar** o sistema:

```bash
docker compose down
```

Os dados continuam salvos na pasta `data`.

> Se aparecer um erro parecido com **“failed to set up container networking”** ou **“port is already allocated”**, a porta 3000 já está sendo usada por outro programa. Feche esse programa (ou outro PDV) e execute novamente. Veja mais em [Problemas comuns](#10-problemas-comuns).

### Opção B — Direto pelo Node.js (sem Docker)

Você precisa do **Node.js 22.13 ou mais novo** (de preferência a versão 22 LTS atualizada).

```bash
node server/index.js
```

ou:

```bash
npm start
```

Depois abra **http://localhost:3000**.

Não é necessário rodar `npm install`: o React e o SQLite usados pelo sistema já estão incluídos ou fazem parte do Node.js.

---

## 2. Primeiro acesso

Na primeira vez, o acesso já vem preenchido:

| Campo | Valor |
|---|---|
| **E-mail** | `admin@pdv.local` |
| **Senha** | `admin123` |

Clique em **Entrar**.

<img src="docs/img/login.png" alt="Tela de login do PDV Fácil" width="420">

> **Importante:** troque a senha padrão. Vá em **Mais → Usuários e senhas**, edite o usuário `Administrador` e defina uma senha só sua.

Na primeira entrada aparece um guia de 4 passos:

<img src="docs/img/boas-vindas.png" alt="Guia de boas-vindas com quatro passos" width="800">

---

## 3. Vender em 4 passos

### Passo 1 — Abra o caixa

Toque em **Caixa** e informe quanto dinheiro você colocou na gaveta para dar troco.
Se não colocou nada, use **Sem troco**.

<img src="docs/img/caixa.png" alt="Tela do caixa aberto" width="900">

### Passo 2 — Toque nos produtos

Na tela **Vender**, toque na **foto** do produto.
Use os botões **−** e **+** no carrinho para mudar a quantidade.

O total aparece grande no canto direito. Para procurar, digite parte do nome — **não precisa colocar acento**.
Se usar leitor de código de barras, basta passar o produto e apertar **Enter**.

<img src="docs/img/vender.png" alt="Produtos com foto e carrinho" width="900">

### Passo 3 — Receba o pagamento

Toque no botão verde **Receber**.
Escolha como o cliente vai pagar:

- **Dinheiro** — digite quanto o cliente entregou e o **troco aparece sozinho**.
- **Pix** — confira no celular se o valor caiu antes de confirmar.
- **Cartão de débito ou crédito** — passe na maquininha e confirme.

<img src="docs/img/pagamento.png" alt="Tela de pagamento em dinheiro com troco calculado" width="650">

### Passo 4 — Imprima o cupom

Depois de confirmar, aparece a tela **Venda concluída**.
Toque em **Imprimir cupom**.

<img src="docs/img/cupom.png" alt="Venda concluída com cupom de 80 mm" width="700">

Na janela de impressão:

1. Escolha a **impressora térmica**.
2. Deixe o papel como **80 mm**.
3. Coloque as margens como **Nenhuma**.
4. Confirme a impressão.

---

## 4. Cadastrar produto com foto

Vá em **Produtos → Adicionar produto**.

1. Toque em **Escolher foto** e selecione uma imagem do computador, **ou** toque em uma das imagens prontas.
2. Digite o **nome**.
3. Digite o **preço de venda**.
4. Informe **quantas unidades** você tem.
5. Toque em **Salvar produto**.

A foto é reduzida automaticamente para o sistema ficar leve.

<img src="docs/img/produtos.png" alt="Lista de produtos com fotos" width="900">

Para mudar a quantidade depois, use o botão **Ajustar** no produto.
Para tirar um produto da venda sem apagar o histórico, desmarque **Produto à venda** em **Editar**.

---

## 5. Abrir e fechar o caixa

### Abrir

Informe o **fundo de troco** (o dinheiro que já está na gaveta). Esse valor **não é uma venda**.

### Fechar

Toque em **Fechar caixa**. O sistema mostra quanto dinheiro **deveria** estar na gaveta.
Conte as notas e moedas, digite o total e confirme.

- Se o valor bater: aparece **“O valor conferiu certinho”**.
- Se sobrar ou faltar: o sistema registra a diferença e mostra em vermelho ou verde.

### Colocar ou tirar dinheiro

- **Colocar dinheiro** (suprimento): quando você coloca mais troco na gaveta.
- **Tirar dinheiro** (sangria): quando leva dinheiro para o cofre ou paga algo.

As duas operações aparecem no histórico do caixa.

---

## 6. Vendas, cancelamento e relatórios

- **Vendas** mostra o que foi vendido em **hoje, ontem, últimos 7 dias ou no mês**.
- Toque em uma venda para abrir o cupom de novo ou imprimir.
- **Cancelar venda**: somente o **Administrador** pode, e somente enquanto o **caixa da venda estiver aberto**. Os produtos voltam automaticamente para o estoque.
- **Mais → Resumo do dia** mostra quanto você vendeu, a média por venda, os produtos que mais venderam e o estoque baixo.
- **Mais → Fluxo de caixa** mostra entradas e saídas de dinheiro por dia.
- **Mais → Relatórios** mostra quanto cada produto rendeu.

---

## 7. Backup pelo navegador (cópia de segurança)

O sistema cria uma cópia de segurança **automaticamente a cada 6 horas** e também **ao fechar o caixa**.
As **30 cópias mais recentes** ficam guardadas na pasta `data/backups`.

### Baixar uma cópia

1. Vá em **Mais → Cópia de segurança**.
2. Toque em **Baixar** no backup desejado.
3. Guarde o arquivo em um **pen drive** ou na **nuvem** (Google Drive, OneDrive etc.).

### Restaurar

1. Na mesma tela, toque em **Restaurar** no backup escolhido.
2. Leia o aviso e confirme.
3. O sistema guarda uma cópia do estado atual antes de substituir os dados.
4. Você volta para a tela de login e entra com a **senha que existia na época do backup**.

<img src="docs/img/backup.png" alt="Tela de cópia de segurança com backups e botões Baixar e Restaurar" width="900">

> O backup inclui **produtos, vendas, clientes, caixa e usuários**. Faça também uma cópia fora do computador para proteger contra defeito no disco.

Para restaurar o arquivo baixado em **outro computador**, copie o arquivo `.db` para a pasta `data/backups` da nova instalação. Ele aparece na lista e pode ser restaurado pela própria tela.

---

## 8. Ajuda dentro do sistema

Sempre que precisar, toque no botão **?** no canto superior direito.
O guia mostra os 4 passos e responde às dúvidas mais comuns.

<img src="docs/img/ajuda.png" alt="Guia de ajuda com quatro passos ilustrados" width="800">

---

## 9. No celular ou tablet

O sistema se adapta à tela. No celular:

- o menu fica **fixo embaixo**, com nomes e ícones;
- ao colocar um produto, aparece uma **barra preta** com o total e o botão **Receber**;
- os botões são maiores para tocar com o dedo.

<img src="docs/img/mobile.png" alt="Tela de venda no celular com barra de carrinho" width="330">

Para abrir o sistema no celular, o computador e o celular precisam estar na **mesma rede Wi‑Fi**.
Use o endereço `http://IP-DO-COMPUTADOR:3000` (por exemplo, `http://192.168.0.10:3000`).

---

## 10. Problemas comuns

### “Fica em Carregando o PDV Fácil…”

O navegador guardou uma versão antiga dos arquivos. Faça um destes:

1. Aperte **Ctrl + F5** (no Mac: **Cmd + Shift + R**).
2. Feche a aba e abra **http://localhost:3000** de novo.
3. Se continuar, abra em uma **janela anônima**.

A versão atual já usa arquivos com número de versão e não deixa mais o navegador guardar a versão antiga.
Se aparecer a tela **“Não foi possível abrir o PDV”**, clique em **Recarregar a página**.

### “Container pdv_app … failed to set up container networking”

A porta **3000** já está ocupada. Faça assim:

1. Pare o que estiver rodando:
   ```bash
   docker compose down
   ```
2. Feche outros programas que usem a porta 3000 (outro PDV, outro servidor).
3. No Windows, para descobrir o programa:
   ```cmd
   netstat -ano | findstr :3000
   ```
4. Rode novamente:
   ```bash
   docker compose up --build -d
   ```

Se preferir, troque a porta no arquivo `docker-compose.yml`:

```yaml
ports:
  - "3001:3000"
```

Depois acesse **http://localhost:3001**.

### “O sistema pede para abrir o caixa”

Isso é normal: primeiro abra o caixa em **Caixa → Abrir caixa**.

### “Não encontro um produto”

- Confira em **Produtos** se ele está **à venda** e se tem estoque.
- Na busca, digite só uma parte do nome. Acentos não atrapalham.

### “Como dou desconto?”

Na tela **Vender**, toque em **Dar desconto**, digite o valor em reais e finalize normalmente.

### “Esqueci a senha”

Outro administrador pode redefinir em **Mais → Usuários e senhas → Editar**.
Se ninguém conseguir entrar, o usuário inicial é `admin@pdv.local` / `admin123` (se ainda não foi alterado).

### “Preciso de internet?”

Não. O sistema inteiro roda no seu computador. A internet só é necessária para instalar o Docker ou o Node.js na primeira vez.

### “Onde ficam os dados? Como faço backup?”

Tudo fica na pasta **`data`**, no arquivo `data/pdv.db`.

Para fazer backup:

1. Feche o sistema (`docker compose down` ou pare o Node.js).
2. Copie a pasta `data` para um pendrive ou outro computador.
3. Para restaurar, coloque a pasta de volta no lugar e abra o sistema.

### “Quero começar do zero, com os produtos de exemplo”

1. Pare o sistema.
2. Apague o arquivo `data/pdv.db`.
3. Abra novamente. O sistema cria o banco e os 12 produtos de demonstração.

> **Atenção:** isso apaga vendas e cadastros. Faça backup antes.

---

## 11. Para quem cuida do sistema

### Tecnologia

- **Node.js 22.13+** com `node:http`, `node:crypto` e `node:sqlite` (sem dependências externas).
- **React 18** vendorizado em `public/vendor` — não precisa de build, CDN ou internet.
- **SQLite** em `data/pdv.db`.
- **Docker** opcional, com volume `./data`.
- O container usa **`TZ=America/Sao_Paulo`** para as datas baterem com o navegador. Se a loja estiver em outro fuso, ajuste `TZ` no arquivo `docker-compose.yml`.

### Estrutura

```text
PdvReactNode/
├── server/
│   ├── index.js       # servidor HTTP e arquivos estáticos
│   ├── routes.js      # API REST (vendas, caixa, produtos...)
│   ├── db.js          # banco SQLite, schema e dados de exemplo
│   ├── backup.js      # cópias automáticas e restauração
│   └── auth.js        # login e token
├── public/
│   ├── index.html
│   ├── app.js         # aplicação React que roda de verdade
│   ├── app.css        # interface responsiva
│   ├── img/           # ilustrações e imagens prontas
│   └── vendor/        # React 18 local (react.js e react-dom.js)
├── src/               # código modular de referência (não é usado em execução)
├── data/              # banco SQLite (criado na primeira execução)
│   └── backups/       # cópias automáticas (30 mais recentes)
├── docs/img/          # imagens deste guia
├── Dockerfile
└── docker-compose.yml
```

> A pasta `src/` é uma versão modular de referência. O sistema em execução é servido a partir de `public/` — não há etapa de build.

### API (resumo)

| Método | Rota | Para quê |
|---|---|---|
| POST | `/api/auth/login` | entrar |
| GET/POST | `/api/produtos` | listar/criar/editar produtos |
| GET | `/api/produtos/buscar?q=` | busca por nome/código |
| POST | `/api/produtos/:id/ajustar` | ajustar estoque |
| GET/POST | `/api/clientes` | clientes |
| POST | `/api/vendas` | finalizar venda |
| GET | `/api/vendas?de=&ate=` | histórico |
| POST | `/api/vendas/:id/cancelar` | cancelar (Admin) |
| GET/POST | `/api/caixas/...` | abrir, fechar, movimentar |
| GET | `/api/relatorios/...` | resumo, fluxo e produtos |
| GET/POST | `/api/backups` | listar/criar backups (Admin) |
| GET | `/api/backups/:arquivo` | baixar um backup (Admin) |
| POST | `/api/backups/:arquivo/restaurar` | restaurar um backup (Admin) |

### Segurança e escopo

- Sistema pensado para **uso local / rede interna**, não é emissor fiscal.
- O cupom é **não fiscal**.
- Troque a senha padrão e crie um usuário para cada operador.
- O servidor escuta em `0.0.0.0`; em redes compartilhadas, proteja o acesso.

### Licença

MIT.
