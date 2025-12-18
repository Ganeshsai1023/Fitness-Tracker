// src/PullupsExercise.jsx
import React, { useEffect, useRef, useState } from 'react';
import { Pose, POSE_CONNECTIONS } from '@mediapipe/pose';
import { drawConnectors, drawLandmarks } from '@mediapipe/drawing_utils';
import { Camera } from '@mediapipe/camera_utils';
import ExerciseAnalysisLayout from './ExerciseAnalysisLayout'; // Adjust path if needed

// --- Angle helper ---
function calculateAngle(a, b, c) {
  const ba = [a[0] - b[0], a[1] - b[1]];
  const bc = [c[0] - b[0], c[1] - b[1]];

  const dot = ba[0] * bc[0] + ba[1] * bc[1];
  const magBA = Math.hypot(ba[0], ba[1]);
  const magBC = Math.hypot(bc[0], bc[1]);

  if (magBA === 0 || magBC === 0) return 180.0;

  const cosine = dot / (magBA * magBC);
  const clamped = Math.min(1, Math.max(-1, cosine));
  const angleRad = Math.acos(clamped);
  return (angleRad * 180) / Math.PI;
}

// Indices for arms
const L = {
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
};

// Simple calories-per-good-rep approximation
const CALORIES_PER_PULLUP = 0.5; 

