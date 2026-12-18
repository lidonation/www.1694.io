import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

export const databaseModule = () =>
  TypeOrmModule.forRootAsync({
    imports: [ConfigModule],
    inject: [ConfigService],
    name: 'default',
    useFactory: (configService: ConfigService) => ({
      type: 'postgres',
      host: configService.get('DATABASE_HOST', 'web_db'),
      port: +configService.get('DATABASE_PORT', 5432),
      username: configService.get('DATABASE_USERNAME', 'voltaire'),
      password: configService.get('DATABASE_PASSWORD', 'postgres'),
      database: configService.get('DATABASE_NAME', '1694'),
      autoLoadEntities: true,
      synchronize: false,
    }),
  });

export const configModule = () =>
  ConfigModule.forRoot({
    isGlobal: true,
    envFilePath: ['.env', '.env.development', '.env.production'],
  });
