import { SessionsService } from './sessions.service';
import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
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
    private sessions: SessionsService,
  ) {}
  list(userId: string) {
    return this.db.passkey.findMany({
      where: { userId },
      select: summary,
      orderBy: { createdAt: 'desc' },
    });
  }
  async checkPassword(userId: string, password: string) {
    if (!(await this.users.verifyPassword(userId, password)))
      throw new UnauthorizedException('Incorrect account password.');
  }
  async remove(userId: string, id: string, password: string) {
    await this.checkPassword(userId, password);
    await this.db.passkey.deleteMany({ where: { id, userId } });
    return { ok: true };
  }
  // Keep the purpose server-side. Base64url challenges never contain a colon.
  private async issue<T extends { challenge: string }>(options: T, userId: string | null, scope = '') {
    const [, ticket] = await this.db.$transaction([
      this.db.passkeyChallenge.deleteMany({ where: { expiresAt: { lte: new Date() } } }),
      this.db.passkeyChallenge.create({
        data: { userId, challenge: scope + options.challenge, expiresAt: new Date(Date.now() + 180000) },
      }),
    ]);
    return { options, ticket: ticket.id };
  }
  private async consume(id: string, userId: string | null, scope = '') {
    const row = await this.db.passkeyChallenge.findUnique({ where: { id } });
    if (!row || row.userId !== userId) throw invalid();
    const challenge = row.challenge.slice(scope.length);
    if (!row.challenge.startsWith(scope) || !challenge || challenge.includes(':')) throw invalid();
    // Concurrent requests must not both use the same challenge.
    const { count } = await this.db.passkeyChallenge.deleteMany({
      where: { id, userId, expiresAt: { gt: new Date() } },
    });
    if (count !== 1) throw invalid();
    return challenge;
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
  async passwordOptions(userId: string, entryId: string) {
    const keys = await this.list(userId);
    if (!keys.length) throw new BadRequestException('No passkey registered. Use your account password.');
    const options = await generateAuthenticationOptions({
      rpID: origin.hostname,
      userVerification: 'required',
      allowCredentials: keys.map(({ id }) => ({ id })),
    });
    return this.issue(options, userId, 'password:' + encodeURIComponent(entryId) + ':');
  }
  async verifyPasswordAccess(
    userId: string,
    entryId: string,
    ticket: string,
    response: AuthenticationResponseJSON,
  ) {
    const challenge = await this.consume(
      ticket,
      userId,
      'password:' + encodeURIComponent(entryId) + ':',
    );
    await this.verifyAssertion(challenge, response, userId);
  }
  private async verifyAssertion(
    expectedChallenge: string,
    response: AuthenticationResponseJSON,
    owner?: string,
  ) {
    if (typeof response.id !== 'string' || !response.id || response.id.length > 2048) throw invalid();
    const key = await this.db.passkey.findUnique({
      where: { id: response.id },
      include: { user: { select: { email: true } } },
    });
    if (!key || (owner !== undefined && key.userId !== owner)) throw invalid();
    // With an explicit credential list, authenticators may omit the user handle.
    const handle = response.response?.userHandle;
    if ((!owner || handle) && handle !== Buffer.from(key.userId).toString('base64url')) throw invalid();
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
    return key;
  }
  async login(ticket: string, response: AuthenticationResponseJSON) {
    const key = await this.verifyAssertion(await this.consume(ticket, null), response);
    const email = key.user.email;
    return { email, accessToken: await this.sessions.issue(key.userId, email) };
  }
}
