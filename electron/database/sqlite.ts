import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { Database as SqlJsDatabase, SqlJsStatic } from 'sql.js';
import { MIGRATIONS } from './migrations/001_initial';

export type BindParams = (string | number | null | Uint8Array)[];

function resolveWasmPath(): string {
  const candidates = [
    path.join(process.resourcesPath ?? '', 'sql-wasm.wasm'),
    path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  try {
    return require.resolve('sql.js/dist/sql-wasm.wasm');
  } catch {
    return path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
  }
}

export class SqliteConnection {
  private static sqlStaticPromise: Promise<SqlJsStatic> | null = null;
  private db: SqlJsDatabase;
  private readonly dbFilePath: string | null;
  private dirty = false;
  private transactionDepth = 0;

  private constructor(db: SqlJsDatabase, dbFilePath: string | null) {
    this.db = db;
    this.dbFilePath = dbFilePath;
    this.db.run('PRAGMA foreign_keys = ON;');
  }

  private static async getSqlStatic(): Promise<SqlJsStatic> {
    if (!SqliteConnection.sqlStaticPromise) {
      const wasmPath = resolveWasmPath();
      SqliteConnection.sqlStaticPromise = initSqlJs({
        locateFile: () => wasmPath,
      });
    }
    return SqliteConnection.sqlStaticPromise;
  }

  public static async open(dbFilePath: string | null): Promise<SqliteConnection> {
    const SQL = await SqliteConnection.getSqlStatic();
    let db: SqlJsDatabase;

    if (dbFilePath && fs.existsSync(dbFilePath)) {
      const fileBuffer = fs.readFileSync(dbFilePath);
      db = new SQL.Database(fileBuffer);
    } else {
      if (dbFilePath) {
        fs.mkdirSync(path.dirname(dbFilePath), { recursive: true });
      }
      db = new SQL.Database();
    }

    const conn = new SqliteConnection(db, dbFilePath);
    conn.runMigrations();
    conn.flush();
    return conn;
  }

  public getFilePath(): string | null {
    return this.dbFilePath;
  }

  public runMigrations(): void {
    this.db.run(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );
    `);

    const appliedRows = this.all<{ version: number }>('SELECT version FROM schema_migrations');
    const applied = new Set(appliedRows.map((r) => r.version));

    for (const migration of MIGRATIONS) {
      if (!applied.has(migration.version)) {
        this.transaction(() => {
          this.db.run(migration.upSql);
          this.run(
            'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
            [migration.version, migration.name, new Date().toISOString()]
          );
        });
      }
    }
    this.dirty = true;
  }

  public run(sql: string, params: BindParams = []): void {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params);
      stmt.step();
      this.dirty = true;
    } finally {
      stmt.free();
    }
  }

  public all<T = Record<string, unknown>>(sql: string, params: BindParams = []): T[] {
    const stmt = this.db.prepare(sql);
    const rows: T[] = [];
    try {
      stmt.bind(params);
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as T);
      }
      return rows;
    } finally {
      stmt.free();
    }
  }

  public get<T = Record<string, unknown>>(sql: string, params: BindParams = []): T | null {
    const rows = this.all<T>(sql, params);
    return rows.length > 0 ? rows[0] : null;
  }

  public transaction<T>(fn: () => T): T {
    const isOutermost = this.transactionDepth === 0;
    if (isOutermost) {
      this.db.run('BEGIN TRANSACTION;');
    } else {
      this.db.run(`SAVEPOINT sp_${this.transactionDepth};`);
    }
    this.transactionDepth += 1;
    try {
      const result = fn();
      this.transactionDepth -= 1;
      if (isOutermost) {
        this.db.run('COMMIT;');
      } else {
        this.db.run(`RELEASE SAVEPOINT sp_${this.transactionDepth};`);
      }
      this.dirty = true;
      return result;
    } catch (error) {
      this.transactionDepth -= 1;
      try {
        if (isOutermost) {
          this.db.run('ROLLBACK;');
        } else {
          this.db.run(`ROLLBACK TO SAVEPOINT sp_${this.transactionDepth};`);
        }
      } catch {
        // Ignore rollback errors if transaction wasn't active
      }
      throw error;
    }
  }

  public flush(): void {
    if (!this.dbFilePath || !this.dirty || this.transactionDepth > 0) {
      return;
    }
    const data = this.db.export();
    const buffer = Buffer.from(data);
    fs.mkdirSync(path.dirname(this.dbFilePath), { recursive: true });
    const tempPath = `${this.dbFilePath}.tmp`;
    fs.writeFileSync(tempPath, buffer);
    fs.renameSync(tempPath, this.dbFilePath);
    this.dirty = false;
  }

  public exportBytes(): Uint8Array {
    return this.db.export();
  }

  public async replaceFromBytes(bytes: Uint8Array): Promise<void> {
    const SQL = await SqliteConnection.getSqlStatic();
    const nextDb = new SQL.Database(bytes);
    try {
      const check = nextDb.exec('PRAGMA quick_check;');
      const ok = check[0]?.values?.[0]?.[0] === 'ok';
      if (!ok) {
        throw new Error('SQLite integrity verification (PRAGMA quick_check) failed.');
      }
      nextDb.run('PRAGMA foreign_keys = ON;');
    } catch (err) {
      nextDb.close();
      throw err;
    }
    this.db.close();
    this.db = nextDb;
    this.runMigrations();
    this.dirty = true;
    this.flush();
  }

  public close(): void {
    this.flush();
    this.db.close();
  }
}
