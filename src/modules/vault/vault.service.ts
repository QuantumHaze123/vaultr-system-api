import { reuseTag } from './reuse-tag';
import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { CategoriesService } from '../categories/categories.service';
import { EncryptionService } from '../../shared/encryption/encryption.service';
import { VaultRepository } from './vault.repository';
import { EntryDto, UpdateDto, SignInDto } from './dto/credential.dto';
@Injectable()
export class VaultService {
  constructor(
    private entries: VaultRepository,
    private categories: CategoriesService,
    private encryption: EncryptionService,
  ) {}
  private signInData(userId: string, input: SignInDto, existing?: { signInMethod: string }) {
    const signInMethod = input.signInMethod ?? existing?.signInMethod ?? 'password';
    if (signInMethod !== 'password') {
      if (input.password !== undefined)
        throw new BadRequestException('Omit the password for provider sign-in.');
      return { signInMethod, passwordCipher: null, reuseTag: null };
    }
    if (input.password)
      return {
        signInMethod,
        passwordCipher: this.encryption.encrypt(input.password),
        reuseTag: reuseTag(userId, input.password),
      };
    if (existing?.signInMethod === 'password') return { signInMethod };
    throw new BadRequestException('A password is required for password sign-in.');
  }

  async password(userId: string, id: string) {
    const entry = await this.entries.password(userId, id);
    if (!entry?.passwordCipher) throw new NotFoundException();
    return { password: this.encryption.decrypt(entry.passwordCipher) };
  }

  async list(userId: string) {
    const rows = await this.entries.list(userId);
    const counts = new Map<string, number>();
    for (const row of rows) {
      if (row.reuseTag) counts.set(row.reuseTag, (counts.get(row.reuseTag) ?? 0) + 1);
    }
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      username: this.encryption.decrypt(r.username),
      signInMethod: r.signInMethod,
      hasPassword: r.signInMethod === 'password',
      reused: !!r.reuseTag && (counts.get(r.reuseTag) ?? 0) > 1,
      url: r.url,
      category: r.category,
      favorite: r.favorite,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async create(userId: string, input: EntryDto) {
    return this.entries.create({
      userId,
      title: input.title,
      username: this.encryption.encrypt(input.username),
      ...this.signInData(userId, input),
      url: input.url || '',
      category: await this.categories.resolve(
        userId,
        input.category === undefined ? 'Personal' : input.category,
      ),
    });
  }
  async update(userId: string, id: string, input: UpdateDto) {
    const entry = await this.entries.find(userId, id);
    if (!entry) throw new NotFoundException();
    const { title, username, url, category, favorite, password, signInMethod } = input;
    await this.entries.update(userId, id, {
      title,
      url,
      favorite,
      username: username === undefined ? undefined : this.encryption.encrypt(username),
      category: category === undefined ? undefined : await this.categories.resolve(userId, category),
      ...(password !== undefined || signInMethod !== undefined
        ? this.signInData(userId, input, entry)
        : {}),
    });
    return { ok: true };
  }
  async remove(userId: string, id: string) {
    const result = await this.entries.remove(userId, id);
    if (!result.count) throw new NotFoundException();
    return { ok: true };
  }
}
