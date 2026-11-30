import 'dotenv/config';
import { app } from './app';

const PORT = Number(process.env.PORT) || 3333;

app.listen(PORT, () => {
  console.log(`HTEasy API rodando em http://localhost:${PORT}`);
});