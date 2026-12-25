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
      'GET /auth/registration',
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
      'GET /vault/emails',
      'GET /vault/summary',
      'POST /vault/search',
      'POST /vault/batch-delete',
      'POST /notes/batch-delete',
      'POST /calendar/batch-delete',
      'POST /vault/:id/password',
      'POST /vault/:id/password/options',
      'POST /vault',
      'PATCH /vault/:id',
      'DELETE /vault/:id',
      'GET /vault/categories',
      'POST /vault/categories',
      'GET /calendar',
      'GET /calendar/list',
      'POST /notes/search',
      'GET /push/key',
      'POST /push/subscribe',
      'POST /push/remove',
      'POST /push/test',
      'GET /push/history',
      'POST /push/read',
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
        rows.find((r) => r.userId === userId && r.id === id && ['password', 'mpin'].includes(r.signInMethod)),
      find: (userId, id) => rows.find((r) => r.userId === userId && r.id === id),
      update: (userId, id, data) =>
        Object.assign(
          rows.find((r) => r.userId === userId && r.id === id),
          Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)),
        ),
      count: ({ userId }) => rows.filter((row) => row.userId === userId).length,
      reused: (id) =>
        rows.filter(
          (r) =>
            r.userId === id &&
            r.reuseTag &&
            rows.some((x) => x.userId === id && x !== r && x.reuseTag === r.reuseTag),
        ),
      list: ({ userId: id }, skip, take) =>
        rows
          .filter((row) => row.userId === id)
          .slice(skip, skip + take)
          .map((row) => ({ ...row, createdAt: new Date() })),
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
  const list = (await vault.list('a')).items;
  const last = await vault.list('a', { page: '4', limit: '1' });
  assert.deepEqual(
    [last.page, last.total, last.limit, last.totalPages, last.items.length, last.items[0].reused],
    [3, 3, 1, 3, 1, true],
  );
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
  assert.equal((await vault.list('b')).items[0].reused, false);
  rows[0].passwordCipher = original;
  await assert.rejects(vault.password('b', '0'), { status: 404 });
  await assert.rejects(vault.password('a', '1'), { status: 404 });
  await vault.update('a', '0', { title: 'Changed', signInMethod: 'password' });
  assert.equal(rows[0].passwordCipher, original);
  assert.deepEqual(await vault.password('a', '0'), { password: 'example' });
  await vault.update('a', '0', { password: 'replacement' });
  assert.equal((await vault.list('a')).items[0].reused, false);
  assert.deepEqual(await vault.password('a', '0'), { password: 'replacement' });
  for (const password of [undefined, '', '123', '1234a', '1234567890123', 1234]) {
    await assert.rejects(vault.create('a', { ...input, signInMethod: 'mpin', password }), { status: 400 });
  }
  await assert.rejects(vault.update('a', '0', { signInMethod: 'mpin' }), { status: 400 });
  await vault.update('a', '0', { signInMethod: 'mpin', password: '0012' });
  assert.notEqual(rows[0].passwordCipher, '0012');
  assert.equal(rows[0].reuseTag, null);
  await vault.update('a', '0', { signInMethod: 'mpin', title: 'Bank' });
  assert.deepEqual(await vault.password('a', '0'), { password: '0012' });
  await assert.rejects(vault.password('b', '0'), { status: 404 });
  await assert.rejects(vault.update('a', '0', { password: 'abcd' }), { status: 400 });
  await assert.rejects(vault.update('a', '0', { signInMethod: 'password' }), { status: 400 });
  const pin = (await vault.list('a')).items[0];
  assert.equal(pin.signInMethod, 'mpin');
  assert.equal(pin.hasPassword, true);
  assert.ok(!('passwordCipher' in pin) && !('password' in pin));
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
  const now = Date.now();
  const snoozes = { [now]: now + 600000 };
  const custom = await service.create('a', { ...input, alertTime: '17:45' });
  assert.equal(custom.alertTime, '17:45');
  assert.equal((await service.list('a'))[0].alertTime, '17:45');
  const item = await service.create('a', { ...input, snoozes });
  assert.deepEqual(item.snoozes, snoozes);
  assert(!row.content.includes(String(now)));
  await assert.rejects(service.create('a', { ...input, snoozes: { bad: now } }), { status: 400 });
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

