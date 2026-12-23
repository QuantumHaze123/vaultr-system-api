import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { IsString, MaxLength } from 'class-validator';

const defaults = ['Personal', 'Work', 'Finance', 'Social'];
const reserved = [...defaults, 'All items', 'Favorites', 'Passwords'].map(s => s.toLowerCase());

export class CategoryDto {
  @IsString() @MaxLength(40) name!: string;
}

function parseName(value: string) {
  const name = typeof value === 'string' ? value.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
  if (!name || [...name].length > 40 || /[\u0000-\u001f\u007f]/.test(name)) {
    throw new BadRequestException('Enter a category name of 1 to 40 characters.');
  }
  return { name, key: name.toLowerCase() };
}

type Store = Pick<PrismaClient, 'category'>;

export async function listCategories(db: Store, userId: string) {
  const rows = await db.category.findMany({ where: { userId }, select: { name: true }, orderBy: { name: 'asc' } });
  return [...defaults, ...rows.map(row => row.name)];
}

export async function createCategory(db: Store, userId: string, value: string) {
  const { name, key } = parseName(value);
  if (reserved.includes(key)) throw new ConflictException('That name is already in use.');
  try {
    return await db.category.create({ data: { userId, key, name }, select: { name: true } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictException('That category already exists.');
    }
    throw error;
  }
}

export async function resolveCategory(db: Store, userId: string, value: string) {
  const { key } = parseName(value);
  const builtIn = defaults.find(name => name.toLowerCase() === key);
  if (builtIn) return builtIn;
  const row = await db.category.findUnique({ where: { userId_key: { userId, key } }, select: { name: true } });
  if (!row) throw new BadRequestException('Select an existing category or create one first.');
  return row.name;
}
