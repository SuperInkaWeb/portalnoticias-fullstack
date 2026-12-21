import { config } from 'dotenv';
import { defineConfig } from 'prisma/config';

config({ path: '../../.env', quiet: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    url:
      process.env.DATABASE_DIRECT_URL ||
      (process.env.APP_ENV === 'qa' || process.env.APP_ENV === 'produccion'
        ? undefined
        : process.env.DATABASE_URL),
  },
});
