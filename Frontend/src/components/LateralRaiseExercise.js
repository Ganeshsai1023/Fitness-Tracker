// src/LateralRaiseExercise.jsx
import React, { useEffect, useRef, useState } from 'react';
import { Pose, POSE_CONNECTIONS } from '@mediapipe/pose';
import { drawConnectors, drawLandmarks } from '@mediapipe/drawing_utils';
import { Camera } from '@mediapipe/camera_utils';
import ExerciseAnalysisLayout from './ExerciseAnalysisLayout'; // Ensure this exists

// --- Angle helper ---
function calculateAngle(a, b, c) {
  if (!a || !b || !c) return 0.0;
  const ba = [a[0] - b[0], a[1] - b[1]];
  const bc = [c[0] - b[0], c[1] - b[1]];

  const magBA = Math.hypot(ba[0], ba[1]);
  const magBC = Math.hypot(bc[0], bc[1]);
  if (magBA === 0 || magBC === 0) return 0.0;

  const dot = ba[0] * bc[0] + ba[1] * bc[1];
  const cos = Math.min(1, Math.max(-1, dot / (magBA * magBC)));
  const angleRad = Math.acos(cos);
  return (angleRad * 180) / Math.PI;
}

// landmark indices
const L = {
  LEFT_SHOULDER: 11, RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13, RIGHT_ELBOW: 14,
  LEFT_WRIST: 15, RIGHT_WRIST: 16,
  LEFT_HIP: 23, RIGHT_HIP: 24,
};

// very simple calories model
const KCAL_PER_GOOD_REP = 0.3;

