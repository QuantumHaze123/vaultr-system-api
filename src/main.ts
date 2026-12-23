import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DatabaseErrorFilter } from './common/filters/database-error.filter';
import { AppModule } from './app.module';
import { config } from './config/app.config';
async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalFilters(new DatabaseErrorFilter(app.getHttpAdapter()));
  app.enableCors({ origin: config.origin });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
  await app.listen(config.port);
}
bootstrap();
