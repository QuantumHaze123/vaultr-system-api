const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, createCipheriv } = require('node:crypto');
process.env.FRONTEND_URL = 'http://localhost:3000';
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.ENCRYPTION_KEY = randomBytes(32).toString('hex');
process.env.DATABASE_URL = 'postgresql://localhost:1/unused';
require('reflect-metadata');
const { NestFactory, ModulesContainer } = require('@nestjs/core');
const { RequestMethod } = require('@nestjs/common');
const { JwtService } = require('@nestjs/jwt');
const { AppModule } = require('../dist/app.module');
const { SessionsService } = require('../dist/modules/auth/sessions.service');
const { JwtAuthGuard } = require('../dist/common/guards/jwt-auth.guard');
const { AuthService } = require('../dist/modules/auth/auth.service');
const { VaultService } = require('../dist/modules/vault/vault.service');
const { NotesService } = require('../dist/modules/notes/notes.service');
const { CategoriesService } = require('../dist/modules/categories/categories.service');
const { EncryptionService } = require('../dist/shared/encryption/encryption.service');
let app;
before(async () => {
  app = await NestFactory.createApplicationContext(AppModule, { logger: false, abortOnError: false });
});
after(async () => {
  await app?.close();
});

test('public routes and JWT guard coverage', () => {
  const routes = [];
  for (const mod of app.get(ModulesContainer).values()) {
    for (const { metatype: controller } of mod.controllers.values()) {
      for (const name of Object.getOwnPropertyNames(controller.prototype)) {
        const handler = controller.prototype[name];
        const verb = Reflect.getMetadata('method', handler);
        if (verb === undefined) continue;
        const route =
          RequestMethod[verb] +
          ' /' +
          [Reflect.getMetadata('path', controller), Reflect.getMetadata('path', handler)]
            .filter((part) => part !== '/')
            .join('/');
        const guards = [controller, handler].flatMap(
          (target) => Reflect.getMetadata('__guards__', target) || [],
        );
        assert.equal(
          guards.some((guard) => guard.name === 'JwtAuthGuard'),
          ![
            'POST /auth/passkeys/login',
            'POST /auth/passkeys/login/options',
            'POST /auth/login',
            'POST /auth/register',
          ].includes(route),
          route,
        );
        routes.push(route);
      }
    }
  }
  assert.deepEqual(
    routes.sort(),
    [
      'POST /auth/login',
      'POST /auth/register',
      'POST /auth/renew',
      'POST /auth/logout',
      'POST /auth/passkeys/login',
      'POST /auth/passkeys/login/options',
      'GET /auth/passkeys',
      'POST /auth/passkeys/register',
      'POST /auth/passkeys/register/options',
      'POST /auth/passkeys/remove',
      'GET /users/me',
      'PATCH /users/me',
      'GET /vault',
      'POST /vault/:id/password',
      'POST /vault/:id/password/options',
      'POST /vault',
      'PATCH /vault/:id',
      'DELETE /vault/:id',
      'GET /vault/categories',
      'POST /vault/categories',
      'GET /calendar',
      'POST /calendar',
      'PATCH /calendar/:id',
      'DELETE /calendar/:id',
      'GET /notes',
      'GET /notes/count',
      'POST /notes',
      'DELETE /notes/:id',
      'PATCH /notes/:id',
      'POST /notes/:id/unlock',
    ].sort(),
  );
});

test('dashboard counts only the current user’s notes without reading content', async () => {
  const { NotesRepository } = require('../dist/modules/notes/notes.repository');
  const { NotesController } = require('../dist/modules/notes/notes.controller');
  const repository = new NotesRepository({
    note: {
      count: async (query) => {
        assert.deepEqual(query, { where: { userId: 'owner' } });
        return 3;
      },
    },
  });
  const controller = new NotesController(new NotesService(repository));
  assert.deepEqual(await controller.count({ sub: 'owner' }), { count: 3 });
});