test('push scheduling tracks local weeks, lead times, DST, month ends and completion', () => {
  const { dueAlert } = require('../dist/modules/push/due');
  const base = {
    id: 'id',
    kind: 'reminder',
    start: '2026-12-30T10:00:00.000Z',
    repeat: 'weekly',
    weekdays: [3],
    alertMinutes: 10,
  };
  const when = Date.parse('2027-01-06T09:50:00Z');
  const due = (change = {}, at = when) => dueAlert({ ...base, ...change }, 'Asia/Manila', at);
  assert.equal(due().at, when);
  assert(!due({}, when - 1));
  assert(!due({}, when + 300000));
  assert(!due({ completed: ['2027-01-06'] }));
  assert(!due({ repeatUntil: '2027-01-05' }));
  assert(!due({ interval: 2 }));
  assert(!due({ done: true }));
  assert(!due({ alertMinutes: -1 }));
  assert(due({ kind: 'event', repeat: undefined, start: '2027-01-06T10:00:00.000Z' }));
  assert(
    due(
      { allDay: true, start: '2027-01-31', repeat: 'monthly', alertMinutes: 0 },
      Date.parse('2027-02-28T01:00:00Z'),
    ),
  );
  assert(
    dueAlert(
      { ...base, repeat: 'daily', start: '2026-03-07T14:00:00Z' },
      'America/New_York',
      Date.parse('2026-03-08T12:50:00Z'),
    ),
  );
});
test('push service limits recipients, uses encrypted subscriptions, retries failures and retires invalid devices', async (t) => {
  const { PushService, endpointId } = require('../dist/modules/push/push.service');
  const webpush = require('web-push');
  assert.throws(() => endpointId('https://localhost/'));
  assert.throws(() => endpointId('https://fcm.googleapis.com.example.org/device'));
  const endpoint = 'https://fcm.googleapis.com/fcm/send/sample';
  const id = endpointId(endpoint);
  const device = { id, userId: 'u', createdAt: new Date(0), zone: 'Asia/Manila' };
  let claimed = false,
    removed = false,
    sent = false;
  const db = {
    pushDevice: {
      upsert: async () => ({ userId: 'u' }),
      updateMany: async ({ data }) => Object.assign(device, data),
      findFirst: async ({ where }) => (where.userId === 'u' ? device : null),
      findMany: async () => [device],
      deleteMany: async () => {
        removed = true;
      },
    },
    pushDelivery: {
      createMany: async () => {
        if (claimed) return { count: 0 };
        claimed = true;
        return { count: 1 };
      },
      updateMany: async () => {
        sent = true;
      },
      deleteMany: async () => {
        claimed = false;
      },
    },
  };
  const calendar = {
    list: async (owner) => {
      assert.equal(owner, 'u');
      return [
        {
          id: 'x',
          kind: 'reminder',
          start: new Date(Date.now() - 1000).toISOString(),
          alertMinutes: 0,
          title: 'Pay bill',
          details: 'secret',
        },
      ];
    },
  };
  const service = new PushService(db, calendar, app.get(EncryptionService));
  service.keys = () => webpush.generateVAPIDKeys();
  const keys = webpush.generateVAPIDKeys();
  const sub = {
    endpoint,
    zone: 'Asia/Manila',
    auth: randomBytes(16).toString('base64url'),
    p256dh: keys.publicKey,
  };
  await assert.rejects(service.subscribe('other', sub), { status: 409 });
  await service.subscribe('u', sub);
  assert(!device.subscription.includes(endpoint));
  await assert.rejects(service.test('other', id), { status: 404 });
  const payloads = [];
  let failure = 503;
  t.mock.method(webpush, 'sendNotification', async (target, body, opts) => {
    assert.equal(target.endpoint, endpoint);
    assert.equal(opts.TTL, JSON.parse(body).kind === 'test' ? 300 : 86400);
    assert(webpush.generateRequestDetails(target, body, opts).body.length > 0);
    payloads.push(body);
    if (failure) throw { statusCode: failure };
  });
  await service.tick();
  assert(!claimed);
  failure = 0;
  await service.tick();
  await service.tick();
  assert(sent);
  assert.equal(payloads.length, 2);
  assert.equal(JSON.parse(payloads[0]).title, 'Pay bill');
  assert.doesNotMatch(payloads.join(''), /private|secret/);
  failure = 410;
  await assert.rejects(service.test('u', id), { status: 404 });
  assert(removed);
});

