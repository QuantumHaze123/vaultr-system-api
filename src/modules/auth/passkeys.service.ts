import {
  Injectable,
  UnauthorizedException,
  ConflictException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { PrismaService } from '../../database/prisma.service';
import { config } from '../../config/app.config';
import { UsersService } from '../users/users.service';

const origin = new URL(config.origin);
const expected = {
  expectedOrigin: origin.origin,
  expectedRPID: origin.hostname,
  requireUserVerification: true,
};
const invalid = () => new UnauthorizedException('Passkey verification failed. Please try again.');
const summary = { id: true, name: true, createdAt: true } as const;

@Injectable()
export class PasskeysService {
  constructor(
    private db: PrismaService,
    private users: UsersService,
    private jwt: JwtService,
  ) {}
  list(userId: string) {
    return this.db.passkey.findMany({
      where: { userId },
      select: summary,
      orderBy: { createdAt: 'desc' },
    });
  }
  private async checkPassword(userId: string, password: string) {
    if (!(await this.users.verifyPassword(userId, password)))
      throw new UnauthorizedException('Incorrect account password.');
  }
  async remove(userId: string, id: string, password: string) {
    await this.checkPassword(userId, password);
    await this.db.passkey.deleteMany({ where: { id, userId } });
    return { ok: true };
  }
  // Registration challenges belong to one account. Discoverable sign-in challenges have no owner.
  private async issue<T extends { challenge: string }>(options: T, userId: string | null) {
    const [, ticket] = await this.db.$transaction([
      this.db.passkeyChallenge.deleteMany({ where: { expiresAt: { lte: new Date() } } }),
      this.db.passkeyChallenge.create({
        data: { userId, challenge: options.challenge, expiresAt: new Date(Date.now() + 180000) },
      }),
    ]);
    return { options, ticket: ticket.id };
  }
  private async consume(id: string, userId: string | null) {
    const row = await this.db.passkeyChallenge.findUnique({ where: { id } });
    if (!row || row.userId !== userId) throw invalid();
    // Concurrent requests must not both use the same challenge.
    const { count } = await this.db.passkeyChallenge.deleteMany({
      where: { id, userId, expiresAt: { gt: new Date() } },
    });
    if (count !== 1) throw invalid();
    return row.challenge;
  }
  async enroll(userId: string, password: string) {
    await this.checkPassword(userId, password);
    const { email } = await this.users.profile(userId);
    return this.issue(
      await generateRegistrationOptions({
        rpName: 'Vault-R',
        rpID: origin.hostname,
        userName: email,
        userID: Buffer.from(userId),
        attestationType: 'none',
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        excludeCredentials: (await this.list(userId)).map(({ id }) => ({ id })),
      }),
      userId,
    );
  }
  async register(userId: string, ticket: string, name: string, response: RegistrationResponseJSON) {
    const expectedChallenge = await this.consume(ticket, userId);
    const result = await verifyRegistrationResponse({ ...expected, expectedChallenge, response }).catch(
      () => {
        throw invalid();
      },
    );
    if (!result.verified) throw invalid();
    const { id, publicKey, counter } = result.registrationInfo.credential;
    try {
      return await this.db.passkey.create({
        data: {
          userId,
          id,
          publicKey: Buffer.from(publicKey),
          counter: BigInt(counter),
          name: name.trim(),
        },
        select: summary,
      });
    } catch (error) {
      if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002')
        throw new ConflictException('This passkey is already registered.');
      throw error;
    }
  }
  async options() {
    return this.issue(
      await generateAuthenticationOptions({ rpID: origin.hostname, userVerification: 'required' }),
      null,
    );
  }
  async login(ticket: string, response: AuthenticationResponseJSON) {
    const expectedChallenge = await this.consume(ticket, null);
    if (typeof response.id !== 'string' || !response.id || response.id.length > 2048) throw invalid();
    const key = await this.db.passkey.findUnique({
      where: { id: response.id },
      include: { user: { select: { email: true } } },
    });
    if (!key || response.response?.userHandle !== Buffer.from(key.userId).toString('base64url'))
      throw invalid();
    const result = await verifyAuthenticationResponse({
      ...expected,
      expectedChallenge,
      response,
      credential: { id: key.id, publicKey: new Uint8Array(key.publicKey), counter: Number(key.counter) },
    }).catch(() => {
      throw invalid();
    });
    if (!result.verified) throw invalid();
    const { count } = await this.db.passkey.updateMany({
      where: { id: key.id, userId: key.userId, counter: key.counter },
      data: { counter: BigInt(result.authenticationInfo.newCounter) },
    });
    if (!count) throw invalid();
    const email = key.user.email;
    return { email, accessToken: await this.jwt.signAsync({ sub: key.userId, email }) };
  }
}
