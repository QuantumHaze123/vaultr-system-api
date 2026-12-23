import {Module,Controller,Post,Get,Patch,Delete,Body,Param,Req,UnauthorizedException,ConflictException,BadRequestException,NotFoundException,UseGuards,CanActivate,ExecutionContext,Injectable} from '@nestjs/common';
import {JwtModule,JwtService} from '@nestjs/jwt';
import {ThrottlerModule,ThrottlerGuard} from '@nestjs/throttler';
import {APP_GUARD} from '@nestjs/core';
import {IsEmail,IsString,MinLength,IsOptional,IsBoolean,IsInt,Min,MaxLength,IsIn,ValidateIf} from 'class-validator';
import { CategoryDto, createCategory, listCategories, resolveCategory } from './categories';
import * as bcrypt from 'bcryptjs';
import {PrismaClient, type Note} from '@prisma/client';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'crypto';
const secret=process.env.JWT_SECRET;const encryptionKey=process.env.ENCRYPTION_KEY;
if(!secret||secret.length<32||!encryptionKey||!/^[0-9a-fA-F]{64}$/.test(encryptionKey))throw new Error('Set JWT_SECRET (32+ characters) and ENCRYPTION_KEY (64 hex characters) in environment');
const key=Buffer.from(encryptionKey,'hex');
const db = new PrismaClient();
function encrypt(s:string){const iv=randomBytes(12);const cipher=createCipheriv('aes-256-gcm',key,iv);const ciphertext=Buffer.concat([cipher.update(s,'utf8'),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),ciphertext]).toString('base64')}
function decrypt(s:string){const b=Buffer.from(s,'base64');const dec=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));dec.setAuthTag(b.subarray(12,28));return Buffer.concat([dec.update(b.subarray(28)),dec.final()]).toString('utf8')}
class AuthDto{@IsEmail() email!:string;@IsString() @MinLength(12) password!:string}
class SignInDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['password', 'google', 'github'])
  signInMethod?: 'password' | 'google' | 'github';

  @ValidateIf((_, value) => value !== undefined)
  @IsString() @MinLength(1) password?: string;
}

function signInData(input: SignInDto, existing?: { signInMethod: string }) {
  const signInMethod = input.signInMethod ?? existing?.signInMethod ?? 'password';
  if (signInMethod !== 'password') {
    if (input.password !== undefined) throw new BadRequestException('Omit the password for provider sign-in.');
    return { signInMethod, passwordCipher: null };
  }
  if (input.password) return { signInMethod, passwordCipher: encrypt(input.password) };
  if (existing?.signInMethod === 'password') return { signInMethod };
  throw new BadRequestException('A password is required for password sign-in.');
}

class EntryDto extends SignInDto{@IsString() @MinLength(1) title!:string;@IsString() @MinLength(1) username!:string;@IsOptional() @IsString() url?:string;@IsOptional() @IsString() @MaxLength(40) category?:string}
class UpdateDto extends SignInDto{@IsOptional() @IsString() @MinLength(1) title?:string;@IsOptional() @IsString() @MinLength(1) username?:string;@IsOptional() @IsString() url?:string;@IsOptional() @IsString() @MaxLength(40) category?:string;@IsOptional() @IsBoolean() favorite?:boolean}
type SessionClaims = { sub: string; email: string; iat: number; started?: number };
const maxSessionSeconds = 24 * 60 * 60;

@Injectable()
class JwtGuard implements CanActivate {
  constructor(private jwt: JwtService) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    try {
      req.user = await this.jwt.verifyAsync<SessionClaims>(token);
      return true;
    } catch {
      throw new UnauthorizedException({ code: 'SESSION_EXPIRED', message: 'Please sign in again.' });
    }
  }
}
@Controller('auth')
class AuthController {
  constructor(private jwt: JwtService) {}
  @Post('renew')
  @UseGuards(JwtGuard)
  async renew(@Req() { user }: { user: SessionClaims }) {
    // Tokens issued before renewal was introduced use their original issue time.
    const started = user.started ?? user.iat;
    const now = Math.floor(Date.now() / 1000);
    const remaining = started + maxSessionSeconds - now;
    if (!Number.isSafeInteger(started) || started > now || remaining <= 0) {
      throw new UnauthorizedException({ code: 'SESSION_EXPIRED', message: 'Please sign in again.' });
    }
    const accessToken = await this.jwt.signAsync(
      { sub: user.sub, email: user.email, started, iat: now },
      { expiresIn: Math.min(8 * 60 * 60, remaining) },
    );
    return { accessToken };
  }

