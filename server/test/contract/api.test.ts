import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { setupTestApp, teardownTestApp, getBaseUrl, clearDatabase } from '../helpers/testApp.js';

let baseUrl: string;
let adminToken: string;
let fanToken: string;
let fanUserId: number;

beforeAll(async () => {
  baseUrl = await setupTestApp();
});

afterAll(async () => {
  await teardownTestApp();
});

beforeEach(async () => {
  await clearDatabase();

  // Create admin user (already seeded)
  const adminLogin = await request(baseUrl)
    .post('/api/auth/login')
    .send({ email: 'admin@test.com', password: 'testpassword' });
  adminToken = adminLogin.body.token;

  // Create fan user
  const fanSignup = await request(baseUrl)
    .post('/api/auth/signup')
    .send({ email: 'fan@test.com', password: 'password123', name: 'Test Fan' });
  fanToken = fanSignup.body.token;
  fanUserId = fanSignup.body.user.id;
});

describe('GET /api/health', () => {
  it('returns ok', async () => {
    const res = await request(baseUrl).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});

describe('POST /api/auth/signup', () => {
  it('creates new user', async () => {
    const res = await request(baseUrl)
      .post('/api/auth/signup')
      .send({ email: 'new@test.com', password: 'password123', name: 'New User' });
    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('token');
    expect(res.body.user).toMatchObject({
      email: 'new@test.com',
      name: 'New User',
      role: 'fan',
    });
    expect(res.body.user).not.toHaveProperty('password_hash');
  });

  it('rejects duplicate email', async () => {
    await request(baseUrl)
      .post('/api/auth/signup')
      .send({ email: 'dup@test.com', password: 'password123', name: 'User' });
    const res = await request(baseUrl)
      .post('/api/auth/signup')
      .send({ email: 'dup@test.com', password: 'password123', name: 'User2' });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Email already exists');
  });

  it('validates input', async () => {
    const res = await request(baseUrl)
      .post('/api/auth/signup')
      .send({ email: 'invalid', password: 'short', name: '' });
    expect(res.status).toBe(400);
  });

  it('ignores role in request body', async () => {
    const res = await request(baseUrl)
      .post('/api/auth/signup')
      .send({ email: 'role@test.com', password: 'password123', name: 'Hacker', role: 'admin' });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('fan');
  });
});

describe('POST /api/auth/login', () => {
  it('logs in valid user', async () => {
    const res = await request(baseUrl)
      .post('/api/auth/login')
      .send({ email: 'fan@test.com', password: 'password123' });
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('token');
  });

  it('rejects invalid password', async () => {
    const res = await request(baseUrl)
      .post('/api/auth/login')
      .send({ email: 'fan@test.com', password: 'wrong' });
    expect(res.status).toBe(401);
  });

  it('rejects non-existent user', async () => {
    const res = await request(baseUrl)
      .post('/api/auth/login')
      .send({ email: 'none@test.com', password: 'password123' });
    expect(res.status).toBe(401);
  });
});

describe('GET /api/matches', () => {
  it('returns matches list including demo', async () => {
    const res = await request(baseUrl).get('/api/matches');
    expect(res.status).toBe(200);
    expect(res.body.matches).toBeInstanceOf(Array);
    expect(res.body.matches.some((m: any) => m.id === 'demo')).toBe(true);
  });
});

describe('GET /api/matches/:id/balls', () => {
  it('returns balls after since', async () => {
    const res = await request(baseUrl).get('/api/matches/demo/balls?since=0');
    expect(res.status).toBe(200);
    expect(res.body.balls).toBeInstanceOf(Array);
  });

  it('returns 404 for unknown match', async () => {
    const res = await request(baseUrl).get('/api/matches/unknown/balls?since=0');
    expect(res.status).toBe(404);
  });
});

describe('POST /api/matches/:id/predictions', () => {
  it('creates prediction for fan', async () => {
    const res = await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 0, bucket: '0-5' });
    expect(res.status).toBe(201);
    expect(res.body.prediction).toMatchObject({
      user_id: fanUserId,
      match_id: 'demo',
      innings: 1,
      over: 0,
      bucket: '0-5',
    });
  });

  it('rejects unauthenticated', async () => {
    const res = await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .send({ innings: 1, over: 0, bucket: '0-5' });
    expect(res.status).toBe(401);
  });

  it('rejects invalid bucket', async () => {
    const res = await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 0, bucket: 'invalid' });
    expect(res.status).toBe(400);
  });

  it('rejects duplicate prediction', async () => {
    await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 0, bucket: '0-5' });
    const res = await request(baseUrl)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ innings: 1, over: 0, bucket: '6-10' });
    expect(res.status).toBe(409);
  });
});

describe('GET /api/matches/:id/leaderboard', () => {
  it('returns leaderboard', async () => {
    const res = await request(baseUrl).get('/api/matches/demo/leaderboard');
    expect(res.status).toBe(200);
    expect(res.body.leaderboard).toBeInstanceOf(Array);
  });
});

describe('POST /api/matches/:id/chat', () => {
  it('posts message for fan', async () => {
    const res = await request(baseUrl)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'Great match!' });
    expect(res.status).toBe(201);
    expect(res.body.message.text).toBe('Great match!');
  });

  it('rejects unauthenticated', async () => {
    const res = await request(baseUrl)
      .post('/api/matches/demo/chat')
      .send({ text: 'Hello' });
    expect(res.status).toBe(401);
  });

  it('rejects empty message', async () => {
    const res = await request(baseUrl)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: '' });
    expect(res.status).toBe(400);
  });

  it('rejects too long message', async () => {
    const res = await request(baseUrl)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'a'.repeat(281) });
    expect(res.status).toBe(400);
  });

  it('rate limits after 5 messages in 10s', async () => {
    for (let i = 0; i < 5; i++) {
      await request(baseUrl)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ text: `Message ${i}` });
    }
    const res = await request(baseUrl)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'Message 6' });
    expect(res.status).toBe(429);
  });

  it('blocks abusive content', async () => {
    const res = await request(baseUrl)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ text: 'This is fuck terrible' });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe('blocked');
  });
});

describe('POST /api/matches/:id/ask', () => {
  it('answers question for fan', async () => {
    const res = await request(baseUrl)
      .post('/api/matches/demo/ask')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ question: 'What is the current score?' });
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('answer');
  });

  it('rejects unauthenticated', async () => {
    const res = await request(baseUrl)
      .post('/api/matches/demo/ask')
      .send({ question: 'What is the score?' });
    expect(res.status).toBe(401);
  });

  it('rejects empty question', async () => {
    const res = await request(baseUrl)
      .post('/api/matches/demo/ask')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ question: '' });
    expect(res.status).toBe(400);
  });
});

describe('POST /api/matches/:id/simulate', () => {
  it('allows admin to simulate', async () => {
    const res = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ balls: 5 });
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it('rejects fan', async () => {
    const res = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ balls: 1 });
    expect(res.status).toBe(403);
  });

  it('rejects unauthenticated', async () => {
    const res = await request(baseUrl)
      .post('/api/matches/demo/simulate')
      .send({ balls: 1 });
    expect(res.status).toBe(401);
  });
});