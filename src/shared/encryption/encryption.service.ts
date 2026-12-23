import { Injectable } from '@nestjs/common';
import { randomBytes, createCipheriv, createDecipheriv } from 'crypto';
import { config } from '../../config/app.config';
@Injectable()
export class EncryptionService {
  encrypt(s: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', config.encryptionKey, iv);
    const ciphertext = Buffer.concat([cipher.update(s, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64');
  }
  decrypt(s: string) {
    const b = Buffer.from(s, 'base64');
    const dec = createDecipheriv('aes-256-gcm', config.encryptionKey, b.subarray(0, 12));
    dec.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([dec.update(b.subarray(28)), dec.final()]).toString('utf8');
  }
}
