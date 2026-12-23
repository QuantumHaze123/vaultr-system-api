import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { DatabaseErrorFilter } from "./database-error.filter";
import { AppModule } from "./module";
async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalFilters(new DatabaseErrorFilter(app.getHttpAdapter()));
  app.enableCors({ origin: process.env.FRONTEND_URL || "http://localhost:3000" });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
  await app.listen(Number(process.env.PORT || 4000));
}
bootstrap();
