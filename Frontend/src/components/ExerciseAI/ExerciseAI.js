// src/components/ExerciseAI.jsx
import React, { useState, useEffect } from 'react';
import axios from 'axios';

import PushupsExercise from '../PushupsExercise';
import PullupsExercise from '../PullupsExercise';
import SquatsExercise from '../SquatsExercise';
import PlanksExercise from '../PlanksExercise';
import LegRisesExercise from '../LegRisesExercise';
import LateralRaiseExercise from '../LateralRaiseExercise';
import ChestButterflyExercise from '../ChestButterflyExercise';

// Generic base component that talks to your Node/Express backend
const ExerciseBase = ({ exerciseName, user }) => {
  const [uploadType, setUploadType] = useState('');
  const [file, setFile] = useState(null);
  const [cameraStream, setCameraStream] = useState(null);
  const [result, setResult] = useState(null);

  const handleUploadTypeSelect = (type) => {
    setUploadType(type);
    setResult(null);
    if (type === 'camera') {
      startCamera();
    } else {
      stopCamera();
    }
  };

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      setCameraStream(stream);
      const video = document.getElementById(`camera-${exerciseName}`);
      if (video) {
        video.srcObject = stream;
      }
    } catch (error) {
      console.error('Error accessing camera:', error);
    }
  };

  const stopCamera = () => {
    if (cameraStream) {
      cameraStream.getTracks().forEach((track) => track.stop());
      setCameraStream(null);
    }
  };

  useEffect(() => {
    // Cleanup on unmount
    return () => {
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFileChange = (e) => {
    setFile(e.target.files[0]);
    setResult(null);
  };

  const handleSubmit = async () => {
    if (!uploadType) return;

    const formData = new FormData();
    formData.append('exercise', exerciseName);

    if (uploadType === 'upload' && file) {
      formData.append('file', file);
    } else if (uploadType === 'camera') {
      const video = document.getElementById(`camera-${exerciseName}`);
      if (!video) return;

      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d').drawImage(video, 0, 0);

      canvas.toBlob((blob) => {
        if (blob) {
          formData.append('file', blob, 'capture.jpg');
          sendToAI(formData);
        }
      });
      return;
    }

    sendToAI(formData);
  };

  const sendToAI = async (formData) => {
    try {
      const token = localStorage.getItem('token');

      const response = await axios.post(
        'http://localhost:5003/api/exercise-ai/analyze',
        formData,
        {
          headers: {
            Authorization: token ? `Bearer ${token}` : '',
            'Content-Type': 'multipart/form-data',
          },
        }
      );

      setResult(response.data);

      // Persist calories
      if (response.data.calories) {
        if (token && token !== 'demo-jwt-token') {
          await axios.post(
            'http://localhost:5003/api/calories',
            {
              exercise: exerciseName,
              calories: response.data.calories,
            },
            {
              headers: { Authorization: `Bearer ${token}` },
            }
          );
        } else {
          const localTotal = parseInt(
            localStorage.getItem('totalCalories') || '0',
            10
          );
          localStorage.setItem(
            'totalCalories',
            String(localTotal + response.data.calories)
          );
        }
      }
    } catch (error) {
      console.error('Error analyzing exercise:', error);
      setResult({ error: 'Failed to analyze exercise. Please try again.' });
    }
  };

  return (
    <div className="bg-white rounded-lg shadow-md p-6">
      {/* Step 1: choose upload type */}
      {!uploadType ? (
        <>
          <h2 className="text-xl font-semibold text-gray-800 mb-4">
            How would you like to upload for {exerciseName}?
          </h2>
          <div className="flex flex-col sm:flex-row gap-4">
            <button
              onClick={() => handleUploadTypeSelect('upload')}
              className="bg-green-500 hover:bg-green-600 text-white font-bold py-3 px-6 rounded-lg transition duration-300"
            >
              Upload File
            </button>
            <button
              onClick={() => handleUploadTypeSelect('camera')}
              className="bg-purple-500 hover:bg-purple-600 text-white font-bold py-3 px-6 rounded-lg transition duration-300"
            >
              Use Camera
            </button>
          </div>
        </>
      ) : (
        <>
          <h2 className="text-xl font-semibold text-gray-800 mb-4">
            {uploadType === 'upload' ? 'Upload File' : 'Camera Capture'} for{' '}
            {exerciseName}
          </h2>

          {uploadType === 'upload' ? (
            <div className="mb-4">
              <input
                type="file"
                accept="image/*,video/*"
                onChange={handleFileChange}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          ) : (
            <div className="mb-4">
              <video
                id={`camera-${exerciseName}`}
                autoPlay
                className="w-full max-w-md mx-auto border border-gray-300 rounded-md"
              ></video>
            </div>
          )}

          <div className="flex gap-4">
            <button
              onClick={handleSubmit}
              className="bg-blue-500 hover:bg-blue-600 text-white font-bold py-2 px-4 rounded-md transition duration-300"
            >
              Analyze Exercise
            </button>
            <button
              onClick={() => {
                setUploadType('');
                setFile(null);
                setResult(null);
                stopCamera();
              }}
              className="bg-gray-500 hover:bg-gray-600 text-white font-bold py-2 px-4 rounded-md transition duration-300"
            >
              Change Upload Type
            </button>
          </div>
        </>
      )}

      {result && (
        <div className="mt-6 p-4 bg-gray-100 rounded-md">
          <h3 className="text-lg font-semibold mb-2">Analysis Result</h3>
          {result.error ? (
            <p className="text-red-600">{result.error}</p>
          ) : (
            <div>
              <p>
                <strong>Exercise:</strong> {result.exercise}
              </p>
              <p>
                <strong>Reps:</strong> {result.reps}
              </p>
              <p>
                <strong>Calories Burned:</strong> {result.calories} kcal
              </p>
              <p>
                <strong>Feedback:</strong> {result.feedback}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/* Wrapper components for backend-based exercises
 * (pushups, pullups, squats, planks, leg raises, lateral raises, chest butterfly
 * use their own Mediapipe components; only these stay backend-based)
 */

const RussianTwistExercise = (props) => (
  <ExerciseBase exerciseName="russian twist" {...props} />
);
const BicepExercise = (props) => (
  <ExerciseBase exerciseName="bicep" {...props} />
);

// Map exercise string -> Component
const exerciseComponents = {
  // Special Mediapipe components
  pushups: PushupsExercise,
  pullups: PullupsExercise,
  squarts: SquatsExercise,          // button label is 'squarts'
  planks: PlanksExercise,
  'leg rises': LegRisesExercise,
  'lateral rise': LateralRaiseExercise,
  'chest butterfly': ChestButterflyExercise,

  // Backend-based generic ones
  'russian twist': RussianTwistExercise,
  bicep: BicepExercise,
};

const ExerciseAI = ({ user }) => {
  const [selectedExercise, setSelectedExercise] = useState('');

  const exercises = [
    'pushups',
    'pullups',
    'squarts',
    'leg rises',
    'planks',
    'lateral rise',
    'chest butterfly',
  ];

  const handleExerciseSelect = (exercise) => {
    setSelectedExercise(exercise);
  };

  const SelectedExerciseComponent = selectedExercise
    ? exerciseComponents[selectedExercise]
    : null;

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">
          Exercise AI Analysis
        </h1>

        {!selectedExercise ? (
          <div className="bg-white rounded-lg shadow-md p-6">
            <h2 className="text-xl font-semibold text-gray-800 mb-4">
              Select an Exercise
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              {exercises.map((exercise) => (
                <button
                  key={exercise}
                  onClick={() => handleExerciseSelect(exercise)}
                  className="bg-blue-500 hover:bg-blue-600 text-white font-bold py-6 px-6 rounded-lg transition duration-300 capitalize text-xl flex flex-col items-center justify-center"
                >
                  <span className="text-3xl mb-2">💪</span>
                  {exercise}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <button
              onClick={() => setSelectedExercise('')}
              className="mb-4 text-gray-700 hover:text-gray-900"
            >
              ← Back to exercises
            </button>

            {SelectedExerciseComponent ? (
              <SelectedExerciseComponent
                user={user}
                onBack={() => setSelectedExercise('')}
              />
            ) : (
              <p className="text-red-600">
                Component for "{selectedExercise}" not found.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default ExerciseAI;
