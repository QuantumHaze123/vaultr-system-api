import 'reflect-metadata';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DatabaseErrorFilter } from './common/filters/database-error.filter';
import { AppModule } from './app.module';
import { config } from './config/app.config';
async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalFilters(new DatabaseErrorFilter(app.getHttpAdapter()));
  app.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
    res.removeHeader('X-Powered-By');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Only the server-side gateway calls Nest. Do not accept direct browser requests.
    if (req.headers.origin || req.headers['sec-fetch-site']) {
      res.writeHead(403);
      res.end();
      return;
    }
    next();
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
  await app.listen(config.port, config.host);
}
bootstrap();
