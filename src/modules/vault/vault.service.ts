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
  private signInData(input: SignInDto, existing?: { signInMethod: string }) {
    const signInMethod = input.signInMethod ?? existing?.signInMethod ?? 'password';
    if (signInMethod !== 'password') {
      if (input.password !== undefined)
        throw new BadRequestException('Omit the password for provider sign-in.');
      return { signInMethod, passwordCipher: null };
    }
    if (input.password) return { signInMethod, passwordCipher: this.encryption.encrypt(input.password) };
    if (existing?.signInMethod === 'password') return { signInMethod };
    throw new BadRequestException('A password is required for password sign-in.');
  }

  async list(userId: string) {
    const rows = await this.entries.list(userId);
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      username: this.encryption.decrypt(r.username),
      signInMethod: r.signInMethod,
      password: r.passwordCipher === null ? null : this.encryption.decrypt(r.passwordCipher),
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
      ...this.signInData(input),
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
      ...(password !== undefined || signInMethod !== undefined ? this.signInData(input, entry) : {}),
    });
    return { ok: true };
  }
  async remove(userId: string, id: string) {
    const result = await this.entries.remove(userId, id);
    if (!result.count) throw new NotFoundException();
    return { ok: true };
  }
}