test('snooze fires once per delivery key, respects completion and leaves the next week unchanged', () => {
  const { dueAlerts } = require('../dist/modules/push/due');
  const zone = 'Asia/Manila';
  const start = '2026-12-30T15:58:00.000Z';
  const at = Date.parse(start) - 300000,
    until = at + 900000;
  for (const kind of ['event', 'reminder']) {
    const row = {
      kind,
      start,
      alertMinutes: 5,
      id: 'one',
      snoozes: { [at]: until },
      ...(kind === 'reminder' ? { repeat: 'weekly', weekdays: [3] } : {}),
    };
    assert.deepEqual(dueAlerts(row, zone, at), []);
    assert.deepEqual(dueAlerts(row, zone, until - 1), []);
    const [again] = dueAlerts(row, zone, until);
    assert.equal(again.at, until);
    assert.equal(again.key, 'one-' + at + '-s' + until);
    assert.deepEqual(dueAlerts(row, zone, until + 300000), []);
    assert.deepEqual(dueAlerts({ ...row, done: true }, zone, until), []);
    if (kind === 'reminder') {
      assert.deepEqual(dueAlerts({ ...row, completed: ['2026-12-30'] }, zone, until), []);
      assert.equal(dueAlerts(row, zone, at + 7 * 86400000).length, 1);
    }
  }
});

test('vault validates page bounds and applies filters, stable ordering and database limits', async () => {
  const { ListDto } = require('../dist/modules/vault/dto/list.dto');
  const { validateSync } = require('class-validator');
  const { VaultRepository } = require('../dist/modules/vault/vault.repository');
  for (const q of [
    { page: '0' },
    { page: '-1' },
    { limit: '1.5' },
    { limit: '101' },
    { limit: '0' },
    { limit: ['10', '20'] },
    { order: 'bad' },
    { userId: 'x' },
  ])
    assert(
      validateSync(Object.assign(new ListDto(), q), { whitelist: true, forbidNonWhitelisted: true })
        .length > 0,
    );
  for (const limit of ['5', '10', '25', '50', '100'])
    assert.equal(validateSync(Object.assign(new ListDto(), { limit, page: '2' })).length, 0);
  let query;
  const repo = new VaultRepository({
    entry: {
      groupBy: async ({ where, by }) => {
        assert.equal(where.userId, 'a');
        return by.includes('reuseTag')
          ? [{ reuseTag: 'tag', _count: { id: 2 } }]
          : [{ favorite: true, category: 'Work', signInMethod: 'password', _count: { id: 15 } }];
      },
      findMany: async (options) => {
        query = options;
        return options.select.title ? [] : [{ id: 'match', username: 'a@example.org' }];
      },
      count: async () => 15,
    },
  });
  const vault = new VaultService(repo, {}, { decrypt: (value) => value });
  const first = await vault.list('a');
  assert.deepEqual([query.skip, query.take, first.page, first.totalPages], [0, 10, 1, 2]);
  assert(!query.select.passwordCipher);
  assert.deepEqual(query.orderBy, [{ createdAt: 'desc' }, { id: 'asc' }]);
  await vault.list('a', {
    page: '2',
    limit: '10',
    view: 'passwords',
    category: 'Work',
    reused: 'true',
    order: 'asc',
    search: 'EXAMPLE',
  });
  assert.equal(query.where.userId, 'a');
  assert.equal(query.where.category, 'Work');
  assert.equal(query.where.signInMethod, 'password');
  assert.deepEqual(query.where.OR[0].id.in, ['match']);
  assert.deepEqual(query.where.reuseTag.in, ['tag']);
  assert.deepEqual([query.skip, query.take], [10, 10]);
  assert.deepEqual(query.orderBy, [{ title: 'asc' }, { id: 'asc' }]);
  const totals = await vault.summary('a');
  assert.deepEqual(
    [totals.total, totals.reused, totals.favorites, totals.categories.Work],
    [15, 2, 15, 15],
  );
});

