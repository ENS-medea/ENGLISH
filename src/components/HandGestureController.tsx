import React, { useEffect, useRef, useState } from 'react';
import {
  FilesetResolver,
  HandLandmarker,
  NormalizedLandmark,
} from '@mediapipe/tasks-vision';
import {
  Camera,
  CheckCircle2,
  ExternalLink,
  Hand,
  Loader2,
  RefreshCw,
  RotateCcw,
  VideoOff,
} from 'lucide-react';

interface HandGestureControllerProps {
  totalSlides: number;
  currentSlideNumber: number;
  initialStreamPromise?: Promise<MediaStream> | null;
  onSelectSlideNumber: (slideNumber: number) => void;
  onClose: () => void;
}

type GestureStage = 'waiting_fist' | 'ready' | 'triggered';

const VISION_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const FIST_ARM_MS = 110;
const FAST_HOLD_MS = 260;
const SINGLE_HAND_FIVE_HOLD_MS = 460;
const TRIGGER_COOLDOWN_MS = 450;

function dist2D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

/**
 * Counts extended fingers on a single detected hand (0..5).
 * Rotation- and mirror-invariant using wrist-relative and palm-normalized ratios.
 */
function countExtendedFingers(landmarks: NormalizedLandmark[]): number {
  if (landmarks.length < 21) return 0;

  const wrist = landmarks[0];
  const thumbCmc = landmarks[1];
  const thumbMcp = landmarks[2];
  const thumbIp = landmarks[3];
  const thumbTip = landmarks[4];
  const indexMcp = landmarks[5];
  const middleMcp = landmarks[9];
  const pinkyMcp = landmarks[17];

  const palmSize = Math.max(0.02, dist2D(wrist, middleMcp));

  let count = 0;

  const fingerSets: [number, number, number][] = [
    [5, 6, 8],
    [9, 10, 12],
    [13, 14, 16],
    [17, 18, 20],
  ];

  for (const [mcpIdx, pipIdx, tipIdx] of fingerSets) {
    const mcp = landmarks[mcpIdx];
    const pip = landmarks[pipIdx];
    const tip = landmarks[tipIdx];

    const wristToTip = dist2D(wrist, tip);
    const wristToPip = dist2D(wrist, pip);
    const mcpToTip = dist2D(mcp, tip);
    const mcpToPip = dist2D(mcp, pip);

    if (wristToTip > wristToPip * 1.12 && mcpToTip > mcpToPip * 1.14) {
      count += 1;
    }
  }

  const thumbTipToPinky = dist2D(thumbTip, pinkyMcp);
  const thumbMcpToPinky = dist2D(thumbMcp, pinkyMcp);
  const thumbTipToIndex = dist2D(thumbTip, indexMcp);
  const thumbTipToMiddle = dist2D(thumbTip, middleMcp);
  const thumbIpToPinky = dist2D(thumbIp, pinkyMcp);
  const thumbCmcToTip = dist2D(thumbCmc, thumbTip);
  const thumbCmcToIp = dist2D(thumbCmc, thumbIp);

  if (
    thumbTipToPinky > thumbMcpToPinky * 1.2 &&
    thumbTipToPinky > thumbIpToPinky * 1.04 &&
    thumbTipToIndex > palmSize * 0.44 &&
    thumbTipToMiddle > palmSize * 0.54 &&
    thumbCmcToTip > thumbCmcToIp * 1.12
  ) {
    count += 1;
  }

  return count;
}