test('renewal keeps the initial issue time and absolute limit', async () => {
  const now = Math.floor(Date.now() / 1000);
  const session = await app.get(SessionsService).issue('user', 'test@example.invalid');
  const { sid } = app.get(JwtService).verify(session);
  const claims = { sid, iat: now - 86300, sub: 'user', email: 'test@example.invalid' };
  const service = app.get(AuthService);
  const { accessToken } = await service.renew(claims);
  const renewed = app.get(JwtService).verify(accessToken);
  assert.equal(renewed.started, claims.iat);
  assert.equal(renewed.exp, claims.iat + 86400);
  await assert.rejects(service.renew({ ...claims, started: now - 86401 }), { status: 401 });
});

test('legacy encrypted records and provider sign-in', async () => {
  const encryption = app.get(EncryptionService);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(process.env.ENCRYPTION_KEY, 'hex'), iv);
  const ciphertext = Buffer.concat([cipher.update('legacy'), cipher.final()]);
  assert.equal(
    encryption.decrypt(Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64')),
    'legacy',
  );
  const rows = [];
  const categories = new CategoriesService({});
  const vault = new VaultService(
    {
      create: (data) => rows.push({ ...data, id: String(rows.length) }),
      password: (userId, id) =>
        rows.find((r) => r.userId === userId && r.id === id && r.signInMethod === 'password'),
      find: (userId, id) => rows.find((r) => r.userId === userId && r.id === id),
      update: (userId, id, data) =>
        Object.assign(
          rows.find((r) => r.userId === userId && r.id === id),
          Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)),
        ),
      list: (id) =>
        rows.filter((row) => row.userId === id).map((row) => ({ ...row, createdAt: new Date() })),
    },
    categories,
    encryption,
  );
  const input = { title: 'Sample', username: 'me' };
  await vault.create('a', { ...input, password: 'example' });
  await vault.create('a', { ...input, signInMethod: 'github' });
  assert.notEqual(rows[0].username, input.username);
  await vault.create('a', { ...input, password: 'example' });
  await vault.create('b', { ...input, password: 'example' });
  assert.notEqual(rows[0].reuseTag, rows[3].reuseTag);
  const original = rows[0].passwordCipher;
  rows[0].passwordCipher = 'not decryptable';
  const list = await vault.list('a');
  assert.deepEqual(
    list.map((r) => [r.hasPassword, r.reused]),
    [
      [true, true],
      [false, false],
      [true, true],
    ],
  );
  for (const row of list)
    for (const field of ['password', 'passwordCipher', 'reuseTag']) assert.ok(!(field in row));
  assert.equal((await vault.list('b'))[0].reused, false);
  rows[0].passwordCipher = original;
  await assert.rejects(vault.password('b', '0'), { status: 404 });
  await assert.rejects(vault.password('a', '1'), { status: 404 });
  await vault.update('a', '0', { title: 'Changed', signInMethod: 'password' });
  assert.equal(rows[0].passwordCipher, original);
  assert.deepEqual(await vault.password('a', '0'), { password: 'example' });
  await vault.update('a', '0', { password: 'replacement' });
  assert.equal((await vault.list('a'))[0].reused, false);
  assert.deepEqual(await vault.password('a', '0'), { password: 'replacement' });
  await vault.update('a', '0', { signInMethod: 'google' });
  assert.equal(rows[0].passwordCipher, null);
  assert.equal(rows[0].reuseTag, null);
  await assert.rejects(categories.create('a', ' Work '), { status: 409 });
});
test('account locked notes conceal text and require a matching version and grant', async () => {
  let row;
  const repo = {
    create: (userId, content) =>
      (row = { userId, content, version: 1, id: 'note', updatedAt: new Date() }),
    current: (userId, id, version) =>
      row.userId === userId && id === row.id && version === row.version ? row : null,
    update: (userId, id, version, content) => [(row = { ...row, content, version: version + 1 })],
  };
  const notes = new NotesService(
    repo,
    { verifyPassword: async (_, p) => p === 'correct' },
    app.get(EncryptionService),
  );
  const input = { title: 'test', body: 'private', accountLocked: true };
  const saved = await notes.create('a', input);
  assert.equal(saved.body, '');
  assert.equal(saved.grant, undefined);
  await assert.rejects(notes.unlock('a', 'note', { version: 1, password: 'wrong' }), { status: 401 });
  await assert.rejects(notes.update('a', 'note', { ...input, version: 1 }), { status: 401 });
  const { grant, body } = await notes.unlock('a', 'note', { version: 1, password: 'correct' });
  assert.equal(body, input.body);
  const edited = await notes.update('a', 'note', { ...input, version: 1, grant });
  assert.equal(edited.version, 2);
  await assert.rejects(notes.remove('a', 'note', { version: 1, grant }), { status: 409 });
  await assert.rejects(notes.remove('a', 'note', { version: 2, grant }), { status: 401 });
});

