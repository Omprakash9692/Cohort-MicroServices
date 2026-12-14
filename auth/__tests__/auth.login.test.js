const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

jest.mock('../src/db/redis', () => ({
  set: jest.fn().mockResolvedValue('OK'),
  get: jest.fn().mockResolvedValue(null),
  on: jest.fn()
}));

const app = require('../src/app');

const validUser = {
  username: 'johndoe',
  email: 'john@example.com',
  password: 'password123',
  fullName: {
    firstName: 'John',
    lastName: 'Doe'
  },
  role: 'user',
  addresses: [
    {
      street: '456 Elm St',
      city: 'New York',
      state: 'NY',
      zip: '10001',
      country: 'USA'
    }
  ]
};

describe('POST /api/auth/login', () => {
  let mongoServer;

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

    // Register a valid user for login tests
    await request(app)
      .post('/api/auth/register')
      .send(validUser);
  });

  afterAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it('should login successfully with valid email and password', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({
        email: validUser.email,
        password: validUser.password
      })
      .expect(200);

    expect(response.body.message).toBe('User logged in successfully');
    expect(response.body.token).toBeDefined();
    expect(response.body.user).toBeDefined();
    expect(response.body.user.email).toBe(validUser.email);
    expect(response.body.user.username).toBe(validUser.username);
    expect(response.body.user.password).toBeUndefined();

    // Verify token cookie is set
    const cookies = response.headers['set-cookie'];
    expect(cookies).toBeDefined();
    expect(cookies.some(cookie => cookie.includes('token='))).toBe(true);
  });

  it('should login successfully with valid username and password', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({
        username: validUser.username,
        password: validUser.password
      })
      .expect(200);

    expect(response.body.message).toBe('User logged in successfully');
    expect(response.body.token).toBeDefined();
    expect(response.body.user.username).toBe(validUser.username);
  });

  it('should return 401 for incorrect password', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({
        email: validUser.email,
        password: 'wrongpassword'
      })
      .expect(401);

    expect(response.body.message).toBe('Invalid credentials');
  });

  it('should return 401 for non-existent email or username', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'nonexistent@example.com',
        password: validUser.password
      })
      .expect(401);

    expect(response.body.message).toBe('Invalid credentials');
  });

  it('should return 400 when missing email and username', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({
        password: validUser.password
      })
      .expect(400);

    expect(response.body.message).toBe('Email or username is required');
  });

  it('should return 400 when missing password', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({
        email: validUser.email
      })
      .expect(400);

    expect(response.body.message).toBe('Password is required');
  });

  it('should return 400 for invalid email format', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'not-an-email',
        password: validUser.password
      })
      .expect(400);

    expect(response.body.message).toBe('Please enter a valid email');
  });
});
