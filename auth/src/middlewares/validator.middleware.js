const { body, validationResult } = require('express-validator');

const checkMissingFields = (req, res, next) => {
  const { username, email, password, fullName } = req.body || {};
  const { firstName, lastName } = fullName || {};

  if (!username || !email || !password || !fullName || !firstName || !lastName) {
    return res.status(400).json({
      message: 'Username, email, password, and full name are required'
    });
  }

  next();
};

const respondWithValidationErrors = (req, res, next) => {
  const errors = validationResult(req);

  if (!errors.isEmpty()) {
    return res.status(400).json({
      message: errors.array()[0].msg,
      errors: errors.array()
    });
  }

  next();
};

const registerUserValidations = [
  checkMissingFields,

  body('username')
    .trim()
    .notEmpty()
    .withMessage('Username is required')
    .isString()
    .withMessage('Username must be a string')
    .isLength({ min: 3 })
    .withMessage('Username must be at least 3 characters long'),

  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email is required')
    .isEmail()
    .withMessage('Please enter a valid email'),

  body('password')
    .notEmpty()
    .withMessage('Password is required')
    .isLength({ min: 6 })
    .withMessage('Password must be at least 6 characters long'),

  body('fullName.firstName')
    .trim()
    .notEmpty()
    .withMessage('First name is required'),

  body('fullName.lastName')
    .trim()
    .notEmpty()
    .withMessage('Last name is required'),

  respondWithValidationErrors
];

const checkLoginMissingFields = (req, res, next) => {
  const { username, email, password } = req.body || {};

  if (!email && !username) {
    return res.status(400).json({
      message: 'Email or username is required'
    });
  }

  if (!password) {
    return res.status(400).json({
      message: 'Password is required'
    });
  }

  next();
};

const loginUserValidations = [
  checkLoginMissingFields,

  body('email')
    .optional()
    .trim()
    .isEmail()
    .withMessage('Please enter a valid email'),
  body('username')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Username is required'),
  body('password')
    .notEmpty()
    .withMessage('Password is required'),

  respondWithValidationErrors
];

const addAddressValidations = [
  body('street')
    .trim()
    .notEmpty()
    .withMessage('Street is required'),

  body('city')
    .trim()
    .notEmpty()
    .withMessage('City is required'),

  body('state')
    .trim()
    .notEmpty()
    .withMessage('State is required'),

  body('country')
    .trim()
    .notEmpty()
    .withMessage('Country is required'),

  body('pincode')
    .optional()
    .trim()
    .matches(/^\d{5,6}$/)
    .withMessage('Please enter a valid 5 or 6 digit pincode'),

  body('phone')
    .optional()
    .trim()
    .matches(/^\+?\d{10,15}$/)
    .withMessage('Please enter a valid phone number'),

  respondWithValidationErrors
];

module.exports = {
  registerUserValidations,
  loginUserValidations,
  addAddressValidations
};