test('notes page across encrypted batches and never search a protected body', async () => {
  const encryption = app.get(EncryptionService);
  const calls = [];
  const rows = Array.from({ length: 105 }, (_, i) => ({
    id: String(i),
    version: 1,
    updatedAt: new Date(),
    content: encryption.encrypt(
      JSON.stringify({
        title: 'Note ' + i,
        body:
          i === 104
            ? 'vaultr:rich:v1:' +
              JSON.stringify({
                type: 'doc',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Needle' }] }],
              })
            : 'Needle',
        grant: i === 101 ? 'hidden' : undefined,
      }),
    ),
  }));
  const service = new NotesService(
    {
      count: async (user) => (user === 'a' ? rows.length : 0),
      list: async (user, skip, take) => {
        assert.equal(user, 'a');
        calls.push([skip, take]);
        return rows.slice(skip, skip + take);
      },
    },
    {},
    encryption,
  );
  const page = await service.list('a', { page: '5', limit: '25' });
  assert.deepEqual(calls, [[100, 25]]);
  assert.deepEqual([page.total, page.totalPages, page.items.length], [105, 5, 5]);
  assert.equal(page.items[1].body, '');
  const matched = await service.list('a', { page: '99', limit: '10' }, 'needle');
  assert.deepEqual(
    [matched.total, matched.page, matched.items.length, matched.items.at(-1).id],
    [104, 11, 4, '104'],
  );
  assert.equal((await service.list('a', {}, 'paragraph')).total, 0);
});

test('schedule pages filter before slicing, preserve off-page alerts and page completed occurrences', () => {
  const { calendarPage } = require('../dist/modules/calendar/calendar-page');
  const now = Date.parse('2026-12-24T08:00:00Z');
  const base = {
    kind: 'reminder',
    start: '2026-12-23T08:00:00.000Z',
    end: '2026-12-23T08:00:00.000Z',
    done: false,
    allDay: false,
    alertMinutes: 0,
    version: 1,
  };
  const series = {
    ...base,
    id: 'weekly',
    repeat: 'weekly',
    weekdays: [3],
    completed: ['2026-12-23', '2026-12-30'],
  };
  const event = {
    ...base,
    id: 'event',
    kind: 'event',
    start: '2026-12-24T08:01:00.000Z',
    end: '2026-12-24T09:00:00.000Z',
  };
  const records = [event, series, { ...base, id: 'old', kind: 'event' }, { ...base, id: 'once' }];
  const get = (view, page = '1') =>
    calendarPage(records, { view, page, limit: '1', zone: 'Asia/Manila' }, now);
  assert.equal(get('events').items[0].id, 'event');
  assert.equal(get('past').items[0].id, 'old');
  assert.equal(get('reminders').total, 2);
  assert.equal(get('reminders', '2').items[0].start, '2027-01-06T08:00:00.000Z');
  assert(get('reminders', '2').alerts.some((a) => a.id === 'event'));
  assert.equal(get('completed').total, 2);
  assert.equal(get('completed', '2').items[0].series.start, base.start);
  assert.equal(get('completed').items[0].done, true);
  assert.equal(get('recurring').total, 1);
  assert.throws(() => calendarPage(records, { view: 'events', zone: 'bogus' }, now), { status: 400 });
  const monthly = { ...base, id: 'monthly', repeat: 'monthly', start: '2026-01-31T08:00:00.000Z' };
  assert.equal(
    calendarPage([monthly], { view: 'reminders', zone: 'UTC' }, Date.parse('2026-02-04')).items[0].start,
    '2026-02-28T08:00:00.000Z',
  );
});