  @Post('register')
  async register(@Body() b: AuthDto) {
    const email = b.email.toLowerCase().trim();
    if (await db.user.findUnique({where:{email}})) throw new BadRequestException('Account already exists');
    const user = await db.user.create({data:{email,passwordHash:await bcrypt.hash(b.password,12)}});
    return {accessToken:await this.jwt.signAsync({sub:user.id,email})};
  }
  @Post('login')
  async login(@Body() b: AuthDto) {
    const user = await db.user.findUnique({where:{email:b.email.toLowerCase().trim()}});
    if (!user || !(await bcrypt.compare(b.password,user.passwordHash))) throw new UnauthorizedException('Invalid credentials');
    return {accessToken:await this.jwt.signAsync({sub:user.id,email:user.email})};
  }
}
@Controller('vault')
@UseGuards(JwtGuard)
class VaultController {
  @Get('categories')
  categories(@Req() req:any) {
    return listCategories(db, req.user.sub);
  }

  @Post('categories')
  addCategory(@Req() req:any, @Body() body: CategoryDto) {
    return createCategory(db, req.user.sub, body.name);
  }

  @Get()
  async list(@Req() req:any) {
    const rows = await db.entry.findMany({where:{userId:req.user.sub},orderBy:{createdAt:'desc'}});
    return rows.map(r=>({id:r.id,title:r.title,username:decrypt(r.username),signInMethod:r.signInMethod,password:r.passwordCipher===null?null:decrypt(r.passwordCipher),url:r.url,category:r.category,favorite:r.favorite,createdAt:r.createdAt.toISOString()}));
  }
  @Post()
  async create(@Req() req:any,@Body() b:EntryDto) {
    const row = await db.entry.create({data:{userId:req.user.sub,title:b.title,username:encrypt(b.username),...signInData(b),url:b.url||'',category:await resolveCategory(db,req.user.sub,b.category===undefined?'Personal':b.category)}});
    return {id:row.id};
  }
  @Patch(':id')
  async update(@Req() req:any,@Param('id') id:string,@Body() b:UpdateDto) {
    const where={id,userId:req.user.sub};
    const row=await db.entry.findFirst({where});
    if(!row) throw new NotFoundException();
    await db.entry.update({where:{id},data:{...(b.title!==undefined?{title:b.title}:{}),...(b.username!==undefined?{username:encrypt(b.username)}:{}),...(b.password!==undefined||b.signInMethod!==undefined?signInData(b,row):{}),...(b.url!==undefined?{url:b.url}:{}),...(b.category!==undefined?{category:await resolveCategory(db,req.user.sub,b.category)}:{}),...(b.favorite!==undefined?{favorite:b.favorite}:{})}});
    return {ok:true};
  }
  @Delete(':id')
  async remove(@Req() req:any,@Param('id') id:string) {
    const result=await db.entry.deleteMany({where:{id,userId:req.user.sub}});
    if(!result.count) throw new NotFoundException();
    return {ok:true};
  }
}
class NoteDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean() accountLocked?: boolean;
  @IsString() @MaxLength(120) title!: string;
  @IsString() @MaxLength(16000) body!: string;
  @ValidateIf((_, value) => value !== undefined)
  @IsString() @MaxLength(90000) sealed?: string;
}
class UnlockNoteDto {
  @IsString() @MinLength(1) password!: string;
  @IsInt() @Min(1) version!: number;
}
class NoteVersion {
  @IsOptional() @IsString() grant?: string;
  @IsInt() @Min(1) version!: number;
}
class EditNoteDto extends NoteDto {
  @IsOptional() @IsString() grant?: string;
  @IsInt() @Min(1) version!: number;
}
type AccountRequest = { user: { sub: string } };