const PullupsExercise = ({ onBack, user }) => {
  // UI State
  const [mode, setMode] = useState('select'); // 'select' | 'analyzing' | 'summary'
  const [sourceType, setSourceType] = useState(null); // 'camera' | 'upload'
  const [fileURL, setFileURL] = useState(null);

  // Stats State
  const [totalReps, setTotalReps] = useState(0);
  const [goodReps, setGoodReps] = useState(0);
  const [feedbackUI, setFeedbackUI] = useState('GRAB BAR TO START');
  const [caloriesBurned, setCaloriesBurned] = useState(0);

  // Refs
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const poseRef = useRef(null);
  const cameraRef = useRef(null);
  const frameReqRef = useRef(null);

  // Logic State (Refs to persist across renders)
  const stateRef = useRef({
    stage: 'down',
    feedback: 'GRAB BAR TO START',
    feedbackTime: 0,
    isGoodRepThisCycle: false,
    exerciseStarted: false,
  });

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopAnalysis();
      if (fileURL) URL.revokeObjectURL(fileURL);
    };
  }, []);

  const stopAnalysis = () => {
    if (cameraRef.current) {
      cameraRef.current.stop();
      cameraRef.current = null;
    }
    if (poseRef.current) {
      poseRef.current.close();
      // poseRef.current = null; // Keep instance if possible, or recreate
    }
    if (frameReqRef.current) {
      cancelAnimationFrame(frameReqRef.current);
      frameReqRef.current = null;
    }
  };

  const handleStartCamera = () => {
    setSourceType('camera');
    setMode('analyzing');
    resetCountersAndState();
  };

  const handleSelectFile = (file) => {
    if (!file) return;
    if (fileURL) URL.revokeObjectURL(fileURL);
    const url = URL.createObjectURL(file);
    setFileURL(url);
    setSourceType('upload');
    setMode('analyzing');
    resetCountersAndState();
  };

  const resetCountersAndState = () => {
    setTotalReps(0);
    setGoodReps(0);
    setCaloriesBurned(0);
    setFeedbackUI('GRAB BAR TO START');
    stateRef.current = {
      stage: 'down',
      feedback: 'GRAB BAR TO START',
      feedbackTime: 0,
      isGoodRepThisCycle: false,
      exerciseStarted: false,
    };
  };

  const onResults = (results) => {
    const canvasEl = canvasRef.current;
    if (!canvasEl) return;
    const ctx = canvasEl.getContext('2d');
    const width = canvasEl.width;
    const height = canvasEl.height;

    // 1. Draw Image
    ctx.save();
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(results.image, 0, 0, width, height);

    // 2. Logic Processing
    let { stage, feedback, feedbackTime, isGoodRepThisCycle, exerciseStarted } = stateRef.current;
    
    let newStage = stage;
    let newFeedback = feedback;
    let newFeedbackTime = feedbackTime;
    let newIsGoodRepThisCycle = isGoodRepThisCycle;
    let newExerciseStarted = exerciseStarted;

    const now = performance.now() / 1000;

    if (results.poseLandmarks) {
      const lm = results.poseLandmarks;

      const lS = lm[L.LEFT_SHOULDER]; const lE = lm[L.LEFT_ELBOW]; const lW = lm[L.LEFT_WRIST];
      const rS = lm[L.RIGHT_SHOULDER]; const rE = lm[L.RIGHT_ELBOW]; const rW = lm[L.RIGHT_WRIST];

      const angleLeft = calculateAngle([lS.x, lS.y], [lE.x, lE.y], [lW.x, lW.y]);
      const angleRight = calculateAngle([rS.x, rS.y], [rE.x, rE.y], [rW.x, rW.y]);
      const currentAngle = (angleLeft + angleRight) / 2;

      // START condition
      if (!newExerciseStarted) {
        if (lW.y < lS.y && rW.y < rS.y && currentAngle > 140) {
          newExerciseStarted = true;
          newFeedback = 'STARTING...';
          newFeedbackTime = now;
        } else {
          newFeedback = 'GRAB BAR TO START';
        }
      } else {
        // STOP/RESET condition
        if (lW.y > lS.y || rW.y > rS.y) {
          newExerciseStarted = false;
          newStage = 'down';
          newFeedback = 'GRAB BAR TO START';
        } else {
          // UPWARD
          if (currentAngle < 130 && newStage === 'down') {
            newStage = 'up';
            newIsGoodRepThisCycle = false;
          }
          // PEAK (Good Rep Trigger)
          if (currentAngle < 45 && newStage === 'up') {
            newIsGoodRepThisCycle = true;
          }
          // DOWNWARD / FINISH
          if (currentAngle > 140 && newStage === 'up') {
            newStage = 'down';
            setTotalReps((prev) => prev + 1);

            if (newIsGoodRepThisCycle) {
              setGoodReps((prev) => prev + 1);
              setCaloriesBurned((prev) => prev + CALORIES_PER_PULLUP);
              newFeedback = 'GOOD REP!';
            } else {
              newFeedback = 'PULL HIGHER';
            }
            newFeedbackTime = now;
          }
          // Incomplete extension warning
          if (newStage === 'down' && currentAngle < 140) {
             // Optional: add delayed warning
          }
        }
      }

      // 3. Draw Skeleton
      drawConnectors(ctx, results.poseLandmarks, POSE_CONNECTIONS, { color: '#00FF00', lineWidth: 2 });
      drawLandmarks(ctx, results.poseLandmarks, { color: '#FF0000', lineWidth: 1 });
    }

    // Save state
    stateRef.current = {
      stage: newStage,
      feedback: newFeedback,
      feedbackTime: newFeedbackTime,
      isGoodRepThisCycle: newIsGoodRepThisCycle,
      exerciseStarted: newExerciseStarted,
    };

    setFeedbackUI(newFeedback);
    ctx.restore();
  };

  // --- Effect: Initialize MediaPipe and Source ---
  useEffect(() => {
    if (mode !== 'analyzing') return;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    // Init Pose
    const pose = new Pose({ locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}` });
    pose.setOptions({ modelComplexity: 1, smoothLandmarks: true, enableSegmentation: false, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
    pose.onResults(onResults);
    poseRef.current = pose;

    if (sourceType === 'camera') {
      const camera = new Camera(video, {
        onFrame: async () => { if(video) await pose.send({ image: video }); },
        width: 640, height: 480
      });
      camera.start();
      cameraRef.current = camera;
    } 
    else if (sourceType === 'upload') {
      video.onloadeddata = () => {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        video.play();
        const processFrame = async () => {
          if (video.paused || video.ended) {
            if (video.ended) setMode('summary');
            return;
          }
          await pose.send({ image: video });
          frameReqRef.current = requestAnimationFrame(processFrame);
        };
        frameReqRef.current = requestAnimationFrame(processFrame);
      };
    }

    return () => stopAnalysis();
  }, [mode, sourceType]);

  // --- Render using Layout ---
  return (
    <ExerciseAnalysisLayout
      exerciseLabel="Pull-up"
      title="Start Pull-up Analysis"
      
      // Mode & Source
      mode={mode}
      sourceType={sourceType}
      fileURL={fileURL}
      
      // Stats
      goodReps={goodReps}
      attemptedReps={totalReps}
      calories={caloriesBurned}
      currentPace="Normal" // Pullups usually don't have pace tracking logic in this version
      feedbackMessages={[feedbackUI]} // UI expects an array
      
      // Refs
      videoRef={videoRef}
      canvasRef={canvasRef}
      
      // Callbacks
      onStartCamera={handleStartCamera}
      onSelectFile={handleSelectFile}
      onBack={onBack}
      onStopAndViewSummary={() => setMode('summary')}
      onStartNewWorkout={() => {
        setMode('select');
        setSourceType(null);
      }}
    />
  );
};

export default PullupsExercise;