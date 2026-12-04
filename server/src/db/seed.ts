import { eq } from 'drizzle-orm';
import { env } from '../env.js';
import { gerarHash, MIN_SENHA } from '../auth/senha.js';
import { db, pool } from './conexao.js';
import { usuarios } from './schema.js';

const email = env.SEED_ADMIN_EMAIL.trim().toLowerCase();
const [existe] = await db.select({ id: usuarios.id }).from(usuarios).where(eq(usuarios.email, email)).limit(1);

if (existe) {
  console.log(`Administrador ${email} já existe. Nada a fazer.`);
} else if (!env.SEED_ADMIN_SENHA || env.SEED_ADMIN_SENHA.length < MIN_SENHA) {
  console.error(`Defina SEED_ADMIN_SENHA no .env com ao menos ${MIN_SENHA} caracteres.`);
  process.exitCode = 1;
} else {
  await db.insert(usuarios).values({
    nome: env.SEED_ADMIN_NOME,
    email,
    senhaHash: await gerarHash(env.SEED_ADMIN_SENHA),
    perfil: 'admin',
    trocarSenha: true, // será obrigado a trocar no primeiro acesso
  });
  console.log(`Administrador ${email} criado. A senha deverá ser trocada no primeiro acesso.`);
}
await pool.end();
