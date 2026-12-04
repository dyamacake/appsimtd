# Simulador de Investimentos - Tesouro Direto

Aplicativo web (Node.js + Express + MySQL) que simula investimentos em titulos do
Tesouro Direto com aporte inicial e aportes mensais, comparando o resultado com a
Taxa Selic (atual, meta e projetada pelo Focus) e com o IPCA (historico e projetado).

## Funcionalidades

- **Importar titulos** disponiveis para compra no Tesouro Direto (nome, vencimento,
  taxa % a.a., preco unitario) direto do JSON oficial do Tesouro Direto.
- **Importar taxas** do Banco Central: Selic (SGS 11), Meta Selic (SGS 432),
  IPCA mensal (SGS 433), IPCA acumulado 12m (SGS 4390) e projecoes do boletim
  Focus via API OData (Selic e IPCA mediana para o ano corrente).
- **Simular**: valor futuro apos N anos com juros compostos, ganho nominal,
  ganho real descontado do IPCA projetado e comparativo lado a lado com os
  cenarios Selic.
- **Historico**: cada simulacao e gravada no MySQL.

## Fontes de dados (APIs publicas, sem chave)

| Dado | Origem |
|---|---|
| Titulos e taxas do Tesouro | https://www.tesourodireto.com.br/json/precotaxatesourodireto.json |
| Selic / Meta Selic / IPCA | https://api.bcb.gov.br/dados/serie/bcdata.sgs.{codigo}/dados?formato=json |
| Projecoes Focus | https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/ExpectativasMercadoAnuais |

## Como rodar (Windows 11 + VS Code)

1. **Prerequisitos**: Node.js 18+ (`node -v`) e MySQL 8+ rodando.

2. **Criar o banco** (no MySQL, via terminal ou MySQL Workbench):
   ```sql
   source db/schema.sql
   ```
   ou execute o conteudo de `db/schema.sql` no seu cliente MySQL.

3. **Configurar variaveis**:
   ```powershell
   copy .env.example .env
   ```
   Edite o `.env` com usuario e senha do seu MySQL.

4. **Instalar e iniciar**:
   ```powershell
   npm install
   npm start
   ```

5. **Abrir** http://localhost:3000 no navegador.

6. No app, clique em **"Importar titulos do Tesouro Direto"** e
   **"Atualizar taxas do Banco Central"** para carregar os dados, depois simule.

## Estrutura

```
simulador-tesouro/
├── db/schema.sql               # banco, tabelas titulos / taxas / simulacoes
├── src/
│   ├── server.js               # Express + static + rotas /api
│   ├── db.js                   # pool mysql2
│   ├── services/
│   │   ├── tesouroService.js   # importa titulos do Tesouro Direto
│   │   ├── bcbService.js       # SGS + OData Focus
│   │   └── simuladorService.js # juros compostos, ganho real, comparativos
│   ├── routes/api.js           # /api/titulos, /api/taxas, /api/simular
│   └── public/                 # interface web (index.html, style.css, app.js)
└── .env.example
```

## Como o calculo funciona

- Taxa mensal equivalente: `i = (1 + taxa_anual)^(1/12) - 1`
- Aportes mensais no fim de cada mes (postecipado):
  `M = A0*(1+i)^n + P*(((1+i)^n - 1)/i)`
- Ganho real: montante descontado pelo IPCA projetado,
  `M_real = M / (1 + ipca_proj)^anos` e taxa real
  `(1+nominal)/(1+inflacao) - 1`.

## Observacoes

- As projecoes Focus refletem a mediana das expectativas de mercado divulgadas
  pelo Banco Central; se a API OData estiver fora, o app cai automaticamente
  para os ultimos valores historicos do SGS.
- Aviso: simulacao com fins educacionais, nao e recomendacao de investimento.

## Versao 1.1 (correcoes)

- Importacao do Tesouro Direto envia User-Agent/Referer de navegador (o servidor
  retornava HTTP 403 para requisicoes sem cabecalho).
- Preco unitario exibido com ate 8 casas decimais; taxa com ate 4 casas.
- Vencimento: parser aceita "/Date(ms)/", "dd/mm/aaaa" e ISO; exibicao sem
  depender de fuso horario (evita "Invalid Date").
- Comparativo inclui IPCA projetado e IGP-M projetado (Focus).
- "Selic atual" agora usa a serie 1178 (taxa diaria) convertida para anual:
  `(1 + i_d)^252 - 1`. Se a serie 1178 falhar, cai na serie 11.
- Novas colunas no MySQL: rode a migracao do fim do db/schema.sql
  (ALTER TABLE ... MODIFY/ADD COLUMN) se ja tiver criado o banco na versao 1.0.

## Versao 1.2 (correcoes)

- Taxas BCB: requisicoes com Cache-Control no-store; 304/429 disparam nova tentativa
  (ate 3x). Falha em uma serie nao derruba as demais — a resposta vem com null no
  campo afetado.
- Selic convertida: validacao de sanidade — se a serie diaria (1178) vier absurda
  (>= 1% a.d.), usa a serie 11 como base da taxa anual.
- Titulos: novo endpoint POST /api/titulos/importar. Se o botao direto falhar com
  HTTP 403 (Cloudflare bloqueia requisicoes nao-browser), baixe o JSON pelo link da
  tela e selecione o arquivo no campo "Importar via arquivo JSON".
