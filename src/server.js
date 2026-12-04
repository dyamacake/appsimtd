require("dotenv").config();
const express = require("express");
const path = require("path");
const apiRoutes = require("./routes/api");

const app = express();
app.use(express.json({ limit: "5mb" })); // permite importar o JSON do Tesouro via upload
app.use(express.static(path.join(__dirname, "public")));
app.use("/api", apiRoutes);

const PORT = Number(process.env.PORT || 3000);
app.listen(PORT, () => {
  console.log(`Simulador Tesouro Direto rodando em http://localhost:${PORT}`);
});
