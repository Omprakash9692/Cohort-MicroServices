const request = require('supertest');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../src/db/redis', () => ({
  set: jest.fn().mockResolvedValue('OK'),
  get: jest.fn().mockResolvedValue(null),
  on: jest.fn()
}));

const app = require('../src/app');

const validUser = {
  username: 'janedoe',
  email: 'jane@example.com',
  password: 'password123',
  fullName: {
    firstName: 'Jane',
    lastName: 'Doe'
  },
  role: 'user',
  addresses: [
    {
      street: '123 Tech Lane',
      city: 'San Francisco',
      state: 'CA',
      zip: '94105',
      country: 'USA'
    }
  ]
};

describe('GET /api/auth/me', () => {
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

  it('should return 200 and authenticated user profile when valid token cookie is provided', async () => {
    const response = await request(app)
      .get('/api/auth/me')
      .set('Cookie', [authCookie || `token=${authToken}`])
      .expect(200);

    expect(response.body.user).toBeDefined();
    expect(response.body.user.email).toBe(validUser.email);
    expect(response.body.user.username).toBe(validUser.username);
    expect(response.body.user.fullName.firstName).toBe(validUser.fullName.firstName);
    expect(response.body.user.password).toBeUndefined();
  });

  it('should return 200 and authenticated user profile when valid Bearer token is provided in Authorization header', async () => {
    const response = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    expect(response.body.user).toBeDefined();
    expect(response.body.user.email).toBe(validUser.email);
    expect(response.body.user.username).toBe(validUser.username);
    expect(response.body.user.password).toBeUndefined();
  });

  it('should return 401 Unauthorized when no authentication token or cookie is provided', async () => {
    const response = await request(app)
      .get('/api/auth/me')
      .expect(401);

    expect(response.body.message).toMatch(/unauthorized|token|authentication/i);
  });

  it('should return 401 Unauthorized when an invalid token is provided', async () => {
    const response = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalid.jwt.token')
      .expect(401);

    expect(response.body.message).toMatch(/unauthorized|invalid|token/i);
  });

  it('should return 401 Unauthorized when token is expired', async () => {
    const expiredToken = jwt.sign(
      { id: '507f1f77bcf86cd799439011', username: validUser.username },
      process.env.JWT_SECRET,
      { expiresIn: '-1s' }
    );

    const response = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`)
      .expect(401);

    expect(response.body.message).toMatch(/unauthorized|expired|token/i);
  });
});
