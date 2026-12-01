"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const app_1 = require("./app");
const PORT = Number(process.env.PORT) || 3333;
app_1.app.listen(PORT, () => {
    console.log(`HTEasy API rodando em http://localhost:${PORT}`);
});
