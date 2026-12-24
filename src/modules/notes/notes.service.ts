import { VersionedId } from '../../common/batch-delete';
import {
  Injectable,
  BadRequestException,
  UnauthorizedException,
  ConflictException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import type { Note } from '@prisma/client';
import { UsersService } from '../users/users.service';
import { EncryptionService } from '../../shared/encryption/encryption.service';
import { NotesRepository } from './notes.repository';
import { NoteDto, EditNoteDto, UnlockNoteDto, NoteVersion } from './dto/note.dto';
import { PageDto, pageInfo } from '../../common/page.dto';

function searchableText(body: string) {
  const prefix = 'vaultr:rich:v1:';
  if (!body.startsWith(prefix)) return body;
  try {
    const doc = JSON.parse(body.slice(prefix.length));
    if (doc.type !== 'doc') return body;
    function text(node: any): string {
      if (node.type === 'text') return node.text;
      if (node.type === 'hardBreak') return '\n';
      return (node.content ?? []).map(text).join(node.type === 'paragraph' ? '' : '\n');
    }
    return text(doc);
  } catch {
    return body;
  }
}
@Injectable()
export class NotesService {
  constructor(
    private notes: NotesRepository,
    private users: UsersService,
    private encryption: EncryptionService,
  ) {}
  async count(userId: string) {
    return { count: await this.notes.count(userId) };
  }
  private encodeNote({ title, body, sealed, accountLocked }: NoteDto) {
    if (accountLocked && sealed !== undefined) throw new BadRequestException('Choose one lock type.');
    // A capability for this version only. Never include it in the note list.
    const grant = accountLocked ? randomBytes(32).toString('base64') : undefined;
    if (sealed !== undefined) {
      // v1 carries a base64 salt, nonce and authenticated ciphertext.
      const parts = sealed.split('.');
      if (
        body !== '' ||
        parts.length !== 4 ||
        parts[0] !== 'v1' ||
        parts[1].length !== 24 ||
        parts[2].length !== 16 ||
        parts[3].length < 24 ||
        parts.slice(1).some((part) => Buffer.from(part, 'base64').toString('base64') !== part) ||
        Buffer.from(parts[1], 'base64').length !== 16 ||
        Buffer.from(parts[2], 'base64').length !== 12
      ) {
        throw new BadRequestException('Invalid protected note.');
      }
    } else if (!title.trim() && !body.trim()) {
      throw new BadRequestException('Enter a title or some text.');
    }
    return this.encryption.encrypt(JSON.stringify({ title: title.trim(), body, sealed, grant }));
  }

  private readNote({ id, content, updatedAt, version }: Note) {
    const { title, body, sealed, grant } = JSON.parse(this.encryption.decrypt(content));
    return {
      id,
      title,
      body: sealed || grant ? '' : body,
      sealed,
      accountLocked: !!grant,
      updatedAt: updatedAt.toISOString(),
      version,
    };
  }

  private async current(userId: string, id: string, version: number) {
    const row = await this.notes.current(userId, id, version);
    if (!row) throw new ConflictException('Note changed or deleted. Refresh before trying again.');
    return JSON.parse(this.encryption.decrypt(row.content)) as { grant?: string; body: string };
  }

  private async authorizeChange(userId: string, id: string, input: NoteVersion) {
    const { grant } = await this.current(userId, id, input.version);
    if (grant && grant !== input.grant) throw new UnauthorizedException('Unlock this note first.');
  }

  async unlock(userId: string, id: string, input: UnlockNoteDto) {
    if (!(await this.users.verifyPassword(userId, input.password))) {
      throw new UnauthorizedException('Incorrect Vaultr password.');
    }
    const { body, grant } = await this.current(userId, id, input.version);
    if (!grant) throw new BadRequestException('This note does not use your account password.');
    return { body, grant };
  }

  async list(userId: string, query: PageDto = {}, term = '') {
    const search = term.trim().toLowerCase();
    const total = await this.notes.count(userId);
    if (!search) {
      const info = pageInfo(query, total);
      const rows = await this.notes.list(userId, (info.page - 1) * info.limit, info.limit);
      return { ...info, items: rows.map((row) => this.readNote(row)) };
    }
    // Encrypted text can't be matched in SQL. Scan limited batches and retain only page candidates.
    const limit = Number(query.limit ?? 10),
      offset = (Number(query.page ?? 1) - 1) * limit;
    let matches = 0;
    const items: ReturnType<NotesService['readNote']>[] = [];
    for (let skip = 0; skip < total; skip += 100) {
      for (const row of await this.notes.list(userId, skip, 100)) {
        const note = this.readNote(row);
        if (!(note.title + '\n' + searchableText(note.body)).toLowerCase().includes(search)) continue;
        if (matches <= offset && matches % limit === 0) items.length = 0;
        if (matches < offset + limit) items.push(note);
        matches++;
      }
    }
    return { ...pageInfo(query, matches), items };
  }

  async create(userId: string, input: NoteDto) {
    const row = await this.notes.create(userId, this.encodeNote(input));
    return this.readNote(row);
  }

  async update(userId: string, id: string, input: EditNoteDto) {
    await this.authorizeChange(userId, id, input);
    const [row] = await this.notes.update(userId, id, input.version, this.encodeNote(input));
    if (!row) throw new ConflictException('Note changed or deleted. Copy your edits before refreshing.');
    return this.readNote(row);
  }

  async removeBatch(userId: string, items: VersionedId[]) {
    const rows = await this.notes.selected(userId, items);
    if (rows.length !== items.length)
      throw new ConflictException('Selection changed. Refresh and try again.');
    if (
      rows.some((row) => {
        const note = this.readNote(row);
        return note.accountLocked || note.sealed !== undefined;
      })
    )
      throw new BadRequestException('Remove protected notes individually.');
    return this.notes.removeBatch(userId, items);
  }
  async remove(userId: string, id: string, input: NoteVersion) {
    await this.authorizeChange(userId, id, input);
    const result = await this.notes.remove(userId, id, input.version);
    if (!result.count)
      throw new ConflictException('Note changed or deleted. Refresh before trying again.');
    return { ok: true };
  }
}