test('profile changes are user scoped and email changes require a password', async () => {
  const { UsersService } = require('../dist/modules/users/users.service');
  const users = new UsersService(
    { byId: async () => ({ passwordHash: 'test' }), updateProfile: (id, data) => ({ id, ...data }) },
    { matches: async (p) => p === 'correct' },
  );
  await assert.rejects(users.updateProfile('a', { email: 'new@example.org' }), { status: 401 });
  await assert.rejects(users.updateProfile('a', { avatar: 'invalid' }), { status: 400 });
  assert.deepEqual(
    await users.updateProfile('a', {
      email: 'NEW@example.org',
      displayName: ' Name ',
      avatar: null,
      currentPassword: 'correct',
    }),
    { id: 'a', email: 'new@example.org', displayName: 'Name', avatar: null },
  );
});
test('calendar encrypts data and checks ownership, versions and dates', async () => {
  const { CalendarService } = require('../dist/modules/calendar/calendar.service');
  let row;
  const repo = {
    list: async (userId) => (row.userId === userId ? [row] : []),
    create: (userId, content) => (row = { id: '1', userId, content, version: 1 }),
    update: (userId, id, version, content) =>
      row.userId === userId && row.version === version
        ? [(row = { ...row, content, version: version + 1 })]
        : [],
    remove: (userId, id, version) => ({
      count: Number(row.userId === userId && row.version === version),
    }),
  };
  const service = new CalendarService(repo, app.get(EncryptionService));
  const input = {
    kind: 'reminder',
    title: 'Private reminder',
    details: '',
    start: '2028-02-29',
    end: '2028-02-29',
    allDay: true,
    alertMinutes: 0,
    done: false,
  };
  const item = await service.create('a', input);
  assert.equal(row.content.includes(input.title), false);
  assert.deepEqual(await service.list('b'), []);
  assert.equal((await service.list('a'))[0].title, input.title);
  await assert.rejects(service.update('b', '1', item), { status: 409 });
  await assert.rejects(service.create('a', { ...input, start: '2027-02-29' }), { status: 400 });
  await assert.rejects(
    service.create('a', {
      ...input,
      kind: 'event',
      allDay: false,
      start: '2027-01-02T01:00:00.000Z',
      end: '2027-01-02T00:00:00.000Z',
    }),
    { status: 400 },
  );
  assert.equal((await service.update('a', '1', { ...item, done: true })).done, true);
  await assert.rejects(service.remove('a', '1', 1), { status: 409 });
  assert.deepEqual(await service.remove('a', '1', 2), { ok: true });
  const series = {
    ...input,
    repeat: 'weekly',
    weekdays: [2, 3, 5],
    interval: 2,
    repeatUntil: '2028-05-01',
    completed: [input.start],
  };
  const saved = await service.create('a', series);
  assert.deepEqual(saved, { ...series, id: '1', version: 1 });
  assert.equal(row.content.includes(series.repeatUntil), false);
  for (const change of [
    { done: true },
    { kind: 'event' },
    { repeatUntil: '2027-12-01' },
    { completed: ['2028-02-31'] },
    { repeat: 'daily' },
    { repeat: undefined },
  ])
    await assert.rejects(service.create('a', { ...series, ...change }), { status: 400 });
});

