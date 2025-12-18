// src/components/ExerciseAnalysisLayout.jsx
import React from 'react';

const ExerciseAnalysisLayout = ({
  // Basic info
  exerciseLabel = 'Push-up',
  title = 'Start Push-up Analysis',

  // Mode: 'select' | 'analyzing' | 'summary'
  mode,

  // Source info
  sourceType, // 'camera' | 'upload' | null
  fileURL,

  // Stats
  goodReps = 0,
  attemptedReps = 0,
  calories = 0,
  currentPace = 'Normal',
  feedbackMessages = [],

  // Refs (for video + canvas used by Mediapipe in parent)
  videoRef,
  canvasRef,

  // Callbacks
  onStartCamera,
  onSelectFile,        // (file: File) => void
  onBack,
  onStopAndViewSummary,
  onStartNewWorkout,
}) => {
  // --- SELECT MODE ---
  if (mode === 'select') {
    return (
      <div className="bg-white rounded-lg shadow-md p-6 max-w-2xl mx-auto text-center">
        <h2 className="text-2xl font-bold mb-6">
          Start {exerciseLabel} Analysis
        </h2>
        <div className="flex justify-center gap-6">
          <button
            onClick={onStartCamera}
            className="bg-purple-600 text-white px-8 py-4 rounded-lg font-bold text-lg hover:bg-purple-700 transition"
          >
            📷 Live Camera
          </button>

          <label className="bg-green-600 text-white px-8 py-4 rounded-lg font-bold text-lg hover:bg-green-700 transition cursor-pointer">
            📂 Upload Video
            <input
              type="file"
              accept="video/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file && onSelectFile) onSelectFile(file);
              }}
            />
          </label>
        </div>
        {onBack && (
          <button
            onClick={onBack}
            className="mt-8 text-gray-500 hover:text-gray-700"
          >
            Back
          </button>
        )}
      </div>
    );
  }

  // --- SUMMARY MODE ---
  if (mode === 'summary') {
    return (
      <div className="bg-white rounded-lg shadow-md p-8 max-w-2xl mx-auto text-center">
        <h2 className="text-3xl font-bold text-gray-800 mb-6">
          {exerciseLabel} Workout Summary
        </h2>
        <div className="grid grid-cols-3 gap-4 mb-8">
          <div className="bg-blue-50 p-4 rounded-lg">
            <p className="text-sm text-gray-500 uppercase">Correct Reps</p>
            <p className="text-4xl font-bold text-blue-600">{goodReps}</p>
          </div>
          <div className="bg-red-50 p-4 rounded-lg">
            <p className="text-sm text-gray-500 uppercase">Attempted</p>
            <p className="text-4xl font-bold text-gray-600">{attemptedReps}</p>
          </div>
          <div className="bg-orange-50 p-4 rounded-lg">
            <p className="text-sm text-gray-500 uppercase">Calories</p>
            <p className="text-4xl font-bold text-orange-600">
              {calories.toFixed(1)}
            </p>
          </div>
        </div>
        <div className="flex justify-center gap-4">
          {onStartNewWorkout && (
            <button
              onClick={onStartNewWorkout}
              className="bg-blue-600 text-white px-6 py-2 rounded hover:bg-blue-700"
            >
              Start New Workout
            </button>
          )}
        </div>
      </div>
    );
  }

  // --- ANALYZING MODE ---
  return (
    <div className="bg-white rounded-lg shadow-md p-4 flex flex-col items-center">
      <div className="w-full flex justify-between items-center mb-4 max-w-2xl">
        <h2 className="text-xl font-bold">Analyzing {exerciseLabel}...</h2>
        {onStopAndViewSummary && (
          <button
            onClick={onStopAndViewSummary}
            className="bg-red-500 text-white px-4 py-1 rounded text-sm hover:bg-red-600"
          >
            Stop & View Result
          </button>
        )}
      </div>

      {/* Frame container */}
      <div className="relative w-full max-w-2xl bg-black rounded-lg overflow-hidden">
        {/* Hidden video input (camera or upload) – logic handled by parent */}
        <video
          ref={videoRef}
          src={sourceType === 'upload' ? fileURL || undefined : undefined}
          className="hidden"
          playsInline
          muted
        />

        {/* Canvas where pose is drawn */}
        <canvas
          ref={canvasRef}
          width={640}
          height={480}
          className="w-full h-auto block"
        />

        {/* Overlay Stats */}
        <div className="absolute top-0 left-0 bg-black/60 text-white p-2 rounded-br-lg">
          <p className="text-xs uppercase text-gray-300">Good Reps</p>
          <p className="text-2xl font-bold text-green-400">{goodReps}</p>
        </div>
        <div className="absolute top-0 right-0 bg-black/60 text-white p-2 rounded-bl-lg text-right">
          <p className="text-xs uppercase text-gray-300">Calories</p>
          <p className="text-xl font-bold text-orange-400">
            {calories.toFixed(1)}
          </p>
        </div>
      </div>

      {/* Realtime Feedback / Stats */}
      <div className="mt-4 w-full max-w-2xl">
        <div className="grid grid-cols-3 gap-4 text-center mb-4">
          <div className="bg-gray-100 p-2 rounded">
            <p className="text-xs text-gray-500">Attempted</p>
            <p className="font-bold">{attemptedReps}</p>
          </div>
          <div className="bg-gray-100 p-2 rounded">
            <p className="text-xs text-gray-500">Pace</p>
            <p className="font-bold">{currentPace}</p>
          </div>
          <div className="bg-gray-100 p-2 rounded">
            <p className="text-xs text-gray-500">Status</p>
            <p
              className={`font-bold ${
                feedbackMessages.length > 0 ? 'text-red-500' : 'text-green-500'
              }`}
            >
              {feedbackMessages.length > 0 ? 'Fix Form' : 'Good'}
            </p>
          </div>
        </div>

        {feedbackMessages.length > 0 && (
          <div className="bg-red-50 border border-red-200 p-3 rounded text-red-700 text-center">
            {feedbackMessages.map((m, i) => (
              <p key={i}>{m}</p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default ExerciseAnalysisLayout;