function encodeNote({title, body, sealed, accountLocked}: NoteDto) {
  if (accountLocked && sealed !== undefined) throw new BadRequestException('Choose one lock type.');
  // A capability for this version only. Never include it in the note list.
  const grant = accountLocked ? randomBytes(32).toString('base64') : undefined;
  if (sealed !== undefined) {
    // v1 carries a base64 salt, nonce and authenticated ciphertext.
    const parts = sealed.split('.');
    if (body !== '' || parts.length !== 4 || parts[0] !== 'v1' ||
        parts[1].length !== 24 || parts[2].length !== 16 || parts[3].length < 24 ||
        parts.slice(1).some(part => Buffer.from(part, 'base64').toString('base64') !== part) ||
        Buffer.from(parts[1], 'base64').length !== 16 || Buffer.from(parts[2], 'base64').length !== 12) {
      throw new BadRequestException('Invalid protected note.');
    }
  } else if (!title.trim() && !body.trim()) {
    throw new BadRequestException('Enter a title or some text.');
  }
  return encrypt(JSON.stringify({title: title.trim(), body, sealed, grant}));
}

function readNote({id, content, updatedAt, version}: Note) {
  const {title, body, sealed, grant} = JSON.parse(decrypt(content));
  return {id, title, body: sealed || grant ? '' : body, sealed, accountLocked: !!grant, updatedAt: updatedAt.toISOString(), version};
}

@Controller('notes')
@UseGuards(JwtGuard)
class NotesController {
  private async current(userId: string, id: string, version: number) {
    const row = await db.note.findFirst({where: {id, userId, version}, select: {content:true}});
    if (!row) throw new ConflictException('Note changed or deleted. Refresh before trying again.');
    return JSON.parse(decrypt(row.content)) as {grant?: string; body: string};
  }

  private async authorizeChange(userId: string, id: string, input: NoteVersion) {
    const {grant} = await this.current(userId, id, input.version);
    if (grant && grant !== input.grant) throw new UnauthorizedException('Unlock this note first.');
  }

  @Post(':id/unlock')
  async unlock(@Req() req: AccountRequest, @Param('id') id: string, @Body() input: UnlockNoteDto) {
    const userId = req.user.sub;
    const user = await db.user.findUnique({where: {id:userId}, select:{passwordHash:true}});
    if (!user || !(await bcrypt.compare(input.password,user.passwordHash))) {
      throw new UnauthorizedException('Incorrect Vaultr password.');
    }
    const {body,grant} = await this.current(userId,id,input.version);
    if (!grant) throw new BadRequestException('This note does not use your account password.');
    return {body,grant};
  }

  @Get()
  async list(@Req() req: AccountRequest) {
    const rows = await db.note.findMany({where: {userId: req.user.sub}, orderBy: {updatedAt: 'desc'}});
    return rows.map(readNote);
  }

  @Post()
  async create(@Req() req: AccountRequest, @Body() input: NoteDto) {
    const row = await db.note.create({data: {userId: req.user.sub, content: encodeNote(input)}});
    return readNote(row);
  }

  @Patch(':id')
  async update(@Req() req: AccountRequest, @Param('id') id: string, @Body() input: EditNoteDto) {
    await this.authorizeChange(req.user.sub,id,input);
    const [row] = await db.note.updateManyAndReturn({
      where: {id, userId: req.user.sub, version: input.version},
      data: {content: encodeNote(input), version: {increment: 1}},
    });
    if (!row) throw new ConflictException('Note changed or deleted. Copy your edits before refreshing.');
    return readNote(row);
  }

  @Delete(':id')
  async remove(@Req() req: AccountRequest, @Param('id') id: string, @Body() input: NoteVersion) {
    await this.authorizeChange(req.user.sub,id,input);
    const result = await db.note.deleteMany({where: {id, userId: req.user.sub, version: input.version}});
    if (!result.count) throw new ConflictException('Note changed or deleted. Refresh before trying again.');
    return {ok: true};
  }
}

@Module({imports:[JwtModule.register({secret:secret!,signOptions:{expiresIn:'8h'}}),ThrottlerModule.forRoot([{ttl:60000,limit:30}])],controllers:[AuthController,VaultController,NotesController],providers:[JwtGuard,{provide:APP_GUARD,useClass:ThrottlerGuard}]})export class AppModule{}
