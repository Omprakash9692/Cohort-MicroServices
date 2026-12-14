const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

// Mock Redis before requiring app
const mockStore = new Map();
jest.mock('../src/db/redis', () => ({
  set: jest.fn((key, value) => {
    mockStore.set(key, value);
    return Promise.resolve('OK');
  }),
  get: jest.fn((key) => {
    return Promise.resolve(mockStore.get(key) || null);
  }),
  on: jest.fn()
}));

const redis = require('../src/db/redis');
const app = require('../src/app');

const validUser = {
  username: 'logoutuser',
  email: 'logout@example.com',
  password: 'password123',
  fullName: {
    firstName: 'Logout',
    lastName: 'User'
  },
  role: 'user',
  addresses: []
};

describe('GET /api/auth/logout', () => {
  let mongoServer;
  let authToken;
  let authCookie;

  beforeAll(async () => {
    jest.useRealTimers();
    jest.setTimeout(120000);
    process.env.JWT_SECRET = 'test-secret';
    mongoServer = await MongoMemoryServer.create({
      binary: {
        version: '7.0.14'
      }
    });
    process.env.MONGO_URI = mongoServer.getUri();
    await mongoose.connect(process.env.MONGO_URI, { directConnection: true });
  }, 120000);

  beforeEach(async () => {
    mockStore.clear();
    jest.clearAllMocks();

    const collections = await mongoose.connection.db.listCollections().toArray();
    await Promise.all(
      collections.map(({ name }) => mongoose.connection.db.collection(name).deleteMany({}))
    );

    // Register user and perform login to get token and cookie
    await request(app)
      .post('/api/auth/register')
      .send(validUser);

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: validUser.email,
        password: validUser.password
      });

    authToken = loginRes.body.token;
    const cookies = loginRes.headers['set-cookie'];
    if (cookies) {
      authCookie = cookies.find(cookie => cookie.startsWith('token='));
    }
  });

  afterAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it('should logout user successfully with valid token cookie, clear cookie, and blacklist token', async () => {
    const response = await request(app)
      .get('/api/auth/logout')
      .set('Cookie', [authCookie || `token=${authToken}`])
      .expect(200);

    expect(response.body.message).toBe('User logged out successfully');

    // Verify token was stored in Redis blacklist
    expect(redis.set).toHaveBeenCalledWith(`blacklist:${authToken}`, 'true', 'EX', 86400);

    // Verify cookie was cleared
    const cookies = response.headers['set-cookie'];
    expect(cookies).toBeDefined();
    expect(cookies.some(cookie => cookie.includes('token=;'))).toBe(true);

    // Verify blacklisted token cannot access protected endpoint
    const meResponse = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(401);

    expect(meResponse.body.message).toMatch(/revoked|blacklisted|unauthorized/i);
  });

  it('should logout user successfully with valid Bearer token in Authorization header', async () => {
    const response = await request(app)
      .get('/api/auth/logout')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    expect(response.body.message).toBe('User logged out successfully');
    expect(redis.set).toHaveBeenCalledWith(`blacklist:${authToken}`, 'true', 'EX', 86400);
  });

  it('should return 401 Unauthorized when attempting to logout without authentication token or cookie', async () => {
    const response = await request(app)
      .get('/api/auth/logout')
      .expect(401);

    expect(response.body.message).toMatch(/unauthorized|token|authentication/i);
  });

  it('should return 401 Unauthorized when attempting to logout with an invalid token', async () => {
    const response = await request(app)
      .get('/api/auth/logout')
      .set('Authorization', 'Bearer invalid.jwt.token')
      .expect(401);

    expect(response.body.message).toMatch(/unauthorized|invalid|token/i);
  });
});
