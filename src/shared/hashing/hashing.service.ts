import { Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
@Injectable()
export class HashingService {
  hash(password: string) {
    return bcrypt.hash(password, 12);
  }
  matches(password: string, hash: string) {
    return bcrypt.compare(password, hash);
  }
}
