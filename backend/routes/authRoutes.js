// routes/authRoutes.js
const express = require('express');
const SignUprouter = express.Router();

const { registerUser,loginUser } = require('../controller/authController');

// POST /api/auth/register
SignUprouter.post('/register', registerUser);
SignUprouter.post('/login', loginUser); 

module.exports = SignUprouter;
