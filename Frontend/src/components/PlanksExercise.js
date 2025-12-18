// src/PlanksExercise.jsx
import React, { useEffect, useRef, useState } from 'react';
import { Pose, POSE_CONNECTIONS } from '@mediapipe/pose';
import { drawConnectors, drawLandmarks } from '@mediapipe/drawing_utils';
import { Camera } from '@mediapipe/camera_utils';
import ExerciseAnalysisLayout from './ExerciseAnalysisLayout'; // Import unified layout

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

// Landmarks
const L = {
  LEFT_SHOULDER: 11, RIGHT_SHOULDER: 12,
  LEFT_HIP: 23, RIGHT_HIP: 24,
  LEFT_ANKLE: 27, RIGHT_ANKLE: 28,
  LEFT_WRIST: 15, RIGHT_WRIST: 16,
};

// Calories per second
const CALORIES_PER_SECOND_PLANK = 0.2; 

const PlanksExercise = ({ onBack }) => {
  // --- UI State ---
  const [mode, setMode] = useState('select'); // 'select' | 'analyzing' | 'summary'
  const [sourceType, setSourceType] = useState(null);
  const [fileURL, setFileURL] = useState(null);

  // --- Stats State ---
  // Note: Planks use time, not "reps". We map 'goodHoldSeconds' to 'goodReps' for the layout.
  const [goodHoldSeconds, setGoodHoldSeconds] = useState(0);
  const [feedbackUI, setFeedbackUI] = useState('Get into plank position');
  const [caloriesBurned, setCaloriesBurned] = useState(0);

  // --- Refs ---
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const poseRef = useRef(null);
  const cameraRef = useRef(null);
  const frameReqRef = useRef(null);

  // --- Logic State (Preserved) ---
  const stateRef = useRef({
    feedback: 'Get into plank position',
    feedbackTime: 0,
    inGoodPlank: false,
    lastTime: 0,
    goodTime: 0,
  });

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
    setGoodHoldSeconds(0);
    setCaloriesBurned(0);
    setFeedbackUI('Get into plank position');
    stateRef.current = {
      feedback: 'Get into plank position',
      feedbackTime: performance.now() / 1000,
      inGoodPlank: false,
      lastTime: 0,
      goodTime: 0,
    };
  };

  const isGoodPlankPose = (lm) => {
    const lShoulder = lm[L.LEFT_SHOULDER]; const rShoulder = lm[L.RIGHT_SHOULDER];
    const lHip = lm[L.LEFT_HIP]; const rHip = lm[L.RIGHT_HIP];
    const lAnkle = lm[L.LEFT_ANKLE]; const rAnkle = lm[L.RIGHT_ANKLE];
    const lWrist = lm[L.LEFT_WRIST]; const rWrist = lm[L.RIGHT_WRIST];

    if (!lShoulder || !rShoulder || !lHip || !rHip || !lAnkle || !rAnkle || !lWrist || !rWrist) return false;

    const shoulder = [(lShoulder.x + rShoulder.x) / 2, (lShoulder.y + rShoulder.y) / 2];
    const hip = [(lHip.x + rHip.x) / 2, (lHip.y + rHip.y) / 2];
    const ankle = [(lAnkle.x + rAnkle.x) / 2, (lAnkle.y + rAnkle.y) / 2];

    const bodyAngle = calculateAngle(shoulder, hip, ankle);
    const armsBelowShoulder = lWrist.y > shoulder[1] && rWrist.y > shoulder[1];
    const hipsNotTooHigh = hip[1] < ankle[1] * 0.95;
    const hipsNotTooLow = hip[1] > shoulder[1] * 0.9;
    const bodyStraight = bodyAngle > 160;

    return bodyStraight && armsBelowShoulder && hipsNotTooHigh && hipsNotTooLow;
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

    let { feedback, feedbackTime, inGoodPlank, lastTime, goodTime } = stateRef.current;
    
    let newFeedback = feedback;
    let newFeedbackTime = feedbackTime;
    let newInGoodPlank = inGoodPlank;
    let newLastTime = lastTime;
    let newGoodTime = goodTime;

    const now = performance.now() / 1000;
    if (newLastTime === 0) newLastTime = now;
    const dt = now - newLastTime;
    newLastTime = now;

    if (results.poseLandmarks) {
      const lm = results.poseLandmarks;
      const goodPose = isGoodPlankPose(lm);

      if (goodPose) {
        newGoodTime += dt;
        if (!newInGoodPlank) {
          newFeedback = 'GOOD PLANK HOLD!';
          newFeedbackTime = now;
        }
        newInGoodPlank = true;
      } else {
        if (newInGoodPlank) {
          newFeedback = 'ADJUST HIPS / BODY LINE';
          newFeedbackTime = now;
        } else if (!['GOOD PLANK HOLD!', 'ADJUST HIPS / BODY LINE'].includes(newFeedback)) {
          newFeedback = 'Get into plank position';
          newFeedbackTime = now;
        }
        newInGoodPlank = false;
      }

      // Draw Skeleton
      drawConnectors(ctx, results.poseLandmarks, POSE_CONNECTIONS, { color: '#00FF00', lineWidth: 2 });
      drawLandmarks(ctx, results.poseLandmarks, { color: '#FF0000', lineWidth: 1 });
    } else {
      if (!['GOOD PLANK HOLD!', 'ADJUST HIPS / BODY LINE'].includes(newFeedback)) {
        newFeedback = 'No person detected';
        newFeedbackTime = now;
      }
      newInGoodPlank = false;
    }

    const currentCalories = newGoodTime * CALORIES_PER_SECOND_PLANK;

    stateRef.current = {
      feedback: newFeedback,
      feedbackTime: newFeedbackTime,
      inGoodPlank: newInGoodPlank,
      lastTime: newLastTime,
      goodTime: newGoodTime,
    };

    setFeedbackUI(newFeedback || 'Get into plank position');
    setGoodHoldSeconds(newGoodTime);
    setCaloriesBurned(currentCalories);
    
    ctx.restore();
  };

  // --- Effect: Initialize MediaPipe ---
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

  // --- Render ---
  return (
    <ExerciseAnalysisLayout
      exerciseLabel="Plank"
      title="Start Plank Analysis"
      
      mode={mode}
      sourceType={sourceType}
      fileURL={fileURL}
      
      // Map 'goodHoldSeconds' to 'goodReps' prop for display compatibility
      goodReps={`${goodHoldSeconds.toFixed(1)} s`} 
      attemptedReps="-" // Planks don't have attempted reps
      calories={caloriesBurned}
      currentPace="Hold" 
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

export default PlanksExercise;