test('weekly schedules accept only distinct weekday numbers', async () => {
  const { validate } = require('class-validator');
  const { CalendarDto } = require('../dist/modules/calendar/calendar.dto');
  async function hasWeekdayError(weekdays) {
    const errors = await validate(Object.assign(new CalendarDto(), { weekdays }));
    return errors.some((e) => e.property === 'weekdays');
  }
  for (const days of [undefined, [3], [0, 2, 4, 6]]) assert.equal(await hasWeekdayError(days), false);
  for (const days of [[], [2, 2], [7], [-1], [1.5], null])
    assert.equal(await hasWeekdayError(days), true);
});

test('passkeys require ownership, user verification and a fresh challenge', async () => {
  const { PasskeysService } = require('../dist/modules/auth/passkeys.service');
  const { isoCBOR } = require('@simplewebauthn/server/helpers');
  const { generateKeyPairSync, sign, createHash, randomUUID } = require('node:crypto');
  const challenges = new Map();
  let key;
  const db = {
    $transaction: (ops) => Promise.all(ops),
    passkeyChallenge: {
      create: ({ data }) => {
        const row = { ...data, id: randomUUID() };
        challenges.set(row.id, row);
        return row;
      },
      findUnique: ({ where }) => challenges.get(where.id),
      deleteMany: ({ where }) => {
        const row = challenges.get(where.id);
        return {
          count: Number(
            !!row &&
              row.userId === where.userId &&
              row.expiresAt > where.expiresAt.gt &&
              challenges.delete(where.id),
          ),
        };
      },
    },
    passkey: {
      findMany: () => (key ? [key] : []),
      create: ({ data }) => {
        key = data;
        return { id: data.id };
      },
      findUnique: ({ where }) =>
        key?.id === where.id ? { ...key, user: { email: 'user@example.org' } } : null,
      updateMany: ({ data, where }) => {
        assert.equal(where.counter, key.counter);
        Object.assign(key, data);
        return { count: 1 };
      },
      deleteMany: ({ where }) => {
        if (key.userId === where.userId && key.id === where.id) key = null;
      },
    },
  };
  const jwt = app.get(JwtService);
  const service = new PasskeysService(
    db,
    { verifyPassword: (_, pw) => pw === 'correct', profile: () => ({ email: 'user@example.org' }) },
    app.get(SessionsService),
  );
  await assert.rejects(service.enroll('user', 'bad'), { status: 401 });
  const enrollment = await service.enroll('user', 'correct');
  assert.equal(enrollment.options.authenticatorSelection.residentKey, 'required');
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const { x, y } = publicKey.export({ format: 'jwk' });
  const hash = (value) => createHash('sha256').update(value).digest();
  const encode = (value) => Buffer.from(value).toString('base64url');
  const rp = hash(enrollment.options.rp.id);
  const id = randomBytes(32);
  const credential = {
    id: encode(id),
    rawId: encode(id),
    type: 'public-key',
    clientExtensionResults: {},
  };
  const client = (type, challenge) =>
    Buffer.from(JSON.stringify({ type, challenge, origin: 'http://localhost:3000' }));
  const cose = isoCBOR.encode(
    new Map([
      [1, 2],
      [3, -7],
      [-1, 1],
      [-2, new Uint8Array(Buffer.from(x, 'base64url'))],
      [-3, new Uint8Array(Buffer.from(y, 'base64url'))],
    ]),
  );
  const authData = Buffer.concat([
    rp,
    Buffer.from([69]),
    Buffer.alloc(20),
    Buffer.from([0, id.length]),
    id,
    cose,
  ]);
  const attestation = isoCBOR.encode(
    new Map([
      ['fmt', 'none'],
      ['attStmt', new Map()],
      ['authData', new Uint8Array(authData)],
    ]),
  );
  const registration = {
    ...credential,
    response: {
      clientDataJSON: encode(client('webauthn.create', enrollment.options.challenge)),
      attestationObject: encode(attestation),
    },
  };
  await assert.rejects(service.register('other', enrollment.ticket, 'Laptop', registration), {
    status: 401,
  });
  await service.register('user', enrollment.ticket, 'Laptop', registration);
  const assertion = async (flags = 5, access) => {
    const { ticket, options } = access ?? (await service.options());
    const data = client('webauthn.get', options.challenge);
    const auth = Buffer.concat([rp, Buffer.from([flags, 0, 0, 0, access ? 2 : 1])]);
    const signature = sign('sha256', Buffer.concat([auth, hash(data)]), privateKey);
    return [
      ticket,
      {
        ...credential,
        response: {
          clientDataJSON: encode(data),
          authenticatorData: encode(auth),
          userHandle: enrollment.options.user.id,
          signature: encode(signature),
        },
      },
    ];
  };
  await assert.rejects(service.login(...(await assertion(1))), { status: 401 });
  const expired = await assertion();
  challenges.get(expired[0]).expiresAt = new Date(0);
  await assert.rejects(service.login(...expired), { status: 401 });
  const login = await assertion();
  const result = await service.login(...login);
  assert.equal(jwt.verify(result.accessToken).sub, 'user');
  assert.equal(key.counter, 1n);
  await assert.rejects(service.login(...login), { status: 401 });
  const { VaultController } = require('../dist/modules/vault/vault.controller');
  let reads = 0;
  const controller = new VaultController({ password: () => ++reads }, service);
  const read = (proof, id = 'row', sub = 'user') => controller.password({ sub }, id, proof);
  await assert.rejects(read({}), { status: 401 });
  await assert.rejects(read({ password: 'bad' }), { status: 401 });
  const access = await service.passwordOptions('user', 'row');
  const [ticket, response] = await assertion(5, access);
  const proof = { ticket, response };
  await assert.rejects(read(proof, 'other'), { status: 401 });
  await assert.rejects(read(proof, 'row', 'other'), { status: 401 });
  await assert.rejects(service.login(ticket, response), { status: 401 });
  assert.equal(reads, 0);
  assert.equal(await read(proof), 1);
  await assert.rejects(read(proof), { status: 401 });
  assert.equal(await read({ password: 'correct' }), 2);
  await service.remove('other', credential.id, 'correct');
  assert.ok(key);
  await service.remove('user', credential.id, 'correct');
  assert.equal(key, null);
  await assert.rejects(service.login(...(await assertion())), { status: 401 });
});

test('signing out revokes the current session and its renewals only', async () => {
  const sessions = app.get(SessionsService);
  const guard = app.get(JwtAuthGuard);
  const auth = app.get(AuthService);
  const first = await sessions.issue('sample', 'sample@example.invalid');
  const second = await sessions.issue('sample', 'sample@example.invalid');
  const check = async (token) => {
    const request = { headers: { authorization: 'Bearer ' + token } };
    await guard.canActivate({ switchToHttp: () => ({ getRequest: () => request }) });
    return request.user;
  };
  const claims = await check(first);
  assert.equal(claims.exp - claims.iat, 900);
  const refreshed = await auth.renew(claims);
  await check(refreshed.accessToken);
  auth.logout(claims);
  await assert.rejects(check(first), { status: 401 });
  await assert.rejects(check(refreshed.accessToken), { status: 401 });
  await assert.rejects(auth.renew(claims), { status: 401 });
  assert.equal((await check(second)).sub, 'sample');
});
