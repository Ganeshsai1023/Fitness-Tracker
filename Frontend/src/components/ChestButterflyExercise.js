// src/ChestButterflyExercise.jsx
import React, { useEffect, useRef, useState } from 'react';
import { Pose, POSE_CONNECTIONS } from '@mediapipe/pose';
import { drawConnectors, drawLandmarks } from '@mediapipe/drawing_utils';
import { Camera } from '@mediapipe/camera_utils';
import ExerciseAnalysisLayout from './ExerciseAnalysisLayout'; // Import unified layout

// ---- Helpers ----
function calculateAngle(a, b, c) {
  const aa = [a[0] - b[0], a[1] - b[1]];
  const bb = [c[0] - b[0], c[1] - b[1]];

  const magAA = Math.hypot(aa[0], aa[1]);
  const magBB = Math.hypot(bb[0], bb[1]);
  if (magAA === 0 || magBB === 0) return 0.0;

  const dot = aa[0] * bb[0] + aa[1] * bb[1];
  const cos = Math.min(1, Math.max(-1, dot / (magAA * magBB)));
  const angleRad = Math.acos(cos);
  return (angleRad * 180) / Math.PI;
}

function calculateDistance(p1, p2) {
  return Math.hypot(p1[0] - p2[0], p1[1] - p2[1]);
}

// landmark indices
const L = {
  LEFT_SHOULDER: 11, RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13, RIGHT_ELBOW: 14,
  LEFT_WRIST: 15, RIGHT_WRIST: 16,
};

