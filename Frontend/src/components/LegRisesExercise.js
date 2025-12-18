// src/LegRisesExercise.jsx
import React, { useEffect, useRef, useState } from 'react';
import { Pose, POSE_CONNECTIONS } from '@mediapipe/pose';
import { drawConnectors, drawLandmarks } from '@mediapipe/drawing_utils';
import { Camera } from '@mediapipe/camera_utils';
import ExerciseAnalysisLayout from './ExerciseAnalysisLayout'; // Import unified layout

// --- Angle helper ---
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

// Landmarks we use (left side)
const L = {
  LEFT_SHOULDER: 11,
  LEFT_HIP: 23,
  LEFT_KNEE: 25,
  LEFT_ANKLE: 27,
  LEFT_WRIST: 15,
};

// Rough calories per GOOD rep
const CALORIES_PER_GOOD_LEG_RAISE = 0.5; 

const LegRisesExercise = ({ onBack }) => {
  // --- UI State ---
  const [mode, setMode] = useState('select'); // 'select' | 'analyzing' | 'summary'
  const [sourceType, setSourceType] = useState(null);
  const [fileURL, setFileURL] = useState(null);

  // --- Stats State ---
  const [totalReps, setTotalReps] = useState(0);
  const [goodReps, setGoodReps] = useState(0);
  const [caloriesBurned, setCaloriesBurned] = useState(0);
  const [feedbackUI, setFeedbackUI] = useState('GRAB BAR TO START');

  // --- Refs ---
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const poseRef = useRef(null);
  const cameraRef = useRef(null);
  const frameReqRef = useRef(null);

  // --- Logic State (Preserved) ---
  const stateRef = useRef({
    stage: 'down',
    feedback: 'GRAB BAR TO START',
    feedbackTime: 0,
    minHipAngleInRep: 180.0,
    isLegStraightInRep: false,
    exerciseStarted: false,
  });

  const UP_MOTION_THRESHOLD = 150;    
  const DOWN_MOTION_THRESHOLD = 160;  
  const GOOD_REP_HIP_THRESHOLD = 90;  
  const GOOD_REP_KNEE_THRESHOLD = 150; 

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
    setTotalReps(0);
    setGoodReps(0);
    setCaloriesBurned(0);
    setFeedbackUI('GRAB BAR TO START');
    stateRef.current = {
      stage: 'down',
      feedback: 'GRAB BAR TO START',
      feedbackTime: performance.now() / 1000,
      minHipAngleInRep: 180.0,
      isLegStraightInRep: false,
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

    let {
      stage,
      feedback,
      feedbackTime,
      minHipAngleInRep,
      isLegStraightInRep,
      exerciseStarted,
    } = stateRef.current;

    let newStage = stage;
    let newFeedback = feedback;
    let newFeedbackTime = feedbackTime;
    let newMinHipAngleInRep = minHipAngleInRep;
    let newIsLegStraightInRep = isLegStraightInRep;
    let newExerciseStarted = exerciseStarted;

    const now = performance.now() / 1000;

    if (results.poseLandmarks) {
      const lm = results.poseLandmarks;

      const lShoulder = lm[L.LEFT_SHOULDER];
      const lHip = lm[L.LEFT_HIP];
      const lKnee = lm[L.LEFT_KNEE];
      const lAnkle = lm[L.LEFT_ANKLE];
      const lWrist = lm[L.LEFT_WRIST];

      const hasWristVisible = lWrist && (lWrist.visibility === undefined || lWrist.visibility > 0.5);

      if (hasWristVisible && lShoulder && lHip && lKnee && lAnkle) {
        const shoulder = [lShoulder.x, lShoulder.y];
        const hip = [lHip.x, lHip.y];
        const knee = [lKnee.x, lKnee.y];
        const ankle = [lAnkle.x, lAnkle.y];
        const wrist = [lWrist.x, lWrist.y];

        // Angles
        const hipAngle = calculateAngle(shoulder, hip, ankle);
        const kneeAngle = calculateAngle(hip, knee, ankle);

        // Hanging logic
        const isHanging = wrist[1] < shoulder[1];

        if (!newExerciseStarted && isHanging && hipAngle > DOWN_MOTION_THRESHOLD) {
          newExerciseStarted = true;
          newFeedback = 'STARTING...';
          newFeedbackTime = now;
        } else if (newExerciseStarted && !isHanging) {
          newExerciseStarted = false;
          newFeedback = 'GRAB BAR TO START';
        }

        // Rep logic
        if (newExerciseStarted) {
          // Upward motion
          if (hipAngle < UP_MOTION_THRESHOLD && newStage === 'down') {
            newStage = 'up';
            newMinHipAngleInRep = hipAngle;
            newIsLegStraightInRep = true; 
          }

          // During UP stage
          if (newStage === 'up') {
            newMinHipAngleInRep = Math.min(newMinHipAngleInRep, hipAngle);
            if (kneeAngle < GOOD_REP_KNEE_THRESHOLD) {
              newIsLegStraightInRep = false;
            }
          }

          // Downward: rep complete
          if (hipAngle > DOWN_MOTION_THRESHOLD && newStage === 'up') {
            newStage = 'down';
            setTotalReps((prev) => prev + 1);

            let isGood = false;
            if (newMinHipAngleInRep < GOOD_REP_HIP_THRESHOLD && newIsLegStraightInRep) {
              setGoodReps((prev) => {
                 const newGood = prev + 1;
                 setCaloriesBurned(newGood * CALORIES_PER_GOOD_LEG_RAISE);
                 return newGood;
              });
              newFeedback = 'GOOD REP!';
              isGood = true;
            } else if (newMinHipAngleInRep >= GOOD_REP_HIP_THRESHOLD) {
              newFeedback = 'RAISE HIGHER';
            } else if (!newIsLegStraightInRep) {
              newFeedback = 'KEEP LEGS STRAIGHT';
            }
            newFeedbackTime = now;

            // Reset
            newMinHipAngleInRep = 180.0;
            newIsLegStraightInRep = false;
          }
        }
      } else {
        if (!['GOOD REP!', 'RAISE HIGHER', 'KEEP LEGS STRAIGHT'].includes(newFeedback)) {
          newFeedback = 'Align under bar & start';
          newFeedbackTime = now;
        }
      }

      // Draw skeleton
      drawConnectors(ctx, results.poseLandmarks, POSE_CONNECTIONS, { color: '#00FF00', lineWidth: 2 });
      drawLandmarks(ctx, results.poseLandmarks, { color: '#FF0000', lineWidth: 1 });
    } else {
      if (!['GOOD REP!', 'RAISE HIGHER', 'KEEP LEGS STRAIGHT'].includes(newFeedback)) {
        newFeedback = 'No person detected';
        newFeedbackTime = now;
      }
      newExerciseStarted = false;
    }

    stateRef.current = {
      stage: newStage,
      feedback: newFeedback,
      feedbackTime: newFeedbackTime,
      minHipAngleInRep: newMinHipAngleInRep,
      isLegStraightInRep: newIsLegStraightInRep,
      exerciseStarted: newExerciseStarted,
    };

    setFeedbackUI(newFeedback || 'GRAB BAR TO START');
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
            if(video.ended) setMode('summary');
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
      exerciseLabel="Leg Raise"
      title="Start Leg Raise Analysis"
      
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

export default LegRisesExercise;