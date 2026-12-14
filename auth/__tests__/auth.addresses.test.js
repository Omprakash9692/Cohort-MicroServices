const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

// Mock Redis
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

const app = require('../src/app');

const validUser = {
  username: 'addressuser',
  email: 'address@example.com',
  password: 'password123',
  fullName: {
    firstName: 'Address',
    lastName: 'Tester'
  },
  role: 'user',
  addresses: []
};

const newAddressData = {
  street: '100 Tech Park',
  city: 'San Jose',
  state: 'CA',
  country: 'USA',
  pincode: '95110',
  phone: '+14085550199',
  isDefault: true
};

describe('Address Management API (/api/auth/users/me/addresses)', () => {
  let mongoServer;
  let authToken;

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

    // Register & Login user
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
  });

  afterAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  describe('GET /api/auth/users/me/addresses', () => {
    it('should return empty list when user has no saved addresses', async () => {
      const response = await request(app)
        .get('/api/auth/users/me/addresses')
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(response.body.message).toBe('Addresses fetched successfully');
      expect(Array.isArray(response.body.addresses)).toBe(true);
      expect(response.body.addresses.length).toBe(0);
    });

    it('should return 401 Unauthorized when no authentication token is provided', async () => {
      const response = await request(app)
        .get('/api/auth/users/me/addresses')
        .expect(401);

      expect(response.body.message).toMatch(/unauthorized|token|authentication/i);
    });
  });

  describe('POST /api/auth/users/me/addresses', () => {
    it('should successfully add a new address with pincode and phone', async () => {
      const response = await request(app)
        .post('/api/auth/users/me/addresses')
        .set('Authorization', `Bearer ${authToken}`)
        .send(newAddressData)
        .expect(201);

      expect(response.body.message).toBe('Address added successfully');
      expect(response.body.address).toBeDefined();
      expect(response.body.address.street).toBe(newAddressData.street);
      expect(response.body.address.pincode).toBe(newAddressData.pincode);
      expect(response.body.address.phone).toBe(newAddressData.phone);
      expect(response.body.address.isDefault).toBe(true);
      expect(response.body.address._id).toBeDefined();
    });

    it('should mark new address as default and reset previous default address', async () => {
      // Add first default address
      await request(app)
        .post('/api/auth/users/me/addresses')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          ...newAddressData,
          street: 'First St',
          isDefault: true
        })
        .expect(201);

      // Add second default address
      const secondRes = await request(app)
        .post('/api/auth/users/me/addresses')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          ...newAddressData,
          street: 'Second St',
          isDefault: true
        })
        .expect(201);

      const addresses = secondRes.body.addresses;
      expect(addresses.length).toBe(2);

      const firstAddr = addresses.find(a => a.street === 'First St');
      const secondAddr = addresses.find(a => a.street === 'Second St');

      expect(firstAddr.isDefault).toBe(false);
      expect(secondAddr.isDefault).toBe(true);
    });

    it('should return 400 when required address fields are missing', async () => {
      const response = await request(app)
        .post('/api/auth/users/me/addresses')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          street: '123 Main St'
          // Missing city, state, country
        })
        .expect(400);

      expect(response.body.message).toBeDefined();
    });

    it('should return 400 for an invalid pincode format', async () => {
      const response = await request(app)
        .post('/api/auth/users/me/addresses')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          ...newAddressData,
          pincode: 'abc-invalid'
        })
        .expect(400);

      expect(response.body.message).toMatch(/pincode/i);
    });

    it('should return 400 for an invalid phone number format', async () => {
      const response = await request(app)
        .post('/api/auth/users/me/addresses')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          ...newAddressData,
          phone: 'invalid-phone'
        })
        .expect(400);

      expect(response.body.message).toMatch(/phone/i);
    });

    it('should return 401 Unauthorized when unauthenticated', async () => {
      await request(app)
        .post('/api/auth/users/me/addresses')
        .send(newAddressData)
        .expect(401);
    });
  });

  describe('DELETE /api/auth/users/me/addresses/:addressId', () => {
    it('should successfully remove an existing address by addressId', async () => {
      // Add an address first
      const addRes = await request(app)
        .post('/api/auth/users/me/addresses')
        .set('Authorization', `Bearer ${authToken}`)
        .send(newAddressData)
        .expect(201);

      const addressId = addRes.body.address._id;

      // Delete the address
      const deleteRes = await request(app)
        .delete(`/api/auth/users/me/addresses/${addressId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(200);

      expect(deleteRes.body.message).toBe('Address deleted successfully');
      expect(deleteRes.body.addresses.length).toBe(0);
    });

    it('should return 404 Not Found when attempting to delete a non-existent addressId', async () => {
      const fakeObjectId = new mongoose.Types.ObjectId().toString();

      const response = await request(app)
        .delete(`/api/auth/users/me/addresses/${fakeObjectId}`)
        .set('Authorization', `Bearer ${authToken}`)
        .expect(404);

      expect(response.body.message).toBe('Address not found');
    });

    it('should return 401 Unauthorized when unauthenticated', async () => {
      const fakeObjectId = new mongoose.Types.ObjectId().toString();

      await request(app)
        .delete(`/api/auth/users/me/addresses/${fakeObjectId}`)
        .expect(401);
    });
  });
});
