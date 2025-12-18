// src/components/Auth/Login.jsx
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

const Login = ({ setUser }) => {
  const [formData, setFormData] = useState({
    email: '',
    password: ''
  });

  const navigate = useNavigate();

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const response = await fetch('http://localhost:5000/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
      });

      const data = await response.json();
      console.log('Login response:', data);

      // Backend sends { userId: '...' }
      if (response.ok && data.userId) {
        // ✅ Store as JSON so App.js can JSON.parse it
        const loggedInUser = { userId: data.userId };

        localStorage.setItem('user', JSON.stringify(loggedInUser));
        setUser(loggedInUser);

        // Redirect to home
        navigate('/home');
      } else {
        alert(data.message || 'Login failed. Please check your credentials.');
      }
    } catch (error) {
      console.error('Login error:', error);
      alert('Login failed. Please try again later.');
    }
  };

  const handleGuestLogin = () => {
    // Guest user object – also stored as JSON
    const guestUser = {
      userId: 'guest',
      name: 'Guest User',
      email: 'guest@example.com',
      bmr: 0,
      profilePic: ''
    };

    localStorage.setItem('user', JSON.stringify(guestUser));
    setUser(guestUser);
    navigate('/home');
  };

  return (
    <div className="min-h-screen flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-md w-full space-y-8">
        <div>
          <h2 className="mt-6 text-center text-3xl font-extrabold gradient-text float-animation">
            Sign in to your account 🔐
          </h2>
        </div>

        <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
          <div className="rounded-md shadow-sm -space-y-px">
            <div>
              <label htmlFor="email" className="sr-only">Email address</label>
              <input
                id="email"
                name="email"
                type="email"
                required
                className="appearance-none rounded-none relative block w-full px-3 py-2 border border-white/20 placeholder-white/70 text-white rounded-t-md focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white/10 backdrop-blur-sm sm:text-sm"
                placeholder="Email address"
                value={formData.email}
                onChange={handleChange}
              />
            </div>

            <div>
              <label htmlFor="password" className="sr-only">Password</label>
              <input
                id="password"
                name="password"
                type="password"
                required
                className="appearance-none rounded-none relative block w-full px-3 py-2 border border-white/20 placeholder-white/70 text-white rounded-b-md focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white/10 backdrop-blur-sm sm:text-sm"
                placeholder="Password"
                value={formData.password}
                onChange={handleChange}
              />
            </div>
          </div>

          <button
            type="submit"
            className="group relative w-full flex justify-center py-2 px-4 text-sm font-medium rounded-md text-white bg-gradient-to-r from-blue-500 to-purple-600 hover:from-blue-600 hover:to-purple-700 btn-pulse"
          >
            🚀 Sign in
          </button>

          <div className="mt-6">
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-white/20" />
              </div>
              <div className="relative flex justify-center text-sm">
                <span className="px-2 bg-transparent text-white/70">Or</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleGuestLogin}
              className="w-full flex justify-center py-2 px-4 border border-white/20 rounded-md bg-white/10 text-white hover:bg-white/20 btn-pulse"
            >
              👤 Continue as Guest
            </button>
          </div>
        </form>

        <div className="text-center">
          <p className="text-sm text-white/70">
            Don't have an account?{' '}
            <Link to="/signup" className="font-medium text-blue-400 hover:text-blue-300">
              Sign up
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};

export default Login;
