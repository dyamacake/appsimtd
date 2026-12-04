import { hash, verify } from '@node-rs/argon2';

export const MIN_SENHA = 10;

export const gerarHash = (senha: string) => hash(senha); // argon2id
export const conferirSenha = (hashGravado: string, senha: string) =>
  verify(hashGravado, senha).catch(() => false);
