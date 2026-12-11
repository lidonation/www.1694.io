import { register } from 'ts-node';
import { register as registerPaths } from 'tsconfig-paths';

// TypeORM's file globs use require(), bypassing Vitest's TypeScript transformer.
register({ transpileOnly: true });
registerPaths({ baseUrl: process.cwd(), paths: { 'src/*': ['src/*'] } });
