import { Injectable, BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CategoriesRepository } from './categories.repository';
const defaults = ['Personal', 'Work', 'Finance', 'Social'];
const reserved = [...defaults, 'All items', 'Favorites', 'Passwords'].map((s) => s.toLowerCase());

function parseName(value: string) {
  const name = typeof value === 'string' ? value.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
  if (!name || [...name].length > 40 || /[\u0000-\u001f\u007f]/.test(name)) {
    throw new BadRequestException('Enter a category name of 1 to 40 characters.');
  }
  return { name, key: name.toLowerCase() };
}

@Injectable()
export class CategoriesService {
  constructor(private categories: CategoriesRepository) {}
  async list(userId: string) {
    const rows = await this.categories.list(userId);
    return [...defaults, ...rows.map((row) => row.name)];
  }

  async create(userId: string, value: string) {
    const { name, key } = parseName(value);
    if (reserved.includes(key)) throw new ConflictException('That name is already in use.');
    try {
      return await this.categories.create(userId, key, name);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('That category already exists.');
      }
      throw error;
    }
  }

  async resolve(userId: string, value: string) {
    const { key } = parseName(value);
    const builtIn = defaults.find((name) => name.toLowerCase() === key);
    if (builtIn) return builtIn;
    const row = await this.categories.find(userId, key);
    if (!row) throw new BadRequestException('Select an existing category or create one first.');
    return row.name;
  }
}
