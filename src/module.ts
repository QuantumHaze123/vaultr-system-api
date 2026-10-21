import {Module,Controller,Post,Get,Patch,Delete,Body,Param,Req,UnauthorizedException,BadRequestException,NotFoundException,UseGuards,CanActivate,ExecutionContext,Injectable} from '@nestjs/common';
import {JwtModule,JwtService} from '@nestjs/jwt';
import {ThrottlerModule,ThrottlerGuard} from '@nestjs/throttler';
import {APP_GUARD} from '@nestjs/core';
import {IsEmail,IsString,MinLength,IsOptional,IsBoolean,IsIn,IsUrl} from 'class-validator';
import * as bcrypt from 'bcryptjs';
import {PrismaClient} from '@prisma/client';
import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from 'crypto';
const secret=process.env.JWT_SECRET;const encryptionKey=process.env.ENCRYPTION_KEY;
if(!secret||secret.length<32||!encryptionKey||!/^[0-9a-fA-F]{64}$/.test(encryptionKey))throw new Error('Set JWT_SECRET (32+ characters) and ENCRYPTION_KEY (64 hex characters) in environment');
const key=Buffer.from(encryptionKey,'hex');
const db = new PrismaClient();
function encrypt(s:string){const iv=randomBytes(12);const cipher=createCipheriv('aes-256-gcm',key,iv);const ciphertext=Buffer.concat([cipher.update(s,'utf8'),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),ciphertext]).toString('base64')}
function decrypt(s:string){const b=Buffer.from(s,'base64');const dec=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));dec.setAuthTag(b.subarray(12,28));return Buffer.concat([dec.update(b.subarray(28)),dec.final()]).toString('utf8')}
class AuthDto{@IsEmail() email!:string;@IsString() @MinLength(12) password!:string}
class EntryDto{@IsString() @MinLength(1) title!:string;@IsString() @MinLength(1) username!:string;@IsString() @MinLength(1) password!:string;@IsOptional() @IsString() url?:string;@IsOptional() @IsIn(['Personal','Work','Finance','Social']) category?:string}
class UpdateDto{@IsOptional() @IsString() @MinLength(1) title?:string;@IsOptional() @IsString() @MinLength(1) username?:string;@IsOptional() @IsString() @MinLength(1) password?:string;@IsOptional() @IsString() url?:string;@IsOptional() @IsIn(['Personal','Work','Finance','Social']) category?:string;@IsOptional() @IsBoolean() favorite?:boolean}
@Injectable()class JwtGuard implements CanActivate{constructor(private jwt:JwtService){}async canActivate(ctx:ExecutionContext){const req=ctx.switchToHttp().getRequest();const token=(req.headers.authorization||'').replace(/^Bearer /,'');try{req.user=await this.jwt.verifyAsync(token);return true}catch{throw new UnauthorizedException()}}}
@Controller('auth')
class AuthController {
  constructor(private jwt: JwtService) {}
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
  @Get()
  async list(@Req() req:any) {
    const rows = await db.entry.findMany({where:{userId:req.user.sub},orderBy:{createdAt:'desc'}});
    return rows.map(r=>({id:r.id,title:r.title,username:decrypt(r.username),password:decrypt(r.passwordCipher),url:r.url,category:r.category,favorite:r.favorite,createdAt:r.createdAt.toISOString()}));
  }
  @Post()
  async create(@Req() req:any,@Body() b:EntryDto) {
    const row = await db.entry.create({data:{userId:req.user.sub,title:b.title,username:encrypt(b.username),passwordCipher:encrypt(b.password),url:b.url||'',category:b.category||'Personal'}});
    return {id:row.id};
  }
  @Patch(':id')
  async update(@Req() req:any,@Param('id') id:string,@Body() b:UpdateDto) {
    const where={id,userId:req.user.sub};
    const row=await db.entry.findFirst({where});
    if(!row) throw new NotFoundException();
    await db.entry.update({where:{id},data:{...(b.title!==undefined?{title:b.title}:{}),...(b.username!==undefined?{username:encrypt(b.username)}:{}),...(b.password!==undefined?{passwordCipher:encrypt(b.password)}:{}),...(b.url!==undefined?{url:b.url}:{}),...(b.category!==undefined?{category:b.category}:{}),...(b.favorite!==undefined?{favorite:b.favorite}:{})}});
    return {ok:true};
  }
  @Delete(':id')
  async remove(@Req() req:any,@Param('id') id:string) {
    const result=await db.entry.deleteMany({where:{id,userId:req.user.sub}});
    if(!result.count) throw new NotFoundException();
    return {ok:true};
  }
}
@Module({imports:[JwtModule.register({secret:secret!,signOptions:{expiresIn:'8h'}}),ThrottlerModule.forRoot([{ttl:60000,limit:30}])],controllers:[AuthController,VaultController],providers:[JwtGuard,{provide:APP_GUARD,useClass:ThrottlerGuard}]})export class AppModule{}
