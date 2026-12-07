import React, { useEffect, useRef, useState } from 'react';
import {
  FilesetResolver,
  HandLandmarker,
  NormalizedLandmark,
} from '@mediapipe/tasks-vision';
import {
  ArrowLeftRight,
  Camera,
  CheckCircle2,
  ExternalLink,
  FolderKanban,
  Hand,
  Loader2,
  RefreshCw,
  RotateCcw,
  VideoOff,
  X,
} from 'lucide-react';

export interface GestureStatusBanner {
  mode: 'slide' | 'project_select';
  stage:
    | 'standby'
    | 'reading'
    | 'triggered'
    | 'project_waiting'
    | 'project_switched'
    | 'warning';
  message: string;
}

interface HandGestureControllerProps {
  totalSlides: number;
  currentSlideNumber: number;
  totalProjects: number;
  currentProjectNumber: number;
  currentProjectTitle: string;
  initialStreamPromise?: Promise<MediaStream> | null;
  onSelectSlideNumber: (slideNumber: number) => void;
  onSelectProjectNumber: (projectNumber: number) => void;
  onStatusBannerChange?: (banner: GestureStatusBanner | null) => void;
  onClose: () => void;
}

type OperationMode = 'slide' | 'project_select';
type GestureFlowState =
  | 'need_standby'
  | 'standby_ready'
  | 'project_wait_release'
  | 'project_armed';
type CameraStage =
  | 'need_standby'
  | 'standby'
  | 'reading'
  | 'triggered'
  | 'project_waiting'
  | 'project_switched';

interface Point3D {
  x: number;
  y: number;
  z: number;
}

interface HandFingerState {
  thumb: boolean;
  index: boolean;
  middle: boolean;
  ring: boolean;
  pinky: boolean;
  digit: number;
  isStandby: boolean;
  isSwitchProjectGesture: boolean;
}

interface AbacusFrameSample {
  rightDigit: number;
  leftDigit: number;
  total: number;
  isSwitchProject: boolean;
  handsCount: number;
}

const VISION_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const PROC_MAX_WIDTH = 320;
const STANDBY_ARM_MS = 35;
const STABILIZE_HOLD_MS = 85;
const SWITCH_GESTURE_HOLD_MS = 110;
const TRIGGER_COOLDOWN_MS = 120;
const MISSING_HAND_RESET_MS = 220;
const MOTION_JITTER_THRESHOLD = 0.095;

let cachedVisionPromise: ReturnType<typeof FilesetResolver.forVisionTasks> | null =
  null;

function getVisionTasks() {
  if (!cachedVisionPromise) {
    cachedVisionPromise = FilesetResolver.forVisionTasks(VISION_WASM_URL).catch(
      (err) => {
        cachedVisionPromise = null;
        throw err;
      }
    );
  }
  return cachedVisionPromise;
}

