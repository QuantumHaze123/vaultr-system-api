const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, createCipheriv } = require('node:crypto');
process.env.JWT_SECRET = randomBytes(32).toString('hex');
process.env.ENCRYPTION_KEY = randomBytes(32).toString('hex');
process.env.DATABASE_URL = 'postgresql://localhost:1/unused';
require('reflect-metadata');
const { NestFactory, ModulesContainer } = require('@nestjs/core');
const { RequestMethod } = require('@nestjs/common');
const { JwtService } = require('@nestjs/jwt');
const { AppModule } = require('../dist/app.module');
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
          !['POST /auth/login', 'POST /auth/register'].includes(route),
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
      'GET /users/me',
      'PATCH /users/me',
      'GET /vault',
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
      'POST /notes',
      'DELETE /notes/:id',
      'PATCH /notes/:id',
      'POST /notes/:id/unlock',
    ].sort(),
  );
});

test('renewal keeps the initial issue time and absolute limit', async () => {
  const now = Math.floor(Date.now() / 1000);
  const claims = { iat: now - 86300, sub: 'user', email: 'test@example.invalid' };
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
      create: (data) => rows.push(data),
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
  assert.deepEqual(
    (await vault.list('a')).map((r) => r.password),
    ['example', null],
  );
  assert.deepEqual(await vault.list('b'), []);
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
  for (const days of [[], [2, 2], [7], [-1], [1.5], null]) assert.equal(await hasWeekdayError(days), true);
});
