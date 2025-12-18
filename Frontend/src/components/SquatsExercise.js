// src/SquatsExercise.jsx
import React, { useEffect, useRef, useState } from 'react';
import { Pose, POSE_CONNECTIONS } from '@mediapipe/pose';
import { drawConnectors, drawLandmarks } from '@mediapipe/drawing_utils';
import { Camera } from '@mediapipe/camera_utils';
import ExerciseAnalysisLayout from './ExerciseAnalysisLayout'; // Ensure this file exists

// ---- Angle helper ----
function calculateAngle(a, b, c) {
  if (!a || !b || !c) return 0.0;
  const ba = [a[0] - b[0], a[1] - b[1]];
  const bc = [c[0] - b[0], c[1] - b[1]];

  const magBA = Math.hypot(ba[0], ba[1]);
  const magBC = Math.hypot(bc[0], bc[1]);
  if (magBA === 0 || magBC === 0) return 0.0;

  const dot = ba[0] * bc[0] + ba[1] * bc[1];
  const denom = magBA * magBC + 1e-7;
  let cosAngle = dot / denom;
  cosAngle = Math.min(1, Math.max(-1, cosAngle));

  const angleRad = Math.acos(cosAngle);
  return (angleRad * 180) / Math.PI;
}

// Knee-related landmarks
const L = {
  LEFT_HIP: 23, RIGHT_HIP: 24,
  LEFT_KNEE: 25, RIGHT_KNEE: 26,
  LEFT_ANKLE: 27, RIGHT_ANKLE: 28,
};

const CALORIES_PER_SQUAT = 0.32; 

const SquatsExercise = ({ onBack }) => {
  // --- UI State ---
  const [mode, setMode] = useState('select'); // 'select' | 'analyzing' | 'summary'
  const [sourceType, setSourceType] = useState(null);
  const [fileURL, setFileURL] = useState(null);

  // --- Stats State ---
  const [totalReps, setTotalReps] = useState(0);
  const [goodReps, setGoodReps] = useState(0);
  const [feedbackUI, setFeedbackUI] = useState('');
  const [caloriesBurned, setCaloriesBurned] = useState(0);

  // --- Refs ---
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const poseRef = useRef(null);
  const cameraRef = useRef(null);
  const frameReqRef = useRef(null);

  // --- Logic State (Preserved) ---
  const stateRef = useRef({
    stage: 'up',
    feedback: '',
    feedbackTime: 0,
    minAngleInRep: 180.0,
    angleBuffer: [],
  });

  const GOOD_REP_THRESHOLD = 90;
  const UP_THRESHOLD = 160;
  const DOWN_MOVEMENT_THRESHOLD = 150;

  // Cleanup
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
      // poseRef.current = null; // optional: keep instance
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
    setFeedbackUI('');
    stateRef.current = {
      stage: 'up',
      feedback: '',
      feedbackTime: 0,
      minAngleInRep: 180.0,
      angleBuffer: [],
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

    let { stage, feedback, feedbackTime, minAngleInRep, angleBuffer } = stateRef.current;
    
    let newStage = stage;
    let newFeedback = feedback;
    let newFeedbackTime = feedbackTime;
    let newMinAngleInRep = minAngleInRep;
    let newAngleBuffer = [...angleBuffer];
    let smoothedAngle = 180.0;
    const now = performance.now() / 1000;

    if (results.poseLandmarks) {
      const lm = results.poseLandmarks;

      const lHip = lm[L.LEFT_HIP]; const lKnee = lm[L.LEFT_KNEE]; const lAnkle = lm[L.LEFT_ANKLE];
      const rHip = lm[L.RIGHT_HIP]; const rKnee = lm[L.RIGHT_KNEE]; const rAnkle = lm[L.RIGHT_ANKLE];

      const lHipC = lHip ? [lHip.x, lHip.y] : null; 
      const lKneeC = lKnee ? [lKnee.x, lKnee.y] : null; 
      const lAnkleC = lAnkle ? [lAnkle.x, lAnkle.y] : null;
      
      const rHipC = rHip ? [rHip.x, rHip.y] : null; 
      const rKneeC = rKnee ? [rKnee.x, rKnee.y] : null; 
      const rAnkleC = rAnkle ? [rAnkle.x, rAnkle.y] : null;

      const angleL = calculateAngle(lHipC, lKneeC, lAnkleC);
      const angleR = calculateAngle(rHipC, rKneeC, rAnkleC);

      let currentAngle = 180.0;
      if (angleL > 0.0 && angleR > 0.0) currentAngle = (angleL + angleR) / 2;
      else if (angleL > 0.0) currentAngle = angleL;
      else if (angleR > 0.0) currentAngle = angleR;

      // Smoothing
      newAngleBuffer.push(currentAngle);
      if (newAngleBuffer.length > 5) newAngleBuffer = newAngleBuffer.slice(newAngleBuffer.length - 5);
      smoothedAngle = newAngleBuffer.reduce((sum, val) => sum + val, 0) / newAngleBuffer.length;

      // --- REP LOGIC ---
      // Downward
      if (smoothedAngle < DOWN_MOVEMENT_THRESHOLD && newStage === 'up') {
        newStage = 'down';
        newMinAngleInRep = smoothedAngle;
      }
      // Track min angle while down
      if (newStage === 'down') {
        newMinAngleInRep = Math.min(newMinAngleInRep, smoothedAngle);
      }
      // Upward / Finish
      if (smoothedAngle >= UP_THRESHOLD && newStage === 'down') {
        newStage = 'up';
        setTotalReps(prev => prev + 1);

        if (newMinAngleInRep <= GOOD_REP_THRESHOLD) {
          setGoodReps(prev => {
             const newReps = prev + 1;
             setCaloriesBurned(newReps * CALORIES_PER_SQUAT);
             return newReps;
          });
          newFeedback = 'GOOD REP!';
        } else {
          newFeedback = 'SQUAT DEEPER';
        }
        newFeedbackTime = now;
        newMinAngleInRep = 180.0;
      }

      // Draw Skeleton
      drawConnectors(ctx, results.poseLandmarks, POSE_CONNECTIONS, { color: '#F57542', lineWidth: 2 });
      drawLandmarks(ctx, results.poseLandmarks, { color: '#F542E9', lineWidth: 1 });
    } else {
      if (!['GOOD REP!', 'SQUAT DEEPER'].includes(newFeedback)) {
        newFeedback = 'No person detected';
        newFeedbackTime = now;
      }
    }

    stateRef.current = {
      stage: newStage,
      feedback: newFeedback,
      feedbackTime: newFeedbackTime,
      minAngleInRep: newMinAngleInRep,
      angleBuffer: newAngleBuffer,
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
      exerciseLabel="Squat"
      title="Start Squat Analysis"
      
      mode={mode}
      sourceType={sourceType}
      fileURL={fileURL}
      
      goodReps={goodReps}
      attemptedReps={totalReps}
      calories={caloriesBurned}
      currentPace="Normal" 
      feedbackMessages={[feedbackUI]} 
      
      videoRef={videoRef}
      canvasRef={canvasRef}
      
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

export default SquatsExercise;