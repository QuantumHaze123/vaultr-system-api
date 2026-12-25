import { Prisma } from '@prisma/client';
import { ListDto } from './dto/list.dto';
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
    if (signInMethod === 'mpin') {
      if (input.password === undefined && existing?.signInMethod === 'mpin') return { signInMethod };
      if (typeof input.password !== 'string' || !/^[0-9]{4,12}$/.test(input.password))
        throw new BadRequestException('Enter an MPIN of 4 to 12 digits.');
      return { signInMethod, passwordCipher: this.encryption.encrypt(input.password), reuseTag: null };
    }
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

  async summary(userId: string) {
    const [groups, duplicates] = await Promise.all([
      this.entries.groups(userId),
      this.entries.reused(userId),
    ]);
    const categories = new Map<string, number>();
    const methods: Record<string, number> = { password: 0, mpin: 0, google: 0, github: 0 };
    let total = 0,
      favorites = 0;
    for (const group of groups) {
      const count = group._count.id;
      total += count;
      if (group.favorite) favorites += count;
      methods[group.signInMethod] += count;
      categories.set(group.category, (categories.get(group.category) ?? 0) + count);
    }
    return {
      total,
      favorites,
      methods,
      categories: Object.fromEntries(categories),
      reused: duplicates.reduce((sum, row) => sum + row._count.id, 0),
    };
  }
  async emails(userId: string) {
    const unique = new Map<string, string>();
    for (const row of await this.entries.usernames({ userId })) {
      const email = this.encryption.decrypt(row.username).trim();
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) unique.set(email.toLowerCase(), email);
    }
    return Array.from(unique.values(), (username) => ({ username }));
  }
  async list(userId: string, query: ListDto = {}) {
    const limit = Number(query.limit ?? 10);
    const tags = new Set(
      (await this.entries.reused(userId)).flatMap((row) => (row.reuseTag ? [row.reuseTag] : [])),
    );
    const where: Prisma.EntryWhereInput = { userId };
    if (query.view === 'passwords') where.signInMethod = 'password';
    if (query.view === 'favorites') where.favorite = true;
    if (query.category !== undefined) where.category = query.category;
    if (query.reused === 'true') where.reuseTag = { in: [...tags] };
    const search = query.search?.trim().toLowerCase();
    if (search) {
      // Randomized ciphertext can't be searched by SQL. Only inspect scoped usernames on demand.
      const matches = (await this.entries.usernames(where)).filter((row) =>
        this.encryption.decrypt(row.username).toLowerCase().includes(search),
      );
      const contains = {
        contains: search.replace(/[\\%_]/g, '\\$&'),
        mode: Prisma.QueryMode.insensitive,
      };
      where.OR = [
        { id: { in: matches.map((r) => r.id) } },
        { title: contains },
        { url: contains },
        { signInMethod: contains },
      ];
    }
    const total = await this.entries.count(where);
    const totalPages = Math.ceil(total / limit);
    const page = Math.min(Number(query.page ?? 1), totalPages || 1);
    const rows = total ? await this.entries.list(where, (page - 1) * limit, limit, query.order) : [];
    const items = rows.map((r) => ({
      id: r.id,
      title: r.title,
      username: this.encryption.decrypt(r.username),
      signInMethod: r.signInMethod,
      hasPassword: r.signInMethod === 'password' || r.signInMethod === 'mpin',
      reused: !!r.reuseTag && tags.has(r.reuseTag),
      url: r.url,
      category: r.category,
      favorite: r.favorite,
      createdAt: r.createdAt.toISOString(),
    }));
    return { items, total, totalPages, page, limit };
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
  async removeBatch(userId: string, ids: string[]) {
    return this.entries.removeBatch(userId, ids);
  }
  async remove(userId: string, id: string) {
    const result = await this.entries.remove(userId, id);
    if (!result.count) throw new NotFoundException();
    return { ok: true };
  }
}
