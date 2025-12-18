const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const connectDB = require('./config/db');

dotenv.config();
const app = express();

connectDB();

// Middlewares
app.use(cors());
app.use(express.json());

// ✅ Use routes instead of defining logic here
const SignUprouter = require('./routes/authRoutes');
app.use('/api/auth', SignUprouter); // this gives /api/auth/register

// Test routes
app.get('/', (req, res) => {
  res.send('Backend is running and MongoDB is connected');
});

app.get('/api/ping', (req, res) => {
  res.json({ message: 'pong', time: new Date() });
});

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
