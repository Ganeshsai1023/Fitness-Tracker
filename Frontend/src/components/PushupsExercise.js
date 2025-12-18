// PushupsExercise.jsx
import React, { useEffect, useRef, useState } from 'react';
import { Pose } from '@mediapipe/pose';
import { drawConnectors, drawLandmarks } from '@mediapipe/drawing_utils';
import { POSE_CONNECTIONS } from '@mediapipe/pose';
import { Camera } from '@mediapipe/camera_utils';

// === CONFIG ===
const BODY_ANGLE_STRAIGHT = 160;
const ELBOW_ANGLE_UP = 135;
const ELBOW_ANGLE_DOWN = 85;
const VISIBILITY_THRESHOLD = 0.5;
const CALORIES_PER_REP = 0.45; // Approx avg

const PACE_SETTINGS = {
  Slow: { SMOOTHING: 0.2, COOLDOWN: 0.5 },
  Normal: { SMOOTHING: 0.4, COOLDOWN: 0.2 },
  Fast: { SMOOTHING: 0.5, COOLDOWN: 0.1 },
};

const SCENE_CHANGE_RESET_THRESHOLD = 0.15;

const L = {
  LEFT_SHOULDER: 11, RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13, RIGHT_ELBOW: 14,
  LEFT_WRIST: 15, RIGHT_WRIST: 16,
  LEFT_HIP: 23, RIGHT_HIP: 24,
  LEFT_ANKLE: 27, RIGHT_ANKLE: 28,
};

// --- Math Helpers ---
function calculateAngle(a, b, c) {
  const ba = [a[0] - b[0], a[1] - b[1]];
  const bc = [c[0] - b[0], c[1] - b[1]];
  const dot = ba[0] * bc[0] + ba[1] * bc[1];
  const magBA = Math.hypot(ba[0], ba[1]);
  const magBC = Math.hypot(bc[0], bc[1]);
  const cosine = dot / (magBA * magBC + 1e-7);
  const angleRad = Math.acos(Math.min(1, Math.max(-1, cosine)));
  return (angleRad * 180) / Math.PI;
}

function checkFullBodyVisibility(landmarks) {
  return (landmarks[L.LEFT_ANKLE]?.visibility ?? 0) > VISIBILITY_THRESHOLD || 
         (landmarks[L.RIGHT_ANKLE]?.visibility ?? 0) > VISIBILITY_THRESHOLD;
}

function isInPushupPosition(landmarks, side) {
  try {
    const s = side === 'LEFT';
    const shoulder = landmarks[s ? L.LEFT_SHOULDER : L.RIGHT_SHOULDER];
    const hip = landmarks[s ? L.LEFT_HIP : L.RIGHT_HIP];
    const ankle = landmarks[s ? L.LEFT_ANKLE : L.RIGHT_ANKLE];
    const wrist = landmarks[s ? L.LEFT_WRIST : L.RIGHT_WRIST];

    const bodyAngle = calculateAngle([shoulder.x, shoulder.y], [hip.x, hip.y], [ankle.x, ankle.y]);
    return bodyAngle > BODY_ANGLE_STRAIGHT && wrist.y > shoulder.y;
  } catch { return false; }
}

