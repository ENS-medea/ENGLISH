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
type CameraStage =
  | 'standby'
  | 'reading'
  | 'triggered'
  | 'project_waiting'
  | 'project_switched';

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

const STANDBY_ARM_MS = 110;
const STABILIZE_HOLD_MS = 380;
const SWITCH_GESTURE_HOLD_MS = 320;
const TRIGGER_COOLDOWN_MS = 520;

function dist2D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function isFingerExtended(
  landmarks: NormalizedLandmark[],
  mcpIdx: number,
  pipIdx: number,
  tipIdx: number
): boolean {
  const wrist = landmarks[0];
  const mcp = landmarks[mcpIdx];
  const pip = landmarks[pipIdx];
  const tip = landmarks[tipIdx];

  const wristToTip = dist2D(wrist, tip);
  const wristToPip = dist2D(wrist, pip);
  const mcpToTip = dist2D(mcp, tip);
  const mcpToPip = dist2D(mcp, pip);

  return wristToTip > wristToPip * 1.11 && mcpToTip > mcpToPip * 1.12;
}

/**
 * Analyzes one hand using Chisenbop (Finger Abacus):
 * - Thumb alone = 5
 * - Each extended finger (index, middle, ring, pinky) = 1
 * - Thumb + Pinky ONLY (index, middle, ring folded) = Switch Project trigger
 */