function dist2D(a: Point3D, b: Point3D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function dist3D(a: Point3D, b: Point3D): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function dotNormalized3D(
  a1: Point3D,
  a2: Point3D,
  b1: Point3D,
  b2: Point3D
): number {
  const ax = a2.x - a1.x;
  const ay = a2.y - a1.y;
  const az = a2.z - a1.z;
  const bx = b2.x - b1.x;
  const by = b2.y - b1.y;
  const bz = b2.z - b1.z;
  const magA = Math.hypot(ax, ay, az);
  const magB = Math.hypot(bx, by, bz);
  if (magA < 1e-6 || magB < 1e-6) return 0;
  return (ax * bx + ay * by + az * bz) / (magA * magB);
}

function isFingerExtended3D(
  landmarks: Point3D[],
  mcpIdx: number,
  pipIdx: number,
  dipIdx: number,
  tipIdx: number,
  palmSize: number
): boolean {
  const wrist = landmarks[0];
  const mcp = landmarks[mcpIdx];
  const pip = landmarks[pipIdx];
  const dip = landmarks[dipIdx];
  const tip = landmarks[tipIdx];

  const cosPip = dotNormalized3D(mcp, pip, pip, dip);
  const cosDip = dotNormalized3D(pip, dip, dip, tip);
  const cosOverall = dotNormalized3D(mcp, pip, mcp, tip);

  const wristToTip = dist3D(wrist, tip);
  const wristToPip = dist3D(wrist, pip);
  const mcpToTip = dist3D(mcp, tip);
  const mcpToPip = dist3D(mcp, pip);
  const minPalmReach = mcpIdx === 17 ? 0.96 : 1.08;

  return (
    cosPip > 0.3 &&
    cosDip > 0.25 &&
    cosOverall > 0.6 &&
    mcpToTip > mcpToPip * 1.35 &&
    wristToTip > wristToPip * 1.04 &&
    wristToTip > palmSize * minPalmReach
  );
}

/**
 * Analyzes one hand using metric 3D worldLandmarks (falling back to 2D/3D landmarks):
 * - Closed fist (0) = Standby
 * - Thumb alone = 5
 * - Each extended finger (index, middle, ring, pinky) = 1
 * - Thumb + Pinky ONLY (index, middle, ring folded) = dedicated Switch Project control gesture (NEVER a digit!)
 */
function analyzeAbacusHand(
  landmarks: Point3D[],
  worldLandmarks?: Point3D[]
): HandFingerState {
  const pts =
    worldLandmarks && worldLandmarks.length >= 21 ? worldLandmarks : landmarks;

  if (pts.length < 21) {
    return {
      thumb: false,
      index: false,
      middle: false,
      ring: false,
      pinky: false,
      digit: 0,
      isStandby: true,
      isSwitchProjectGesture: false,
    };
  }

  const wrist = pts[0];
  const thumbMcp = pts[2];
  const thumbIp = pts[3];
  const thumbTip = pts[4];
  const indexMcp = pts[5];
  const indexPip = pts[6];
  const middleMcp = pts[9];
  const middlePip = pts[10];
  const ringMcp = pts[13];
  const pinkyMcp = pts[17];

  const palmSize = Math.max(0.02, dist3D(wrist, middleMcp));

  const index = isFingerExtended3D(pts, 5, 6, 7, 8, palmSize);
  const middle = isFingerExtended3D(pts, 9, 10, 11, 12, palmSize);
  const ring = isFingerExtended3D(pts, 13, 14, 15, 16, palmSize);
  const pinky = isFingerExtended3D(pts, 17, 18, 19, 20, palmSize);

  const thumbStraightTip = dotNormalized3D(thumbMcp, thumbIp, thumbIp, thumbTip);
  const wristToThumbTip = dist3D(wrist, thumbTip);
  const wristToThumbIp = dist3D(wrist, thumbIp);
  const thumbTipToRingMcp = dist3D(thumbTip, ringMcp);
  const thumbTipToPinkyMcp = dist3D(thumbTip, pinkyMcp);
  const thumbMcpToPinkyMcp = dist3D(thumbMcp, pinkyMcp);
  const thumbTipToIndexMcp = dist3D(thumbTip, indexMcp);
  const thumbTipToIndexPip = dist3D(thumbTip, indexPip);
  const thumbTipToMiddleMcp = dist3D(thumbTip, middleMcp);
  const thumbTipToMiddlePip = dist3D(thumbTip, middlePip);

  const thumb =
    thumbStraightTip > 0.35 &&
    wristToThumbTip > wristToThumbIp * 1.06 &&
    thumbTipToIndexMcp > palmSize * 0.32 &&
    thumbTipToIndexPip > palmSize * 0.34 &&
    thumbTipToMiddleMcp > palmSize * 0.42 &&
    thumbTipToMiddlePip > palmSize * 0.4 &&
    thumbTipToRingMcp > palmSize * 0.5 &&
    thumbTipToPinkyMcp > thumbMcpToPinkyMcp * 0.88;

  // Dedicated Project-Switch control gesture: NEVER counts as digit 6 or 60
  const isSwitchProjectGesture = thumb && pinky && !index && !middle && !ring;
  const fingersCount =
    (index ? 1 : 0) + (middle ? 1 : 0) + (ring ? 1 : 0) + (pinky ? 1 : 0);
  const digit = isSwitchProjectGesture ? 0 : (thumb ? 5 : 0) + fingersCount;

  return {
    thumb,
    index,
    middle,
    ring,
    pinky,
    digit,
    isStandby: !isSwitchProjectGesture && digit === 0,
    isSwitchProjectGesture,
  };
}

function evaluateAbacusFrame(
  landmarksList: NormalizedLandmark[][],
  worldLandmarksList: Point3D[][],
  handednessList: { categoryName?: string; score?: number }[][],
  swapHands: boolean
): AbacusFrameSample {
  if (landmarksList.length === 0) {
    return {
      rightDigit: 0,
      leftDigit: 0,
      total: 0,
      isSwitchProject: false,
      handsCount: 0,
    };
  }

  const parsed = landmarksList.map((lm, i) => {
    const rawCat = handednessList[i]?.[0]?.categoryName;
    const score = handednessList[i]?.[0]?.score ?? 0.5;
    let side: 'Right' | 'Left' =
      rawCat === 'Left' || rawCat === 'Right'
        ? rawCat
        : lm[0].x < 0.5
          ? 'Right'
          : 'Left';

    if (swapHands) {
      side = side === 'Right' ? 'Left' : 'Right';
    }

    return {
      lm,
      side,
      score,
      state: analyzeAbacusHand(lm, worldLandmarksList[i]),
    };
  });

  // Resolve duplicate handedness classification if both hands got the same label
  if (parsed.length === 2 && parsed[0].side === parsed[1].side) {
    if (Math.abs(parsed[0].score - parsed[1].score) > 0.08) {
      if (parsed[0].score >= parsed[1].score) {
        parsed[1].side = parsed[0].side === 'Right' ? 'Left' : 'Right';
      } else {
        parsed[0].side = parsed[1].side === 'Right' ? 'Left' : 'Right';
      }
    } else {
      const firstIsLeftSideOfImg = parsed[0].lm[0].x <= parsed[1].lm[0].x;
      if (!swapHands) {
        parsed[0].side = firstIsLeftSideOfImg ? 'Right' : 'Left';
        parsed[1].side = firstIsLeftSideOfImg ? 'Left' : 'Right';
      } else {
        parsed[0].side = firstIsLeftSideOfImg ? 'Left' : 'Right';
        parsed[1].side = firstIsLeftSideOfImg ? 'Right' : 'Left';
      }
    }
  }

  const anySwitchHand = parsed.some((h) => h.state.isSwitchProjectGesture);
  const otherActiveHands = parsed.filter(
    (h) => !h.state.isSwitchProjectGesture && h.state.digit > 0
  ).length;
  const isSwitchProject = anySwitchHand && otherActiveHands === 0;

  // Never output a numeric digit whenever the dedicated Thumb+Pinky gesture is present
  if (anySwitchHand) {
    return {
      rightDigit: 0,
      leftDigit: 0,
      total: 0,
      isSwitchProject,
      handsCount: parsed.length,
    };
  }

  let rightDigit = 0;
  let leftDigit = 0;
  for (const item of parsed) {
    if (item.side === 'Right') {
      rightDigit = item.state.digit;
    } else {
      leftDigit = item.state.digit;
    }
  }

  return {
    rightDigit,
    leftDigit,
    total: leftDigit * 10 + rightDigit,
    isSwitchProject: false,
    handsCount: parsed.length,
  };
}

async function acquireCameraStream(
  facingMode: 'user' | 'environment'
): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode,
        width: { ideal: 320 },
        height: { ideal: 240 },
        frameRate: { ideal: 30 },
      },
      audio: false,
    });
  } catch (err) {
    if (
      err instanceof Error &&
      (err.name === 'OverconstrainedError' ||
        err.name === 'ConstraintNotSatisfiedError')
    ) {
      return await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });
    }
    throw err;
  }
}