const PushupsExercise = ({ onBack, user }) => {
  // UI States
  const [mode, setMode] = useState('select'); // 'select', 'analyzing', 'summary'
  const [sourceType, setSourceType] = useState(null); // 'camera', 'upload'
  const [fileURL, setFileURL] = useState(null);
  
  // Stats
  const [goodReps, setGoodReps] = useState(0);
  const [attemptedReps, setAttemptedReps] = useState(0);
  const [calories, setCalories] = useState(0);
  const [currentPace, setCurrentPace] = useState('Normal');
  const [feedbackMessages, setFeedbackMessages] = useState([]);

  // Refs
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const poseRef = useRef(null);
  const cameraRef = useRef(null);
  const requestRef = useRef(null);

  // Logic Variables (Refs to persist across renders without triggering re-renders)
  const logic = useRef({
    stage: 'up',
    formGoodAtBottom: false,
    smoothedAngles: { elbow: 160, body: 160 },
    lastRepTime: 0,
    prevTorsoCenter: null,
    repStartTime: 0,
    pace: 'Normal'
  });

  // Cleanup function
  useEffect(() => {
    return () => {
      stopAnalysis();
      if (fileURL) URL.revokeObjectURL(fileURL);
    };
  }, []);

  const stopAnalysis = () => {
    if (cameraRef.current) cameraRef.current.stop();
    if (poseRef.current) poseRef.current.close();
    if (requestRef.current) cancelAnimationFrame(requestRef.current);
  };

  const handleStart = (type, file = null) => {
    setSourceType(type);
    if (type === 'upload' && file) {
      setFileURL(URL.createObjectURL(file));
    }
    setMode('analyzing');
    // Reset stats
    setGoodReps(0);
    setAttemptedReps(0);
    setCalories(0);
    logic.current = {
      stage: 'up', formGoodAtBottom: false, 
      smoothedAngles: { elbow: 160, body: 160 },
      lastRepTime: 0, prevTorsoCenter: null, repStartTime: 0, pace: 'Normal'
    };
  };

  const onResults = (results) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    
    // 1. Draw Image
    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(results.image, 0, 0, canvas.width, canvas.height);

    const lm = results.poseLandmarks;
    let feedback = [];

    if (lm) {
      // 2. Logic Processing
      const l = logic.current;
      const leftS = lm[L.LEFT_SHOULDER];
      const rightS = lm[L.RIGHT_SHOULDER];
      const side = leftS.visibility > rightS.visibility ? 'LEFT' : 'RIGHT';

      // Auto-reset (Scene Change)
      const currentTorsoCenter = [(leftS.x + rightS.x + lm[L.LEFT_HIP].x + lm[L.RIGHT_HIP].x)/4, (leftS.y + rightS.y + lm[L.LEFT_HIP].y + lm[L.RIGHT_HIP].y)/4];
      if (l.prevTorsoCenter) {
        const dist = Math.hypot(currentTorsoCenter[0] - l.prevTorsoCenter[0], currentTorsoCenter[1] - l.prevTorsoCenter[1]);
        if (dist > SCENE_CHANGE_RESET_THRESHOLD) {
           // Reset Logic
           l.stage = 'up'; l.formGoodAtBottom = false; l.smoothedAngles = { elbow: 160, body: 160 };
           feedback.push("Resetting...");
        }
      }
      l.prevTorsoCenter = currentTorsoCenter;

      if (!checkFullBodyVisibility(lm)) {
        feedback.push("Feet Not Visible");
      } else if (!isInPushupPosition(lm, side)) {
        feedback.push("Get into Push-up Position");
      } else {
        // Calculate Angles
        const s = side === 'LEFT';
        const shoulder = lm[s ? L.LEFT_SHOULDER : L.RIGHT_SHOULDER];
        const elbow = lm[s ? L.LEFT_ELBOW : L.RIGHT_ELBOW];
        const wrist = lm[s ? L.LEFT_WRIST : L.RIGHT_WRIST];
        const hip = lm[s ? L.LEFT_HIP : L.RIGHT_HIP];
        const ankle = lm[s ? L.LEFT_ANKLE : L.RIGHT_ANKLE];

        const elbowAng = calculateAngle([shoulder.x, shoulder.y], [elbow.x, elbow.y], [wrist.x, wrist.y]);
        const bodyAng = calculateAngle([shoulder.x, shoulder.y], [hip.x, hip.y], [ankle.x, ankle.y]);

        const sf = PACE_SETTINGS[l.pace].SMOOTHING;
        l.smoothedAngles.elbow = sf * elbowAng + (1 - sf) * l.smoothedAngles.elbow;
        l.smoothedAngles.body = sf * bodyAng + (1 - sf) * l.smoothedAngles.body;

        if (l.smoothedAngles.body <= BODY_ANGLE_STRAIGHT) feedback.push("Keep Body Straight");

        const now = performance.now() / 1000;
        const cooldown = PACE_SETTINGS[l.pace].COOLDOWN;

        // Rep Logic
        if (l.stage === 'up' && l.smoothedAngles.elbow < ELBOW_ANGLE_DOWN) {
          if (now - l.lastRepTime > cooldown) {
            l.stage = 'down';
            l.formGoodAtBottom = l.smoothedAngles.body > BODY_ANGLE_STRAIGHT;
            l.repStartTime = now;
            setAttemptedReps(r => r + 1);
          }
        }

        if (l.stage === 'down' && l.smoothedAngles.elbow > ELBOW_ANGLE_UP) {
          l.stage = 'up';
          l.lastRepTime = now;
          const duration = now - l.repStartTime;
          l.pace = duration < 0.7 ? 'Fast' : duration < 1.5 ? 'Normal' : 'Slow';
          setCurrentPace(l.pace);

          if (l.formGoodAtBottom) {
            setGoodReps(r => {
              const newReps = r + 1;
              setCalories(newReps * CALORIES_PER_REP);
              return newReps;
            });
          } else {
            feedback.push("Bad Form Rep");
          }
        }
      }

      // 3. Draw Skeleton
      drawConnectors(ctx, lm, POSE_CONNECTIONS, { color: '#00FF00', lineWidth: 2 });
      drawLandmarks(ctx, lm, { color: '#FF0000', lineWidth: 1 });
    } else {
      feedback.push("No Pose Detected");
    }

    setFeedbackMessages(feedback);
    ctx.restore();
  };

  // --- Initialization Effect ---
  useEffect(() => {
    if (mode !== 'analyzing') return;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    // Initialize Pose
    const pose = new Pose({ locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}` });
    pose.setOptions({ modelComplexity: 1, smoothLandmarks: true, minDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
    pose.onResults(onResults);
    poseRef.current = pose;

    if (sourceType === 'camera') {
      const camera = new Camera(video, {
        onFrame: async () => {
          if(video) await pose.send({ image: video });
        },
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
            if(video.ended) setMode('summary'); // Show summary when video ends
            return; 
          }
          await pose.send({ image: video });
          requestRef.current = requestAnimationFrame(processFrame);
        };
        requestRef.current = requestAnimationFrame(processFrame);
      };
    }
  }, [mode, sourceType]);

  // --- Render Views ---

  if (mode === 'select') {
    return (
      <div className="bg-white rounded-lg shadow-md p-6 max-w-2xl mx-auto text-center">
        <h2 className="text-2xl font-bold mb-6">Start Push-up Analysis</h2>
        <div className="flex justify-center gap-6">
          <button onClick={() => handleStart('camera')} className="bg-purple-600 text-white px-8 py-4 rounded-lg font-bold text-lg hover:bg-purple-700 transition">
            📷 Live Camera
          </button>
          
          <label className="bg-green-600 text-white px-8 py-4 rounded-lg font-bold text-lg hover:bg-green-700 transition cursor-pointer">
            📂 Upload Video
            <input type="file" accept="video/*" className="hidden" onChange={(e) => {
              if (e.target.files[0]) handleStart('upload', e.target.files[0]);
            }} />
          </label>
        </div>
        <button onClick={onBack} className="mt-8 text-gray-500 hover:text-gray-700">Back</button>
      </div>
    );
  }

  if (mode === 'summary') {
    return (
      <div className="bg-white rounded-lg shadow-md p-8 max-w-2xl mx-auto text-center">
        <h2 className="text-3xl font-bold text-gray-800 mb-6">Workout Summary</h2>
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
            <p className="text-4xl font-bold text-orange-600">{calories.toFixed(1)}</p>
          </div>
        </div>
        <div className="flex justify-center gap-4">
          <button onClick={() => setMode('select')} className="bg-blue-600 text-white px-6 py-2 rounded hover:bg-blue-700">
            Start New Workout
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-lg shadow-md p-4 flex flex-col items-center">
      <div className="w-full flex justify-between items-center mb-4 max-w-2xl">
        <h2 className="text-xl font-bold">Analyzing...</h2>
        <button onClick={() => setMode('summary')} className="bg-red-500 text-white px-4 py-1 rounded text-sm hover:bg-red-600">
          Stop & View Result
        </button>
      </div>

      <div className="relative w-full max-w-2xl bg-black rounded-lg overflow-hidden">
        {/* Hidden Video Source */}
        <video 
          ref={videoRef} 
          src={fileURL} 
          className={sourceType === 'upload' ? 'hidden' : 'absolute inset-0 w-full h-full object-cover'}
          style={{ display: sourceType === 'camera' ? 'block' : 'none' }}
          playsInline muted
        />
        
        {/* Drawing Canvas */}
        <canvas ref={canvasRef} width={640} height={480} className="w-full h-auto block" />

        {/* Overlay Stats */}
        <div className="absolute top-0 left-0 bg-black/60 text-white p-2 rounded-br-lg">
          <p className="text-xs uppercase text-gray-300">Good Reps</p>
          <p className="text-2xl font-bold text-green-400">{goodReps}</p>
        </div>
        <div className="absolute top-0 right-0 bg-black/60 text-white p-2 rounded-bl-lg text-right">
          <p className="text-xs uppercase text-gray-300">Calories</p>
          <p className="text-xl font-bold text-orange-400">{calories.toFixed(1)}</p>
        </div>
      </div>

      {/* Realtime Feedback */}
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
                 <p className={`font-bold ${feedbackMessages.length > 0 ? 'text-red-500' : 'text-green-500'}`}>
                    {feedbackMessages.length > 0 ? 'Fix Form' : 'Good'}
                 </p>
             </div>
         </div>
         {feedbackMessages.length > 0 && (
           <div className="bg-red-50 border border-red-200 p-3 rounded text-red-700 text-center">
             {feedbackMessages.map((m, i) => <p key={i}>{m}</p>)}
           </div>
         )}
      </div>
    </div>
  );
};

export default PushupsExercise;