function analyzeAbacusHand(landmarks: NormalizedLandmark[]): HandFingerState {
  if (landmarks.length < 21) {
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

  const wrist = landmarks[0];
  const thumbCmc = landmarks[1];
  const thumbMcp = landmarks[2];
  const thumbIp = landmarks[3];
  const thumbTip = landmarks[4];
  const indexMcp = landmarks[5];
  const middleMcp = landmarks[9];
  const pinkyMcp = landmarks[17];

  const palmSize = Math.max(0.02, dist2D(wrist, middleMcp));

  const index = isFingerExtended(landmarks, 5, 6, 8);
  const middle = isFingerExtended(landmarks, 9, 10, 12);
  const ring = isFingerExtended(landmarks, 13, 14, 16);
  const pinky = isFingerExtended(landmarks, 17, 18, 20);

  const thumbTipToPinky = dist2D(thumbTip, pinkyMcp);
  const thumbMcpToPinky = dist2D(thumbMcp, pinkyMcp);
  const thumbIpToPinky = dist2D(thumbIp, pinkyMcp);
  const thumbTipToIndex = dist2D(thumbTip, indexMcp);
  const thumbTipToMiddle = dist2D(thumbTip, middleMcp);
  const thumbCmcToTip = dist2D(thumbCmc, thumbTip);
  const thumbCmcToIp = dist2D(thumbCmc, thumbIp);

  const thumb =
    thumbTipToPinky > thumbMcpToPinky * 1.18 &&
    thumbTipToPinky > thumbIpToPinky * 1.03 &&
    thumbTipToIndex > palmSize * 0.42 &&
    thumbTipToMiddle > palmSize * 0.52 &&
    thumbCmcToTip > thumbCmcToIp * 1.1;

  const fingersCount =
    (index ? 1 : 0) + (middle ? 1 : 0) + (ring ? 1 : 0) + (pinky ? 1 : 0);
  const digit = (thumb ? 5 : 0) + fingersCount;

  const isSwitchProjectGesture = thumb && pinky && !index && !middle && !ring;

  return {
    thumb,
    index,
    middle,
    ring,
    pinky,
    digit,
    isStandby: digit === 0,
    isSwitchProjectGesture,
  };
}

function evaluateAbacusFrame(
  landmarksList: NormalizedLandmark[][],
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
      state: analyzeAbacusHand(lm),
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
      // Unmirrored camera: subject's right hand has smaller x unless swapped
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

  let rightDigit = 0;
  let leftDigit = 0;
  for (const item of parsed) {
    if (item.side === 'Right') {
      rightDigit = item.state.digit;
    } else {
      leftDigit = item.state.digit;
    }
  }

  const switchHandsCount = parsed.filter(
    (h) => h.state.isSwitchProjectGesture
  ).length;
  const otherActiveHands = parsed.filter(
    (h) => !h.state.isSwitchProjectGesture && h.state.digit > 0
  ).length;
  const isSwitchProject = switchHandsCount >= 1 && otherActiveHands === 0;

  return {
    rightDigit,
    leftDigit,
    total: leftDigit * 10 + rightDigit,
    isSwitchProject,
    handsCount: parsed.length,
  };
}

function getSmoothedSample(buffer: AbacusFrameSample[]): AbacusFrameSample {
  if (buffer.length === 0) {
    return {
      rightDigit: 0,
      leftDigit: 0,
      total: 0,
      isSwitchProject: false,
      handsCount: 0,
    };
  }

  const switchVotes = buffer.filter((s) => s.isSwitchProject).length;
  if (switchVotes >= Math.ceil(buffer.length * 0.6)) {
    const lastSwitch =
      [...buffer].reverse().find((s) => s.isSwitchProject) ??
      buffer[buffer.length - 1];
    return lastSwitch;
  }

  const freq = new Map<number, number>();
  let bestTotal = buffer[buffer.length - 1].total;
  let bestCount = 0;
  for (const s of buffer) {
    if (s.isSwitchProject) continue;
    const next = (freq.get(s.total) ?? 0) + 1;
    freq.set(s.total, next);
    if (next >= bestCount) {
      bestCount = next;
      bestTotal = s.total;
    }
  }

  const match =
    [...buffer]
      .reverse()
      .find((s) => !s.isSwitchProject && s.total === bestTotal) ??
    buffer[buffer.length - 1];
  return match;
}

async function acquireCameraStream(
  facingMode: 'user' | 'environment'
): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode,
        width: { ideal: 480 },
        height: { ideal: 360 },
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

  const [cameraStage, setCameraStage] = useState<CameraStage>('standby');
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
    setCameraStage('standby');
    setHoldProgress(0);
    setLastActionNotice({
      kind: 'info',
      text: 'تم إلغاء وضع اختيار المشروع والعودة للتحكم بالصور',
    });
    publishBanner({
      mode: 'slide',
      stage: 'standby',
      message: 'وضعية استعداد — التحكم برقم الصورة',
    });
  };

  useEffect(() => {
    publishBanner({
      mode: 'slide',
      stage: 'standby',
      message: 'نظام السوروبان اليدوي جاهز — ضم اليدين (0) للاستعداد',
    });
    return () => {
      onStatusBannerChangeRef.current?.(null);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    const historyBuffer: AbacusFrameSample[] = [];
    let standbySince: number | null = null;
    let wasStandbySinceLastTrigger = true;
    let switchGestureSince: number | null = null;
    let awaitingSwitchRelease = false;
    let candidateNumber: number | null = null;
    let candidateSince: number | null = null;
    let lastTriggeredSlide: number | null = null;
    let cooldownUntil = 0;
    let lastVideoTime = -1;

    const cleanupMedia = () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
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

      const w = video.videoWidth || 480;
      const h = video.videoHeight || 360;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);

      const strokeColor =
        mode === 'project_select' || isSwitch ? '#D97706' : '#16A34A';

      for (const hand of landmarksList) {
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 2.5;
        for (const conn of HandLandmarker.HAND_CONNECTIONS) {
          const p1 = hand[conn.start];
          const p2 = hand[conn.end];
          if (!p1 || !p2) continue;
          ctx.beginPath();
          ctx.moveTo(p1.x * w, p1.y * h);
          ctx.lineTo(p2.x * w, p2.y * h);
          ctx.stroke();
        }

        for (let idx = 0; idx < hand.length; idx++) {
          const pt = hand[idx];
          const isTip =
            idx === 4 || idx === 8 || idx === 12 || idx === 16 || idx === 20;
          ctx.beginPath();
          ctx.arc(pt.x * w, pt.y * h, isTip ? 5 : 3, 0, Math.PI * 2);
          ctx.fillStyle = isTip ? '#FFFFFF' : strokeColor;
          ctx.fill();
          if (isTip) {
            ctx.lineWidth = 2;
            ctx.strokeStyle = strokeColor;
            ctx.stroke();
          }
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

        const vision = await FilesetResolver.forVisionTasks(VISION_WASM_URL);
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
            minHandDetectionConfidence: 0.55,
            minHandPresenceConfidence: 0.55,
            minTrackingConfidence: 0.55,
          });
        } catch {
          handLandmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: HAND_MODEL_URL,
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.55,
            minHandPresenceConfidence: 0.55,
            minTrackingConfidence: 0.55,
          });
        }

        if (cancelled) {
          handLandmarker.close();
          return;
        }

        landmarkerRef.current = handLandmarker;
        setStatus('active');

        const loop = () => {
          if (cancelled) return;
          const v = videoRef.current;
          const detector = landmarkerRef.current;
          if (!v || !detector) return;

          if (cancelProjectModeSignalRef.current) {
            cancelProjectModeSignalRef.current = false;
            awaitingSwitchRelease = false;
            candidateNumber = null;
            candidateSince = null;
            switchGestureSince = null;
            wasStandbySinceLastTrigger = true;
          }

          if (v.readyState >= 2 && v.currentTime !== lastVideoTime) {
            lastVideoTime = v.currentTime;
            const now = performance.now();
            const result = detector.detectForVideo(v, now);
            const hands = result.landmarks ?? [];
            const handednessList =
              result.handedness ?? result.handednesses ?? [];

            const rawSample = evaluateAbacusFrame(
              hands,
              handednessList,
              swapHandsRef.current
            );

            drawLandmarksOverlay(
              hands,
              operationModeRef.current,
              rawSample.isSwitchProject
            );
            setHandsDetected(hands.length);

            if (hands.length === 0) {
              historyBuffer.length = 0;
              standbySince = null;
              switchGestureSince = null;
              candidateNumber = null;
              candidateSince = null;
              awaitingSwitchRelease = false;
              setRightDigit(0);
              setLeftDigit(0);
              setDetectedTotal(null);
              setIsSwitchPoseLive(false);
              setHoldProgress(0);

              if (operationModeRef.current === 'project_select') {
                setCameraStage('project_waiting');
              } else {
                setCameraStage('standby');
              }
            } else {
              historyBuffer.push(rawSample);
              if (historyBuffer.length > 4) {
                historyBuffer.shift();
              }
              const smooth = getSmoothedSample(historyBuffer);

              setRightDigit(smooth.rightDigit);
              setLeftDigit(smooth.leftDigit);
              setDetectedTotal(smooth.total);
              setIsSwitchPoseLive(smooth.isSwitchProject);

              // Cooldown pause right after triggering a slide or switching project
              if (now < cooldownUntil) {
                if (smooth.total === 0 && !smooth.isSwitchProject) {
                  wasStandbySinceLastTrigger = true;
                  lastTriggeredSlide = null;
                }
                setHoldProgress(0);
              } else if (operationModeRef.current === 'project_select') {
                // PROJECT SELECTION MODE
                if (awaitingSwitchRelease) {
                  if (!smooth.isSwitchProject) {
                    awaitingSwitchRelease = false;
                    candidateNumber = null;
                    candidateSince = null;
                    historyBuffer.length = 0;
                    cooldownUntil = now + 220;
                  }
                  setCameraStage('project_waiting');
                  setHoldProgress(0);
                } else if (smooth.isSwitchProject || smooth.total === 0) {
                  candidateNumber = null;
                  candidateSince = null;
                  setCameraStage('project_waiting');
                  setHoldProgress(0);
                } else {
                  // Number signaled for target Project (1..totalProjects)
                  if (candidateNumber !== smooth.total) {
                    candidateNumber = smooth.total;
                    candidateSince = now;
                  }
                  const elapsed = now - (candidateSince ?? now);
                  const pct = Math.min(
                    100,
                    Math.round((elapsed / STABILIZE_HOLD_MS) * 100)
                  );
                  setCameraStage('project_waiting');
                  setHoldProgress(pct);

                  if (elapsed >= STABILIZE_HOLD_MS) {
                    const targetProj = smooth.total;
                    if (
                      targetProj >= 1 &&
                      targetProj <= totalProjectsRef.current
                    ) {
                      onSelectProjectNumberRef.current(targetProj);
                      operationModeRef.current = 'slide';
                      setOperationMode('slide');
                      setCameraStage('project_switched');
                      const msg = `تم التبديل إلى المشروع رقم ${targetProj}`;
                      setLastActionNotice({ kind: 'project', text: msg });
                      publishBanner({
                        mode: 'slide',
                        stage: 'project_switched',
                        message: msg,
                      });
                      wasStandbySinceLastTrigger = false;
                      lastTriggeredSlide = null;
                      candidateNumber = null;
                      candidateSince = null;
                      cooldownUntil = now + TRIGGER_COOLDOWN_MS + 200;
                      setHoldProgress(0);
                    } else {
                      const warnMsg = `رقم المشروع (${targetProj}) أكبر من عدد المشاريع (${totalProjectsRef.current})`;
                      setLastActionNotice({ kind: 'warning', text: warnMsg });
                      publishBanner({
                        mode: 'project_select',
                        stage: 'warning',
                        message: warnMsg,
                      });
                      candidateSince = now;
                      setHoldProgress(0);
                    }
                  }
                }
              } else {
                // NORMAL SLIDE MODE (Finger Abacus 0..99)
                if (smooth.total === 0 && !smooth.isSwitchProject) {
                  // Standby (0 / closed hands): never changes slide, arms Switch Project
                  candidateNumber = null;
                  candidateSince = null;
                  switchGestureSince = null;

                  if (!wasStandbySinceLastTrigger) {
                    if (standbySince === null) standbySince = now;
                    const sPct = Math.min(
                      100,
                      Math.round(((now - standbySince) / STANDBY_ARM_MS) * 100)
                    );
                    setHoldProgress(sPct);
                    if (now - standbySince >= STANDBY_ARM_MS) {
                      wasStandbySinceLastTrigger = true;
                      lastTriggeredSlide = null;
                      standbySince = null;
                      setCameraStage('standby');
                      setHoldProgress(0);
                      publishBanner({
                        mode: 'slide',
                        stage: 'standby',
                        message:
                          'وضعية استعداد (0) — بانتظار رقم الصورة أو إشارة تبديل المشروع',
                      });
                    }
                  } else {
                    setCameraStage('standby');
                    setHoldProgress(0);
                  }
                } else if (
                  smooth.isSwitchProject &&
                  wasStandbySinceLastTrigger
                ) {
                  // Entering Switch Project Mode after Standby (0) -> Pinky + Thumb
                  standbySince = null;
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
                  setCameraStage('reading');
                  setHoldProgress(swPct);

                  if (swElapsed >= SWITCH_GESTURE_HOLD_MS) {
                    operationModeRef.current = 'project_select';
                    setOperationMode('project_select');
                    setCameraStage('project_waiting');
                    awaitingSwitchRelease = true;
                    switchGestureSince = null;
                    setHoldProgress(0);
                    const msg =
                      'تم تفعيل وضع تغيير المشروع — بانتظار رقم المشروع';
                    setLastActionNotice({ kind: 'project', text: msg });
                    publishBanner({
                      mode: 'project_select',
                      stage: 'project_waiting',
                      message: msg,
                    });
                  }
                } else {
                  // Numeric Chisenbop Reading (1..99)
                  standbySince = null;
                  switchGestureSince = null;

                  if (smooth.total >= 1) {
                    // Avoid re-triggering the exact same slide unless user passed through Standby (0)
                    if (
                      !wasStandbySinceLastTrigger &&
                      lastTriggeredSlide === smooth.total
                    ) {
                      setCameraStage('triggered');
                      setHoldProgress(0);
                    } else {
                      if (candidateNumber !== smooth.total) {
                        candidateNumber = smooth.total;
                        candidateSince = now;
                      }
                      const elapsed = now - (candidateSince ?? now);
                      const pct = Math.min(
                        100,
                        Math.round((elapsed / STABILIZE_HOLD_MS) * 100)
                      );
                      setCameraStage('reading');
                      setHoldProgress(pct);

                      if (elapsed >= STABILIZE_HOLD_MS) {
                        const targetSlide = smooth.total;
                        if (
                          targetSlide >= 1 &&
                          targetSlide <= totalSlidesRef.current
                        ) {
                          onSelectSlideNumberRef.current(targetSlide);
                          lastTriggeredSlide = targetSlide;
                          wasStandbySinceLastTrigger = false;
                          candidateNumber = null;
                          candidateSince = null;
                          cooldownUntil = now + TRIGGER_COOLDOWN_MS;
                          setCameraStage('triggered');
                          setHoldProgress(0);
                          const msg = `تم الانتقال إلى الصورة رقم ${targetSlide}`;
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
                          candidateSince = now;
                          setHoldProgress(0);
                        }
                      }
                    }
                  }
                }
              }
            }
          }

          rafRef.current = window.requestAnimationFrame(loop);
        };

        rafRef.current = window.requestAnimationFrame(loop);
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
                      : cameraStage === 'triggered'
                        ? 'text-[#1E3A8A]'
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
                      : `تم التنفيذ — الصورة #${currentSlideNumber}`}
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
                {detectedTotal === null ? '—' : rightDigit}
              </div>
            </div>

            <div className="rounded-lg border border-stone-200 bg-white p-2 text-center">
              <div className="text-[10px] text-stone-500">اليسرى (عشرات)</div>
              <div className="mt-0.5 text-xl font-extrabold text-[#1E3A8A] tabular-nums">
                {detectedTotal === null ? '—' : leftDigit * 10}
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
                    ? 'تثبيت إشارة تفعيل وضع تغيير المشروع…'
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