test('batch deletion validates input and rolls back incomplete selections', async () => {
  const { plainToInstance } = require('class-transformer');
  const { validate } = require('class-validator');
  const { DeleteItemsDto, DeleteEntriesDto } = require('../dist/common/batch-delete');
  const { VaultRepository } = require('../dist/modules/vault/vault.repository');
  const ids = [require('node:crypto').randomUUID(), require('node:crypto').randomUUID()];
  const ref = { id: ids[0], version: 1 };
  for (const items of [[], [ref, ref], [null], [{ id: ref.id }], [{ ...ref, version: 0 }]]) {
    assert((await validate(plainToInstance(DeleteItemsDto, { items }))).length);
  }
  for (const values of [
    [],
    ['bad'],
    [ref.id, ref.id],
    Array.from({ length: 101 }, () => require('node:crypto').randomUUID()),
  ]) {
    assert((await validate(plainToInstance(DeleteEntriesDto, { ids: values }))).length);
  }
  let count = 1;
  const repo = new VaultRepository({
    $transaction: (run) =>
      run({
        entry: {
          deleteMany: async ({ where }) => {
            assert.deepEqual(where, { userId: 'owner', id: { in: ids } });
            return { count };
          },
        },
      }),
  });
  await assert.rejects(repo.removeBatch('owner', ids), /Selection changed/);
  count = 2;
  assert.deepEqual(await repo.removeBatch('owner', ids), { count });
});

test('protected or stale notes prevent batch deletion before any writes', async () => {
  const encryption = app.get(EncryptionService);
  const items = [
    { id: 'first', version: 1 },
    { id: 'second', version: 2 },
  ];
  const row = (ref, data) => ({
    ...ref,
    updatedAt: new Date(),
    content: encryption.encrypt(JSON.stringify(data)),
  });
  const rows = [row(items[0], { title: 'Sample', body: '' })];
  let writes = 0;
  const service = new NotesService(
    {
      selected: async () => rows,
      removeBatch: async () => {
        writes++;
      },
    },
    {},
    encryption,
  );
  await assert.rejects(service.removeBatch('owner', items), /Selection changed/);
  for (const protection of [{ grant: 'test' }, { sealed: 'test' }]) {
    rows[1] = row(items[1], protection);
    await assert.rejects(service.removeBatch('owner', items), /protected notes/);
  }
  assert.equal(writes, 0);
});

test('all-day alerts use the selected local time for monthly push and calendar pages', async () => {
  const { dueAlert } = require('../dist/modules/push/due');
  const { calendarPage } = require('../dist/modules/calendar/calendar-page');
  const { CalendarDto } = require('../dist/modules/calendar/calendar.dto');
  const { validate } = require('class-validator');
  const zone = 'Asia/Manila';
  const item = {
    id: 'sample',
    version: 1,
    title: 'Example',
    details: '',
    kind: 'reminder',
    done: false,
    start: '2027-01-16',
    end: '2027-01-16',
    allDay: true,
    alertTime: '18:35',
    alertMinutes: 0,
    repeat: 'monthly',
  };
  const at = Date.parse('2027-02-16T10:35:00Z');
  assert.equal(dueAlert(item, zone, at - 1), undefined);
  assert.equal(dueAlert(item, zone, at).at, at);
  assert.equal(dueAlert({ ...item, alertMinutes: 15 }, zone, at - 900000).at, at - 900000);
  assert.equal(
    dueAlert({ ...item, alertTime: '00:00' }, zone, Date.parse('2027-02-15T16:00Z')).at,
    Date.parse('2027-02-15T16:00Z'),
  );
  assert.equal(dueAlert({ ...item, alertMinutes: -1 }, zone, at), undefined);
  const page = calendarPage([item], { zone, view: 'reminders' }, at);
  assert.equal(page.items[0].start, '2027-02-16');
  assert.equal(page.alerts[0].alertTime, '18:35');
  for (const alertTime of ['24:00', '08:60', 'bad', null]) {
    const errors = await validate(Object.assign(new CalendarDto(), item, { alertTime }));
    assert(errors.some((e) => e.property === 'alertTime'));
  }
});

test('owner-only registration fails closed and preserves the current session', async () => {
  const { config } = require('../dist/config/app.config');
  const previous = config.ownerId;
  const created = [];
  const service = new AuthService(
    {},
    {},
    {
      exists: async () => false,
      register: async (email) => created.push(email),
    },
  );
  const input = { email: 'Example@example.org', password: 'dummy password' };
  try {
    config.ownerId = '';
    await assert.rejects(service.register('owner', input), { status: 403 });
    config.ownerId = 'owner';
    await assert.rejects(service.register('other', input), { status: 403 });
    assert.equal(created.length, 0);
    assert.deepEqual(await service.register('owner', input), { created: true });
    assert.deepEqual(created, ['example@example.org']);
  } finally {
    config.ownerId = previous;
  }
});