export const HandGestureController: React.FC<HandGestureControllerProps> = ({
  totalSlides,
  currentSlideNumber,
  totalProjects,
  currentProjectNumber,
  currentProjectTitle,
  initialStreamPromise,
  onSelectSlideNumber,
  onSelectProjectNumber,
  onStatusBannerChange,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const usedInitialStreamRef = useRef(false);
  const initialStreamPromiseRef = useRef(initialStreamPromise);
  initialStreamPromiseRef.current = initialStreamPromise;

  const onSelectSlideNumberRef = useRef(onSelectSlideNumber);
  onSelectSlideNumberRef.current = onSelectSlideNumber;

  const onSelectProjectNumberRef = useRef(onSelectProjectNumber);
  onSelectProjectNumberRef.current = onSelectProjectNumber;

  const onStatusBannerChangeRef = useRef(onStatusBannerChange);
  onStatusBannerChangeRef.current = onStatusBannerChange;

  const totalSlidesRef = useRef(totalSlides);
  totalSlidesRef.current = totalSlides;

  const totalProjectsRef = useRef(totalProjects);
  totalProjectsRef.current = totalProjects;

  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [swapHands, setSwapHands] = useState(false);
  const swapHandsRef = useRef(swapHands);
  swapHandsRef.current = swapHands;

  const [retryToken, setRetryToken] = useState(0);
  const [manualStreamPromise, setManualStreamPromise] =
    useState<Promise<MediaStream> | null>(null);
  const manualStreamPromiseRef = useRef<Promise<MediaStream> | null>(null);
  manualStreamPromiseRef.current = manualStreamPromise;

  const [status, setStatus] = useState<'loading' | 'active' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isIframeBlocked, setIsIframeBlocked] = useState(false);

  const [operationMode, setOperationMode] = useState<OperationMode>('slide');
  const operationModeRef = useRef<OperationMode>('slide');
  const cancelProjectModeSignalRef = useRef(false);

  const [cameraStage, setCameraStage] = useState<CameraStage>('need_standby');
  const [handsDetected, setHandsDetected] = useState(0);
  const [rightDigit, setRightDigit] = useState<number>(0);
  const [leftDigit, setLeftDigit] = useState<number>(0);
  const [detectedTotal, setDetectedTotal] = useState<number | null>(null);
  const [isSwitchPoseLive, setIsSwitchPoseLive] = useState(false);
  const [holdProgress, setHoldProgress] = useState(0);
  const [lastActionNotice, setLastActionNotice] = useState<{
    kind: 'info' | 'project' | 'slide' | 'warning';
    text: string;
  } | null>(null);

  const publishBanner = (banner: GestureStatusBanner | null) => {
    onStatusBannerChangeRef.current?.(banner);
  };

  const handleCancelProjectMode = () => {
    operationModeRef.current = 'slide';
    cancelProjectModeSignalRef.current = true;
    setOperationMode('slide');
    setCameraStage('need_standby');
    setHoldProgress(0);
    setLastActionNotice({
      kind: 'info',
      text: 'تم إلغاء وضع اختيار المشروع — ضم اليد (0) للاستعداد',
    });
    publishBanner({
      mode: 'slide',
      stage: 'standby',
      message: 'ضم اليد (0) للاستعداد ثم أشر برقم الصورة',
    });
  };

  useEffect(() => {
    publishBanner({
      mode: 'slide',
      stage: 'standby',
      message: 'نظام السوروبان اليدوي جاهز — ضم اليدين (0) للاستعداد أولاً',
    });
    return () => {
      onStatusBannerChangeRef.current?.(null);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    let flowState: GestureFlowState = 'need_standby';
    let standbySince: number | null = null;
    let switchGestureSince: number | null = null;
    let candidateNumber: number | null = null;
    let candidateSince: number | null = null;
    let lastConfirmedSample: AbacusFrameSample | null = null;
    let pendingRawSample: AbacusFrameSample | null = null;
    let pendingRawStreak = 0;
    let missingHandSince: number | null = null;
    let cooldownUntil = 0;
    let lastVideoTime = -1;
    let lastDetectTs = 0;
    let prevLandmarks: NormalizedLandmark[][] = [];
    let rvfcId: number | null = null;
    const procCanvas = document.createElement('canvas');
    const procCtx = procCanvas.getContext('2d', { willReadFrequently: false });

    const uiCache = {
      handsDetected: -1,
      rightDigit: -1,
      leftDigit: -1,
      detectedTotal: -2 as number | null,
      isSwitchPoseLive: false,
      cameraStage: 'need_standby' as CameraStage,
      holdProgress: -1,
    };

    const setHandsUi = (val: number) => {
      if (uiCache.handsDetected !== val) {
        uiCache.handsDetected = val;
        setHandsDetected(val);
      }
    };
    const setStageUi = (val: CameraStage) => {
      if (uiCache.cameraStage !== val) {
        uiCache.cameraStage = val;
        setCameraStage(val);
      }
    };
    const setProgressUi = (val: number) => {
      if (uiCache.holdProgress !== val) {
        uiCache.holdProgress = val;
        setHoldProgress(val);
      }
    };
    const setReadoutUi = (
      right: number,
      left: number,
      total: number | null,
      isSwitch: boolean
    ) => {
      if (uiCache.rightDigit !== right) {
        uiCache.rightDigit = right;
        setRightDigit(right);
      }
      if (uiCache.leftDigit !== left) {
        uiCache.leftDigit = left;
        setLeftDigit(left);
      }
      if (uiCache.detectedTotal !== total) {
        uiCache.detectedTotal = total;
        setDetectedTotal(total);
      }
      if (uiCache.isSwitchPoseLive !== isSwitch) {
        uiCache.isSwitchPoseLive = isSwitch;
        setIsSwitchPoseLive(isSwitch);
      }
    };

    const cleanupMedia = () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (rvfcId !== null && videoRef.current) {
        const vWithRvfc = videoRef.current as HTMLVideoElement & {
          cancelVideoFrameCallback?: (id: number) => void;
        };
        if (typeof vWithRvfc.cancelVideoFrameCallback === 'function') {
          try {
            vWithRvfc.cancelVideoFrameCallback(rvfcId);
          } catch {
            // Ignore
          }
        }
        rvfcId = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (landmarkerRef.current) {
        try {
          landmarkerRef.current.close();
        } catch {
          // Ignore
        }
        landmarkerRef.current = null;
      }
    };

    const drawLandmarksOverlay = (
      landmarksList: NormalizedLandmark[][],
      mode: OperationMode,
      isSwitch: boolean
    ) => {
      const canvas = overlayCanvasRef.current;
      const video = videoRef.current;
      if (!canvas || !video) return;

      const w = video.videoWidth || 320;
      const h = video.videoHeight || 240;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);

      const strokeColor =
        mode === 'project_select' || isSwitch ? '#D97706' : '#16A34A';

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const hand of landmarksList) {
        for (const conn of HandLandmarker.HAND_CONNECTIONS) {
          const p1 = hand[conn.start];
          const p2 = hand[conn.end];
          if (!p1 || !p2) continue;
          ctx.moveTo(p1.x * w, p1.y * h);
          ctx.lineTo(p2.x * w, p2.y * h);
        }
      }
      ctx.stroke();

      ctx.fillStyle = strokeColor;
      for (const hand of landmarksList) {
        for (const idx of [4, 8, 12, 16, 20]) {
          const pt = hand[idx];
          if (!pt) continue;
          ctx.beginPath();
          ctx.arc(pt.x * w, pt.y * h, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const startCameraAndDetector = async () => {
      setStatus('loading');
      setErrorMsg(null);
      setIsIframeBlocked(false);

      if (typeof window !== 'undefined' && !window.isSecureContext) {
        setStatus('error');
        setErrorMsg('يتطلب تشغيل الكاميرا فتح الموقع عبر رابط آمن (HTTPS).');
        return;
      }

      if (
        typeof navigator === 'undefined' ||
        typeof navigator.mediaDevices?.getUserMedia !== 'function'
      ) {
        setStatus('error');
        setErrorMsg('المتصفح لا يدعم تشغيل الكاميرا على هذا الجهاز.');
        return;
      }

      try {
        let stream: MediaStream;
        if (manualStreamPromiseRef.current) {
          const p = manualStreamPromiseRef.current;
          manualStreamPromiseRef.current = null;
          stream = await p;
        } else if (
          !usedInitialStreamRef.current &&
          initialStreamPromiseRef.current &&
          facingMode === 'user'
        ) {
          usedInitialStreamRef.current = true;
          stream = await initialStreamPromiseRef.current;
        } else {
          stream = await acquireCameraStream(facingMode);
        }

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }

        const vision = await getVisionTasks();
        if (cancelled) return;

        let handLandmarker: HandLandmarker;
        try {
          handLandmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: HAND_MODEL_URL,
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.5,
            minHandPresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
        } catch {
          handLandmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: HAND_MODEL_URL,
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.5,
            minHandPresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });
        }

        if (cancelled) {
          handLandmarker.close();
          return;
        }

        landmarkerRef.current = handLandmarker;
        setStatus('active');

        const computeHandMotion = (hands: NormalizedLandmark[][]): number => {
          if (hands.length === 0 || prevLandmarks.length !== hands.length) {
            return 0;
          }
          let maxDelta = 0;
          for (let i = 0; i < hands.length; i++) {
            const cur = hands[i];
            const prev = prevLandmarks[i];
            if (!cur[0] || !prev[0]) continue;
            const dWrist = dist2D(cur[0], prev[0]);
            const dMid = cur[9] && prev[9] ? dist2D(cur[9], prev[9]) : 0;
            maxDelta = Math.max(maxDelta, dWrist, dMid);
          }
          return maxDelta;
        };

        const processCurrentFrame = () => {
          if (cancelled) return;
          const v = videoRef.current;
          const detector = landmarkerRef.current;
          if (!v || !detector) return;

          if (cancelProjectModeSignalRef.current) {
            cancelProjectModeSignalRef.current = false;
            flowState = 'need_standby';
            standbySince = null;
            candidateNumber = null;
            candidateSince = null;
            switchGestureSince = null;
          }

          if (v.readyState >= 2 && v.currentTime !== lastVideoTime) {
            lastVideoTime = v.currentTime;
            const now = performance.now();
            const detectTs = Math.max(lastDetectTs + 1, now);
            lastDetectTs = detectTs;

            // Use zero-copy video directly up to 400px; downscale larger streams to 320px width
            const vw = v.videoWidth || 320;
            const vh = v.videoHeight || 240;
            let detectSource: HTMLVideoElement | HTMLCanvasElement = v;
            if (vw > 400 && procCtx) {
              const procW = PROC_MAX_WIDTH;
              const procH = Math.max(
                120,
                Math.round((vh / Math.max(1, vw)) * PROC_MAX_WIDTH)
              );
              if (procCanvas.width !== procW || procCanvas.height !== procH) {
                procCanvas.width = procW;
                procCanvas.height = procH;
              }
              procCtx.drawImage(v, 0, 0, procW, procH);
              detectSource = procCanvas;
            }

            const result = detector.detectForVideo(detectSource, detectTs);
            const hands = result.landmarks ?? [];
            const worldHands = (result.worldLandmarks ?? []) as Point3D[][];
            const handednessList =
              result.handedness ?? result.handednesses ?? [];

            const frameMotion = computeHandMotion(hands);
            prevLandmarks = hands;

            const rawSample = evaluateAbacusFrame(
              hands,
              worldHands,
              handednessList,
              swapHandsRef.current
            );

            drawLandmarksOverlay(
              hands,
              operationModeRef.current,
              rawSample.isSwitchProject
            );
            setHandsUi(hands.length);

            if (hands.length === 0) {
              if (missingHandSince === null) {
                missingHandSince = now;
              }
              if (now - missingHandSince >= MISSING_HAND_RESET_MS) {
                lastConfirmedSample = null;
                pendingRawSample = null;
                pendingRawStreak = 0;
                standbySince = null;
                switchGestureSince = null;
                candidateNumber = null;
                candidateSince = null;
                setReadoutUi(0, 0, null, false);
                setProgressUi(0);

                if (operationModeRef.current === 'project_select') {
                  setStageUi('project_waiting');
                } else {
                  flowState = 'need_standby';
                  setStageUi('need_standby');
                }
              }
            } else {
              missingHandSince = null;

              // Fast 2-frame consensus: zero multi-frame drag when pose settles cleanly
              if (
                pendingRawSample &&
                pendingRawSample.total === rawSample.total &&
                pendingRawSample.isSwitchProject === rawSample.isSwitchProject
              ) {
                pendingRawStreak += 1;
              } else {
                pendingRawSample = rawSample;
                pendingRawStreak = 1;
              }

              if (!lastConfirmedSample || pendingRawStreak >= 2) {
                lastConfirmedSample = rawSample;
              }
              const smooth = lastConfirmedSample;

              setReadoutUi(
                smooth.rightDigit,
                smooth.leftDigit,
                smooth.total,
                smooth.isSwitchProject
              );

              if (now < cooldownUntil && flowState !== 'need_standby') {
                setProgressUi(0);
              } else if (flowState === 'project_wait_release') {
                // Wait until Thumb + Pinky pose is released before reading project number
                if (!smooth.isSwitchProject) {
                  flowState = 'project_armed';
                  candidateNumber = null;
                  candidateSince = null;
                  lastConfirmedSample = null;
                  pendingRawSample = null;
                  pendingRawStreak = 0;
                  cooldownUntil = now + 70;
                }
                setStageUi('project_waiting');
                setProgressUi(0);
              } else if (flowState === 'project_armed') {
                // PROJECT SELECTION MODE: accept ONLY project number (1..totalProjects)
                if (smooth.isSwitchProject || smooth.total === 0) {
                  candidateNumber = null;
                  candidateSince = null;
                  setStageUi('project_waiting');
                  setProgressUi(0);
                } else {
                  if (
                    candidateNumber !== smooth.total ||
                    frameMotion > MOTION_JITTER_THRESHOLD
                  ) {
                    candidateNumber = smooth.total;
                    candidateSince = now;
                  }
                  const elapsed = now - (candidateSince ?? now);
                  const pct = Math.min(
                    100,
                    Math.round((elapsed / STABILIZE_HOLD_MS) * 100)
                  );
                  setStageUi('project_waiting');
                  setProgressUi(pct);

                  if (elapsed >= STABILIZE_HOLD_MS) {
                    const targetProj = smooth.total;
                    if (
                      targetProj >= 1 &&
                      targetProj <= totalProjectsRef.current
                    ) {
                      onSelectProjectNumberRef.current(targetProj);
                      operationModeRef.current = 'slide';
                      flowState = 'need_standby';
                      setOperationMode('slide');
                      setStageUi('project_switched');
                      const msg = `تم التبديل إلى المشروع رقم ${targetProj} — ضم اليد (0) للاستعداد`;
                      setLastActionNotice({ kind: 'project', text: msg });
                      publishBanner({
                        mode: 'slide',
                        stage: 'project_switched',
                        message: msg,
                      });
                      standbySince = null;
                      candidateNumber = null;
                      candidateSince = null;
                      cooldownUntil = now + TRIGGER_COOLDOWN_MS;
                      setProgressUi(0);
                    } else {
                      const warnMsg = `رقم المشروع (${targetProj}) أكبر من عدد المشاريع (${totalProjectsRef.current})`;
                      setLastActionNotice({ kind: 'warning', text: warnMsg });
                      publishBanner({
                        mode: 'project_select',
                        stage: 'warning',
                        message: warnMsg,
                      });
                      candidateSince = now + 350;
                      setProgressUi(0);
                    }
                  }
                }
              } else if (flowState === 'need_standby') {
                // STRICT STANDBY RESET: must return to closed fist (0) before reading any new number or switching project
                candidateNumber = null;
                candidateSince = null;
                switchGestureSince = null;

                if (smooth.total === 0 && !smooth.isSwitchProject) {
                  if (standbySince === null) standbySince = now;
                  const sPct = Math.min(
                    100,
                    Math.round(((now - standbySince) / STANDBY_ARM_MS) * 100)
                  );
                  setProgressUi(sPct);

                  if (now - standbySince >= STANDBY_ARM_MS) {
                    flowState = 'standby_ready';
                    standbySince = null;
                    setStageUi('standby');
                    setProgressUi(0);
                    publishBanner({
                      mode: 'slide',
                      stage: 'standby',
                      message:
                        'وضعية استعداد (0) مُفعّلة — أشر برقم الصورة أو خنصر+إبهام للمشاريع',
                    });
                  }
                } else {
                  standbySince = null;
                  if (
                    uiCache.cameraStage !== 'triggered' &&
                    uiCache.cameraStage !== 'project_switched'
                  ) {
                    setStageUi('need_standby');
                  }
                  setProgressUi(0);
                }
              } else {
                // flowState === 'standby_ready': Armed & Ready for Chisenbop Number (1..99) OR Dedicated Thumb+Pinky Project Switch
                if (smooth.total === 0 && !smooth.isSwitchProject) {
                  candidateNumber = null;
                  candidateSince = null;
                  switchGestureSince = null;
                  setStageUi('standby');
                  setProgressUi(0);
                } else if (smooth.isSwitchProject) {
                  // Dedicated Thumb + Pinky gesture -> Enter Project Switch Mode (NEVER a number)
                  candidateNumber = null;
                  candidateSince = null;
                  if (switchGestureSince === null) {
                    switchGestureSince = now;
                  }
                  const swElapsed = now - switchGestureSince;
                  const swPct = Math.min(
                    100,
                    Math.round((swElapsed / SWITCH_GESTURE_HOLD_MS) * 100)
                  );
                  setStageUi('reading');
                  setProgressUi(swPct);

                  if (swElapsed >= SWITCH_GESTURE_HOLD_MS) {
                    operationModeRef.current = 'project_select';
                    flowState = 'project_wait_release';
                    setOperationMode('project_select');
                    setStageUi('project_waiting');
                    switchGestureSince = null;
                    setProgressUi(0);
                    const msg =
                      'تم تفعيل وضع تغيير المشروع — بانتظار رقم المشروع';
                    setLastActionNotice({ kind: 'project', text: msg });
                    publishBanner({
                      mode: 'project_select',
                      stage: 'project_waiting',
                      message: msg,
                    });
                  }
                } else if (smooth.total >= 1) {
                  // Numeric Chisenbop Reading (1..99)
                  switchGestureSince = null;
                  if (
                    candidateNumber !== smooth.total ||
                    frameMotion > MOTION_JITTER_THRESHOLD
                  ) {
                    candidateNumber = smooth.total;
                    candidateSince = now;
                  }
                  const elapsed = now - (candidateSince ?? now);
                  const pct = Math.min(
                    100,
                    Math.round((elapsed / STABILIZE_HOLD_MS) * 100)
                  );
                  setStageUi('reading');
                  setProgressUi(pct);

                  if (elapsed >= STABILIZE_HOLD_MS) {
                    const targetSlide = smooth.total;
                    if (
                      targetSlide >= 1 &&
                      targetSlide <= totalSlidesRef.current
                    ) {
                      onSelectSlideNumberRef.current(targetSlide);
                      // Enforce strict Standby reset before any subsequent number can be read
                      flowState = 'need_standby';
                      standbySince = null;
                      candidateNumber = null;
                      candidateSince = null;
                      cooldownUntil = now + TRIGGER_COOLDOWN_MS;
                      setStageUi('triggered');
                      setProgressUi(0);
                      const msg = `تم الانتقال إلى الصورة رقم ${targetSlide} — ضم اليد (0) لقراءة الرقم التالي`;
                      setLastActionNotice({ kind: 'slide', text: msg });
                      publishBanner({
                        mode: 'slide',
                        stage: 'triggered',
                        message: msg,
                      });
                    } else {
                      const warnMsg = `الرقم المشار إليه (${targetSlide}) أكبر من عدد الصور (${totalSlidesRef.current})`;
                      setLastActionNotice({ kind: 'warning', text: warnMsg });
                      publishBanner({
                        mode: 'slide',
                        stage: 'warning',
                        message: warnMsg,
                      });
                      candidateSince = now + 350;
                      setProgressUi(0);
                    }
                  }
                }
              }
            }
          }
        };

        const videoEl = videoRef.current as
          | (HTMLVideoElement & {
              requestVideoFrameCallback?: (cb: () => void) => number;
            })
          | null;

        if (
          videoEl &&
          typeof videoEl.requestVideoFrameCallback === 'function'
        ) {
          const onVideoFrame = () => {
            if (cancelled) return;
            processCurrentFrame();
            rvfcId = videoEl.requestVideoFrameCallback!(onVideoFrame);
          };
          rvfcId = videoEl.requestVideoFrameCallback(onVideoFrame);
        } else {
          const loop = () => {
            if (cancelled) return;
            processCurrentFrame();
            rafRef.current = window.requestAnimationFrame(loop);
          };
          rafRef.current = window.requestAnimationFrame(loop);
        }
      } catch (err) {
        if (cancelled) return;
        setStatus('error');

        const errName = err instanceof Error ? err.name : '';
        const errText = err instanceof Error ? err.message.toLowerCase() : '';
        const isNotAllowed =
          errName === 'NotAllowedError' ||
          errName === 'SecurityError' ||
          errText.includes('permission') ||
          errText.includes('denied') ||
          errText.includes('not allowed');

        let permState: string | null = null;
        try {
          if (typeof navigator.permissions?.query === 'function') {
            const res = await navigator.permissions.query({
              name: 'camera' as PermissionName,
            });
            permState = res.state;
          }
        } catch {
          // Permissions API unavailable
        }

        const inIframe =
          typeof window !== 'undefined' && window.self !== window.top;

        if (isNotAllowed) {
          if (inIframe && permState !== 'denied') {
            setIsIframeBlocked(true);
            setErrorMsg(
              'إطار المعاينة الحالي يمنع ظهور نافذة طلب إذن الكاميرا. اضغط "إعادة المحاولة" بعد تحديث الإذن أو افتح التطبيق في نافذة مستقلة.'
            );
          } else {
            setIsIframeBlocked(inIframe);
            setErrorMsg(
              'تم رفض إذن الكاميرا. اسمح بالوصول للكاميرا من أيقونة القفل/الإعدادات بجانب شريط العنوان في المتصفح ثم اضغط "إعادة المحاولة".'
            );
          }
        } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
          setErrorMsg('لم يتم العثور على كاميرا متصلة بهذا الجهاز.');
        } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
          setErrorMsg(
            'الكاميرا مستخدمة حالياً من تطبيق أو تبويب آخر. أغلقه ثم اضغط "إعادة المحاولة".'
          );
        } else {
          setErrorMsg(
            'تعذر تشغيل الكاميرا أو محرك التعرف على اليد. اضغط "إعادة المحاولة".'
          );
        }
      }
    };

    void startCameraAndDetector();

    return () => {
      cancelled = true;
      cleanupMedia();
    };
  }, [facingMode, retryToken]);

  const handleRetryCameraPermission = () => {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.mediaDevices?.getUserMedia === 'function'
    ) {
      const p = acquireCameraStream(facingMode);
      setManualStreamPromise(p);
    }
    setRetryToken((prev) => prev + 1);
  };

  const standaloneHref =
    typeof window !== 'undefined' ? window.location.href : '#/';

  return (
    <div className="box-border w-full max-w-full rounded-xl border border-stone-300 bg-white p-3 shadow-sm">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-2">
        <div className="flex items-center gap-2">
          <div
            className={`flex h-8 w-8 items-center justify-center rounded-lg ${
              operationMode === 'project_select'
                ? 'bg-amber-100 text-amber-700'
                : 'bg-[#1E3A8A]/10 text-[#1E3A8A]'
            }`}
          >
            <Camera className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-[#1C1917]">
              السوروبان اليدوي بالكاميرا (0–99) وتبديل المشاريع
            </h3>
            <p className="text-[11px] text-stone-500">
              اليمنى للآحاد (0–9: إبهام=5) · اليسرى للعشرات (10–90: إبهام=50) ·
              ضم اليدين (0)=استعداد · خنصر+إبهام=تبديل المشروع
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSwapHands((prev) => !prev)}
            className={`flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
              swapHands
                ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                : 'border-stone-200 bg-[#F8FAFC] text-stone-700 hover:bg-stone-100'
            }`}
            title="عكس تمييز اليد اليمنى واليسرى حسب الكاميرا"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            <span>{swapHands ? 'اليدان معكوستان' : 'عكس اليدين'}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setFacingMode((prev) =>
                prev === 'user' ? 'environment' : 'user'
              )
            }
            className="flex min-h-[34px] items-center gap-1 rounded-lg border border-stone-200 bg-[#F8FAFC] px-2.5 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
            title="تبديل الكاميرا الأمامية / الخلفية"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>{facingMode === 'user' ? 'أمامية' : 'خلفية'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex min-h-[34px] items-center gap-1 rounded-lg bg-red-600 px-3 text-[11px] font-semibold text-white hover:bg-red-700"
          >
            <VideoOff className="h-3.5 w-3.5" />
            <span>إيقاف الكاميرا</span>
          </button>
        </div>
      </div>

      {/* Prominent Project Switch Mode Banner */}
      {operationMode === 'project_select' && (
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
          <div className="flex items-center gap-2">
            <FolderKanban className="h-4 w-4 shrink-0 text-amber-700" />
            <span className="text-xs font-bold">
              تم تفعيل وضع تغيير المشروع — بانتظار رقم المشروع (1 إلى{' '}
              {totalProjects})
            </span>
          </div>
          <button
            type="button"
            onClick={handleCancelProjectMode}
            className="flex min-h-[28px] items-center gap-1 rounded-lg border border-amber-300 bg-white px-2 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
          >
            <X className="h-3 w-3" />
            <span>إلغاء</span>
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[240px_1fr]">
        {/* Live Camera Video & Hand Landmarks Overlay */}
        <div className="relative aspect-4/3 w-full overflow-hidden rounded-xl border border-stone-200 bg-stone-950">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`h-full w-full object-cover ${
              facingMode === 'user' ? '-scale-x-100' : ''
            }`}
          />
          <canvas
            ref={overlayCanvasRef}
            className={`pointer-events-none absolute inset-0 h-full w-full object-cover ${
              facingMode === 'user' ? '-scale-x-100' : ''
            }`}
          />

          {status === 'loading' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-stone-950/75 text-white">
              <Loader2 className="h-6 w-6 animate-spin" />
              <span className="text-xs font-medium">
                جاري تشغيل الكاميرا ومحرك السوروبان…
              </span>
            </div>
          )}

          {status === 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 overflow-y-auto bg-stone-900 p-3 text-center text-white">
              <VideoOff className="h-5 w-5 shrink-0 text-red-400" />
              <p className="text-[11px] leading-relaxed text-stone-200">
                {errorMsg}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRetryCameraPermission}
                  className="flex min-h-[32px] items-center gap-1 rounded-lg bg-[#1E3A8A] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#172E6E]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>إعادة المحاولة</span>
                </button>
                {isIframeBlocked && (
                  <a
                    href={standaloneHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-[32px] items-center gap-1 rounded-lg border border-white/30 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/20"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>فتح في تبويب مستقل</span>
                  </a>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Chisenbop Readout, Project Mode Status & Stabilization Progress */}
        <div className="flex flex-col justify-between gap-2 rounded-xl border border-stone-200 bg-[#F8FAFC] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Hand
                className={`h-5 w-5 ${
                  operationMode === 'project_select'
                    ? 'text-amber-600'
                    : cameraStage === 'reading'
                      ? 'text-emerald-600'
                      : cameraStage === 'triggered'
                        ? 'text-[#1E3A8A]'
                        : 'text-stone-600'
                }`}
              />
              <span
                className={`text-xs font-bold ${
                  operationMode === 'project_select'
                    ? 'text-amber-800'
                    : cameraStage === 'reading'
                      ? 'text-emerald-700'
                      : cameraStage === 'triggered' ||
                          cameraStage === 'project_switched'
                        ? 'text-[#1E3A8A]'
                        : cameraStage === 'need_standby'
                          ? 'text-amber-700'
                          : 'text-stone-700'
                }`}
              >
                {operationMode === 'project_select'
                  ? 'وضع اختيار المشروع: أشر برقم المشروع المطلوب'
                  : cameraStage === 'standby'
                    ? 'وضعية استعداد (0): أشر بالسوروبان (1–99) أو خنصر+إبهام للمشاريع'
                    : cameraStage === 'reading'
                      ? isSwitchPoseLive
                        ? 'جاري تفعيل وضع تغيير المشروع…'
                        : `قراءة السوروبان: ${detectedTotal ?? 0}`
                      : cameraStage === 'triggered' ||
                          cameraStage === 'project_switched'
                        ? `تم التنفيذ (#${currentSlideNumber}) — ضم اليد (0) للاستعداد التالي`
                        : 'ضم اليد (قبضة مغلقة 0) للاستعداد قبل قراءة رقم'}
              </span>
            </div>

            <span className="text-[11px] font-semibold text-stone-500 tabular-nums">
              الأيدي: {handsDetected} · {currentProjectTitle} (
              {currentProjectNumber}/{totalProjects})
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-lg border border-stone-200 bg-white p-2 text-center">
              <div className="text-[10px] text-stone-500">اليمنى (آحاد)</div>
              <div className="mt-0.5 text-xl font-extrabold text-[#1E3A8A] tabular-nums">
                {isSwitchPoseLive
                  ? '—'
                  : detectedTotal === null
                    ? '—'
                    : rightDigit}
              </div>
            </div>

            <div className="rounded-lg border border-stone-200 bg-white p-2 text-center">
              <div className="text-[10px] text-stone-500">اليسرى (عشرات)</div>
              <div className="mt-0.5 text-xl font-extrabold text-[#1E3A8A] tabular-nums">
                {isSwitchPoseLive
                  ? '—'
                  : detectedTotal === null
                    ? '—'
                    : leftDigit * 10}
              </div>
            </div>

            <div className="rounded-lg border border-stone-200 bg-white p-2 text-center">
              <div className="text-[10px] text-stone-500">المجموع</div>
              <div className="mt-0.5 text-xl font-extrabold text-emerald-700 tabular-nums">
                {isSwitchPoseLive
                  ? 'مشروع'
                  : detectedTotal === null
                    ? '—'
                    : detectedTotal === 0
                      ? '0 (استعداد)'
                      : detectedTotal}
              </div>
            </div>

            <div className="rounded-lg border border-stone-200 bg-white p-2 text-center">
              <div className="text-[10px] text-stone-500">الصورة الحالية</div>
              <div className="mt-0.5 text-xl font-extrabold text-[#1C1917] tabular-nums">
                {totalSlides > 0 ? `#${currentSlideNumber}` : '—'}
              </div>
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] text-stone-600">
              <span>
                {operationMode === 'project_select'
                  ? detectedTotal && detectedTotal > 0 && !isSwitchPoseLive
                    ? `تثبيت رقم المشروع (${detectedTotal})…`
                    : 'بانتظار رقم المشروع…'
                  : isSwitchPoseLive
                    ? cameraStage === 'need_standby'
                      ? 'ضم اليد (0) أولاً ثم ارفع الخنصر والإبهام'
                      : 'تثبيت إشارة تفعيل وضع تغيير المشروع…'
                    : cameraStage === 'need_standby' ||
                        cameraStage === 'triggered' ||
                        cameraStage === 'project_switched'
                      ? 'بانتظار العودة لوضعية الاستعداد (ضم اليد 0)…'
                      : detectedTotal && detectedTotal > 0
                        ? `تثبيت القراءة (${detectedTotal})…`
                        : 'وضعية استعداد (0)'}
              </span>
              <span className="tabular-nums">{holdProgress}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-stone-200">
              <div
                className={`h-full transition-all duration-75 ${
                  operationMode === 'project_select' || isSwitchPoseLive
                    ? 'bg-amber-600'
                    : 'bg-emerald-600'
                }`}
                style={{ width: `${holdProgress}%` }}
              />
            </div>
          </div>

          {lastActionNotice && (
            <div
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold ${
                lastActionNotice.kind === 'project'
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : lastActionNotice.kind === 'warning'
                    ? 'border-red-200 bg-red-50 text-red-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{lastActionNotice.text}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