const ChestButterflyExercise = ({ onBack }) => {
  // --- UI State ---
  const [mode, setMode] = useState('select'); // 'select' | 'analyzing' | 'summary'
  const [sourceType, setSourceType] = useState(null);
  const [fileURL, setFileURL] = useState(null);

  // --- Stats State ---
  const [totalReps, setTotalReps] = useState(0);
  const [goodReps, setGoodReps] = useState(0);
  const [feedbackUI, setFeedbackUI] = useState('START WORKOUT');
  const [calories, setCalories] = useState(0);

  // --- Refs ---
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const poseRef = useRef(null);
  const cameraRef = useRef(null);
  const frameReqRef = useRef(null);

  // --- Logic State (Preserved) ---
  const stateRef = useRef({
    stage: 'open',
    feedback: 'START WORKOUT',
    feedbackTime: 0,
    minWristDistInRep: Infinity,
    minElbowAngleInRep: 180.0,
    smoothedWristDist: null,
    smoothedShoulderWidth: null,
    lastRepTime: 0,
  });

  const SMOOTHING_FACTOR = 0.3;
  const OPEN_STAGE_WRIST_RATIO = 1.5;
  const CLOSED_STAGE_WRIST_RATIO = 1.0;
  const GOOD_REP_PEAK_WRIST_RATIO = 0.5;
  const GOOD_REP_ELBOW_ANGLE = 120;
  const REP_COOLDOWN = 0.5; 
  const CALORIES_PER_GOOD_REP = 0.4; 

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
      stage: 'open',
      feedback: 'START WORKOUT',
      feedbackTime: performance.now() / 1000,
      minWristDistInRep: Infinity,
      minElbowAngleInRep: 180.0,
      smoothedWristDist: null,
      smoothedShoulderWidth: null,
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
      minWristDistInRep,
      minElbowAngleInRep,
      smoothedWristDist,
      smoothedShoulderWidth,
      lastRepTime,
    } = stateRef.current;

    let newStage = stage;
    let newFeedback = feedback;
    let newFeedbackTime = feedbackTime;
    let newMinWristDistInRep = minWristDistInRep;
    let newMinElbowAngleInRep = minElbowAngleInRep;
    let newSmoothedWristDist = smoothedWristDist;
    let newSmoothedShoulderWidth = smoothedShoulderWidth;
    let newLastRepTime = lastRepTime;

    const now = performance.now() / 1000;

    if (results.poseLandmarks) {
      const lm = results.poseLandmarks;

      const req = [
        L.LEFT_SHOULDER, L.RIGHT_SHOULDER,
        L.LEFT_WRIST, L.RIGHT_WRIST,
        L.LEFT_ELBOW, L.RIGHT_ELBOW,
      ];
      const allVisible = req.every(
        (idx) => lm[idx].visibility === undefined || lm[idx].visibility > 0.6
      );

      if (allVisible) {
        const lShoulder = [lm[L.LEFT_SHOULDER].x, lm[L.LEFT_SHOULDER].y];
        const rShoulder = [lm[L.RIGHT_SHOULDER].x, lm[L.RIGHT_SHOULDER].y];
        const lWrist = [lm[L.LEFT_WRIST].x, lm[L.LEFT_WRIST].y];
        const rWrist = [lm[L.RIGHT_WRIST].x, lm[L.RIGHT_WRIST].y];
        const lElbow = [lm[L.LEFT_ELBOW].x, lm[L.LEFT_ELBOW].y];
        const rElbow = [lm[L.RIGHT_ELBOW].x, lm[L.RIGHT_ELBOW].y];

        const wristDist = calculateDistance(lWrist, rWrist);
        const shoulderWidth = calculateDistance(lShoulder, rShoulder);

        const elbowAngleL = calculateAngle(lShoulder, lElbow, lWrist);
        const elbowAngleR = calculateAngle(rShoulder, rElbow, rWrist);
        const avgElbowAngle = (elbowAngleL + elbowAngleR) / 2;

        // Smoothing
        if (newSmoothedWristDist == null) {
          newSmoothedWristDist = wristDist;
          newSmoothedShoulderWidth = shoulderWidth;
        } else {
          newSmoothedWristDist = wristDist * SMOOTHING_FACTOR + newSmoothedWristDist * (1 - SMOOTHING_FACTOR);
          newSmoothedShoulderWidth = shoulderWidth * SMOOTHING_FACTOR + newSmoothedShoulderWidth * (1 - SMOOTHING_FACTOR);
        }

        const sw = newSmoothedShoulderWidth || shoulderWidth;
        const wd = newSmoothedWristDist || wristDist;

        // --- Rep Logic ---
        // Close phase
        if (wd < sw * CLOSED_STAGE_WRIST_RATIO && newStage === 'open') {
          newStage = 'closed';
          newMinWristDistInRep = wd;
          newMinElbowAngleInRep = avgElbowAngle;
        }

        if (newStage === 'closed') {
          newMinWristDistInRep = Math.min(newMinWristDistInRep, wd);
          newMinElbowAngleInRep = Math.min(newMinElbowAngleInRep, avgElbowAngle);
        }

        // Open again -> Rep complete
        if (
          wd > sw * OPEN_STAGE_WRIST_RATIO &&
          newStage === 'closed' &&
          now - newLastRepTime > REP_COOLDOWN
        ) {
          newStage = 'open';
          newLastRepTime = now;

          setTotalReps((prevTotal) => prevTotal + 1);

          let issues = [];
          if (newMinWristDistInRep >= sw * GOOD_REP_PEAK_WRIST_RATIO) issues.push('BRING HANDS CLOSER');
          if (newMinElbowAngleInRep <= GOOD_REP_ELBOW_ANGLE) issues.push('KEEP ARMS STRAIGHTER');

          if (issues.length === 0) {
            setGoodReps((prevGood) => {
              const updated = prevGood + 1;
              setCalories(updated * CALORIES_PER_GOOD_REP);
              return updated;
            });
            newFeedback = 'GOOD REP!';
          } else {
            newFeedback = issues.join(' | ');
          }

          newFeedbackTime = now;
          newMinWristDistInRep = Infinity;
          newMinElbowAngleInRep = 180.0;
        }

        // Draw Skeleton
        drawConnectors(ctx, lm, POSE_CONNECTIONS, { color: '#00FFAA', lineWidth: 2 });
        drawLandmarks(ctx, lm, { color: '#FF0066', lineWidth: 1 });
      } else {
        newFeedback = 'POSITION IN FRAME';
        newFeedbackTime = now;
      }
    }

    stateRef.current = {
      stage: newStage,
      feedback: newFeedback,
      feedbackTime: newFeedbackTime,
      minWristDistInRep: newMinWristDistInRep,
      minElbowAngleInRep: newMinElbowAngleInRep,
      smoothedWristDist: newSmoothedWristDist,
      smoothedShoulderWidth: newSmoothedShoulderWidth,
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
      exerciseLabel="Chest Butterfly"
      title="Start Chest Butterfly Analysis"
      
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

export default ChestButterflyExercise;