import { Module } from '@nestjs/common';
import { TypeOrmModule, type TypeOrmModuleOptions } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';

export const databaseOptions = (configService: ConfigService) =>
  ({
    type: 'postgres',
    host: configService.get('DATABASE_HOST', 'web_db'),
    port: +configService.get('DATABASE_PORT', 5432),
    username: configService.get('DATABASE_USERNAME', 'voltaire'),
    password: configService.get('DATABASE_PASSWORD', 'postgres'),
    database: configService.get('DATABASE_NAME', '1694'),
    entities: [
      __dirname + '/entities/*.entity.{ts,js}',
      __dirname + '/entities/governance/*.entity.{ts,js}',
    ],
    // Limits the wait for a free or a new connection. Without it, a full pool can hang the API until a restart.
    connectTimeoutMS: 10_000,
    synchronize: false,
    migrationsTransactionMode: 'each',
    migrations: [__dirname + '/migrations/*{.ts,.js}'],
    migrationsRun: process.env.NODE_ENV !== 'development',
    // Bound query parameters can contain claim and outbox addresses or private message text.
    logging: false,
    retryAttempts: 5,
    retryDelay: 3000,
  }) satisfies TypeOrmModuleOptions;

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      name: 'default',
      useFactory: databaseOptions,
    }),
  ],
})
export class DbModule {}
