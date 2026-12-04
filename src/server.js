require("dotenv").config();
const express = require("express");
const path = require("path");
const apiRoutes = require("./routes/api");

const app = express();
app.use(express.json({ limit: "10mb" })); // permite importar o JSON do Tesouro e enviar conteudo bruto para log
app.use(express.static(path.join(__dirname, "public")));
app.use("/api", apiRoutes);

const PORT = Number(process.env.PORT || 3000);
const server = app.listen(PORT, () => {
  console.log(`Simulador Tesouro Direto rodando em http://localhost:${PORT}`);
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`Erro: a porta ${PORT} ja esta em uso por outro processo. Encerre-o ou altere PORT no .env.`);
    process.exit(1);
  }
  throw err;
});