const LateralRaiseExercise = ({ onBack }) => {
  // --- UI State ---
  const [mode, setMode] = useState('select'); // 'select' | 'analyzing' | 'summary'
  const [sourceType, setSourceType] = useState(null);
  const [fileURL, setFileURL] = useState(null);

  // --- Stats State ---
  const [totalReps, setTotalReps] = useState(0);
  const [goodReps, setGoodReps] = useState(0);
  const [calories, setCalories] = useState(0);
  const [feedbackUI, setFeedbackUI] = useState('START WORKOUT');
  // Note: Accuracy is calculated derived from goodReps/totalReps if needed, 
  // but the Layout standardizes on Attempted vs Good.

  // --- Refs ---
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const poseRef = useRef(null);
  const cameraRef = useRef(null);
  const frameReqRef = useRef(null);

  // --- Logic State (Preserved) ---
  const stateRef = useRef({
    stage: 'down',
    feedback: 'START WORKOUT',
    feedbackTime: 0,
    maxShoulderAngleInRep: 0.0,
    minElbowAngleInRep: 180.0,
    angleBuffer: [],
    lastRepTime: 0,
  });

  // thresholds
  const UP_MOTION_THRESHOLD = 30;   
  const DOWN_MOTION_THRESHOLD = 20; 
  const GOOD_REP_SHOULDER_MIN = 80;
  const GOOD_REP_SHOULDER_MAX = 110;
  const GOOD_REP_ELBOW_ANGLE = 150;
  const REP_COOLDOWN = 0.5; 
  const ANGLE_BUFFER_SIZE = 5;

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
    setCalories(0);
    setFeedbackUI('START WORKOUT');

    stateRef.current = {
      stage: 'down',
      feedback: 'START WORKOUT',
      feedbackTime: performance.now() / 1000,
      maxShoulderAngleInRep: 0.0,
      minElbowAngleInRep: 180.0,
      angleBuffer: [],
      lastRepTime: 0,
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
      maxShoulderAngleInRep,
      minElbowAngleInRep,
      angleBuffer,
      lastRepTime,
    } = stateRef.current;

    let newStage = stage;
    let newFeedback = feedback;
    let newFeedbackTime = feedbackTime;
    let newMaxShoulder = maxShoulderAngleInRep;
    let newMinElbow = minElbowAngleInRep;
    let newAngleBuffer = [...angleBuffer];
    let newLastRepTime = lastRepTime;

    const now = performance.now() / 1000;

    if (results.poseLandmarks) {
      const lm = results.poseLandmarks;

      const reqIndices = [
        L.LEFT_SHOULDER, L.RIGHT_SHOULDER,
        L.LEFT_ELBOW, L.RIGHT_ELBOW,
        L.LEFT_HIP, L.RIGHT_HIP,
      ];

      const allVisible = reqIndices.every(
        (idx) => lm[idx] && lm[idx].visibility > 0.6
      );

      if (allVisible) {
        // use normalized coordinates [x,y]
        const lShoulder = [lm[L.LEFT_SHOULDER].x, lm[L.LEFT_SHOULDER].y];
        const lElbow = [lm[L.LEFT_ELBOW].x, lm[L.LEFT_ELBOW].y];
        const lWrist = [lm[L.LEFT_WRIST].x, lm[L.LEFT_WRIST].y];
        const lHip = [lm[L.LEFT_HIP].x, lm[L.LEFT_HIP].y];

        const rShoulder = [lm[L.RIGHT_SHOULDER].x, lm[L.RIGHT_SHOULDER].y];
        const rElbow = [lm[L.RIGHT_ELBOW].x, lm[L.RIGHT_ELBOW].y];
        const rWrist = [lm[L.RIGHT_WRIST].x, lm[L.RIGHT_WRIST].y];
        const rHip = [lm[L.RIGHT_HIP].x, lm[L.RIGHT_HIP].y];

        const shoulderAngleL = calculateAngle(lElbow, lShoulder, lHip);
        const shoulderAngleR = calculateAngle(rElbow, rShoulder, rHip);
        const avgShoulderAngle = (shoulderAngleL + shoulderAngleR) / 2.0;

        const elbowAngleL = calculateAngle(lShoulder, lElbow, lWrist);
        const elbowAngleR = calculateAngle(rShoulder, rElbow, rWrist);
        const avgElbowAngle = (elbowAngleL + elbowAngleR) / 2.0;

        // smoothing
        if (avgShoulderAngle > UP_MOTION_THRESHOLD && newStage === 'down') {
          newAngleBuffer = [];
        }
        newAngleBuffer.push(avgShoulderAngle);
        if (newAngleBuffer.length > ANGLE_BUFFER_SIZE) {
          newAngleBuffer = newAngleBuffer.slice(
            newAngleBuffer.length - ANGLE_BUFFER_SIZE
          );
        }
        const smoothedShoulderAngle =
          newAngleBuffer.reduce((s, v) => s + v, 0) /
          newAngleBuffer.length;

        const t = now;
        // up phase start
        if (smoothedShoulderAngle > UP_MOTION_THRESHOLD && newStage === 'down') {
          newStage = 'up';
          newMaxShoulder = smoothedShoulderAngle;
          newMinElbow = avgElbowAngle;
        }

        // track extremes during up
        if (newStage === 'up') {
          newMaxShoulder = Math.max(newMaxShoulder, smoothedShoulderAngle);
          newMinElbow = Math.min(newMinElbow, avgElbowAngle);
        }

        // rep finish
        if (
          smoothedShoulderAngle < DOWN_MOTION_THRESHOLD &&
          newStage === 'up' &&
          t - newLastRepTime > REP_COOLDOWN
        ) {
          newStage = 'down';
          newLastRepTime = t;

          setTotalReps((prevTotal) => prevTotal + 1);

          const issues = [];
          if (newMaxShoulder < GOOD_REP_SHOULDER_MIN) issues.push('RAISE HIGHER');
          if (newMaxShoulder > GOOD_REP_SHOULDER_MAX) issues.push('TOO HIGH');
          if (newMinElbow <= GOOD_REP_ELBOW_ANGLE) issues.push('KEEP ARMS STRAIGHTER');

          if (issues.length === 0) {
            // good rep
            setGoodReps((prevGood) => {
              const updatedGood = prevGood + 1;
              setCalories(updatedGood * KCAL_PER_GOOD_REP);
              return updatedGood;
            });
            newFeedback = 'GOOD REP!';
          } else {
            newFeedback = issues.join(' | ');
          }
          newFeedbackTime = t;

          // reset for next rep
          newMaxShoulder = 0.0;
          newMinElbow = 180.0;
        }

        // draw skeleton
        drawConnectors(ctx, results.poseLandmarks, POSE_CONNECTIONS, { color: '#00FF00', lineWidth: 2 });
        drawLandmarks(ctx, results.poseLandmarks, { color: '#FF0000', lineWidth: 1 });
      } else {
        newFeedback = 'POSITION IN FRAME';
        newFeedbackTime = now;
      }
    }

    stateRef.current = {
      stage: newStage,
      feedback: newFeedback,
      feedbackTime: newFeedbackTime,
      maxShoulderAngleInRep: newMaxShoulder,
      minElbowAngleInRep: newMinElbow,
      angleBuffer: newAngleBuffer,
      lastRepTime: newLastRepTime,
    };

    setFeedbackUI(newFeedback);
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
      exerciseLabel="Lateral Raise"
      title="Start Lateral Raise Analysis"
      
      mode={mode}
      sourceType={sourceType}
      fileURL={fileURL}
      
      goodReps={goodReps}
      attemptedReps={totalReps}
      calories={calories}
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

export default LateralRaiseExercise;