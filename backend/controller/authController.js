const User = require('../models/User'); // path to your schema file

// POST /api/auth/register
exports.registerUser = async (req, res) => {
  try {
    const { username, email, password } = req.body; 
    // ⚠️ Make sure your frontend sends "username", not "name"

    // Basic validation
    if (!username || !email || !password) {
      return res.status(400).json({ message: 'All fields are required' });
    }

    // Check if user already exists (by email)
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res
        .status(400)
        .json({ message: 'Email already registered. Please login.' });
    }

    // Create new user (password is plain here; in real apps, hash it)
    const newUser = new User({
      username,
      email,
      password,
    });

    await newUser.save();

    // Prepare response object without password
    const userResponse = {
      userId: newUser.userId,
      username: newUser.username,
      email: newUser.email,
      createdAt: newUser.createdAt,
    };

    return res.status(201).json({
      message: 'User registered successfully',
      user: userResponse,
    });
  } catch (error) {
    console.error('Register error:', error);
    return res.status(500).json({ message: 'Server error' });
  }
};
exports.loginUser = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validate input
    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }

    // Find user
    const user = await User.findOne({ email });

    if (!user || user.password !== password) {
      return res.status(400).json({ message: 'Invalid email or password' });
    }

    // 👉 Send only userId
    return res.status(200).json({
      message: 'Login successful',
      userId: user.userId
    });

  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ message: 'Server error' });
  }
};
