import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import './index.css';

// Auth Components
import Login from './components/Auth/Login';
import Signup from './components/Auth/Signup';

// Main Components
import Home from './components/Home/Home';
import ExerciseAI from './components/ExerciseAI/ExerciseAI';
import Settings from './components/Settings/Settings';
import Profile from './components/Profile/Profile';
import Navbar from './components/Navbar/Navbar';

function App() {
  const [user, setUser] = useState(null);
  const [darkMode, setDarkMode] = useState(localStorage.getItem('darkMode') === 'true');

  // Check if user is logged in on first load
  useEffect(() => {
    const loggedInUser = localStorage.getItem('user');
    if (loggedInUser) {
      // Now "user" is stored as JSON string, e.g. {"userId":"..."}
      try {
        setUser(JSON.parse(loggedInUser));
      } catch (err) {
        console.error('Failed to parse user from localStorage:', err);
        localStorage.removeItem('user');
      }
    }

    // Apply dark mode on load
    if (localStorage.getItem('darkMode') === 'true') {
      document.body.classList.add('dark');
    }
  }, []);

  // Toggle dark mode
  const toggleDarkMode = () => {
    const next = !darkMode;
    setDarkMode(next);
    localStorage.setItem('darkMode', String(next));
    document.body.classList.toggle('dark');
  };

  const isAuthenticated = !!user;

  return (
    <div className={darkMode ? 'dark' : ''}>
      <Router>
        {isAuthenticated && <Navbar setUser={setUser} />}
        <Routes>
          {/* Root path: if logged in => /home, else login */}
          <Route
            path="/"
            element={isAuthenticated ? <Navigate to="/home" /> : <Login setUser={setUser} />}
          />

          {/* Login page (if already logged in, go to /home) */}
          <Route
            path="/login"
            element={isAuthenticated ? <Navigate to="/home" /> : <Login setUser={setUser} />}
          />

          {/* Signup page */}
          <Route
            path="/signup"
            element={isAuthenticated ? <Navigate to="/home" /> : <Signup setUser={setUser} />}
          />

          {/* Protected pages */}
          <Route
            path="/home"
            element={isAuthenticated ? <Home user={user} /> : <Navigate to="/login" />}
          />
          <Route
            path="/exercise-ai"
            element={isAuthenticated ? <ExerciseAI user={user} /> : <Navigate to="/login" />}
          />
          <Route
            path="/settings"
            element={
              isAuthenticated ? (
                <Settings user={user} toggleDarkMode={toggleDarkMode} darkMode={darkMode} />
              ) : (
                <Navigate to="/login" />
              )
            }
          />
          <Route
            path="/profile"
            element={isAuthenticated ? <Profile user={user} /> : <Navigate to="/login" />}
          />

          {/* Fallback: any unknown route -> home if logged in, else login */}
          <Route
            path="*"
            element={<Navigate to={isAuthenticated ? '/home' : '/login'} />}
          />
        </Routes>
      </Router>
    </div>
  );
}

export default App;