function getMajorityMode(values: number[]): number {
  if (values.length === 0) return 0;
  const freq = new Map<number, number>();
  let bestVal = values[values.length - 1];
  let bestCount = 0;
  for (const v of values) {
    const next = (freq.get(v) ?? 0) + 1;
    freq.set(v, next);
    if (next >= bestCount) {
      bestCount = next;
      bestVal = v;
    }
  }
  return bestVal;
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
  initialStreamPromise,
  onSelectSlideNumber,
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

  const totalSlidesRef = useRef(totalSlides);
  totalSlidesRef.current = totalSlides;

  const rangeOffsetRef = useRef(0);

  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [retryToken, setRetryToken] = useState(0);
  const [manualStreamPromise, setManualStreamPromise] =
    useState<Promise<MediaStream> | null>(null);
  const manualStreamPromiseRef = useRef<Promise<MediaStream> | null>(null);
  manualStreamPromiseRef.current = manualStreamPromise;

  const [status, setStatus] = useState<'loading' | 'active' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isIframeBlocked, setIsIframeBlocked] = useState(false);
  const [rangeOffset, setRangeOffset] = useState(0);

  const [gestureStage, setGestureStage] = useState<GestureStage>('waiting_fist');
  const [handsDetected, setHandsDetected] = useState(0);
  const [detectedCount, setDetectedCount] = useState<number | null>(null);
  const [holdProgress, setHoldProgress] = useState(0);
  const [lastTriggeredNum, setLastTriggeredNum] = useState<number | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);

  useEffect(() => {
    rangeOffsetRef.current = rangeOffset;
  }, [rangeOffset]);

  useEffect(() => {
    if (rangeOffset > 0 && rangeOffset >= totalSlides) {
      setRangeOffset(0);
    }
  }, [rangeOffset, totalSlides]);

  useEffect(() => {
    let cancelled = false;

    const historyBuffer: number[] = [];
    let internalStage: GestureStage = 'waiting_fist';
    let fistSince: number | null = null;
    let candidateNum: number | null = null;
    let candidateSince: number | null = null;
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
      stage: GestureStage
    ) => {
      const canvas = overlayCanvasRef.current;
      const video = videoRef.current;
      if (!canvas || !video) return;

      const w = video.videoWidth || 640;
      const h = video.videoHeight || 480;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);

      const strokeColor =
        stage === 'ready'
          ? '#16A34A'
          : stage === 'triggered'
            ? '#1E3A8A'
            : '#F59E0B';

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
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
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

          if (v.readyState >= 2 && v.currentTime !== lastVideoTime) {
            lastVideoTime = v.currentTime;
            const now = performance.now();
            const result = detector.detectForVideo(v, now);
            const hands = result.landmarks ?? [];

            drawLandmarksOverlay(hands, internalStage);
            setHandsDetected(hands.length);

            if (hands.length === 0) {
              historyBuffer.length = 0;
              fistSince = null;
              candidateNum = null;
              candidateSince = null;
              setDetectedCount(null);
              setHoldProgress(0);
              if (internalStage === 'triggered' && now > cooldownUntil) {
                internalStage = 'waiting_fist';
                setGestureStage('waiting_fist');
              }
            } else {
              const rawTotal = hands.reduce(
                (sum, hand) => sum + countExtendedFingers(hand),
                0
              );

              historyBuffer.push(rawTotal);
              if (historyBuffer.length > 3) {
                historyBuffer.shift();
              }
              const smoothCount = getMajorityMode(historyBuffer);
              setDetectedCount(smoothCount);

              if (internalStage === 'triggered') {
                if (now > cooldownUntil) {
                  internalStage = 'waiting_fist';
                  setGestureStage('waiting_fist');
                  fistSince = null;
                  candidateNum = null;
                  candidateSince = null;
                  setHoldProgress(0);
                }
              }

              if (internalStage === 'waiting_fist') {
                if (smoothCount === 0) {
                  if (fistSince === null) {
                    fistSince = now;
                  }
                  const fistPct = Math.min(
                    100,
                    Math.round(((now - fistSince) / FIST_ARM_MS) * 100)
                  );
                  setHoldProgress(fistPct);

                  if (now - fistSince >= FIST_ARM_MS) {
                    internalStage = 'ready';
                    setGestureStage('ready');
                    setFeedbackNotice(null);
                    fistSince = null;
                    candidateNum = null;
                    candidateSince = null;
                    setHoldProgress(0);
                  }
                } else {
                  fistSince = null;
                  setHoldProgress(0);
                }
              } else if (internalStage === 'ready') {
                if (smoothCount === 0) {
                  candidateNum = null;
                  candidateSince = null;
                  setHoldProgress(0);
                } else {
                  if (candidateNum !== smoothCount) {
                    candidateNum = smoothCount;
                    candidateSince = now;
                    setFeedbackNotice(null);
                  }
                  const requiredHold =
                    smoothCount === 5 && hands.length === 1
                      ? SINGLE_HAND_FIVE_HOLD_MS
                      : FAST_HOLD_MS;
                  const elapsed = now - (candidateSince ?? now);
                  const pct = Math.min(
                    100,
                    Math.round((elapsed / requiredHold) * 100)
                  );
                  setHoldProgress(pct);

                  if (elapsed >= requiredHold) {
                    const targetNumber = smoothCount + rangeOffsetRef.current;
                    if (
                      targetNumber >= 1 &&
                      targetNumber <= totalSlidesRef.current
                    ) {
                      onSelectSlideNumberRef.current(targetNumber);
                      setLastTriggeredNum(targetNumber);
                      setFeedbackNotice(
                        `تم الانتقال تلقائياً إلى الصورة رقم ${targetNumber}`
                      );
                      internalStage = 'triggered';
                      setGestureStage('triggered');
                      cooldownUntil = now + TRIGGER_COOLDOWN_MS;
                      candidateNum = null;
                      candidateSince = null;
                      setHoldProgress(0);
                    } else {
                      setFeedbackNotice(
                        `الرقم المشار إليه (${targetNumber}) أكبر من عدد الصور المتوفرة (${totalSlidesRef.current})`
                      );
                      candidateSince = now;
                      setHoldProgress(0);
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

  const pageBlocks = Math.max(1, Math.ceil(totalSlides / 10));
  const standaloneHref =
    typeof window !== 'undefined' ? window.location.href : '#/';

  return (
    <div className="box-border w-full max-w-full rounded-xl border border-stone-300 bg-white p-3 shadow-sm">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1E3A8A]/10 text-[#1E3A8A]">
            <Camera className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-[#1C1917]">
              التحكم بالكاميرا وإشارة اليد
            </h3>
            <p className="text-[11px] text-stone-500">
              1) ضم يدك للاستعداد 2) أشر بالرقم (1–5 بيد واحدة، و6–10 بإدخال اليد
              الثانية)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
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

      {pageBlocks > 1 && (
        <div className="mb-2.5 flex flex-wrap items-center gap-1.5 rounded-lg bg-stone-100 p-1.5">
          <span className="px-1 text-[11px] font-semibold text-stone-600">
            نطاق الترقيم بالإشارة:
          </span>
          {Array.from({ length: pageBlocks }, (_, idx) => {
            const offset = idx * 10;
            const start = offset + 1;
            const end = Math.min(totalSlides, offset + 10);
            const active = rangeOffset === offset;
            return (
              <button
                key={offset}
                type="button"
                onClick={() => setRangeOffset(offset)}
                className={`min-h-[30px] rounded-md px-2.5 text-xs font-bold tabular-nums transition-colors ${
                  active
                    ? 'bg-[#1E3A8A] text-white'
                    : 'bg-white text-stone-700 hover:bg-stone-200'
                }`}
              >
                {start}–{end}
              </button>
            );
          })}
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
                جاري تشغيل الكاميرا والتعرف على اليد…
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

        {/* Gesture State Readout & Progress */}
        <div className="flex flex-col justify-between gap-2 rounded-xl border border-stone-200 bg-[#F8FAFC] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Hand
                className={`h-5 w-5 ${
                  gestureStage === 'ready'
                    ? 'text-emerald-600'
                    : gestureStage === 'triggered'
                      ? 'text-[#1E3A8A]'
                      : 'text-amber-600'
                }`}
              />
              <span
                className={`text-xs font-bold ${
                  gestureStage === 'ready'
                    ? 'text-emerald-700'
                    : gestureStage === 'triggered'
                      ? 'text-[#1E3A8A]'
                      : 'text-amber-700'
                }`}
              >
                {gestureStage === 'waiting_fist'
                  ? 'الخطوة 1: ضُم يدك للاستعداد'
                  : gestureStage === 'ready'
                    ? 'مستعد الآن: أشر بأصابعك لرقم الصورة'
                    : `تم تنفيذ العرض (رقم ${lastTriggeredNum ?? currentSlideNumber})`}
              </span>
            </div>

            <span className="text-[11px] font-semibold text-stone-500 tabular-nums">
              الأيدي الظاهرة: {handsDetected}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-stone-200 bg-white p-2.5 text-center">
              <div className="text-[11px] text-stone-500">الرقم بالإشارة</div>
              <div className="mt-0.5 text-2xl font-extrabold text-[#1E3A8A] tabular-nums">
                {detectedCount === null
                  ? '—'
                  : detectedCount === 0
                    ? 'قبضة'
                    : detectedCount + rangeOffset}
              </div>
            </div>

            <div className="rounded-lg border border-stone-200 bg-white p-2.5 text-center">
              <div className="text-[11px] text-stone-500">الصورة المعروضة</div>
              <div className="mt-0.5 text-2xl font-extrabold text-[#1C1917] tabular-nums">
                {totalSlides > 0 ? `#${currentSlideNumber}` : '—'}
              </div>
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] text-stone-600">
              <span>
                {gestureStage === 'waiting_fist'
                  ? 'تأكيد ضم اليد للاستعداد'
                  : gestureStage === 'ready'
                    ? detectedCount && detectedCount > 0
                      ? `تثبيت الرقم ${detectedCount + rangeOffset}…`
                      : 'في انتظار رفع الأصابع…'
                    : 'جاهز لاستقبال إشارة جديدة'}
              </span>
              <span className="tabular-nums">{holdProgress}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-stone-200">
              <div
                className={`h-full transition-all duration-75 ${
                  gestureStage === 'ready' ? 'bg-emerald-600' : 'bg-[#1E3A8A]'
                }`}
                style={{ width: `${holdProgress}%` }}
              />
            </div>
          </div>

          {feedbackNotice && (
            <div className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{feedbackNotice}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
