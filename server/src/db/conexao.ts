import { drizzle } from 'drizzle-orm/mysql2';
import mysql from 'mysql2/promise';
import { env } from '../env.js';
import * as schema from './schema.js';

export const pool = mysql.createPool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USUARIO,
  password: env.DB_SENHA,
  database: env.DB_NOME,
  connectionLimit: 10,
  decimalNumbers: false, // DECIMAL sempre como string
  dateStrings: ['DATE'], // DATE como 'YYYY-MM-DD'
  timezone: 'Z',         // datetime gravado/lido em UTC
});

export const db = drizzle(pool, { schema, mode: 'default' });
export type Db = typeof db;
