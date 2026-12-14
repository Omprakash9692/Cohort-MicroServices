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
  username: 'alice',
  email: 'alice@example.com',
  password: 'secret123',
  fullName: {
    firstName: 'Alice',
    lastName: 'Smith'
  },
  role: 'user',
  addresses: [
    {
      street: '123 Main St',
      city: 'Boston',
      state: 'MA',
      zip: '02108',
      country: 'USA'
    }
  ]
};

describe('POST api/auth/register', () => {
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
  });

  afterAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  it('registers a new user and hashes the password', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send(validUser)
      .expect(201);

    expect(response.body.message).toBe('User registered successfully');
    expect(response.body.user.email).toBe(validUser.email);
    expect(response.body.user.password).toBeUndefined();

    const savedUser = await mongoose.connection.db.collection('users').findOne({ email: validUser.email });
    expect(savedUser).toBeTruthy();
    expect(savedUser.password).not.toBe(validUser.password);
  });

  it('returns 409 when username already exists', async () => {
    await request(app)
      .post('/api/auth/register')
      .send(validUser)
      .expect(201);

    const duplicateUser = {
      ...validUser,
      email: 'different@example.com'
    };

    const response = await request(app)
      .post('/api/auth/register')
      .send(duplicateUser)
      .expect(409);

    expect(response.body.message).toBe('User already exists');
  });

  it('returns 409 when email already exists', async () => {
    await request(app)
      .post('/api/auth/register')
      .send(validUser)
      .expect(201);

    const duplicateUser = {
      ...validUser,
      username: 'bob'
    };

    const response = await request(app)
      .post('/api/auth/register')
      .send(duplicateUser)
      .expect(409);

    expect(response.body.message).toBe('User already exists');
  });

  it('returns 400 when required fields are missing', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({
        username: 'alice',
        email: 'alice@example.com',
        password: 'secret123'
      })
      .expect(400);

    expect(response.body.message).toBe('Username, email, password, and full name are required');
  });

  it('returns 400 for an invalid email format', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({
        ...validUser,
        email: 'not-an-email'
      })
      .expect(400);

    expect(response.body.message).toBe('Please enter a valid email');
  });

  it('returns 400 for a short password', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({
        ...validUser,
        password: '123'
      })
      .expect(400);

    expect(response.body.message).toBe('Password must be at least 6 characters long');
  });
});
