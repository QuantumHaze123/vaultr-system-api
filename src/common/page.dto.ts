import { Matches, ValidateIf } from 'class-validator';

export class PageDto {
  @ValidateIf((_, v) => v !== undefined) @Matches(/^[1-9]\d{0,8}$/) page?: string;
  @ValidateIf((_, v) => v !== undefined) @Matches(/^(?:[1-9]|[1-9]\d|100)$/) limit?: string;
}
export function pageInfo(query: PageDto, total: number) {
  const limit = Number(query.limit ?? 10),
    totalPages = Math.ceil(total / limit);
  const page = Math.min(Number(query.page ?? 1), totalPages || 1);
  return { page, limit, total, totalPages };
}
export function paginate<T>(rows: T[], query: PageDto) {
  const info = pageInfo(query, rows.length);
  const offset = (info.page - 1) * info.limit;
  return { ...info, items: rows.slice(offset, offset + info.limit) };
}
