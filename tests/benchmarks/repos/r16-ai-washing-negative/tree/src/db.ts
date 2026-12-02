import pg from "pg";

const pool = new pg.Pool();
export const query = (sql: string, params: unknown[]) => pool.query(sql, params);
