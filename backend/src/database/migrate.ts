import 'reflect-metadata';
import { AppDataSource } from './data-source';

async function main(): Promise<void> {
  const command = process.argv[2] ?? 'run';
  await AppDataSource.initialize();
  try {
    if (command === 'run') {
      const applied = await AppDataSource.runMigrations({ transaction: 'all' });
      if (applied.length === 0) {
        console.log('No pending migrations.');
      } else {
        for (const migration of applied) {
          console.log(`Applied migration: ${migration.name}`);
        }
      }
    } else if (command === 'revert') {
      await AppDataSource.undoLastMigration({ transaction: 'all' });
      console.log('Reverted last migration.');
    } else {
      console.error(`Unknown command: ${command}. Use "run" or "revert".`);
      process.exitCode = 1;
    }
  } finally {
    await AppDataSource.destroy();
  }
}

main().catch((error) => {
  console.error('Migration failed:', error);
  process.exit(1);
});
