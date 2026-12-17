import type Database from 'better-sqlite3';
import { createDb, setDbForTests } from '@/lib/db';

export function createTestDb(): Database.Database {
  return createDb(':memory:');
}

export function useTestDb(): Database.Database {
  const db = createTestDb();
  setDbForTests(db);
  return db;
}
