import {
  InternalServerErrorException,
  ArgumentsHost,
  Catch,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { Prisma } from '@prisma/client';

type DatabaseError = Prisma.PrismaClientInitializationError | Prisma.PrismaClientKnownRequestError;

@Catch(Prisma.PrismaClientInitializationError, Prisma.PrismaClientKnownRequestError)
export class DatabaseErrorFilter extends BaseExceptionFilter {
  catch(error: DatabaseError, host: ArgumentsHost) {
    // Prisma 6 can drop errorCode when a query triggers lazy initialization.
    let code = error instanceof Prisma.PrismaClientInitializationError ? error.errorCode : error.code;
    if (!code && error instanceof Prisma.PrismaClientInitializationError) {
      if (error.message.includes("Can't reach database server at")) code = 'P1001';
      else if (error.message.includes('Timed out fetching a new connection from the connection pool'))
        code = 'P2024';
    }
    if (!code || !['P1001', 'P1002', 'P1017', 'P2024'].includes(code)) {
      // Prisma error messages can include query arguments and connection details.
      Logger.error('Vault database operation failed', 'Database');
      return super.catch(new InternalServerErrorException('Database operation failed.'), host);
    }
    Logger.warn('Database connection unavailable (' + code + ')', 'Database');
    return super.catch(
      new ServiceUnavailableException(
        'The vault database is temporarily unavailable. Please try again.',
      ),
      host,
    );
  }
}
