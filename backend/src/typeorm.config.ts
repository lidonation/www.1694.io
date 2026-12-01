import * as dotenv from 'dotenv';
import { DataSource } from 'typeorm/data-source/DataSource';

dotenv.config();

const datasource = new DataSource({
  type: 'postgres',
  host: process.env.DATABASE_HOST,
  port: parseInt(process.env.DATABASE_PORT || '5432', 10),
  username: process.env.DATABASE_USERNAME,
  database: process.env.DATABASE_NAME,
  password: process.env.DATABASE_PASSWORD,
  entities: ['src/entities/*.entity.{ts,js}'],
  migrations: ['src/migrations/**/*.{ts,js}'],
  migrationsTransactionMode: 'each',
  extra: {
    charset: 'utf8mb4_unicode_ci',
  },
  logging: true,
});
datasource.initialize().catch((error) => {
  console.error('Failed to initialize the TypeORM datasource', error);
  process.exitCode = 1;
});
export default datasource;
