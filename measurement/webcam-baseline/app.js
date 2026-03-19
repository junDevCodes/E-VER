"use strict";

const CaptureState = Object.freeze({
  IDLE: "idle",
  READY: "ready",
  RUNNING: "running",
  RETRYING: "retrying",
  ERROR: "error",
});

const PRIMARY_CONSTRAINTS = {
  audio: false,
  video: {
    width: { exact: 1280 },
    height: { exact: 720 },
    frameRate: { ideal: 30, max: 30 },
  },
};

const FALLBACK_CONSTRAINTS = {
  audio: false,
  video: {
    width: { exact: 640 },
    height: { exact: 480 },
    frameRate: { ideal: 30, max: 30 },
  },
};

const METRIC_WINDOW_MS = 1000;
const STALL_GAP_MS = 2000;
const MAX_RUNTIME_LOGS = 600;
const MAX_VISIBLE_LOGS = 12;
const LOG_SCHEMA_VERSION = "capture-runtime-v5";
const RUNTIME_LOG_STORAGE_KEY = "webcam-baseline-runtime-logs-v2";
const ENABLE_SESSION_LOG_RESTORE = false;

// ── GT Benchmark Mode ─────────────────────────────────────────────────────────
// subjects = list of initials entered by the user, e.g. ["ljy","kms","pjs",...]
const GT_RUNS_PER_SUBJECT = 5;

const gtMode = {
  enabled: false,
  // initials of the current subject (e.g. "ljy") — set from the text input
  subjectId: "",
  runId: 1,
  autoExport: true,
  // progress[initials] = array of completed run IDs
  progress: {},
  // Ground-truth measurements entered by the user (shared across all 5 runs)
  groundTruth: {
    height_cm: null,
    shoulder_width_cm: null,
    hip_width_cm: null,
    chest_circumference_cm: null,
    waist_circumference_cm: null,
    arm_left_cm: null,
    arm_right_cm: null,
    leg_left_cm: null,
    leg_right_cm: null,
    torso_length_cm: null,
    inseam_length_cm: null,
    weight_kg: null,
  },
  // results[initials] = array of { runId, ts, estimate, depthMeta, qualityGate }
  results: {},
  // allGroundTruths[initials] = copy of groundTruth at time of measurement
  allGroundTruths: {},
};

let gtAutoTriggerTimer = null;
const POSE_CDN_VERSION = "0.10.14";
const POSE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
const ANALYSIS_CANVAS_WIDTH = 256;
const ANALYSIS_CANVAS_HEIGHT = 144;
const POSE_BACKEND_MODES = Object.freeze({
  MEDIAPIPE_FULLFRAME: "mediapipe_fullframe",
  YOLO_PERSON_ROI_POSE: "yolo_person_roi_pose",
});
const POSE_BACKEND_POLICY = Object.freeze({
  selectedBackend: POSE_BACKEND_MODES.MEDIAPIPE_FULLFRAME,
  enableBenchmark: true,
  benchmarkSampleIntervalMs: 1200,
  roiExpandRatio: 0.2,
  minRoiSizeRatio: 0.25,
  maxRoiStaleMs: 1800,
});

const REQUIRED_JOINT_INDEXES = Object.freeze([
  11, 12, // shoulders
  13, 14, // elbows
  15, 16, // wrists
  23, 24, // hips
  25, 26, // knees
  27, 28, // ankles
  29, 30, // heels
  31, 32, // foot index
]);
const KP_BILATERAL_PAIRS = Object.freeze([
  [11, 12], // shoulder
  [13, 14], // elbow
  [15, 16], // wrist
  [23, 24], // hip
  [25, 26], // knee
  [27, 28], // ankle
  [31, 32], // foot index
]);

const GateStatus = Object.freeze({
  WAITING: "waiting",
  REJECT: "reject",
  PASS: "pass",
});

const RejectCode = Object.freeze({
  NONE: "NONE",
  LOW_LIGHT: "LOW_LIGHT",
  MOTION_BLUR: "MOTION_BLUR",
  UNSTABLE_POSE: "UNSTABLE_POSE",
});

const POSE_THRESHOLDS = Object.freeze({
  stableWindow: 10,
  kpMin: 0.6,
  kpMinSide: 0.3,
  minVisiblePairsSide: 3,
  minPairConfidence: 0.25,
  sideSpineAxisMin: 0.35,
  motionMax: 0.015,
  lumaMin: 60,
  lumaMax: 200,
  blurMin: 80,
});

const POSE_RECOVERY_POLICY = Object.freeze({
  rejectGraceFrames: 3,
  detectThrowReinitThreshold: 3,
  noLandmarkReinitThreshold: 18,
  reinitCooldownMs: 2500,
  warmupMs: 900,
  failureLogIntervalMs: 1200,
});
const CAPTURE_LOOP_POLICY = Object.freeze({
  firstFrameTimeoutMs: 1400,
  firstFrameRetryTimeoutMs: 1400,
  maxFirstFrameRecoveries: 1,
});

const DEBUG_GUIDE_SKELETON = false;
const GUIDE_TRACKING_SWITCH_POLICY = Object.freeze({
  trackingStartFrames: 3,
  trackingLostFrames: 9,
  trackingLostMissFrames: 9,
  trackingLostInvalidFrames: 6,
  trackingLostErrorFrames: 4,
});
const TRACKING_STATE_GRACE_POLICY = Object.freeze({
  landmarkerNotReady: 2,
  noLandmarks: 6,
  detectThrow: 2,
  invalidLandmarks: 4,
});
const TRACKING_DOT_PROFILES = Object.freeze({
  // Medium-density profile for clearer runtime tracking feedback.
  medium: [0, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32],
  full33: Array.from({ length: 33 }, (_unused, index) => index),
});
const ACTIVE_TRACKING_DOT_INDEXES = TRACKING_DOT_PROFILES.full33;

const ui = {
  state: document.getElementById("captureState"),
  errorCode: document.getElementById("errorCode"),
  resolution: document.getElementById("resolution"),
  fps: document.getElementById("fps"),
  cumulativeDropRate: document.getElementById("dropRate"),
  windowDropRate: document.getElementById("windowDropRate"),
  stallCount: document.getElementById("stallCount"),
  elapsed: document.getElementById("elapsed"),
  poseStatus: document.getElementById("poseStatus"),
  gateStatus: document.getElementById("gateStatus"),
  stableFrames: document.getElementById("stableFrames"),
  gateRejectCode: document.getElementById("gateRejectCode"),
  kpConfidence: document.getElementById("kpConfidence"),
  motionScore: document.getElementById("motionScore"),
  lumaMean: document.getElementById("lumaMean"),
  blurScore: document.getElementById("blurScore"),
  gateGuide: document.getElementById("gateGuide"),
  framingGuide: document.getElementById("framingGuide"),
  message: document.getElementById("message"),
  supportNotice: document.getElementById("supportNotice"),
  logs: document.getElementById("runtimeLogs"),
  preview: document.getElementById("preview"),
  analysisCanvas: document.getElementById("analysisCanvas"),
  retryButton: document.getElementById("retryButton"),
  startButton: document.getElementById("startButton"),
  stopButton: document.getElementById("stopButton"),
  exportLogsButton: document.getElementById("exportLogsButton"),
};

function createDefaultQualitySnapshot() {
  return {
    poseDetected: false,
    kpConfidence: 0,
    kpThresholdUsed: POSE_THRESHOLDS.kpMin,
    visiblePairCount: 0,
    trackingConfidence: 0,
    spineAxisStability: 0,
    worldLandmarkCoverage: 0,
    spine3dConfidence: 0,
    motion: 0,
    luma: 0,
    blur: 0,
    kpPass: false,
    sideProfilePass: true,
    motionPass: true,
    lumaPass: false,
    blurPass: false,
    poseFailureReason: null,
    poseBackend: POSE_BACKEND_POLICY.selectedBackend,
    detectLatencyMs: null,
    allPass: false,
    evaluatedAt: null,
  };
}

function createPoseBenchmarkBucket() {
  return {
    frames: 0,
    detectedFrames: 0,
    lostFrames: 0,
    detectLatencyTotalMs: 0,
    detectLatencySamples: 0,
    lastLostAtMs: null,
    reacquireMsSamples: [],
  };
}

const runtime = {
  sessionId: `sess-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  state: CaptureState.IDLE,
  errorCode: "NONE",
  activeStream: null,
  usingFallback: false,
  expectedFps: 30,
  captureStartedAtMs: 0,
  wallClockOffsetMs: Date.now() - performance.now(),
  isLoopRunning: false,
  frameMode: "none",
  frameHandle: null,
  totalRenderedFrames: 0,
  totalDroppedFrames: 0,
  windowRenderedFrames: 0,
  windowDroppedFrames: 0,
  lastFrameTimestampMs: 0,
  windowStartMs: 0,
  stallCount: 0,
  latestWindowFps: 0,
  latestWindowDropRate: 0,
  latestCumulativeDropRate: 0,
  latestGateStatus: GateStatus.WAITING,
  latestRejectCode: RejectCode.NONE,
  runtimeLogs: [],
  wasRunningWhenHidden: false,
  gateStableFrames: 0,
  gateRejectGraceFrames: 0,
  gatePassedAt: null,
  pose: {
    status: "idle",
    errorCode: null,
    visionModule: null,
    landmarker: null,
    hasMissingResult: false,
    previousJoints: null,
    consecutiveMisses: 0,
    consecutiveErrors: 0,
    consecutiveInvalids: 0,
    lastGoodAtMs: null,
    lastRecoveryAttemptAtMs: 0,
    reinitAttempts: 0,
    recoveryMode: "idle",
    warmupUntilMs: 0,
    lastFailureReason: null,
    lastFailureLogAtMs: 0,
    lastDetectTimestampMs: 0,
    activeBackend: POSE_BACKEND_POLICY.selectedBackend,
    yolo: {
      status: "idle",
      lockRoiNorm: null,
      lockUpdatedAtMs: 0,
      scratchCanvas: null,
      scratchCtx: null,
    },
    benchmark: {
      enabled: POSE_BACKEND_POLICY.enableBenchmark,
      lastSampledAtMs: 0,
      summary: {
        mediapipe_fullframe: createPoseBenchmarkBucket(),
        yolo_person_roi_pose: createPoseBenchmarkBucket(),
      },
    },
  },
  quality: createDefaultQualitySnapshot(),
  qualityRejectPriority: [RejectCode.LOW_LIGHT, RejectCode.MOTION_BLUR, RejectCode.UNSTABLE_POSE],
  analysis: {
    canvas: null,
    context: null,
  },
  trigger: {
    firedAt: null,
    payload: null,
  },
  captureLoop: {
    startedAtMs: 0,
    firstFrameAtMs: 0,
    firstFrameReceived: false,
    waitingReason: "stabilizing",
    firstFrameTimeoutId: null,
    firstFrameTimeoutStage: "idle",
    forceRafUntilFirstFrame: false,
    fallbackApplied: false,
    recoveryAttempts: 0,
  },
};

function formatMetricValue(value, digits) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "-";
  }
  return value.toFixed(digits);
}

function gateGuideMessage(code) {
  if (code === RejectCode.LOW_LIGHT) {
    return "주변 조명을 밝히고 얼굴/상반신이 그림자에 가리지 않도록 맞춰주세요.";
  }

  if (code === RejectCode.MOTION_BLUR) {
    return "카메라 흔들림을 줄이고 0.5초 정도 자세를 고정해 주세요.";
  }

  if (code === RejectCode.UNSTABLE_POSE) {
    if (typeof bodyScaleBetaState === "object" && bodyScaleBetaState.captureStep === "side") {
      return "측면 단계입니다. 몸을 80~90도 옆으로 돌리고 어깨-골반 중심선(척추축)이 세로로 유지되도록 정렬해 주세요.";
    }
    return "정면을 바라보고 어깨와 골반이 화면 안에 들어오도록 맞춰주세요.";
  }

  return "품질 게이트 통과를 위해 자세/조명/흔들림 상태를 점검해 주세요.";
}

function updatePoseStatusUI() {
  ui.poseStatus.textContent = runtime.pose.status;
}

function updateQualityUI() {
  const quality = runtime.quality;
  ui.gateStatus.textContent = runtime.latestGateStatus;
  ui.stableFrames.textContent = `${runtime.gateStableFrames}/${POSE_THRESHOLDS.stableWindow}`;
  ui.gateRejectCode.textContent = runtime.latestRejectCode;
  ui.kpConfidence.textContent = formatMetricValue(quality.kpConfidence, 2);
  ui.motionScore.textContent = formatMetricValue(quality.motion, 4);
  ui.lumaMean.textContent = formatMetricValue(quality.luma, 1);
  ui.blurScore.textContent = formatMetricValue(quality.blur, 1);

  if (runtime.latestGateStatus === GateStatus.PASS) {
    ui.gateGuide.textContent = "품질 게이트 통과: trigger 훅(또는 mock 이벤트)을 발행했습니다.";
    return;
  }

  if (runtime.pose.recoveryMode === "reinitializing") {
    ui.gateGuide.textContent = "포즈 트래킹 복구 중입니다. 잠시 정지 자세를 유지해 주세요.";
    return;
  }
  if (runtime.pose.recoveryMode === "warmup") {
    ui.gateGuide.textContent = "포즈 재감지 완료, 안정화 중입니다. 1초 내 재측정 가능합니다.";
    return;
  }

  if (runtime.latestRejectCode === RejectCode.NONE || runtime.latestGateStatus === GateStatus.WAITING) {
    if (runtime.state === CaptureState.RUNNING && runtime.captureLoop.waitingReason === "frame_pending") {
      ui.gateGuide.textContent =
        "첫 프레임 수신 대기 중입니다. 1~2초 내 지표가 갱신되지 않으면 자동 복구를 시도합니다.";
      return;
    }
    ui.gateGuide.textContent = "안정화 구간을 수집 중입니다. 정면 자세를 유지해 주세요.";
    return;
  }

  ui.gateGuide.textContent = gateGuideMessage(runtime.latestRejectCode);
}

function resetQualityState() {
  runtime.gateStableFrames = 0;
  runtime.gateRejectGraceFrames = 0;
  runtime.gatePassedAt = null;
  runtime.latestGateStatus = GateStatus.WAITING;
  runtime.latestRejectCode = RejectCode.NONE;
  runtime.trigger.firedAt = null;
  runtime.trigger.payload = null;
  runtime.quality = createDefaultQualitySnapshot();
  runtime.pose.previousJoints = null;
  runtime.pose.hasMissingResult = false;
  runtime.pose.consecutiveMisses = 0;
  runtime.pose.consecutiveErrors = 0;
  runtime.pose.consecutiveInvalids = 0;
  runtime.pose.recoveryMode = "idle";
  runtime.pose.warmupUntilMs = 0;
  runtime.pose.lastFailureReason = null;
  runtime.pose.lastFailureLogAtMs = 0;
  runtime.pose.activeBackend = POSE_BACKEND_POLICY.selectedBackend;
  runtime.pose.yolo.lockRoiNorm = null;
  runtime.pose.yolo.lockUpdatedAtMs = 0;
  runtime.pose.benchmark.lastSampledAtMs = 0;
  runtime.pose.benchmark.summary.mediapipe_fullframe = createPoseBenchmarkBucket();
  runtime.pose.benchmark.summary.yolo_person_roi_pose = createPoseBenchmarkBucket();
  runtime.captureLoop.waitingReason = "stabilizing";
  resetBodyScaleBetaTrackingState(true);
  updateQualityUI();
}

function setupAnalysisCanvas() {
  if (!ui.analysisCanvas) {
    return;
  }

  ui.analysisCanvas.width = ANALYSIS_CANVAS_WIDTH;
  ui.analysisCanvas.height = ANALYSIS_CANVAS_HEIGHT;
  runtime.analysis.canvas = ui.analysisCanvas;
  runtime.analysis.context = ui.analysisCanvas.getContext("2d", {
    willReadFrequently: true,
  });
}

function setState(nextState) {
  runtime.state = nextState;
  ui.state.textContent = nextState;
  syncButtons();
}

function setMessage(message) {
  ui.message.textContent = message;
}

function setError(code, message) {
  runtime.errorCode = code;
  ui.errorCode.textContent = code;
  setState(CaptureState.ERROR);
  setMessage(message);
}

function clearError() {
  runtime.errorCode = "NONE";
  ui.errorCode.textContent = "NONE";
}

function syncButtons() {
  const isRetrying = runtime.state === CaptureState.RETRYING;
  const isPoseReady = runtime.pose.status === "ready";
  ui.retryButton.disabled = isRetrying;
  ui.startButton.disabled =
    isRetrying || runtime.state === CaptureState.RUNNING || runtime.state === CaptureState.ERROR || !isPoseReady;
  ui.stopButton.disabled = runtime.state !== CaptureState.RUNNING;
  ui.exportLogsButton.disabled = runtime.runtimeLogs.length === 0;
}

function isSecureCameraContext() {
  return window.isSecureContext || location.hostname === "localhost" || location.hostname === "127.0.0.1";
}

function isOfficialBrowser() {
  return /Chrome\//.test(navigator.userAgent) || /Edg\//.test(navigator.userAgent);
}

function getBrowserLabel() {
  if (/Edg\//.test(navigator.userAgent)) {
    return "Edge Desktop";
  }

  if (/Chrome\//.test(navigator.userAgent)) {
    return "Chrome Desktop";
  }

  return "Unknown";
}

function hasLiveTrack(stream) {
  if (!stream) {
    return false;
  }
  return stream.getVideoTracks().some((track) => track.readyState === "live");
}

function stopActiveStream() {
  if (!runtime.activeStream) {
    return;
  }

  const tracks = runtime.activeStream.getTracks();
  const liveTrackCount = tracks.filter((track) => track.readyState === "live").length;
  tracks.forEach((track) => track.stop());

  if (liveTrackCount > 0) {
    pushEventLog("TRACKS_STOPPED", {
      stoppedTrackCount: liveTrackCount,
      stateBefore: runtime.state,
      stateAfter: runtime.state,
    });
  }

  runtime.activeStream = null;
  ui.preview.srcObject = null;
  ui.resolution.textContent = "-";
}

function mapMediaError(error) {
  switch (error && error.name) {
    case "NotAllowedError":
      return {
        code: "PERMISSION_DENIED",
        message:
          "카메라 권한이 거부되었습니다. 브라우저 정책상 권한 팝업이 다시 뜨지 않을 수 있으니 주소창(자물쇠)에서 카메라를 허용한 뒤 재시도해 주세요.",
      };
    case "NotFoundError":
      return {
        code: "DEVICE_NOT_FOUND",
        message: "카메라 장치를 찾지 못했습니다. 장치 연결 상태를 확인해 주세요.",
      };
    case "NotReadableError":
      return {
        code: "DEVICE_BUSY",
        message: "카메라가 다른 프로그램에서 사용 중이거나 장치 접근에 실패했습니다.",
      };
    case "OverconstrainedError":
      return {
        code: "UNSUPPORTED_RESOLUTION",
        message: "요청한 해상도 제약조건을 만족하지 못했습니다.",
      };
    case "SecurityError":
      return {
        code: "UNSUPPORTED_CONTEXT",
        message: "HTTPS 또는 localhost 환경에서만 카메라를 사용할 수 있습니다.",
      };
    case "AbortError":
      return {
        code: "STREAM_ABORTED",
        message: "카메라 스트림이 중간에 중단되었습니다. 재시도를 눌러 복구하세요.",
      };
    default:
      return {
        code: "STREAM_START_FAILED",
        message: "카메라 시작에 실패했습니다. 권한 및 장치 상태를 확인해 주세요.",
      };
  }
}

function getLandmarkConfidence(landmark) {
  if (!landmark || typeof landmark !== "object") {
    return 0;
  }

  if (typeof landmark.visibility === "number" && Number.isFinite(landmark.visibility)) {
    return landmark.visibility;
  }

  if (typeof landmark.presence === "number" && Number.isFinite(landmark.presence)) {
    return landmark.presence;
  }

  return 0;
}

function toJointMap(landmarks) {
  if (!Array.isArray(landmarks)) {
    return null;
  }

  const map = {};
  REQUIRED_JOINT_INDEXES.forEach((index) => {
    const joint = landmarks[index];
    if (!joint) {
      return;
    }

    map[index] = {
      x: typeof joint.x === "number" ? joint.x : null,
      y: typeof joint.y === "number" ? joint.y : null,
      z: typeof joint.z === "number" ? joint.z : null,
      confidence: getLandmarkConfidence(joint),
    };
  });
  return map;
}

function calcKpConfidence(joints) {
  if (!joints) {
    return 0;
  }

  const isSideStep =
    typeof bodyScaleBetaState === "object" && bodyScaleBetaState.captureStep === "side";
  if (isSideStep) {
    // Side view keeps bilateral-max strategy and adds weighted body anchors.
    const weightedPairs = [
      [11, 12, 1.6], // shoulder
      [23, 24, 1.6], // hip
      [25, 26, 1.2], // knee
      [27, 28, 1.2], // ankle
      [13, 14, 0.9], // elbow
      [15, 16, 0.7], // wrist
      [31, 32, 0.8], // foot index
    ];
    let weightedSum = 0;
    let totalWeight = 0;
    weightedPairs.forEach(([leftIdx, rightIdx, weight]) => {
      const left = joints[leftIdx];
      const right = joints[rightIdx];
      const leftConf = left && typeof left.confidence === "number" ? left.confidence : 0;
      const rightConf = right && typeof right.confidence === "number" ? right.confidence : 0;
      const pairConf = Math.max(leftConf, rightConf);
      if (pairConf > 0) {
        weightedSum += pairConf * weight;
        totalWeight += weight;
      }
    });
    if (totalWeight > 0) {
      return weightedSum / totalWeight;
    }
  }

  const frontWeights = {
    11: 1.3, 12: 1.3,
    13: 1.0, 14: 1.0,
    15: 0.8, 16: 0.8,
    23: 1.3, 24: 1.3,
    25: 1.1, 26: 1.1,
    27: 1.1, 28: 1.1,
    29: 0.7, 30: 0.7,
    31: 0.8, 32: 0.8,
  };
  let weightedSum = 0;
  let totalWeight = 0;
  REQUIRED_JOINT_INDEXES.forEach((index) => {
    const joint = joints[index];
    if (!joint || typeof joint.confidence !== "number") {
      return;
    }
    const weight = frontWeights[index] || 1;
    weightedSum += joint.confidence * weight;
    totalWeight += weight;
  });

  if (totalWeight === 0) {
    return 0;
  }

  return weightedSum / totalWeight;
}

function calcVisiblePairCount(joints, minConfidence = POSE_THRESHOLDS.minPairConfidence) {
  if (!joints) return 0;
  let visible = 0;
  KP_BILATERAL_PAIRS.forEach(([leftIdx, rightIdx]) => {
    const left = joints[leftIdx];
    const right = joints[rightIdx];
    const leftConf = left && typeof left.confidence === "number" ? left.confidence : 0;
    const rightConf = right && typeof right.confidence === "number" ? right.confidence : 0;
    if (Math.max(leftConf, rightConf) >= minConfidence) {
      visible += 1;
    }
  });
  return visible;
}

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function computeTrackingConfidenceSignal({
  kpConfidence,
  visiblePairCount,
  isSideStep,
  sideProfilePass,
  spineAxisStability,
  worldLandmarkCoverage,
}) {
  const pairTarget = isSideStep ? POSE_THRESHOLDS.minVisiblePairsSide : 4;
  const pairScore = clamp01(visiblePairCount / Math.max(pairTarget, 1));
  const kpThreshold = isSideStep ? POSE_THRESHOLDS.kpMinSide : POSE_THRESHOLDS.kpMin;
  const kpScore = clamp01(kpConfidence / Math.max(kpThreshold, 0.01));
  const sideProfileScore = !isSideStep ? 1 : (sideProfilePass ? 1 : 0.45);
  const spineScore = clamp01(spineAxisStability);
  const worldScore = clamp01(worldLandmarkCoverage);
  return clamp01(
    (kpScore * 0.42) +
    (pairScore * 0.2) +
    (spineScore * 0.2) +
    (worldScore * 0.1) +
    (sideProfileScore * 0.08),
  );
}

function applyTrackingStateGraceOnFailure(reason) {
  let graceFrames = 0;
  let streak = 0;
  if (reason === "LANDMARKER_NOT_READY") {
    graceFrames = TRACKING_STATE_GRACE_POLICY.landmarkerNotReady;
    streak = runtime.pose.consecutiveErrors;
  } else if (reason === "NO_LANDMARKS") {
    graceFrames = TRACKING_STATE_GRACE_POLICY.noLandmarks;
    streak = runtime.pose.consecutiveMisses;
  } else if (reason === "DETECT_THROW") {
    graceFrames = TRACKING_STATE_GRACE_POLICY.detectThrow;
    streak = runtime.pose.consecutiveErrors;
  } else if (reason === "INVALID_LANDMARKS") {
    graceFrames = TRACKING_STATE_GRACE_POLICY.invalidLandmarks;
    streak = runtime.pose.consecutiveInvalids;
  }

  if (streak > 0 && streak <= graceFrames) {
    bodyScaleBetaState.framingReady = false;
    bodyScaleBetaState.stableFrames = Math.max(0, bodyScaleBetaState.stableFrames - 1);
    updateBodyScaleBetaUI();
    return;
  }

  resetBodyScaleBetaTrackingState(false, true);
}

function markPoseFailure(reason, nowMs, extra = {}) {
  if (reason === "NO_LANDMARKS") {
    runtime.pose.consecutiveMisses += 1;
  } else if (reason === "LANDMARKER_NOT_READY") {
    runtime.pose.consecutiveErrors += 1;
  } else if (reason === "DETECT_THROW") {
    runtime.pose.consecutiveErrors += 1;
  } else if (reason === "INVALID_LANDMARKS") {
    runtime.pose.consecutiveInvalids += 1;
  }
  runtime.pose.lastFailureReason = reason;
  const shouldLog =
    !runtime.pose.lastFailureLogAtMs ||
    (nowMs - runtime.pose.lastFailureLogAtMs) >= POSE_RECOVERY_POLICY.failureLogIntervalMs;
  if (shouldLog) {
    runtime.pose.lastFailureLogAtMs = nowMs;
    pushEventLog("POSE_TRACKING_UNSTABLE", {
      reason,
      consecutiveMisses: runtime.pose.consecutiveMisses,
      consecutiveErrors: runtime.pose.consecutiveErrors,
      consecutiveInvalids: runtime.pose.consecutiveInvalids,
      recoveryMode: runtime.pose.recoveryMode,
      ...extra,
      stateBefore: runtime.state,
      stateAfter: runtime.state,
    });
  }
}

function markPoseRecovered(nowMs) {
  runtime.pose.consecutiveMisses = 0;
  runtime.pose.consecutiveErrors = 0;
  runtime.pose.consecutiveInvalids = 0;
  runtime.pose.lastFailureReason = null;
  runtime.pose.lastGoodAtMs = nowMs;
  if (runtime.pose.recoveryMode === "reinitializing" || runtime.pose.recoveryMode === "failed") {
    runtime.pose.recoveryMode = "warmup";
    runtime.pose.warmupUntilMs = nowMs + POSE_RECOVERY_POLICY.warmupMs;
  } else if (runtime.pose.recoveryMode === "warmup" && nowMs >= runtime.pose.warmupUntilMs) {
    runtime.pose.recoveryMode = "idle";
  }
}

async function createPoseLandmarker(visionModule) {
  const filesetResolver = await visionModule.FilesetResolver.forVisionTasks(
    `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${POSE_CDN_VERSION}/wasm`,
  );
  const baseOptions = {
    runningMode: "VIDEO",
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
    outputSegmentationMasks: true,
  };
  try {
    return await visionModule.PoseLandmarker.createFromOptions(filesetResolver, {
      ...baseOptions,
      baseOptions: {
        modelAssetPath: POSE_MODEL_URL,
        delegate: "GPU",
      },
    });
  } catch (_gpuError) {
    return visionModule.PoseLandmarker.createFromOptions(filesetResolver, {
      ...baseOptions,
      baseOptions: {
        modelAssetPath: POSE_MODEL_URL,
        delegate: "CPU",
      },
    });
  }
}

function maybeTriggerPoseRecovery(nowMs, reason) {
  if (runtime.pose.recoveryMode === "reinitializing") return;
  const coolDownActive =
    (nowMs - runtime.pose.lastRecoveryAttemptAtMs) < POSE_RECOVERY_POLICY.reinitCooldownMs;
  if (coolDownActive) return;
  const missExceeded = runtime.pose.consecutiveMisses >= POSE_RECOVERY_POLICY.noLandmarkReinitThreshold;
  const errorExceeded = runtime.pose.consecutiveErrors >= POSE_RECOVERY_POLICY.detectThrowReinitThreshold;
  if (!missExceeded && !errorExceeded) return;

  runtime.pose.recoveryMode = "reinitializing";
  runtime.pose.lastRecoveryAttemptAtMs = nowMs;
  runtime.pose.reinitAttempts += 1;
  pushEventLog("POSE_RECOVERY_STARTED", {
    reason,
    consecutiveMisses: runtime.pose.consecutiveMisses,
    consecutiveErrors: runtime.pose.consecutiveErrors,
    reinitAttempts: runtime.pose.reinitAttempts,
    stateBefore: runtime.state,
    stateAfter: runtime.state,
  });

  Promise.resolve().then(async () => {
    try {
      if (!runtime.pose.visionModule) {
        const visionModule = await import(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${POSE_CDN_VERSION}`);
        runtime.pose.visionModule = visionModule;
      }
      const nextLandmarker = await createPoseLandmarker(runtime.pose.visionModule);
      if (runtime.pose.landmarker && typeof runtime.pose.landmarker.close === "function") {
        runtime.pose.landmarker.close();
      }
      runtime.pose.landmarker = nextLandmarker;
      runtime.pose.lastDetectTimestampMs = 0;
      runtime.pose.status = "ready";
      runtime.pose.errorCode = null;
      runtime.pose.recoveryMode = "warmup";
      runtime.pose.warmupUntilMs = performance.now() + POSE_RECOVERY_POLICY.warmupMs;
      runtime.pose.previousJoints = null;
      pushEventLog("POSE_RECOVERY_SUCCESS", {
        reason,
        warmupMs: POSE_RECOVERY_POLICY.warmupMs,
        stateBefore: runtime.state,
        stateAfter: runtime.state,
      });
      updatePoseStatusUI();
    } catch (error) {
      runtime.pose.recoveryMode = "failed";
      pushEventLog("POSE_RECOVERY_FAILED", {
        reason,
        errorCode: error && error.name ? error.name : "UNKNOWN",
        stateBefore: runtime.state,
        stateAfter: runtime.state,
      });
    }
  });
}

function calcMotionScore(previousJoints, currentJoints) {
  if (!previousJoints || !currentJoints) {
    return 0;
  }

  let sum = 0;
  let count = 0;

  REQUIRED_JOINT_INDEXES.forEach((index) => {
    const prev = previousJoints[index];
    const curr = currentJoints[index];
    if (!prev || !curr) {
      return;
    }

    if (prev.confidence < 0.3 || curr.confidence < 0.3) {
      return;
    }

    if (typeof prev.x !== "number" || typeof prev.y !== "number") {
      return;
    }

    if (typeof curr.x !== "number" || typeof curr.y !== "number") {
      return;
    }

    const dx = curr.x - prev.x;
    const dy = curr.y - prev.y;
    sum += Math.sqrt(dx * dx + dy * dy);
    count += 1;
  });

  if (count === 0) {
    return 0;
  }

  return sum / count;
}

function calcLumaAndBlur() {
  const context = runtime.analysis.context;
  const canvas = runtime.analysis.canvas;

  if (!context || !canvas || ui.preview.videoWidth <= 0 || ui.preview.videoHeight <= 0) {
    return {
      luma: 0,
      blur: 0,
    };
  }

  context.drawImage(ui.preview, 0, 0, canvas.width, canvas.height);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = image;
  const pixels = canvas.width * canvas.height;
  const gray = new Float32Array(pixels);

  let lumaSum = 0;
  for (let index = 0; index < pixels; index += 1) {
    const base = index * 4;
    const r = data[base];
    const g = data[base + 1];
    const b = data[base + 2];
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[index] = luma;
    lumaSum += luma;
  }

  const lumaMean = pixels > 0 ? lumaSum / pixels : 0;

  let laplaceSum = 0;
  let laplaceSqSum = 0;
  let laplaceCount = 0;
  for (let y = 1; y < canvas.height - 1; y += 1) {
    const rowOffset = y * canvas.width;
    for (let x = 1; x < canvas.width - 1; x += 1) {
      const centerIndex = rowOffset + x;
      const center = gray[centerIndex];
      const laplace =
        gray[centerIndex - canvas.width] +
        gray[centerIndex + canvas.width] +
        gray[centerIndex - 1] +
        gray[centerIndex + 1] -
        4 * center;
      laplaceSum += laplace;
      laplaceSqSum += laplace * laplace;
      laplaceCount += 1;
    }
  }

  if (laplaceCount === 0) {
    return {
      luma: lumaMean,
      blur: 0,
    };
  }

  const laplaceMean = laplaceSum / laplaceCount;
  const blurVariance = Math.max(0, laplaceSqSum / laplaceCount - laplaceMean * laplaceMean);

  return {
    luma: lumaMean,
    blur: blurVariance,
  };
}

function clampNormalizedRect(rect) {
  if (!rect) return null;
  const x = Math.max(0, Math.min(1, rect.x));
  const y = Math.max(0, Math.min(1, rect.y));
  const w = Math.max(0.01, Math.min(1 - x, rect.w));
  const h = Math.max(0.01, Math.min(1 - y, rect.h));
  return { x, y, w, h };
}

function computeLandmarkBoundsNormalized(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length === 0) {
    return null;
  }
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let count = 0;
  landmarks.forEach((lm) => {
    if (!lm || typeof lm.x !== "number" || typeof lm.y !== "number") return;
    minX = Math.min(minX, lm.x);
    minY = Math.min(minY, lm.y);
    maxX = Math.max(maxX, lm.x);
    maxY = Math.max(maxY, lm.y);
    count += 1;
  });
  if (count < 4 || !Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
    return null;
  }
  return clampNormalizedRect({
    x: minX,
    y: minY,
    w: Math.max(0.01, maxX - minX),
    h: Math.max(0.01, maxY - minY),
  });
}

function expandNormalizedRect(rect, expandRatio) {
  if (!rect) return null;
  const ratio = Number.isFinite(expandRatio) ? expandRatio : 0;
  const growW = rect.w * ratio;
  const growH = rect.h * ratio;
  return clampNormalizedRect({
    x: rect.x - (growW / 2),
    y: rect.y - (growH / 2),
    w: rect.w + growW,
    h: rect.h + growH,
  });
}

function calcRectIoU(a, b) {
  if (!a || !b) return 0;
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const interW = Math.max(0, x2 - x1);
  const interH = Math.max(0, y2 - y1);
  const interArea = interW * interH;
  if (interArea <= 0) return 0;
  const unionArea = (a.w * a.h) + (b.w * b.h) - interArea;
  if (unionArea <= 0) return 0;
  return interArea / unionArea;
}

function selectLockedRoiCandidate(candidates, previousRoi) {
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  if (!previousRoi) {
    return candidates
      .slice()
      .sort((left, right) => (right.w * right.h) - (left.w * left.h))[0];
  }
  let best = null;
  let bestScore = Number.NEGATIVE_INFINITY;
  candidates.forEach((candidate) => {
    const iou = calcRectIoU(candidate, previousRoi);
    const area = candidate.w * candidate.h;
    const score = (iou * 0.75) + (area * 0.25);
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  });
  return best;
}

function ensurePoseRoiScratchCanvas() {
  if (runtime.pose.yolo.scratchCanvas && runtime.pose.yolo.scratchCtx) {
    return;
  }
  const scratchCanvas = document.createElement("canvas");
  scratchCanvas.width = 384;
  scratchCanvas.height = 384;
  runtime.pose.yolo.scratchCanvas = scratchCanvas;
  runtime.pose.yolo.scratchCtx = scratchCanvas.getContext("2d");
}

function mapLandmarksFromRoiToFrame(landmarks, roiRect) {
  if (!Array.isArray(landmarks) || !roiRect) return null;
  return landmarks.map((lm) => {
    if (!lm || typeof lm.x !== "number" || typeof lm.y !== "number") {
      return lm;
    }
    return {
      ...lm,
      x: roiRect.x + (lm.x * roiRect.w),
      y: roiRect.y + (lm.y * roiRect.h),
    };
  });
}

function updatePoseBenchmarkSample(backend, nowMs, detectLatencyMs, poseDetected) {
  const summary = runtime.pose.benchmark.summary[backend];
  if (!summary) return;
  summary.frames += 1;
  summary.detectLatencyTotalMs += Math.max(0, detectLatencyMs || 0);
  summary.detectLatencySamples += 1;
  if (poseDetected) {
    summary.detectedFrames += 1;
    if (summary.lastLostAtMs !== null) {
      const reacquireMs = Math.max(0, nowMs - summary.lastLostAtMs);
      summary.reacquireMsSamples.push(reacquireMs);
      if (summary.reacquireMsSamples.length > 20) {
        summary.reacquireMsSamples.shift();
      }
      summary.lastLostAtMs = null;
    }
    return;
  }

  summary.lostFrames += 1;
  if (summary.lastLostAtMs === null) {
    summary.lastLostAtMs = nowMs;
  }
}

function getPoseBenchmarkSnapshot() {
  const toSnapshot = (bucket) => {
    if (!bucket) return null;
    const avgLatencyMs = bucket.detectLatencySamples > 0
      ? bucket.detectLatencyTotalMs / bucket.detectLatencySamples
      : null;
    const avgReacquireMs = bucket.reacquireMsSamples.length > 0
      ? bucket.reacquireMsSamples.reduce((sum, value) => sum + value, 0) / bucket.reacquireMsSamples.length
      : null;
    return {
      frames: bucket.frames,
      detectedFrames: bucket.detectedFrames,
      lostFrames: bucket.lostFrames,
      avgLatencyMs: avgLatencyMs !== null ? Number(avgLatencyMs.toFixed(2)) : null,
      avgReacquireMs: avgReacquireMs !== null ? Number(avgReacquireMs.toFixed(2)) : null,
    };
  };
  return {
    mediapipe_fullframe: toSnapshot(runtime.pose.benchmark.summary.mediapipe_fullframe),
    yolo_person_roi_pose: toSnapshot(runtime.pose.benchmark.summary.yolo_person_roi_pose),
  };
}

function detectPoseWithFullFrame(nowMs) {
  const start = performance.now();
  const poseResult = runtime.pose.landmarker.detectForVideo(ui.preview, nowMs);
  // Store latest segmentation mask for silhouette extraction.
  if (poseResult.segmentationMasks && poseResult.segmentationMasks.length > 0) {
    const mask = poseResult.segmentationMasks[0];
    try {
      const canvas = mask.canvas || (mask.getAsFloat32Array ? null : null);
      if (typeof mask.getAsFloat32Array === "function") {
        runtime.pose.latestSegMask = {
          data: mask.getAsFloat32Array(),
          width: mask.width,
          height: mask.height,
        };
      } else {
        runtime.pose.latestSegMask = null;
      }
    } catch (_e) {
      runtime.pose.latestSegMask = null;
    }
  } else {
    runtime.pose.latestSegMask = null;
  }
  return {
    poseResult,
    backend: POSE_BACKEND_MODES.MEDIAPIPE_FULLFRAME,
    detectLatencyMs: Math.round((performance.now() - start) * 1000) / 1000,
  };
}

function detectPoseWithRoiLock(nowMs) {
  const lockRoi = runtime.pose.yolo.lockRoiNorm;
  const lockAgeMs = runtime.pose.yolo.lockUpdatedAtMs > 0
    ? nowMs - runtime.pose.yolo.lockUpdatedAtMs
    : Number.POSITIVE_INFINITY;
  const stale = lockAgeMs > POSE_BACKEND_POLICY.maxRoiStaleMs;
  const hasValidRoi = Boolean(
    lockRoi &&
    !stale &&
    lockRoi.w >= POSE_BACKEND_POLICY.minRoiSizeRatio &&
    lockRoi.h >= POSE_BACKEND_POLICY.minRoiSizeRatio,
  );
  if (!hasValidRoi) {
    const full = detectPoseWithFullFrame(nowMs);
    return {
      ...full,
      backend: POSE_BACKEND_MODES.YOLO_PERSON_ROI_POSE,
      roiFallback: true,
    };
  }

  ensurePoseRoiScratchCanvas();
  const scratchCanvas = runtime.pose.yolo.scratchCanvas;
  const scratchCtx = runtime.pose.yolo.scratchCtx;
  if (!scratchCanvas || !scratchCtx) {
    const full = detectPoseWithFullFrame(nowMs);
    return {
      ...full,
      backend: POSE_BACKEND_MODES.YOLO_PERSON_ROI_POSE,
      roiFallback: true,
    };
  }

  const sourceW = ui.preview.videoWidth || 1280;
  const sourceH = ui.preview.videoHeight || 720;
  const srcX = Math.round(lockRoi.x * sourceW);
  const srcY = Math.round(lockRoi.y * sourceH);
  const srcW = Math.max(1, Math.round(lockRoi.w * sourceW));
  const srcH = Math.max(1, Math.round(lockRoi.h * sourceH));
  const start = performance.now();
  scratchCtx.drawImage(ui.preview, srcX, srcY, srcW, srcH, 0, 0, scratchCanvas.width, scratchCanvas.height);
  const roiPoseResult = runtime.pose.landmarker.detectForVideo(scratchCanvas, nowMs);
  const mappedLandmarks = Array.isArray(roiPoseResult?.landmarks) && Array.isArray(roiPoseResult.landmarks[0])
    ? [mapLandmarksFromRoiToFrame(roiPoseResult.landmarks[0], lockRoi)]
    : roiPoseResult?.landmarks;
  return {
    poseResult: {
      ...roiPoseResult,
      landmarks: mappedLandmarks,
    },
    backend: POSE_BACKEND_MODES.YOLO_PERSON_ROI_POSE,
    detectLatencyMs: Math.round((performance.now() - start) * 1000) / 1000,
    roiFallback: false,
  };
}

function detectPoseByBackend(nowMs) {
  const backend = runtime.pose.activeBackend || POSE_BACKEND_POLICY.selectedBackend;
  if (backend === POSE_BACKEND_MODES.YOLO_PERSON_ROI_POSE) {
    return detectPoseWithRoiLock(nowMs);
  }
  return detectPoseWithFullFrame(nowMs);
}

function buildQualitySnapshot(nowMs) {
  const imageMetrics = calcLumaAndBlur();
  const captureStep = bodyScaleBetaState.captureStep;
  const isSideStep = captureStep === "side";
  const kpThreshold = isSideStep ? POSE_THRESHOLDS.kpMinSide : POSE_THRESHOLDS.kpMin;
  const poseBackend = runtime.pose.activeBackend || POSE_BACKEND_POLICY.selectedBackend;
  const quality = {
    ...createDefaultQualitySnapshot(),
    poseBackend,
    luma: imageMetrics.luma,
    blur: imageMetrics.blur,
    kpThresholdUsed: kpThreshold,
    spineAxisStability: bodyScaleBetaState.spineAxisStability || 0,
    worldLandmarkCoverage: bodyScaleBetaState.worldLandmarkCoverage || 0,
    spine3dConfidence: bodyScaleBetaState.spine3dConfidence || 0,
    lumaPass: imageMetrics.luma >= POSE_THRESHOLDS.lumaMin && imageMetrics.luma <= POSE_THRESHOLDS.lumaMax,
    blurPass: imageMetrics.blur >= POSE_THRESHOLDS.blurMin,
    evaluatedAt: toIsoFromPerfTimestamp(nowMs),
  };

  if (!runtime.pose.landmarker) {
    updatePoseBenchmarkSample(poseBackend, nowMs, null, false);
    quality.poseFailureReason = "LANDMARKER_NOT_READY";
    markPoseFailure("LANDMARKER_NOT_READY", nowMs);
    maybeTriggerPoseRecovery(nowMs, "LANDMARKER_NOT_READY");
    applyTrackingStateGraceOnFailure("LANDMARKER_NOT_READY");
    return quality;
  }

  let poseResult = null;
  let detectLatencyMs = null;
  try {
    const detected = detectPoseByBackend(nowMs);
    poseResult = detected.poseResult;
    detectLatencyMs = detected.detectLatencyMs;
    quality.detectLatencyMs = detectLatencyMs;
    quality.poseBackend = detected.backend || poseBackend;
  } catch (error) {
    updatePoseBenchmarkSample(poseBackend, nowMs, detectLatencyMs, false);
    quality.poseFailureReason = "DETECT_THROW";
    markPoseFailure("DETECT_THROW", nowMs, {
      errorName: error && error.name ? error.name : "UNKNOWN",
    });
    maybeTriggerPoseRecovery(nowMs, "DETECT_THROW");
    applyTrackingStateGraceOnFailure("DETECT_THROW");
    return quality;
  }

  const landmarks = poseResult && Array.isArray(poseResult.landmarks) ? poseResult.landmarks[0] : null;
  if (!landmarks) {
    updatePoseBenchmarkSample(quality.poseBackend, nowMs, detectLatencyMs, false);
    quality.poseFailureReason = "NO_LANDMARKS";
    runtime.pose.hasMissingResult = true;
    markPoseFailure("NO_LANDMARKS", nowMs);
    maybeTriggerPoseRecovery(nowMs, "NO_LANDMARKS");
    runtime.pose.previousJoints = null;
    applyTrackingStateGraceOnFailure("NO_LANDMARKS");
    return quality;
  }

  runtime.pose.hasMissingResult = false;
  const currentJoints = toJointMap(landmarks);
  if (!currentJoints) {
    updatePoseBenchmarkSample(quality.poseBackend, nowMs, detectLatencyMs, false);
    quality.poseFailureReason = "INVALID_LANDMARKS";
    markPoseFailure("INVALID_LANDMARKS", nowMs);
    maybeTriggerPoseRecovery(nowMs, "INVALID_LANDMARKS");
    runtime.pose.previousJoints = null;
    applyTrackingStateGraceOnFailure("INVALID_LANDMARKS");
    return quality;
  }

  const kpConfidence = calcKpConfidence(currentJoints);
  const visiblePairCount = calcVisiblePairCount(currentJoints);
  const motion = calcMotionScore(runtime.pose.previousJoints, currentJoints);
  runtime.pose.previousJoints = currentJoints;

  // Feed full landmark array to the webcam-only BodyScale beta tracker
  const worldLandmarks = poseResult && Array.isArray(poseResult.worldLandmarks)
    ? poseResult.worldLandmarks[0]
    : null;
  updateBodyScaleBetaFromLandmarks(
    landmarks,
    ui.preview.videoWidth,
    ui.preview.videoHeight,
    worldLandmarks,
  );
  updatePoseBenchmarkSample(quality.poseBackend, nowMs, detectLatencyMs, true);
  const nextLockCandidate = expandNormalizedRect(
    computeLandmarkBoundsNormalized(landmarks),
    POSE_BACKEND_POLICY.roiExpandRatio,
  );
  const selectedLockRoi = selectLockedRoiCandidate(
    nextLockCandidate ? [nextLockCandidate] : [],
    runtime.pose.yolo.lockRoiNorm,
  );
  if (selectedLockRoi) {
    runtime.pose.yolo.lockRoiNorm = selectedLockRoi;
    runtime.pose.yolo.lockUpdatedAtMs = nowMs;
  }

  markPoseRecovered(nowMs);
  quality.poseDetected = true;
  quality.kpConfidence = kpConfidence;
  quality.visiblePairCount = visiblePairCount;
  quality.spineAxisStability = bodyScaleBetaState.spineAxisStability || 0;
  quality.worldLandmarkCoverage = bodyScaleBetaState.worldLandmarkCoverage || 0;
  quality.spine3dConfidence = bodyScaleBetaState.spine3dConfidence || 0;
  quality.motion = motion;
  quality.sideProfilePass = isSideStep ? bodyScaleBetaState.sideProfileOk : true;
  quality.kpPass = isSideStep
    ? (
      kpConfidence >= kpThreshold &&
      visiblePairCount >= POSE_THRESHOLDS.minVisiblePairsSide &&
      quality.spineAxisStability >= POSE_THRESHOLDS.sideSpineAxisMin
    )
    : (kpConfidence >= kpThreshold);
  if (isSideStep && quality.spineAxisStability < POSE_THRESHOLDS.sideSpineAxisMin) {
    quality.poseFailureReason = "SIDE_SPINE_AXIS_UNSTABLE";
  } else if (isSideStep && !quality.sideProfilePass) {
    quality.poseFailureReason = "SIDE_PROFILE_NOT_ALIGNED";
  } else if (isSideStep && !quality.kpPass) {
    quality.poseFailureReason = "UNSTABLE_POSE_SIDE_LOW_KP";
  }
  quality.motionPass = motion < POSE_THRESHOLDS.motionMax;
  quality.trackingConfidence = computeTrackingConfidenceSignal({
    kpConfidence,
    visiblePairCount,
    isSideStep,
    sideProfilePass: quality.sideProfilePass,
    spineAxisStability: quality.spineAxisStability,
    worldLandmarkCoverage: quality.worldLandmarkCoverage,
  });
  bodyScaleBetaState.trackingConfidence = quality.trackingConfidence;

  if (runtime.pose.recoveryMode === "warmup" && nowMs < runtime.pose.warmupUntilMs) {
    quality.kpPass = false;
    quality.poseFailureReason = "RECOVERY_WARMUP";
  } else if (runtime.pose.recoveryMode === "warmup") {
    runtime.pose.recoveryMode = "idle";
  }
  return quality;
}

function maybeRotatePoseBackend(nowMs) {
  if (!runtime.pose.benchmark.enabled) {
    runtime.pose.activeBackend = POSE_BACKEND_POLICY.selectedBackend;
    return;
  }
  if ((nowMs - runtime.pose.benchmark.lastSampledAtMs) < POSE_BACKEND_POLICY.benchmarkSampleIntervalMs) {
    return;
  }
  runtime.pose.benchmark.lastSampledAtMs = nowMs;
  const previousBackend = runtime.pose.activeBackend;
  runtime.pose.activeBackend =
    runtime.pose.activeBackend === POSE_BACKEND_MODES.MEDIAPIPE_FULLFRAME
      ? POSE_BACKEND_MODES.YOLO_PERSON_ROI_POSE
      : POSE_BACKEND_MODES.MEDIAPIPE_FULLFRAME;
  if (previousBackend !== runtime.pose.activeBackend) {
    pushEventLog("POSE_BACKEND_ROTATED", {
      previousBackend,
      nextBackend: runtime.pose.activeBackend,
      benchmarkSnapshot: getPoseBenchmarkSnapshot(),
      stateBefore: runtime.state,
      stateAfter: runtime.state,
    });
  }
}

function resolveRejectCode(quality) {
  const failedCodes = [];
  const isSideStep = bodyScaleBetaState.captureStep === "side";
  if (!quality.poseDetected || !quality.kpPass) {
    failedCodes.push(RejectCode.UNSTABLE_POSE);
  }
  if (isSideStep && !quality.sideProfilePass) {
    failedCodes.push(RejectCode.UNSTABLE_POSE);
  }

  if (!quality.lumaPass) {
    failedCodes.push(RejectCode.LOW_LIGHT);
  }

  if (!quality.motionPass || !quality.blurPass) {
    failedCodes.push(RejectCode.MOTION_BLUR);
  }

  if (failedCodes.length === 0) {
    return RejectCode.NONE;
  }

  return runtime.qualityRejectPriority.find((code) => failedCodes.includes(code)) || RejectCode.UNSTABLE_POSE;
}

function emitGateTrigger(quality) {
  const payload = {
    triggeredAt: new Date().toISOString(),
    contractVersion: "v1",
    gateStatus: GateStatus.PASS,
    stabilityFrames: runtime.gateStableFrames,
    thresholds: {
      stableWindow: POSE_THRESHOLDS.stableWindow,
      kpMin: POSE_THRESHOLDS.kpMin,
      motionMax: POSE_THRESHOLDS.motionMax,
      lumaMin: POSE_THRESHOLDS.lumaMin,
      lumaMax: POSE_THRESHOLDS.lumaMax,
      blurMin: POSE_THRESHOLDS.blurMin,
    },
    metrics: {
      kpConfidence: quality.kpConfidence,
      motion: quality.motion,
      luma: quality.luma,
      blur: quality.blur,
    },
  };

  runtime.trigger.firedAt = payload.triggeredAt;
  runtime.trigger.payload = payload;
  pushEventLog("TRIGGER_FIRED", {
    triggerType: "QUALITY_GATE_PASS",
    stateBefore: runtime.state,
    stateAfter: runtime.state,
  });

  window.dispatchEvent(new CustomEvent("quality-gate-pass", { detail: payload }));
  if (typeof window.onQualityGatePass === "function") {
    try {
      window.onQualityGatePass(payload);
    } catch (_error) {
      pushEventLog("TRIGGER_HANDLER_FAILED", {
        triggerType: "QUALITY_GATE_PASS",
        stateBefore: runtime.state,
        stateAfter: runtime.state,
      });
    }
  }
}

function updateGateState(quality) {
  const isSideStep = bodyScaleBetaState.captureStep === "side";
  quality.allPass =
    quality.poseDetected &&
    quality.kpPass &&
    quality.motionPass &&
    quality.lumaPass &&
    quality.blurPass &&
    (!isSideStep || quality.sideProfilePass);
  runtime.quality = quality;
  updateGuideTrackingMode(quality);

  if (quality.allPass) {
    runtime.gateRejectGraceFrames = 0;
    const previousGateStatus = runtime.latestGateStatus;
    const previousRejectCode = runtime.latestRejectCode;
    runtime.gateStableFrames = Math.min(POSE_THRESHOLDS.stableWindow, runtime.gateStableFrames + 1);
    const stableReached = runtime.gateStableFrames >= POSE_THRESHOLDS.stableWindow;
    runtime.latestGateStatus = stableReached ? GateStatus.PASS : GateStatus.WAITING;
    runtime.latestRejectCode = RejectCode.NONE;

    if (stableReached && previousGateStatus !== GateStatus.PASS) {
      pushEventLog("GATE_PASSED", {
        stabilityFrames: runtime.gateStableFrames,
        poseBackend: quality.poseBackend,
        detectLatencyMs: quality.detectLatencyMs,
        kpConfidence: quality.kpConfidence,
        trackingConfidence: quality.trackingConfidence,
        visiblePairCount: quality.visiblePairCount,
        kpThresholdUsed: quality.kpThresholdUsed,
        motion: quality.motion,
        luma: quality.luma,
        blur: quality.blur,
        spineAxisStability: quality.spineAxisStability,
        worldLandmarkCoverage: quality.worldLandmarkCoverage,
        spine3dConfidence: quality.spine3dConfidence,
        stateBefore: runtime.state,
        stateAfter: runtime.state,
      });

      if (!runtime.gatePassedAt) {
        runtime.gatePassedAt = new Date().toISOString();
        emitGateTrigger(quality);
      }

      updateQualityUI();
      return;
    }

    if (previousGateStatus !== runtime.latestGateStatus || previousRejectCode !== runtime.latestRejectCode) {
      updateQualityUI();
    }

    return;
  }

  runtime.gateRejectGraceFrames += 1;
  runtime.gateStableFrames = Math.max(0, runtime.gateStableFrames - 1);
  if (runtime.gateRejectGraceFrames <= POSE_RECOVERY_POLICY.rejectGraceFrames) {
    const previousGateStatus = runtime.latestGateStatus;
    const previousRejectCode = runtime.latestRejectCode;
    runtime.latestGateStatus = GateStatus.WAITING;
    runtime.latestRejectCode = RejectCode.NONE;
    if (previousGateStatus !== runtime.latestGateStatus || previousRejectCode !== runtime.latestRejectCode) {
      updateQualityUI();
    }
    return;
  }

  const rejectCode = resolveRejectCode(quality);
  const previousGateStatus = runtime.latestGateStatus;
  const previousRejectCode = runtime.latestRejectCode;
  const changed = rejectCode !== previousRejectCode || previousGateStatus !== GateStatus.REJECT;
  runtime.latestGateStatus = GateStatus.REJECT;
  runtime.latestRejectCode = rejectCode;

  if (changed) {
    pushEventLog("GATE_REJECTED", {
      rejectCode,
      poseBackend: quality.poseBackend,
      detectLatencyMs: quality.detectLatencyMs,
      poseFailureReason: quality.poseFailureReason,
      kpConfidence: quality.kpConfidence,
      trackingConfidence: quality.trackingConfidence,
      visiblePairCount: quality.visiblePairCount,
      kpThresholdUsed: quality.kpThresholdUsed,
      sideProfilePass: quality.sideProfilePass,
      spineAxisStability: quality.spineAxisStability,
      worldLandmarkCoverage: quality.worldLandmarkCoverage,
      spine3dConfidence: quality.spine3dConfidence,
      motion: quality.motion,
      luma: quality.luma,
      blur: quality.blur,
      stateBefore: runtime.state,
      stateAfter: runtime.state,
    });
  }

  if (previousGateStatus !== runtime.latestGateStatus || previousRejectCode !== runtime.latestRejectCode) {
    updateQualityUI();
  }
}

function evaluateQualityGate(nowMs) {
  maybeRotatePoseBackend(nowMs);
  const quality = buildQualitySnapshot(nowMs);
  updateGateState(quality);
}

async function initPoseEstimator() {
  if (runtime.pose.status === "loading" || runtime.pose.status === "ready") {
    return;
  }

  runtime.pose.status = "loading";
  runtime.pose.errorCode = null;
  updatePoseStatusUI();
  syncButtons();

  pushEventLog("POSE_INIT_STARTED", {
    model: "pose_landmarker_lite",
    stateBefore: runtime.state,
    stateAfter: runtime.state,
  });

  try {
    const visionModule = await import(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${POSE_CDN_VERSION}`);
    const landmarker = await createPoseLandmarker(visionModule);

    runtime.pose.visionModule = visionModule;
    runtime.pose.landmarker = landmarker;
    runtime.pose.status = "ready";
    runtime.pose.errorCode = null;
    runtime.pose.consecutiveMisses = 0;
    runtime.pose.consecutiveErrors = 0;
    runtime.pose.consecutiveInvalids = 0;
    runtime.pose.recoveryMode = "idle";
    runtime.pose.warmupUntilMs = 0;
    runtime.pose.activeBackend = POSE_BACKEND_POLICY.selectedBackend;
    runtime.pose.benchmark.enabled = POSE_BACKEND_POLICY.enableBenchmark;
    runtime.pose.yolo.status = "proxy_ready";
    pushEventLog("POSE_INIT_READY", {
      model: "pose_landmarker_lite",
      activeBackend: runtime.pose.activeBackend,
      benchmarkEnabled: runtime.pose.benchmark.enabled,
      stateBefore: runtime.state,
      stateAfter: runtime.state,
    });

    if (runtime.state === CaptureState.READY) {
      setMessage("MediaPipe Pose 준비가 완료되었습니다. 캡처 시작으로 품질 게이트를 실행하세요.");
    }
  } catch (_error) {
    runtime.pose.status = "error";
    runtime.pose.errorCode = "POSE_INIT_FAILED";
    pushEventLog("POSE_INIT_FAILED", {
      errorCode: runtime.pose.errorCode,
      stateBefore: runtime.state,
      stateAfter: runtime.state,
    });
    setMessage("MediaPipe Pose 초기화에 실패했습니다. 새로고침 후 다시 시도해 주세요.");
  }

  updatePoseStatusUI();
  syncButtons();
}

function disposePoseEstimator() {
  if (runtime.pose.landmarker && typeof runtime.pose.landmarker.close === "function") {
    runtime.pose.landmarker.close();
  }
  runtime.pose.landmarker = null;
  runtime.pose.visionModule = null;
  runtime.pose.yolo.scratchCanvas = null;
  runtime.pose.yolo.scratchCtx = null;
  runtime.pose.yolo.lockRoiNorm = null;
  runtime.pose.yolo.lockUpdatedAtMs = 0;
}

function updateTrackInfo() {
  if (!runtime.activeStream) {
    ui.resolution.textContent = "-";
    runtime.expectedFps = 30;
    return;
  }

  const [videoTrack] = runtime.activeStream.getVideoTracks();
  if (!videoTrack) {
    return;
  }

  const settings = videoTrack.getSettings();
  const width = settings.width || "?";
  const height = settings.height || "?";
  ui.resolution.textContent = `${width}x${height}`;

  if (typeof settings.frameRate === "number" && settings.frameRate > 0) {
    runtime.expectedFps = settings.frameRate;
  }
}

async function getStreamWithFallback() {
  runtime.usingFallback = false;

  try {
    return await navigator.mediaDevices.getUserMedia(PRIMARY_CONSTRAINTS);
  } catch (error) {
    const mapped = mapMediaError(error);
    if (mapped.code !== "UNSUPPORTED_RESOLUTION") {
      throw mapped;
    }
  }

  runtime.usingFallback = true;
  return navigator.mediaDevices.getUserMedia(FALLBACK_CONSTRAINTS);
}

async function requestCameraStream(trigger) {
  const normalizedTrigger = trigger || "UNKNOWN";
  const stateBeforeRequest = runtime.state;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    const stateBeforeError = runtime.state;
    setError(
      "UNSUPPORTED_BROWSER",
      "현재 브라우저는 getUserMedia를 지원하지 않습니다. Chrome 또는 Edge 최신 버전을 사용해 주세요.",
    );
    pushEventLog("CAMERA_REQUEST_FAILED", {
      trigger: normalizedTrigger,
      errorCode: "UNSUPPORTED_BROWSER",
      reason: "NO_GET_USER_MEDIA",
      stateBefore: stateBeforeError,
      stateAfter: runtime.state,
    });
    return false;
  }

  if (!isSecureCameraContext()) {
    const stateBeforeError = runtime.state;
    setError("UNSUPPORTED_CONTEXT", "카메라 권한은 HTTPS 또는 localhost에서만 사용할 수 있습니다.");
    pushEventLog("CAMERA_REQUEST_FAILED", {
      trigger: normalizedTrigger,
      errorCode: "UNSUPPORTED_CONTEXT",
      reason: "INSECURE_CONTEXT",
      stateBefore: stateBeforeError,
      stateAfter: runtime.state,
    });
    return false;
  }

  pushEventLog("CAMERA_REQUEST_STARTED", {
    trigger: normalizedTrigger,
    stateBefore: stateBeforeRequest,
    stateAfter: stateBeforeRequest,
  });

  clearError();
  setMessage("카메라 권한을 확인하는 중입니다...");

  try {
    stopActiveStream();
    const stream = await getStreamWithFallback();
    runtime.activeStream = stream;
    ui.preview.srcObject = stream;
    await ui.preview.play();

    updateTrackInfo();
    const stateBeforeReady = runtime.state;
    setState(CaptureState.READY);
    pushEventLog("CAMERA_STREAM_READY", {
      trigger: normalizedTrigger,
      usingFallback: runtime.usingFallback,
      resolution: ui.resolution.textContent,
      stateBefore: stateBeforeReady,
      stateAfter: runtime.state,
    });

    if (runtime.usingFallback) {
      setMessage("720p 할당에 실패하여 640x480으로 1회 폴백했습니다.");
    } else if (runtime.pose.status !== "ready") {
      setMessage("카메라 준비가 완료되었습니다. MediaPipe Pose 초기화를 기다리는 중입니다...");
    } else {
      setMessage("카메라 준비가 완료되었습니다. 캡처 시작을 눌러 계측을 시작하세요.");
    }
    return true;
  } catch (error) {
    const mapped = error.code ? error : mapMediaError(error);
    const stateBeforeError = runtime.state;
    setError(mapped.code, mapped.message);

    if (mapped.code === "PERMISSION_DENIED" && normalizedTrigger === "RETRY_BUTTON") {
      setMessage(
        "브라우저가 권한 팝업을 재노출하지 않았습니다. 주소창(자물쇠)에서 카메라를 허용한 뒤 같은 탭에서 재시도해 주세요.",
      );
    }

    pushEventLog("CAMERA_REQUEST_FAILED", {
      trigger: normalizedTrigger,
      errorCode: mapped.code,
      errorName: error && error.name ? error.name : null,
      stateBefore: stateBeforeError,
      stateAfter: runtime.state,
    });
    return false;
  }
}

function formatElapsed(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function getHeapUsageMb() {
  const memory = performance.memory;
  if (!memory || typeof memory.usedJSHeapSize !== "number") {
    return null;
  }
  return memory.usedJSHeapSize / (1024 * 1024);
}

function toIsoFromPerfTimestamp(perfTimestampMs) {
  return new Date(runtime.wallClockOffsetMs + perfTimestampMs).toISOString();
}

function formatRuntimeLogEntry(entry) {
  if (entry.type === "event") {
    if (entry.event === "CAPTURE_START_REQUESTED") {
      return `${entry.ts} | event=CAPTURE_START_REQUESTED | trigger=${entry.trigger || "UNKNOWN"} | hasLiveTrack=${Boolean(entry.hasLiveTrack)} | pose=${entry.poseStatus || "unknown"} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "CAPTURE_LOOP_STARTED") {
      return `${entry.ts} | event=CAPTURE_LOOP_STARTED | reset=${Boolean(entry.resetSession)} | preferred=${entry.preferredFrameMode || "unknown"} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "FIRST_FRAME_RECEIVED") {
      return `${entry.ts} | event=FIRST_FRAME_RECEIVED | mode=${entry.frameMode || "unknown"} | latency=${entry.latencyMs ?? "n/a"}ms | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "FIRST_FRAME_TIMEOUT") {
      return `${entry.ts} | event=FIRST_FRAME_TIMEOUT | stage=${entry.stage || "unknown"} | action=${entry.recoveryAction || "n/a"} | attempts=${entry.recoveryAttempts ?? 0} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "FIRST_FRAME_RECOVERY_FAILED") {
      return `${entry.ts} | event=FIRST_FRAME_RECOVERY_FAILED | reason=${entry.reason || "unknown"} | attempts=${entry.recoveryAttempts ?? 0} | code=${entry.errorCode || "NONE"} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "PREVIEW_PLAYBACK_RECOVERED") {
      return `${entry.ts} | event=PREVIEW_PLAYBACK_RECOVERED | trigger=${entry.trigger || "UNKNOWN"} | readyState=${entry.readyState ?? "n/a"} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "PREVIEW_PLAYBACK_FAILED") {
      return `${entry.ts} | event=PREVIEW_PLAYBACK_FAILED | trigger=${entry.trigger || "UNKNOWN"} | code=${entry.errorCode || "UNKNOWN"} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "STALL") {
      return `${entry.ts} | event=STALL | gap=${entry.gapMs}ms | start=${entry.startTs} | end=${entry.endTs} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "TRACKS_STOPPED") {
      return `${entry.ts} | event=TRACKS_STOPPED | stoppedTracks=${entry.stoppedTrackCount} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "VISIBILITY_PAUSED") {
      return `${entry.ts} | event=VISIBILITY_PAUSED | reason=${entry.reason || "n/a"} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "VISIBILITY_RESUMED") {
      return `${entry.ts} | event=VISIBILITY_RESUMED | path=${entry.resumePath || "n/a"} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "STREAM_RECOVERED") {
      return `${entry.ts} | event=STREAM_RECOVERED | reason=${entry.reason || "n/a"} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "STREAM_RECOVER_FAILED") {
      return `${entry.ts} | event=STREAM_RECOVER_FAILED | reason=${entry.reason || "n/a"} | code=${entry.errorCode || "UNKNOWN"} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "RETRY_REQUESTED") {
      return `${entry.ts} | event=RETRY_REQUESTED | reason=${entry.reason || "n/a"} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "CAMERA_REQUEST_STARTED") {
      return `${entry.ts} | event=CAMERA_REQUEST_STARTED | trigger=${entry.trigger || "UNKNOWN"} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "CAMERA_STREAM_READY") {
      return `${entry.ts} | event=CAMERA_STREAM_READY | trigger=${entry.trigger || "UNKNOWN"} | fallback=${Boolean(entry.usingFallback)} | res=${entry.resolution || "-"} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "CAMERA_REQUEST_FAILED") {
      return `${entry.ts} | event=CAMERA_REQUEST_FAILED | trigger=${entry.trigger || "UNKNOWN"} | code=${entry.errorCode || "UNKNOWN"} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "VISIBILITY_STATE_CHANGED") {
      return `${entry.ts} | event=VISIBILITY_STATE_CHANGED | hidden=${Boolean(entry.hidden)} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "SESSION_RESTORED") {
      return `${entry.ts} | event=SESSION_RESTORED | restoredLogCount=${entry.restoredLogCount || 0}`;
    }

    if (entry.event === "POSE_INIT_STARTED") {
      return `${entry.ts} | event=POSE_INIT_STARTED | model=${entry.model || "unknown"} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "POSE_INIT_READY") {
      return `${entry.ts} | event=POSE_INIT_READY | model=${entry.model || "unknown"} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "POSE_INIT_FAILED") {
      return `${entry.ts} | event=POSE_INIT_FAILED | code=${entry.errorCode || "UNKNOWN"} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "POSE_RESULT_MISSING") {
      return `${entry.ts} | event=POSE_RESULT_MISSING | reason=${entry.reason || "n/a"} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "GATE_REJECTED") {
      return `${entry.ts} | event=GATE_REJECTED | backend=${entry.poseBackend || "n/a"} | code=${entry.rejectCode || "UNKNOWN"} | kp=${formatMetricValue(entry.kpConfidence, 2)} | motion=${formatMetricValue(entry.motion, 4)} | luma=${formatMetricValue(entry.luma, 1)} | blur=${formatMetricValue(entry.blur, 1)} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "GATE_PASSED") {
      return `${entry.ts} | event=GATE_PASSED | backend=${entry.poseBackend || "n/a"} | stable=${entry.stabilityFrames || 0}/${POSE_THRESHOLDS.stableWindow} | kp=${formatMetricValue(entry.kpConfidence, 2)} | motion=${formatMetricValue(entry.motion, 4)} | luma=${formatMetricValue(entry.luma, 1)} | blur=${formatMetricValue(entry.blur, 1)} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "POSE_BACKEND_ROTATED") {
      return `${entry.ts} | event=POSE_BACKEND_ROTATED | ${entry.previousBackend || "n/a"} -> ${entry.nextBackend || "n/a"}`;
    }

    if (entry.event === "TRIGGER_FIRED") {
      return `${entry.ts} | event=TRIGGER_FIRED | type=${entry.triggerType || "UNKNOWN"} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "TRIGGER_HANDLER_FAILED") {
      return `${entry.ts} | event=TRIGGER_HANDLER_FAILED | type=${entry.triggerType || "UNKNOWN"} | state=${entry.stateBefore}->${entry.stateAfter}`;
    }

    if (entry.event === "BODYSCALE_BETA_MEASURED") {
      return `${entry.ts} | event=BODYSCALE_BETA_MEASURED | mode=${entry.mode || "n/a"} | status=${entry.status || "unknown"}(${entry.rejectCode || "NONE"}) | env=${entry.qualityGate?.environment_grade || "unknown"} | sample=${entry.sampleId || "n/a"}`;
    }

    if (entry.event === "BODYSCALE_API_ERROR") {
      const firstDetail = Array.isArray(entry.details) && entry.details.length > 0 ? entry.details[0] : null;
      const detailText = firstDetail
        ? `${firstDetail.field || "unknown"}:${firstDetail.reason || "unknown"}`
        : "n/a";
      return `${entry.ts} | event=BODYSCALE_API_ERROR | mode=${entry.mode || "n/a"} | code=${entry.errorCode || "UNKNOWN"} | http=${entry.httpStatus ?? "n/a"} | detail=${detailText}`;
    }

    return `${entry.ts} | event=${entry.event}`;
  }

  const heapText =
    typeof entry.heapMb === "number" && Number.isFinite(entry.heapMb) ? `heap=${entry.heapMb.toFixed(1)}MB` : "heap=n/a";
  const gateText = `gate=${entry.gateStatus || GateStatus.WAITING}(${entry.rejectCode || RejectCode.NONE})`;
  const qualityText = `kp=${formatMetricValue(entry.kpConfidence, 2)} | motion=${formatMetricValue(entry.motion, 4)} | luma=${formatMetricValue(entry.luma, 1)} | blur=${formatMetricValue(entry.blur, 1)}`;
  const stableText = `stable=${entry.stablePassCount || 0}/${entry.gateThresholdN || POSE_THRESHOLDS.stableWindow}`;
  const fpsText = formatMetricValue(entry.windowFps, 2);
  const windowDropText = formatMetricValue(entry.windowDropRate, 2);
  const cumulativeDropText = formatMetricValue(entry.cumulativeDropRate, 2);
  return `${entry.ts} | metric | fps=${fpsText} | wdrop=${windowDropText}% | cdrop=${cumulativeDropText}% | stall=${entry.stallCount ?? "n/a"} | res=${entry.resolution || "-"} | ${gateText} | ${stableText} | ${qualityText} | ${heapText}`;
}

function renderRuntimeLogs() {
  const latest = runtime.runtimeLogs.slice(-MAX_VISIBLE_LOGS).reverse();
  ui.logs.innerHTML = "";
  latest.forEach((entry) => {
    const li = document.createElement("li");
    li.textContent = formatRuntimeLogEntry(entry);
    ui.logs.appendChild(li);
  });
}

function pushRuntimeLogEntry(entry) {
  runtime.runtimeLogs.push({
    sessionId: runtime.sessionId,
    logSchemaVersion: LOG_SCHEMA_VERSION,
    ...entry,
  });
  if (runtime.runtimeLogs.length > MAX_RUNTIME_LOGS) {
    runtime.runtimeLogs.shift();
  }
  persistRuntimeLogs();
  renderRuntimeLogs();
  syncButtons();
}

function persistRuntimeLogs() {
  try {
    sessionStorage.setItem(RUNTIME_LOG_STORAGE_KEY, JSON.stringify(runtime.runtimeLogs));
  } catch (_error) {
    // ignore storage errors (private mode/quota)
  }
}

function clearPersistedRuntimeLogs() {
  try {
    sessionStorage.removeItem(RUNTIME_LOG_STORAGE_KEY);
  } catch (_error) {
    // ignore storage errors
  }
}

function restoreRuntimeLogs() {
  try {
    const raw = sessionStorage.getItem(RUNTIME_LOG_STORAGE_KEY);
    if (!raw) {
      return 0;
    }

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return 0;
    }

    runtime.runtimeLogs = parsed
      .filter((entry) => (
        entry &&
        typeof entry === "object" &&
        typeof entry.type === "string" &&
        typeof entry.ts === "string" &&
        typeof entry.logSchemaVersion === "string" &&
        entry.logSchemaVersion === LOG_SCHEMA_VERSION
      ))
      .slice(-MAX_RUNTIME_LOGS);

    renderRuntimeLogs();
    syncButtons();
    return runtime.runtimeLogs.length;
  } catch (_error) {
    return 0;
  }
}

async function exportRuntimeLogs() {
  if (runtime.runtimeLogs.length === 0) {
    setMessage("내보낼 로그가 없습니다. 캡처를 시작해 로그를 수집해 주세요.");
    return;
  }

  const payload = {
    exportedAt: new Date().toISOString(),
    app: "webcam-baseline",
    schemaVersion: LOG_SCHEMA_VERSION,
    sessionId: runtime.sessionId,
    ...(gtMode.enabled ? { gt: { subjectId: gtMode.subjectId, runId: gtMode.runId, gt_values: { ...gtMode.groundTruth } } } : {}),
    environment: {
      browserLabel: getBrowserLabel(),
      userAgent: navigator.userAgent,
      secureContext: Boolean(window.isSecureContext),
    },
    gateConfig: {
      stableWindow: POSE_THRESHOLDS.stableWindow,
      kpMin: POSE_THRESHOLDS.kpMin,
      kpMinSide: POSE_THRESHOLDS.kpMinSide,
      minVisiblePairsSide: POSE_THRESHOLDS.minVisiblePairsSide,
      sideSpineAxisMin: POSE_THRESHOLDS.sideSpineAxisMin,
      motionMax: POSE_THRESHOLDS.motionMax,
      lumaMin: POSE_THRESHOLDS.lumaMin,
      lumaMax: POSE_THRESHOLDS.lumaMax,
      blurMin: POSE_THRESHOLDS.blurMin,
      trackingStartFrames: GUIDE_TRACKING_SWITCH_POLICY.trackingStartFrames,
      trackingLostFrames: GUIDE_TRACKING_SWITCH_POLICY.trackingLostFrames,
      trackingLostMissFrames: GUIDE_TRACKING_SWITCH_POLICY.trackingLostMissFrames,
      trackingLostInvalidFrames: GUIDE_TRACKING_SWITCH_POLICY.trackingLostInvalidFrames,
      trackingLostErrorFrames: GUIDE_TRACKING_SWITCH_POLICY.trackingLostErrorFrames,
      poseBackendSelected: POSE_BACKEND_POLICY.selectedBackend,
      benchmarkEnabled: runtime.pose.benchmark.enabled,
      rejectGraceFrames: POSE_RECOVERY_POLICY.rejectGraceFrames,
      detectThrowReinitThreshold: POSE_RECOVERY_POLICY.detectThrowReinitThreshold,
      noLandmarkReinitThreshold: POSE_RECOVERY_POLICY.noLandmarkReinitThreshold,
      warmupMs: POSE_RECOVERY_POLICY.warmupMs,
      rejectPriority: runtime.qualityRejectPriority,
    },
    latest: {
      windowFps: runtime.latestWindowFps,
      windowDropRate: runtime.latestWindowDropRate,
      cumulativeDropRate: runtime.latestCumulativeDropRate,
      stallCount: runtime.stallCount,
      resolution: ui.resolution.textContent,
      gateStatus: runtime.latestGateStatus,
      rejectCode: runtime.latestRejectCode,
      stablePassCount: runtime.gateStableFrames,
      poseBackend: runtime.quality.poseBackend,
      detectLatencyMs: runtime.quality.detectLatencyMs,
      kpConfidence: runtime.quality.kpConfidence,
      trackingConfidence: runtime.quality.trackingConfidence,
      kpThresholdUsed: runtime.quality.kpThresholdUsed,
      visiblePairCount: runtime.quality.visiblePairCount,
      sideProfilePass: runtime.quality.sideProfilePass,
      poseFailureReason: runtime.quality.poseFailureReason,
      spineAxisStability: runtime.quality.spineAxisStability,
      worldLandmarkCoverage: runtime.quality.worldLandmarkCoverage,
      spine3dConfidence: runtime.quality.spine3dConfidence,
      motion: runtime.quality.motion,
      luma: runtime.quality.luma,
      blur: runtime.quality.blur,
      poseRecoveryMode: runtime.pose.recoveryMode,
      poseConsecutiveMisses: runtime.pose.consecutiveMisses,
      poseConsecutiveErrors: runtime.pose.consecutiveErrors,
      poseBenchmark: getPoseBenchmarkSnapshot(),
      firstFrameReceived: runtime.captureLoop.firstFrameReceived,
      firstFrameLatencyMs: getFirstFrameLatencyMs(),
      firstFrameFallbackApplied: runtime.captureLoop.fallbackApplied,
      firstFrameRecoveryAttempts: runtime.captureLoop.recoveryAttempts,
      waitingReason: runtime.captureLoop.waitingReason,
    },
    logs: runtime.runtimeLogs,
  };

  // Save to project logs/ directory via FastAPI, with browser download fallback
  const API_BASE = BODY_SCALE_BETA.API_ENDPOINT.replace(/\/api\/v1\/.*$/, "");
  const stamped = new Date().toISOString().replace(/[:.]/g, "-");
  const logFilename = (gtMode.enabled && gtMode.subjectId)
    ? `${gtMode.subjectId}_gt_log_${gtMode.runId}.json`
    : `capture-runtime-log-${stamped}.json`;
  try {
    const saveResp = await fetch(`${API_BASE}/api/v1/logs/save`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, suggestedFilename: logFilename }),
    });
    if (saveResp.ok) {
      const saveResult = await saveResp.json();
      setMessage(`로그 저장 완료: ${saveResult.filename} → webcam-baseline/logs/`);
    } else {
      throw new Error(`HTTP ${saveResp.status}`);
    }
  } catch (saveErr) {
    console.warn("[LogSave] 서버 저장 실패, 브라우저 다운로드로 폴백:", saveErr.message);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = logFilename;
    anchor.click();
    URL.revokeObjectURL(url);
    setMessage("서버 저장 실패 — 브라우저 다운로드로 대체했습니다.");
  }
}

// ── GT Benchmark helpers ──────────────────────────────────────────────────────

const _GT_FIELD_MAP = [
  { id: "gtTruthHeight",    key: "height_cm" },
  { id: "gtTruthShoulder",  key: "shoulder_width_cm" },
  { id: "gtTruthHipWidth",  key: "hip_width_cm" },
  { id: "gtTruthChest",     key: "chest_circumference_cm" },
  { id: "gtTruthWaist",     key: "waist_circumference_cm" },
  { id: "gtTruthArmLeft",   key: "arm_left_cm" },
  { id: "gtTruthArmRight",  key: "arm_right_cm" },
  { id: "gtTruthLegLeft",   key: "leg_left_cm" },
  { id: "gtTruthLegRight",  key: "leg_right_cm" },
  { id: "gtTruthTorso",     key: "torso_length_cm" },
  { id: "gtTruthInseam",    key: "inseam_length_cm" },
  { id: "gtTruthWeight",    key: "weight_kg" },
];

function _restoreGtFieldsToUI() {
  _GT_FIELD_MAP.forEach(({ id, key }) => {
    const el = document.getElementById(id);
    if (el) el.value = gtMode.groundTruth[key] !== null ? String(gtMode.groundTruth[key]) : "";
  });
  syncGtGroundTruthToRefHeight();
}

function _clearGtFieldsUI() {
  _GT_FIELD_MAP.forEach(({ id }) => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
}

function syncGtGroundTruthToRefHeight() {
  const h = gtMode.groundTruth.height_cm;
  if (h !== null && Number.isFinite(h)) {
    bodyScaleBetaState.refHeightCm = h;
    _recomputeClientScale();
    const refInput = document.getElementById("refHeightCm");
    if (refInput) refInput.value = String(h);
  }
}

function startGtAutoCountdown() {
  if (gtAutoTriggerTimer !== null) return;
  const step = bodyScaleBetaState.captureStep;
  if (step !== "front" && step !== "side") return;

  // Side grace: block auto-trigger for a grace period after front→side transition
  if (step === "side" && bodyScaleBetaState._sideTransitionTs) {
    const elapsed = Date.now() - bodyScaleBetaState._sideTransitionTs;
    if (elapsed < BODY_SCALE_BETA.GT_SIDE_GRACE_MS) {
      // Re-check after remaining grace period
      gtAutoTriggerTimer = setTimeout(() => {
        gtAutoTriggerTimer = null;
        if (bodyScaleBetaState.framingReady) startGtAutoCountdown();
      }, BODY_SCALE_BETA.GT_SIDE_GRACE_MS - elapsed + 100);
      const el = document.getElementById("gtCountdownDisplay");
      if (el) {
        el.textContent = "측면 자세를 잡아주세요…";
        el.hidden = false;
      }
      return;
    }
  }

  const label = step === "front" ? "정면 캡처" : "측면 캡처";
  const el = document.getElementById("gtCountdownDisplay");
  let sec = BODY_SCALE_BETA.GT_AUTO_COUNTDOWN_SEC;
  function tick() {
    if (!bodyScaleBetaState.framingReady) { cancelGtAutoCountdown(); return; }
    if (el) { el.textContent = `GT 자동: ${sec}초 후 ${label}`; el.hidden = false; }
    if (sec <= 0) { cancelGtAutoCountdown(); triggerBodyScaleMeasurement("GT_AUTO", "live"); return; }
    sec--;
    gtAutoTriggerTimer = setTimeout(tick, 1000);
  }
  tick();
}

function cancelGtAutoCountdown() {
  if (gtAutoTriggerTimer !== null) { clearTimeout(gtAutoTriggerTimer); gtAutoTriggerTimer = null; }
  const el = document.getElementById("gtCountdownDisplay");
  if (el) { el.hidden = true; el.textContent = ""; }
}

function updateGtUI() {
  const enabledCb = document.getElementById("gtModeEnabled");
  const initialsInput = document.getElementById("gtInitialsInput");
  const runDisplay = document.getElementById("gtRunDisplay");
  const statusMsg = document.getElementById("gtStatusMsg");
  const progressGrid = document.getElementById("gtProgressGrid");

  if (enabledCb) enabledCb.checked = gtMode.enabled;
  if (initialsInput && gtMode.subjectId) initialsInput.value = gtMode.subjectId;
  if (runDisplay) runDisplay.textContent = String(gtMode.runId);

  // Filename preview
  const preview = document.getElementById("gtFilenamePreview");
  if (preview) {
    preview.textContent = (gtMode.enabled && gtMode.subjectId)
      ? `저장 파일명: ${gtMode.subjectId}_gt_log_${gtMode.runId}.json`
      : "";
  }

  // Progress table — shows all subjects that have been started
  if (progressGrid) {
    const subjects = Object.keys(gtMode.progress).filter((s) => s.length > 0);
    if (subjects.length === 0) {
      progressGrid.innerHTML = '<p class="gt-empty">측정 시작 전. 이니셜을 입력하고 GT 모드를 활성화하세요.</p>';
    } else {
      let html = '<table class="gt-progress-table"><thead><tr><th>이니셜</th>';
      for (let r = 1; r <= GT_RUNS_PER_SUBJECT; r++) html += `<th>${r}회</th>`;
      html += "<th>완료</th></tr></thead><tbody>";
      subjects.forEach((sid) => {
        const isCurrent = gtMode.enabled && sid === gtMode.subjectId;
        const done = gtMode.progress[sid] || [];
        html += `<tr${isCurrent ? ' class="gt-row-active"' : ""}>`;
        html += `<td class="gt-subject-cell">${sid}</td>`;
        for (let r = 1; r <= GT_RUNS_PER_SUBJECT; r++) {
          const isDone = done.includes(r);
          const isCur = isCurrent && r === gtMode.runId;
          html += `<td class="${isDone ? "gt-cell-done" : isCur ? "gt-cell-current" : "gt-cell-pending"}">${isDone ? "✓" : isCur ? "▶" : "○"}</td>`;
        }
        html += `<td>${done.length}/${GT_RUNS_PER_SUBJECT}</td>`;
        html += "</tr>";
      });
      html += "</tbody></table>";
      progressGrid.innerHTML = html;
    }
  }

  // Overall progress bar
  const overallEl = document.getElementById("gtOverallProgress");
  if (overallEl) {
    const completedSubjects = Object.keys(gtMode.progress).filter(
      (s) => (gtMode.progress[s] || []).length >= GT_RUNS_PER_SUBJECT
    );
    const totalRuns = Object.values(gtMode.progress).reduce((sum, runs) => sum + runs.length, 0);
    const targetSubjects = 6;
    const targetRuns = targetSubjects * GT_RUNS_PER_SUBJECT;
    const pct = Math.min(100, Math.round((totalRuns / targetRuns) * 100));
    overallEl.innerHTML =
      `<div class="gt-progress-bar-wrap">` +
      `<div class="gt-progress-bar" style="width:${pct}%"></div>` +
      `</div>` +
      `<span class="gt-progress-text">${completedSubjects.length}/${targetSubjects}명 완료 · ${totalRuns}/${targetRuns}회 (${pct}%)</span>`;
  }

  // Status line
  const total = Object.values(gtMode.progress).reduce((sum, runs) => sum + runs.length, 0);
  if (statusMsg) {
    if (!gtMode.enabled) {
      statusMsg.textContent = `비활성 (${total}회 수집됨)`;
    } else if (!gtMode.subjectId) {
      statusMsg.textContent = "이니셜을 입력하세요 (예: ljy)";
    } else {
      statusMsg.textContent = `진행 중: ${gtMode.subjectId}_gt_log_${gtMode.runId}.json 저장 예정 — 누적 ${total}회`;
    }
  }
}

function storeGtRunResult(meas, depthMeta, qualityGate) {
  const sid = gtMode.subjectId;
  if (!sid) return;
  if (!gtMode.results[sid]) gtMode.results[sid] = [];
  // Save a copy of ground truth when first run starts for this subject
  if (!gtMode.allGroundTruths[sid]) {
    gtMode.allGroundTruths[sid] = { ...gtMode.groundTruth };
  }
  gtMode.results[sid].push({
    runId: gtMode.runId,
    ts: new Date().toISOString(),
    status: meas.status,
    estimate: meas.estimate ? { ...meas.estimate } : null,
    depthMeta: depthMeta ? { ...depthMeta } : null,
    qualityGate: qualityGate ? { ...qualityGate } : null,
    accuracyGrade: meas.accuracy_grade || null,
    accuracyGradeMet: meas.accuracy_grade_met || false,
  });
}

async function gtSaveSubjectSummary(subjectId) {
  const gt = gtMode.allGroundTruths[subjectId] || gtMode.groundTruth;
  const runs = gtMode.results[subjectId] || [];
  if (runs.length === 0) return;

  const summaryPayload = {
    subjectId,
    measuredAt: new Date().toISOString(),
    runsPerSubject: GT_RUNS_PER_SUBJECT,
    groundTruth: { ...gt },
    runs: runs.map((r) => ({
      runId: r.runId,
      ts: r.ts,
      status: r.status,
      estimate: r.estimate,
      depthMeta: r.depthMeta,
      qualityGate: r.qualityGate,
      accuracyGrade: r.accuracyGrade,
      accuracyGradeMet: r.accuracyGradeMet,
    })),
  };

  const API_BASE = BODY_SCALE_BETA.API_ENDPOINT.replace(/\/api\/v1\/.*$/, "");
  try {
    const resp = await fetch(`${API_BASE}/api/v1/gt/save-summary`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(summaryPayload),
    });
    if (resp.ok) {
      const result = await resp.json();
      console.info(`[GT] Summary saved: ${result.md_file}, ${result.json_file}`);
      setMessage(`${subjectId} GT 요약 저장 완료: ${result.md_file}`);
    } else {
      console.warn(`[GT] Summary save failed: HTTP ${resp.status}`);
    }
  } catch (err) {
    console.warn("[GT] Summary save failed:", err.message);
  }
}

async function gtAutoExportAndAdvance() {
  // 1. Export: filename = {initials}_gt_log_{N}.json (handled in exportRuntimeLogs)
  await exportRuntimeLogs();

  // 2. Mark current run as done
  if (!gtMode.progress[gtMode.subjectId]) gtMode.progress[gtMode.subjectId] = [];
  if (!gtMode.progress[gtMode.subjectId].includes(gtMode.runId)) {
    gtMode.progress[gtMode.subjectId].push(gtMode.runId);
  }

  // 3. Advance run counter; after GT_RUNS_PER_SUBJECT runs, generate summary + wait for new initials
  if (gtMode.runId < GT_RUNS_PER_SUBJECT) {
    gtMode.runId++;
    updateGtUI();
    setTimeout(() => gtSoftReset(), 1500);
  } else {
    // This subject is done — generate summary files
    const completedSubject = gtMode.subjectId;
    await gtSaveSubjectSummary(completedSubject);

    // Check overall completion
    const completedSubjects = Object.keys(gtMode.progress).filter(
      (s) => (gtMode.progress[s] || []).length >= GT_RUNS_PER_SUBJECT
    );
    const totalComplete = completedSubjects.length;

    // Clear initials and wait for the next person
    gtMode.runId = 1;
    gtMode.subjectId = "";
    const initialsInput = document.getElementById("gtInitialsInput");
    if (initialsInput) {
      initialsInput.value = "";
      initialsInput.focus();
    }
    updateGtUI();
    setMessage(
      `${completedSubject} ${GT_RUNS_PER_SUBJECT}회 완료! (전체 ${totalComplete}명 완료) ` +
      `다음 피험자 이니셜을 입력하세요.`
    );
    // Soft reset so the next person starts fresh (camera stays open)
    setTimeout(() => gtSoftReset(), 1500);
  }
}

function gtSoftReset() {
  cancelGtAutoCountdown();
  // Camera stream and WASM models stay alive — only session state is cleared.
  stopCaptureLoop();
  resetLoopCounters();
  resetQualityState();

  runtime.runtimeLogs = [];
  runtime.sessionId = `sess-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  runtime.gatePassedAt = null;
  runtime.gateStableFrames = 0;
  runtime.latestGateStatus = "waiting";
  runtime.latestRejectCode = "NONE";

  renderRuntimeLogs();
  syncButtons();
  resetFrontSideCaptureFlow(true);

  setMessage(`GT 소프트 리셋 → ${gtMode.subjectId} ${gtMode.runId}회 준비. 카메라 유지 중.`);
  startCaptureLoop(true);
}

function pushMetricLog(windowFps, windowDropRate, cumulativeDropRate) {
  const quality = runtime.quality;
  pushRuntimeLogEntry({
    type: "metric",
    ts: new Date().toISOString(),
    state: runtime.state,
    windowFps,
    windowDropRate,
    cumulativeDropRate,
    stallCount: runtime.stallCount,
    resolution: ui.resolution.textContent,
    gateStatus: runtime.latestGateStatus,
    rejectCode: runtime.latestRejectCode,
    stablePassCount: runtime.gateStableFrames,
    poseBackend: quality.poseBackend,
    detectLatencyMs: quality.detectLatencyMs,
    gateThresholdN: POSE_THRESHOLDS.stableWindow,
    kpConfidence: quality.kpConfidence,
    trackingConfidence: quality.trackingConfidence,
    kpThresholdUsed: quality.kpThresholdUsed,
    visiblePairCount: quality.visiblePairCount,
    sideProfilePass: quality.sideProfilePass,
    poseFailureReason: quality.poseFailureReason,
    spineAxisStability: quality.spineAxisStability,
    worldLandmarkCoverage: quality.worldLandmarkCoverage,
    spine3dConfidence: quality.spine3dConfidence,
    sideShoulderRatio: bodyScaleBetaState.sideShoulderRatio,
    sideHipRatio: bodyScaleBetaState.sideHipRatio,
    motion: quality.motion,
    luma: quality.luma,
    blur: quality.blur,
    poseRecoveryMode: runtime.pose.recoveryMode,
    poseConsecutiveMisses: runtime.pose.consecutiveMisses,
    poseConsecutiveErrors: runtime.pose.consecutiveErrors,
    poseReinitAttempts: runtime.pose.reinitAttempts,
    firstFrameReceived: runtime.captureLoop.firstFrameReceived,
    waitingReason: runtime.captureLoop.waitingReason,
    poseBenchmark: getPoseBenchmarkSnapshot(),
    heapMb: getHeapUsageMb(),
    // Silhouette vs keypoint 비교 지표
    silMaskAvailable: bodyScaleBetaState.silhouetteMaskAvailable || false,
    silShoulderPx: bodyScaleBetaState.silhouetteShoulderPx != null
      ? Math.round(bodyScaleBetaState.silhouetteShoulderPx) : null,
    silWaistPx: bodyScaleBetaState.silhouetteWaistPx != null
      ? Math.round(bodyScaleBetaState.silhouetteWaistPx) : null,
    silChestPx: bodyScaleBetaState.silhouetteChestPx != null
      ? Math.round(bodyScaleBetaState.silhouetteChestPx) : null,
    silHipPx: bodyScaleBetaState.silhouetteHipPx != null
      ? Math.round(bodyScaleBetaState.silhouetteHipPx) : null,
    kpShoulderPx: bodyScaleBetaState.shoulderDistPx != null
      ? Math.round(bodyScaleBetaState.shoulderDistPx) : null,
    kpWaistPx: bodyScaleBetaState.waistDistPx != null
      ? Math.round(bodyScaleBetaState.waistDistPx) : null,
    silKpShoulderRatio: (bodyScaleBetaState.silhouetteShoulderPx != null && bodyScaleBetaState.shoulderDistPx > 0)
      ? parseFloat((bodyScaleBetaState.silhouetteShoulderPx / bodyScaleBetaState.shoulderDistPx).toFixed(3)) : null,
    silKpWaistRatio: (bodyScaleBetaState.silhouetteWaistPx != null && bodyScaleBetaState.waistDistPx > 0)
      ? parseFloat((bodyScaleBetaState.silhouetteWaistPx / bodyScaleBetaState.waistDistPx).toFixed(3)) : null,
  });
}

function pushEventLog(event, payload) {
  pushRuntimeLogEntry({
    type: "event",
    event,
    ts: new Date().toISOString(),
    ...payload,
  });
}

function normalizeSchemaMismatchDetails(rawDetails) {
  if (!Array.isArray(rawDetails)) {
    return [];
  }
  return rawDetails
    .filter((detail) => detail && typeof detail === "object")
    .slice(0, 10)
    .map((detail) => ({
      field: typeof detail.field === "string" ? detail.field : "unknown",
      reason:
        typeof detail.reason === "string"
          ? detail.reason
          : (typeof detail.type === "string" ? detail.type : "unknown"),
      type: typeof detail.type === "string" ? detail.type : "unknown",
    }));
}

function pushBodyScaleApiErrorLog(context) {
  pushEventLog("BODYSCALE_API_ERROR", {
    eventSchemaVersion: "v1",
    sampleId: context.sampleId || null,
    triggerSource: context.triggerSource || null,
    mode: context.mode || null,
    endpoint: BODY_SCALE_BETA.API_ENDPOINT,
    httpStatus: Number.isInteger(context.httpStatus) ? context.httpStatus : null,
    errorCode: context.errorCode || "UNKNOWN_ERROR",
    details: normalizeSchemaMismatchDetails(context.details),
    stateBefore: runtime.state,
    stateAfter: runtime.state,
  });
}

function estimateDroppedFrames(frameTimestampMs) {
  const expectedIntervalMs = 1000 / Math.max(1, runtime.expectedFps);
  if (!runtime.lastFrameTimestampMs) {
    runtime.lastFrameTimestampMs = frameTimestampMs;
    return;
  }

  const deltaMs = frameTimestampMs - runtime.lastFrameTimestampMs;
  const previousTimestampMs = runtime.lastFrameTimestampMs;
  runtime.lastFrameTimestampMs = frameTimestampMs;

  if (deltaMs > STALL_GAP_MS) {
    runtime.stallCount += 1;
    pushEventLog("STALL", {
      startTs: toIsoFromPerfTimestamp(previousTimestampMs),
      endTs: toIsoFromPerfTimestamp(frameTimestampMs),
      gapMs: Math.round(deltaMs),
      stateBefore: runtime.state,
      stateAfter: runtime.state,
    });
    return;
  }

  if (deltaMs <= expectedIntervalMs) {
    return;
  }

  const estimatedMissing = Math.max(0, Math.round(deltaMs / expectedIntervalMs) - 1);
  runtime.totalDroppedFrames += estimatedMissing;
  runtime.windowDroppedFrames += estimatedMissing;
}

function updateMetricsWindow(nowMs) {
  if (!runtime.windowStartMs) {
    runtime.windowStartMs = nowMs;
    return;
  }

  const elapsedMs = nowMs - runtime.windowStartMs;
  if (elapsedMs < METRIC_WINDOW_MS) {
    return;
  }

  const windowFps = (runtime.windowRenderedFrames * 1000) / elapsedMs;
  const windowSeenFrames = runtime.windowRenderedFrames + runtime.windowDroppedFrames;
  const windowDropRate = windowSeenFrames > 0 ? (runtime.windowDroppedFrames / windowSeenFrames) * 100 : 0;
  const cumulativeSeenFrames = runtime.totalRenderedFrames + runtime.totalDroppedFrames;
  const cumulativeDropRate = cumulativeSeenFrames > 0 ? (runtime.totalDroppedFrames / cumulativeSeenFrames) * 100 : 0;

  runtime.latestWindowFps = windowFps;
  runtime.latestWindowDropRate = windowDropRate;
  runtime.latestCumulativeDropRate = cumulativeDropRate;

  ui.fps.textContent = windowFps.toFixed(2);
  ui.windowDropRate.textContent = `${windowDropRate.toFixed(2)}%`;
  ui.cumulativeDropRate.textContent = `${cumulativeDropRate.toFixed(2)}%`;
  ui.stallCount.textContent = String(runtime.stallCount);
  ui.elapsed.textContent = formatElapsed(performance.now() - runtime.captureStartedAtMs);
  updateTrackInfo();
  updateQualityUI();
  pushMetricLog(windowFps, windowDropRate, cumulativeDropRate);

  runtime.windowRenderedFrames = 0;
  runtime.windowDroppedFrames = 0;
  runtime.windowStartMs = nowMs;
}

function queueNextFrame() {
  if (!runtime.isLoopRunning) {
    return;
  }

  const canUseVideoFrameCallback =
    typeof ui.preview.requestVideoFrameCallback === "function" &&
    !runtime.captureLoop.forceRafUntilFirstFrame;
  if (canUseVideoFrameCallback) {
    runtime.frameMode = "video-frame-callback";
    runtime.frameHandle = ui.preview.requestVideoFrameCallback(onFrame);
    return;
  }

  runtime.frameMode = "raf";
  runtime.frameHandle = requestAnimationFrame((nowMs) => onFrame(nowMs, {}));
}

function cancelNextFrame() {
  if (!runtime.frameHandle) {
    return;
  }

  if (runtime.frameMode === "video-frame-callback" && typeof ui.preview.cancelVideoFrameCallback === "function") {
    ui.preview.cancelVideoFrameCallback(runtime.frameHandle);
  }

  if (runtime.frameMode === "raf") {
    cancelAnimationFrame(runtime.frameHandle);
  }

  runtime.frameHandle = null;
}

function clearFirstFrameTimeout() {
  if (runtime.captureLoop.firstFrameTimeoutId !== null) {
    clearTimeout(runtime.captureLoop.firstFrameTimeoutId);
    runtime.captureLoop.firstFrameTimeoutId = null;
  }
  runtime.captureLoop.firstFrameTimeoutStage = "idle";
}

function resetFirstFrameDiagnostics(options = {}) {
  const keepRecoveryAttempts = Boolean(options.keepRecoveryAttempts);
  runtime.captureLoop.startedAtMs = performance.now();
  runtime.captureLoop.firstFrameAtMs = 0;
  runtime.captureLoop.firstFrameReceived = false;
  runtime.captureLoop.waitingReason = "frame_pending";
  runtime.captureLoop.firstFrameTimeoutStage = "idle";
  runtime.captureLoop.forceRafUntilFirstFrame = false;
  runtime.captureLoop.fallbackApplied = false;
  if (!keepRecoveryAttempts) {
    runtime.captureLoop.recoveryAttempts = 0;
  }
  clearFirstFrameTimeout();
}

function getFirstFrameLatencyMs() {
  if (!runtime.captureLoop.firstFrameReceived) {
    return null;
  }
  const startedAtMs = runtime.captureLoop.startedAtMs;
  const firstFrameAtMs = runtime.captureLoop.firstFrameAtMs;
  if (!Number.isFinite(startedAtMs) || !Number.isFinite(firstFrameAtMs) || firstFrameAtMs < startedAtMs) {
    return null;
  }
  return Math.max(0, Math.round(firstFrameAtMs - startedAtMs));
}

function scheduleFirstFrameTimeout(stage, timeoutMs) {
  clearFirstFrameTimeout();
  runtime.captureLoop.firstFrameTimeoutStage = stage;
  runtime.captureLoop.firstFrameTimeoutId = setTimeout(() => {
    void handleFirstFrameTimeout(stage);
  }, timeoutMs);
}

async function ensurePreviewPlayback(trigger, options = {}) {
  const setErrorOnFailure = options.setErrorOnFailure !== false;
  if (!hasLiveTrack(runtime.activeStream)) {
    return false;
  }

  if (!ui.preview.paused && !ui.preview.ended) {
    return true;
  }

  try {
    await ui.preview.play();
    pushEventLog("PREVIEW_PLAYBACK_RECOVERED", {
      trigger,
      readyState: ui.preview.readyState,
      stateBefore: runtime.state,
      stateAfter: runtime.state,
    });
    return true;
  } catch (error) {
    const mapped = mapMediaError(error);
    if (setErrorOnFailure) {
      setError(mapped.code, mapped.message);
    }
    pushEventLog("PREVIEW_PLAYBACK_FAILED", {
      trigger,
      errorCode: mapped.code,
      errorName: error && error.name ? error.name : null,
      stateBefore: runtime.state,
      stateAfter: runtime.state,
    });
    return false;
  }
}

async function handleFirstFrameTimeout(stage) {
  if (!runtime.isLoopRunning || runtime.captureLoop.firstFrameReceived) {
    return;
  }
  if (runtime.captureLoop.firstFrameTimeoutStage !== stage) {
    return;
  }

  clearFirstFrameTimeout();
  runtime.captureLoop.waitingReason = "frame_pending";

  const canFallbackToRaf =
    stage === "rvfc_primary" &&
    typeof ui.preview.requestVideoFrameCallback === "function" &&
    !runtime.captureLoop.forceRafUntilFirstFrame;
  if (canFallbackToRaf) {
    runtime.captureLoop.forceRafUntilFirstFrame = true;
    runtime.captureLoop.fallbackApplied = true;
    pushEventLog("FIRST_FRAME_TIMEOUT", {
      stage,
      recoveryAction: "FALLBACK_TO_RAF",
      recoveryAttempts: runtime.captureLoop.recoveryAttempts,
      stateBefore: runtime.state,
      stateAfter: runtime.state,
    });
    cancelNextFrame();
    queueNextFrame();
    setMessage("첫 프레임 수신이 지연되어 rAF 경로로 자동 전환했습니다. 지표 변화를 확인 중입니다.");
    scheduleFirstFrameTimeout("raf_fallback", CAPTURE_LOOP_POLICY.firstFrameRetryTimeoutMs);
    return;
  }

  runtime.captureLoop.recoveryAttempts += 1;
  const recoveryAttempts = runtime.captureLoop.recoveryAttempts;
  pushEventLog("FIRST_FRAME_TIMEOUT", {
    stage,
    recoveryAction: "STREAM_RETRY",
    recoveryAttempts,
    stateBefore: runtime.state,
    stateAfter: runtime.state,
  });

  if (recoveryAttempts > CAPTURE_LOOP_POLICY.maxFirstFrameRecoveries) {
    pushEventLog("FIRST_FRAME_RECOVERY_FAILED", {
      reason: "MAX_RECOVERY_EXCEEDED",
      recoveryAttempts,
      errorCode: "CAPTURE_LOOP_STALLED",
      stateBefore: runtime.state,
      stateAfter: runtime.state,
    });
    setError(
      "CAPTURE_LOOP_STALLED",
      "첫 프레임 수신이 지연되어 캡처를 시작하지 못했습니다. 권한 재요청을 눌러 복구해 주세요.",
    );
    return;
  }

  stopCaptureLoop();
  const stateBeforeRetry = runtime.state;
  setState(CaptureState.RETRYING);
  pushEventLog("RETRY_REQUESTED", {
    reason: "FIRST_FRAME_TIMEOUT",
    stateBefore: stateBeforeRetry,
    stateAfter: runtime.state,
  });
  setMessage("첫 프레임이 수신되지 않아 카메라 스트림을 재요청합니다...");

  const cameraReady = await requestCameraStream("FIRST_FRAME_TIMEOUT_RECOVERY");
  if (!cameraReady) {
    pushEventLog("FIRST_FRAME_RECOVERY_FAILED", {
      reason: "CAMERA_REQUEST_FAILED",
      recoveryAttempts,
      errorCode: runtime.errorCode,
      stateBefore: CaptureState.RETRYING,
      stateAfter: runtime.state,
    });
    return;
  }

  const playbackReady = await ensurePreviewPlayback("FIRST_FRAME_TIMEOUT_RECOVERY");
  if (!playbackReady) {
    pushEventLog("FIRST_FRAME_RECOVERY_FAILED", {
      reason: "PLAYBACK_NOT_READY",
      recoveryAttempts,
      errorCode: runtime.errorCode,
      stateBefore: CaptureState.RETRYING,
      stateAfter: runtime.state,
    });
    return;
  }

  startCaptureLoop(true, { keepRecoveryAttempts: true });
  const stateBeforeRunning = runtime.state;
  setState(CaptureState.RUNNING);
  pushEventLog("STREAM_RECOVERED", {
    reason: "FIRST_FRAME_TIMEOUT_RECOVERY",
    stateBefore: stateBeforeRunning,
    stateAfter: runtime.state,
  });
  setMessage("첫 프레임 지연으로 스트림을 복구했습니다. 품질 게이트 안정화 구간을 다시 수집합니다.");
}

function onFrame(nowMs, metadata) {
  if (!runtime.isLoopRunning) {
    return;
  }

  if (!runtime.captureLoop.firstFrameReceived) {
    runtime.captureLoop.firstFrameReceived = true;
    runtime.captureLoop.firstFrameAtMs = performance.now();
    runtime.captureLoop.waitingReason = "stabilizing";
    clearFirstFrameTimeout();
    pushEventLog("FIRST_FRAME_RECEIVED", {
      frameMode: runtime.frameMode,
      latencyMs: getFirstFrameLatencyMs(),
      stateBefore: runtime.state,
      stateAfter: runtime.state,
    });
    if (runtime.state === CaptureState.RUNNING) {
      setMessage("첫 프레임 수신 완료. 품질 게이트 안정화 구간을 수집 중입니다.");
    }
  }

  const candidateTimestamp =
    metadata && typeof metadata.expectedDisplayTime === "number" ? metadata.expectedDisplayTime : nowMs;
  const minNext = runtime.pose.lastDetectTimestampMs + 1;
  const frameTimestampMs = Math.max(candidateTimestamp, minNext);
  runtime.pose.lastDetectTimestampMs = frameTimestampMs;

  evaluateQualityGate(frameTimestampMs);
  estimateDroppedFrames(frameTimestampMs);
  runtime.windowRenderedFrames += 1;
  runtime.totalRenderedFrames += 1;
  updateMetricsWindow(nowMs);
  queueNextFrame();
}

function resetLoopCounters() {
  runtime.totalRenderedFrames = 0;
  runtime.totalDroppedFrames = 0;
  runtime.windowRenderedFrames = 0;
  runtime.windowDroppedFrames = 0;
  runtime.lastFrameTimestampMs = 0;
  runtime.windowStartMs = 0;
  runtime.stallCount = 0;
  runtime.latestWindowFps = 0;
  runtime.latestWindowDropRate = 0;
  runtime.latestCumulativeDropRate = 0;
}

function startCaptureLoop(resetSession, options = {}) {
  const keepRecoveryAttempts = Boolean(options.keepRecoveryAttempts);
  if (runtime.isLoopRunning) {
    return;
  }

  runtime.isLoopRunning = true;
  runtime.pose.lastDetectTimestampMs = 0;
  resetFirstFrameDiagnostics({ keepRecoveryAttempts });

  if (resetSession) {
    runtime.captureStartedAtMs = performance.now();
    runtime.wallClockOffsetMs = Date.now() - performance.now();
    resetLoopCounters();
    resetQualityState();
  } else {
    runtime.windowRenderedFrames = 0;
    runtime.windowDroppedFrames = 0;
    runtime.lastFrameTimestampMs = 0;
    runtime.windowStartMs = 0;
  }

  pushEventLog("CAPTURE_LOOP_STARTED", {
    resetSession: Boolean(resetSession),
    preferredFrameMode:
      typeof ui.preview.requestVideoFrameCallback === "function" ? "video-frame-callback" : "raf",
    stateBefore: runtime.state,
    stateAfter: runtime.state,
  });
  queueNextFrame();
  const timeoutStage =
    typeof ui.preview.requestVideoFrameCallback === "function" ? "rvfc_primary" : "raf_fallback";
  scheduleFirstFrameTimeout(timeoutStage, CAPTURE_LOOP_POLICY.firstFrameTimeoutMs);
}

function stopCaptureLoop() {
  runtime.isLoopRunning = false;
  clearFirstFrameTimeout();
  cancelNextFrame();
}

async function startCapture() {
  if (runtime.state === CaptureState.RUNNING) {
    return;
  }

  if (runtime.pose.status !== "ready") {
    setMessage("MediaPipe Pose가 아직 준비되지 않았습니다. 초기화 완료 후 다시 시도해 주세요.");
    return;
  }

  pushEventLog("CAPTURE_START_REQUESTED", {
    trigger: "START_BUTTON",
    hasLiveTrack: hasLiveTrack(runtime.activeStream),
    poseStatus: runtime.pose.status,
    stateBefore: runtime.state,
    stateAfter: runtime.state,
  });

  if (!hasLiveTrack(runtime.activeStream)) {
    setState(CaptureState.RETRYING);
    const ok = await requestCameraStream("START_CAPTURE");
    if (!ok) {
      return;
    }
  }
  const playbackReady = await ensurePreviewPlayback("START_CAPTURE");
  if (!playbackReady) {
    return;
  }

  clearError();
  ui.fps.textContent = "0.00";
  ui.windowDropRate.textContent = "0.00%";
  ui.cumulativeDropRate.textContent = "0.00%";
  ui.stallCount.textContent = "0";
  ui.elapsed.textContent = "00:00";
  setMessage("캡처 루프 시작 중입니다. 첫 프레임 수신을 확인하고 있습니다...");
  startCaptureLoop(true);
  setState(CaptureState.RUNNING);
}

function stopCapture() {
  stopCaptureLoop();
  stopActiveStream();
  resetQualityState();
  ui.fps.textContent = "0.00";
  ui.windowDropRate.textContent = "0.00%";
  ui.cumulativeDropRate.textContent = "0.00%";
  ui.stallCount.textContent = "0";
  ui.elapsed.textContent = "00:00";

  if (runtime.state !== CaptureState.ERROR) {
    setState(CaptureState.READY);
    setMessage("캡처를 중지하고 MediaStreamTrack.stop()으로 트랙을 해제했습니다.");
  }
}

async function retryCapture() {
  stopCaptureLoop();
  stopActiveStream();
  resetQualityState();

  const stateBeforeRetry = runtime.state;
  setState(CaptureState.RETRYING);
  pushEventLog("RETRY_REQUESTED", {
    reason: "USER_ACTION",
    stateBefore: stateBeforeRetry,
    stateAfter: runtime.state,
  });
  setMessage("권한/장치 재확인을 진행합니다...");
  await Promise.all([requestCameraStream("RETRY_BUTTON"), initPoseEstimator()]);
}

async function onVisibilityChanged() {
  pushEventLog("VISIBILITY_STATE_CHANGED", {
    hidden: Boolean(document.hidden),
    stateBefore: runtime.state,
    stateAfter: runtime.state,
  });

  if (document.hidden) {
    runtime.wasRunningWhenHidden = runtime.state === CaptureState.RUNNING;
    if (runtime.wasRunningWhenHidden) {
      pushEventLog("VISIBILITY_PAUSED", {
        reason: "TAB_HIDDEN",
        stateBefore: runtime.state,
        stateAfter: runtime.state,
      });
      stopCaptureLoop();
      setMessage("탭 비활성화로 캡처 루프를 일시 정지했습니다.");
    }
    return;
  }

  if (!runtime.wasRunningWhenHidden) {
    pushEventLog("VISIBILITY_RESUMED", {
      resumePath: "NO_ACTIVE_RUN",
      stateBefore: runtime.state,
      stateAfter: runtime.state,
    });
    return;
  }

  runtime.wasRunningWhenHidden = false;

  if (hasLiveTrack(runtime.activeStream)) {
    pushEventLog("VISIBILITY_RESUMED", {
      resumePath: "LOOP_RESTORED",
      stateBefore: runtime.state,
      stateAfter: runtime.state,
    });
    startCaptureLoop(false);
    runtime.pose.recoveryMode = "warmup";
    runtime.pose.warmupUntilMs = performance.now() + POSE_RECOVERY_POLICY.warmupMs;
    setState(CaptureState.RUNNING);
    setMessage("탭 복귀 후 캡처 루프를 복원했습니다.");
    return;
  }

  const stateBeforeRetry = runtime.state;
  setState(CaptureState.RETRYING);
  pushEventLog("VISIBILITY_RESUMED", {
    resumePath: "STREAM_RETRY",
    stateBefore: stateBeforeRetry,
    stateAfter: runtime.state,
  });
  const ok = await requestCameraStream("VISIBILITY_RESUME_RETRY");
  if (ok) {
    startCaptureLoop(true);
    runtime.pose.recoveryMode = "warmup";
    runtime.pose.warmupUntilMs = performance.now() + POSE_RECOVERY_POLICY.warmupMs;
    const stateBeforeRunning = runtime.state;
    setState(CaptureState.RUNNING);
    pushEventLog("STREAM_RECOVERED", {
      reason: "VISIBILITY_RESUME_RETRY",
      stateBefore: stateBeforeRunning,
      stateAfter: runtime.state,
    });
    setMessage("탭 복귀 후 카메라 스트림을 복구했습니다.");
  } else {
    pushEventLog("STREAM_RECOVER_FAILED", {
      reason: "VISIBILITY_RESUME_RETRY",
      errorCode: runtime.errorCode,
      stateBefore: CaptureState.RETRYING,
      stateAfter: runtime.state,
    });
  }
}

async function init() {
  ui.supportNotice.textContent = isOfficialBrowser()
    ? "공식 지원 브라우저: Chrome/Edge Desktop"
    : "현재 브라우저는 비공식 모드입니다. Chrome/Edge 테스트를 권장합니다.";

  setupAnalysisCanvas();
  resetQualityState();
  updatePoseStatusUI();
  initBodyScaleBeta();

  ui.retryButton.addEventListener("click", retryCapture);
  ui.startButton.addEventListener("click", startCapture);
  ui.stopButton.addEventListener("click", stopCapture);
  ui.exportLogsButton.addEventListener("click", exportRuntimeLogs);
  document.addEventListener("visibilitychange", onVisibilityChanged);

  // GT benchmark UI bindings
  const gtEnabledCb = document.getElementById("gtModeEnabled");
  const gtInitialsInput = document.getElementById("gtInitialsInput");
  const gtAutoExportCb = document.getElementById("gtAutoExport");
  const gtResetProgressBtn = document.getElementById("gtResetProgress");
  if (gtEnabledCb) {
    gtEnabledCb.addEventListener("change", () => {
      gtMode.enabled = gtEnabledCb.checked;
      // Auto-open/close the GT truth input section
      const truthSection = document.getElementById("gtTruthSection");
      if (truthSection) truthSection.open = gtMode.enabled;
      updateGtUI();
    });
  }
  if (gtInitialsInput) {
    gtInitialsInput.addEventListener("input", () => {
      const val = gtInitialsInput.value.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
      gtInitialsInput.value = val;
      if (val !== gtMode.subjectId) {
        gtMode.subjectId = val;
        // Resume from where left off if subject already has progress
        const existing = gtMode.progress[val] || [];
        gtMode.runId = existing.length < GT_RUNS_PER_SUBJECT ? existing.length + 1 : 1;
        // Restore previously entered GT values for this subject
        if (val && gtMode.allGroundTruths[val]) {
          Object.assign(gtMode.groundTruth, gtMode.allGroundTruths[val]);
          _restoreGtFieldsToUI();
        } else {
          // Clear GT fields for new subject
          Object.keys(gtMode.groundTruth).forEach((k) => { gtMode.groundTruth[k] = null; });
          _clearGtFieldsUI();
        }
        updateGtUI();
      }
    });
  }
  if (gtAutoExportCb) {
    gtAutoExportCb.addEventListener("change", () => {
      gtMode.autoExport = gtAutoExportCb.checked;
    });
  }
  if (gtResetProgressBtn) {
    gtResetProgressBtn.addEventListener("click", () => {
      gtMode.progress = {};
      gtMode.results = {};
      gtMode.allGroundTruths = {};
      gtMode.subjectId = "";
      gtMode.runId = 1;
      if (gtInitialsInput) gtInitialsInput.value = "";
      updateGtUI();
    });
  }
  updateGtUI();

  // GT truth field bindings
  const GT_TRUTH_FIELDS = [
    { id: "gtTruthHeight",    key: "height_cm" },
    { id: "gtTruthShoulder",  key: "shoulder_width_cm" },
    { id: "gtTruthHipWidth",  key: "hip_width_cm" },
    { id: "gtTruthChest",     key: "chest_circumference_cm" },
    { id: "gtTruthWaist",     key: "waist_circumference_cm" },
    { id: "gtTruthArmLeft",   key: "arm_left_cm" },
    { id: "gtTruthArmRight",  key: "arm_right_cm" },
    { id: "gtTruthLegLeft",   key: "leg_left_cm" },
    { id: "gtTruthLegRight",  key: "leg_right_cm" },
    { id: "gtTruthTorso",     key: "torso_length_cm" },
    { id: "gtTruthInseam",    key: "inseam_length_cm" },
    { id: "gtTruthWeight",    key: "weight_kg" },
  ];
  GT_TRUTH_FIELDS.forEach(({ id, key }) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener("change", () => {
      const raw = parseFloat(el.value);
      gtMode.groundTruth[key] = Number.isFinite(raw) ? raw : null;
      if (key === "height_cm") syncGtGroundTruthToRefHeight();
      if (key === "weight_kg" && gtMode.groundTruth.weight_kg !== null) {
        bodyScaleBetaState.weightKg = gtMode.groundTruth.weight_kg;
      }
    });
  });

  let restoredCount = 0;
  if (ENABLE_SESSION_LOG_RESTORE) {
    restoredCount = restoreRuntimeLogs();
    if (restoredCount > 0) {
      pushEventLog("SESSION_RESTORED", {
        restoredLogCount: restoredCount,
      });
    }
  } else {
    clearPersistedRuntimeLogs();
  }

  setState(CaptureState.RETRYING);
  await Promise.all([requestCameraStream("INIT"), initPoseEstimator()]);

  // Pre-load Depth ONNX session in background (removes ~3s cold start on first inference)
  ensureDepthSession().then((session) => {
    if (session) console.info("[Depth] Session pre-loaded in background");
  }).catch((err) => {
    console.warn("[Depth] Background pre-load failed:", err?.message ?? err);
  });

  if (runtime.pose.status !== "ready" && runtime.state !== CaptureState.ERROR) {
    setMessage("카메라는 준비되었지만 MediaPipe Pose 초기화가 끝나지 않았습니다. 새로고침 후 다시 확인해 주세요.");
  }
}

window.addEventListener("beforeunload", () => {
  stopCaptureLoop();
  stopActiveStream();
  disposePoseEstimator();
});

// ─────────────────────────────────────────────────────────────────────────────
// Webcam-only BodyScale Beta Track — Scale-Factor Mode
// scale_cm_per_px = ref_height_cm / pixel_height_px
// 3-Path: Path A (ref_height_cm) > Path B (world landmark) > Path C (pinhole fallback)
// ─────────────────────────────────────────────────────────────────────────────

// HC-SR04 센서 서버 주소. null 이면 센서 fetch 비활성화 (폴백 모드).
const SENSOR_SERVER_URL = null; // 예: "http://raspberrypi.local:8001"
const SENSOR_FETCH_TIMEOUT_MS = 500;

const BODY_SCALE_BETA = Object.freeze({
  // accuracy_grade 등급 체계 (절대 오차 기반)
  // premium: 매장 센서형 ±1.0cm, standard: 온라인 웹캠 ±2.0cm, estimate: 키 미입력 ±5.0cm
  ACCURACY_GRADE: "standard",
  // 등급별 게이트 임계값
  GRADE_THRESHOLDS: Object.freeze({
    premium: Object.freeze({
      minTrackingConfidence: 0.78,
      minGuideScore: 82,
      minSpineStability: 0.55,
      maxMotionScore: 0.02,
      minTemporalWindow: 7,
      requireRefHeight: true,
    }),
    standard: Object.freeze({
      minTrackingConfidence: 0.65,
      minGuideScore: 70,
      minSpineStability: 0.45,
      maxMotionScore: 0.03,
      minTemporalWindow: 5,
      requireRefHeight: false,
    }),
    estimate: Object.freeze({
      minTrackingConfidence: 0.50,
      minGuideScore: 50,
      minSpineStability: 0.35,
      maxMotionScore: 0.05,
      minTemporalWindow: 3,
      requireRefHeight: false,
    }),
  }),
  TEMPORAL_WINDOW_SIZE: 9,
  TEMPORAL_TRIM_RATIO: 0.2,
  TEMPORAL_FUSION_METHOD: "median_trimmed_hybrid",
  // Path C 폴백 파라미터 (센서/ref 없을 때)
  FALLBACK_ASSUMED_DISTANCE_MM: 2000,
  FALLBACK_FOCAL_PX: 903.0,
  // 실제 키 유효 범위
  REF_HEIGHT_MIN_CM: 100,
  REF_HEIGHT_MAX_CM: 250,
  // 체중 유효 범위
  WEIGHT_MIN_KG: 30,
  WEIGHT_MAX_KG: 200,
  // h_cam=1200mm, d=3000mm, tilt=0° 환경 기준 게이트
  HEAD_MAX_RATIO: 0.40,
  BOTTOM_BAND_RATIO: 0.15,
  BODY_SPAN_MIN: 0.50,
  ALIGN_STABLE_N: 15,
  LANDMARK_STALE_TIMEOUT_MS: 1200,
  SIDE_SHOULDER_MAX_RATIO: 0.18,
  SIDE_HIP_MAX_RATIO: 0.18,
  STEP_COUNTDOWN_MS: 5000,
  // GT auto-countdown seconds after framing is ready
  GT_AUTO_COUNTDOWN_SEC: 5,
  // Grace period (ms) after front→side transition before GT auto-trigger is allowed
  GT_SIDE_GRACE_MS: 3000,
  DEPTH_LATENCY_BUDGET_MS: 1500,
  // MediaPipe landmarks: 0=nose(head proxy), 31=left-foot, 32=right-foot
  HEAD_LANDMARK: 0,
  FOOT_LANDMARKS: [31, 32],
  SHOULDER_LANDMARKS: [11, 12],
  HIP_LANDMARKS: [23, 24],
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
  // World landmarks: MediaPipe world coord에서 y축 사용 (Hip 중심 미터 단위)
  WORLD_HEAD_LANDMARK: 0,   // nose
  WORLD_FOOT_LANDMARKS: [31, 32],  // left/right foot
  // API endpoint
  API_ENDPOINT: "http://localhost:8000/api/v1/contracts/body-scale/webcam-measure",
});

const bodyScaleBetaState = {
  headYRatio: null,
  footYRatio: null,
  pixelHeightPx: null,
  shoulderDistPx: null,
  waistDistPx: null,
  upperArmLeftPx: null,
  upperArmRightPx: null,
  forearmLeftPx: null,
  forearmRightPx: null,
  thighLeftPx: null,
  thighRightPx: null,
  lowerLegLeftPx: null,
  lowerLegRightPx: null,
  torsoLeftPx: null,
  torsoRightPx: null,
  torsoCenterPx: null,
  inseamLeftPx: null,
  inseamRightPx: null,
  clothingShoulderOutlinePx: null,
  clothingInseamOutlinePx: null,
  outlineConfidence: 0,
  // Silhouette-based widths from segmentation mask
  silhouetteShoulderPx: null,
  silhouetteWaistPx: null,
  silhouetteChestPx: null,
  silhouetteHipPx: null,
  silhouetteMaskAvailable: false,
  stableFrames: 0,
  headInBand: false,
  footInBand: false,
  bodySpanOk: false,
  sideProfileOk: false,
  sideShoulderRatio: null,
  sideHipRatio: null,
  framingReady: false,
  guideScore: 0,
  trackingOverlayActive: false,
  trackingStartStreak: 0,
  trackingLostStreak: 0,
  trackingLostMissStreak: 0,
  trackingLostInvalidStreak: 0,
  trackingLostErrorStreak: 0,
  trackingConfidence: 0,
  spineAxisStability: 0,
  worldLandmarkCoverage: 0,
  spine3dConfidence: 0,
  spineVirtualPoints: null,
  captureStep: "front", // front -> side -> done
  _sideTransitionTs: null, // timestamp when front→side transition occurred
  frontCapture: null,
  sideCapture: null,
  depthMeta: null,
  qualityGateSnapshot: null,
  depthBenchmark: {
    running: false,
    modelVariant: "depth-anything-v2-metric-indoor-small",
    lastLatencyMs: null,
    gatePassed: false,
  },
  depthSession: null,
  depthSessionLoading: false,
  // 사용자 입력값 (Path A)
  refHeightCm: null,
  // 체중 (선택, 둘레 보정용)
  weightKg: null,
  // World landmark 추출값 (Path B)
  worldHeightCm: null,
  cachedWorldLandmarks: null,
  cachedNormLandmarks: null,
  lastLandmarkTsMs: null,
  // 스케일 팩터 계산 결과 (클라이언트 즉시 계산)
  scaleCmPerPx: null,
  scaleSource: null,
  lastMeasurement: null,
  isMeasuring: false,
  sampleCounter: 0,
  // Mode: "live" | "photo"
  activeMode: "live",
  temporalBuffers: {
    front: [],
    side: [],
  },
};

const bsUI = {
  framingStatus: null,
  stableFrames: null,
  pixelHeight: null,
  heightCm: null,
  confidence: null,
  measureStatus: null,
  warning: null,
  shoulderWidth: null,
  waistWidth: null,
  shoulderCircumference: null,
  waistCircumference: null,
  armLengthLeft: null,
  armLengthRight: null,
  legLengthLeft: null,
  legLengthRight: null,
  torsoLength: null,
  inseamLength: null,
  captureStep: null,
  guideScore: null,
  stepProgressBar: null,
  resetStepFlowButton: null,
  poseTemplateOverlay: null,
  poseTemplateFront: null,
  poseTemplateSide: null,
  poseTemplateHint: null,
  guideCanvas: null,
  topBand: null,
  bottomBand: null,
};

function initBodyScaleBeta() {
  bsUI.framingStatus = document.getElementById("bsFramingStatus");
  bsUI.stableFrames = document.getElementById("bsStableFrames");
  bsUI.pixelHeight = document.getElementById("bsPixelHeight");
  bsUI.heightCm = document.getElementById("bsHeightCm");
  bsUI.confidence = document.getElementById("bsConfidence");
  bsUI.measureStatus = document.getElementById("bsMeasureStatus");
  bsUI.shoulderWidth = document.getElementById("bsShoulderWidthCm");
  bsUI.waistWidth = document.getElementById("bsWaistWidthCm");
  bsUI.shoulderCircumference = document.getElementById("bsShoulderCircumferenceCm");
  bsUI.waistCircumference = document.getElementById("bsWaistCircumferenceCm");
  bsUI.armLengthLeft = document.getElementById("bsArmLengthLeftCm");
  bsUI.armLengthRight = document.getElementById("bsArmLengthRightCm");
  bsUI.legLengthLeft = document.getElementById("bsLegLengthLeftCm");
  bsUI.legLengthRight = document.getElementById("bsLegLengthRightCm");
  bsUI.torsoLength = document.getElementById("bsTorsoLengthCm");
  bsUI.inseamLength = document.getElementById("bsInseamLengthCm");
  bsUI.captureStep = document.getElementById("bsCaptureStep");
  bsUI.guideScore = document.getElementById("bsGuideScore");
  bsUI.stepProgressBar = document.getElementById("bsStepProgressBar");
  bsUI.resetStepFlowButton = document.getElementById("resetStepFlowButton");
  bsUI.poseTemplateOverlay = document.getElementById("poseTemplateOverlay");
  bsUI.poseTemplateFront = document.getElementById("frontDaShape");
  bsUI.poseTemplateSide = document.getElementById("sideProfileShape");
  bsUI.poseTemplateHint = document.getElementById("poseTemplateHint");
  bsUI.guideCanvas = document.getElementById("bodyGuideCanvas");
  bsUI.warning = document.getElementById("bodyscaleWarning");
  bsUI.topBand = document.querySelector(".framing-band--top");
  bsUI.bottomBand = document.querySelector(".framing-band--bottom");
  const previewWrapper = document.getElementById("previewWrapper");
  if (previewWrapper) {
    previewWrapper.classList.add("is-mirrored");
  }

  // 키(cm) 입력
  const applyBtn = document.getElementById("applyRefHeight");
  const refInput = document.getElementById("refHeightCm");
  if (applyBtn && refInput) {
    applyBtn.addEventListener("click", () => {
      const val = parseFloat(refInput.value);
      if (Number.isFinite(val) && val >= BODY_SCALE_BETA.REF_HEIGHT_MIN_CM && val <= BODY_SCALE_BETA.REF_HEIGHT_MAX_CM) {
        bodyScaleBetaState.refHeightCm = val;
        // 즉시 클라이언트 선계산
        _recomputeClientScale();
        if (bsUI.warning) bsUI.warning.textContent = `키 ${val} cm 적용 — scale_source: user_input`;
      } else {
        if (bsUI.warning) bsUI.warning.textContent = `유효 범위(${BODY_SCALE_BETA.REF_HEIGHT_MIN_CM}~${BODY_SCALE_BETA.REF_HEIGHT_MAX_CM} cm)의 숫자를 입력해 주세요.`;
      }
    });
  }

  // 체중(kg) 입력
  const weightInput = document.getElementById("weightKg");
  if (weightInput) {
    weightInput.addEventListener("change", () => {
      const val = parseFloat(weightInput.value);
      if (Number.isFinite(val) && val >= BODY_SCALE_BETA.WEIGHT_MIN_KG && val <= BODY_SCALE_BETA.WEIGHT_MAX_KG) {
        bodyScaleBetaState.weightKg = val;
      } else {
        bodyScaleBetaState.weightKg = null;
      }
    });
  }

  // 지금 측정 버튼 (Mode A)
  const measureBtn = document.getElementById("measureNowButton");
  if (measureBtn) {
    measureBtn.addEventListener("click", () => {
      triggerBodyScaleMeasurement("MANUAL_BUTTON", "live");
    });
  }
  if (bsUI.resetStepFlowButton) {
    bsUI.resetStepFlowButton.addEventListener("click", () => {
      resetFrontSideCaptureFlow(true);
    });
  }

  // 사진으로 측정 버튼 (Mode B)
  const measurePhotoBtn = document.getElementById("measurePhotoBtn");
  const photoInputFront = document.getElementById("photoInputFront");
  const photoInputSide = document.getElementById("photoInputSide");
  if (measurePhotoBtn && photoInputFront && photoInputSide) {
    measurePhotoBtn.addEventListener("click", () => {
      if (
        photoInputFront.files &&
        photoInputFront.files.length > 0 &&
        photoInputSide.files &&
        photoInputSide.files.length > 0
      ) {
        const refCm = bodyScaleBetaState.refHeightCm;
        const weightKg = bodyScaleBetaState.weightKg;
        if (!refCm) {
          if (bsUI.warning) bsUI.warning.textContent = "사진 측정에는 키(cm) 입력이 필요합니다.";
          return;
        }
        measureFromUploadedPhoto(photoInputFront.files[0], photoInputSide.files[0], refCm, weightKg);
      } else {
        if (bsUI.warning) bsUI.warning.textContent = "정면/측면 사진을 모두 선택해 주세요.";
      }
    });
  }

  // 모드 탭 전환
  const tabLive = document.getElementById("tabLive");
  const tabPhoto = document.getElementById("tabPhoto");
  const modeA = document.getElementById("modeA");
  const modeB = document.getElementById("modeB");

  if (tabLive && tabPhoto && modeA && modeB) {
    tabLive.addEventListener("click", () => {
      tabLive.classList.add("tab-btn--active");
      tabPhoto.classList.remove("tab-btn--active");
      modeA.hidden = false;
      modeB.hidden = true;
      bodyScaleBetaState.activeMode = "live";
      resetFrontSideCaptureFlow(false);
    });
    tabPhoto.addEventListener("click", () => {
      tabPhoto.classList.add("tab-btn--active");
      tabLive.classList.remove("tab-btn--active");
      modeA.hidden = true;
      modeB.hidden = false;
      bodyScaleBetaState.activeMode = "photo";
    });
  }

  // 사진 파일 미리보기
  if (photoInputFront) {
    photoInputFront.addEventListener("change", () => {
      const canvas = document.getElementById("photoPreviewCanvas");
      if (!canvas || !photoInputFront.files || !photoInputFront.files.length) return;
      const ctx = canvas.getContext("2d");
      const img = new Image();
      img.onload = () => {
        canvas.width = Math.min(img.width, 480);
        canvas.height = Math.round((img.height / img.width) * canvas.width);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      img.src = URL.createObjectURL(photoInputFront.files[0]);
    });
  }

  // 품질 게이트 통과 시 Mode A 자동 측정
  window.addEventListener("quality-gate-pass", () => {
    // front/side 2-step flow는 사용자의 명시적 캡처를 우선한다.
    if (bodyScaleBetaState.activeMode === "live" && bsUI.warning) {
      bsUI.warning.textContent = "정면/측면 단계별로 '캡처'를 눌러 측정을 진행해 주세요.";
    }
  });
  updateGuideTrackingMode(runtime.quality);
  updateCaptureStepUI();
}

function computeLandmarkDistancePx(landmarks, landmarkPair, frameWidth, frameHeight) {
  if (
    !Array.isArray(landmarks) ||
    !Array.isArray(landmarkPair) ||
    landmarkPair.length !== 2 ||
    !Number.isFinite(frameWidth) ||
    !Number.isFinite(frameHeight) ||
    frameWidth <= 0 ||
    frameHeight <= 0
  ) {
    return null;
  }

  const leftLm = landmarks[landmarkPair[0]];
  const rightLm = landmarks[landmarkPair[1]];
  if (!leftLm || !rightLm) return null;
  if (
    typeof leftLm.x !== "number" ||
    typeof leftLm.y !== "number" ||
    typeof rightLm.x !== "number" ||
    typeof rightLm.y !== "number"
  ) {
    return null;
  }

  const dx = (rightLm.x - leftLm.x) * frameWidth;
  const dy = (rightLm.y - leftLm.y) * frameHeight;
  const dist = Math.hypot(dx, dy);
  return Number.isFinite(dist) ? dist : null;
}

function isLandmarkReliable(landmark, minConfidence = POSE_THRESHOLDS.minPairConfidence) {
  return getLandmarkConfidence(landmark) >= minConfidence;
}

function computeMidpointDistancePx(
  landmarks,
  startPair,
  endPair,
  frameWidth,
  frameHeight,
) {
  if (
    !Array.isArray(landmarks) ||
    !Array.isArray(startPair) ||
    !Array.isArray(endPair) ||
    startPair.length !== 2 ||
    endPair.length !== 2 ||
    !Number.isFinite(frameWidth) ||
    !Number.isFinite(frameHeight) ||
    frameWidth <= 0 ||
    frameHeight <= 0
  ) {
    return null;
  }
  const s0 = landmarks[startPair[0]];
  const s1 = landmarks[startPair[1]];
  const e0 = landmarks[endPair[0]];
  const e1 = landmarks[endPair[1]];
  if (!s0 || !s1 || !e0 || !e1) return null;
  if (
    typeof s0.x !== "number" || typeof s0.y !== "number" ||
    typeof s1.x !== "number" || typeof s1.y !== "number" ||
    typeof e0.x !== "number" || typeof e0.y !== "number" ||
    typeof e1.x !== "number" || typeof e1.y !== "number"
  ) {
    return null;
  }

  const startX = ((s0.x + s1.x) / 2.0) * frameWidth;
  const startY = ((s0.y + s1.y) / 2.0) * frameHeight;
  const endX = ((e0.x + e1.x) / 2.0) * frameWidth;
  const endY = ((e0.y + e1.y) / 2.0) * frameHeight;
  const dist = Math.hypot(endX - startX, endY - startY);
  return Number.isFinite(dist) ? dist : null;
}

function estimateClothingOutlineFromLandmarks(landmarks, frameWidth, frameHeight) {
  if (!Array.isArray(landmarks) || frameWidth <= 0 || frameHeight <= 0) {
    return {
      shoulderOutlinePx: null,
      inseamOutlinePx: null,
      outlineConfidence: 0,
    };
  }
  const shoulderPx = computeLandmarkDistancePx(
    landmarks,
    BODY_SCALE_BETA.SHOULDER_LANDMARKS,
    frameWidth,
    frameHeight,
  );
  const inseamLeftPx = computeLandmarkDistancePx(
    landmarks,
    [BODY_SCALE_BETA.LEFT_HIP, BODY_SCALE_BETA.LEFT_ANKLE],
    frameWidth,
    frameHeight,
  );
  const inseamRightPx = computeLandmarkDistancePx(
    landmarks,
    [BODY_SCALE_BETA.RIGHT_HIP, BODY_SCALE_BETA.RIGHT_ANKLE],
    frameWidth,
    frameHeight,
  );
  const ankleReliable =
    isLandmarkReliable(landmarks[BODY_SCALE_BETA.LEFT_ANKLE]) ||
    isLandmarkReliable(landmarks[BODY_SCALE_BETA.RIGHT_ANKLE]);
  const hipReliable =
    isLandmarkReliable(landmarks[BODY_SCALE_BETA.LEFT_HIP]) ||
    isLandmarkReliable(landmarks[BODY_SCALE_BETA.RIGHT_HIP]);
  const shoulderReliable =
    isLandmarkReliable(landmarks[BODY_SCALE_BETA.LEFT_SHOULDER]) &&
    isLandmarkReliable(landmarks[BODY_SCALE_BETA.RIGHT_SHOULDER]);

  const baseInseamPx = Number.isFinite(inseamLeftPx) && Number.isFinite(inseamRightPx)
    ? (inseamLeftPx + inseamRightPx) / 2.0
    : (inseamLeftPx || inseamRightPx || null);
  const shoulderOutlinePx = Number.isFinite(shoulderPx) ? shoulderPx * 1.08 : null;
  const inseamOutlinePx = Number.isFinite(baseInseamPx) ? baseInseamPx * 1.04 : null;
  const outlineConfidence = clamp01(
    (shoulderReliable ? 0.4 : 0.1) +
    (hipReliable ? 0.3 : 0.1) +
    (ankleReliable ? 0.3 : 0.1),
  );
  return {
    shoulderOutlinePx: shoulderOutlinePx !== null ? Math.round(shoulderOutlinePx * 100) / 100 : null,
    inseamOutlinePx: inseamOutlinePx !== null ? Math.round(inseamOutlinePx * 100) / 100 : null,
    outlineConfidence,
  };
}

// ── Silhouette width extraction from segmentation mask ────────────────
/**
 * Extract body silhouette width at a specific Y coordinate.
 * Scans a horizontal band of `bandHeight` rows, finds leftmost/rightmost
 * body pixels (above threshold), returns the width in pixels.
 */
function extractSilhouetteWidthAtY(maskData, maskW, maskH, targetY, bandHeight, threshold) {
  if (!maskData || maskW <= 0 || maskH <= 0) return null;
  bandHeight = bandHeight || 5;
  threshold = threshold != null ? threshold : 0.5;

  const yCenter = Math.round(targetY);
  const halfBand = Math.floor(bandHeight / 2);
  const yStart = Math.max(0, yCenter - halfBand);
  const yEnd = Math.min(maskH - 1, yCenter + halfBand);

  let leftSum = 0;
  let rightSum = 0;
  let rowCount = 0;

  for (let y = yStart; y <= yEnd; y++) {
    let rowLeft = -1;
    let rowRight = -1;
    const rowOffset = y * maskW;
    for (let x = 0; x < maskW; x++) {
      if (maskData[rowOffset + x] >= threshold) {
        if (rowLeft < 0) rowLeft = x;
        rowRight = x;
      }
    }
    if (rowLeft >= 0 && rowRight > rowLeft) {
      leftSum += rowLeft;
      rightSum += rowRight;
      rowCount++;
    }
  }

  if (rowCount === 0) return null;
  const avgLeft = leftSum / rowCount;
  const avgRight = rightSum / rowCount;
  return avgRight - avgLeft;
}

/**
 * Extract silhouette widths at shoulder, chest, waist, hip heights.
 * Y coordinates are derived from landmark positions.
 */
function extractAllSilhouetteWidths(maskData, maskW, maskH, landmarks) {
  if (!maskData || !landmarks || landmarks.length < 33) {
    return { shoulder: null, chest: null, waist: null, hip: null };
  }

  const lm11 = landmarks[BODY_SCALE_BETA.LEFT_SHOULDER];
  const lm12 = landmarks[BODY_SCALE_BETA.RIGHT_SHOULDER];
  const lm23 = landmarks[BODY_SCALE_BETA.LEFT_HIP];
  const lm24 = landmarks[BODY_SCALE_BETA.RIGHT_HIP];
  const lm25 = landmarks[BODY_SCALE_BETA.LEFT_KNEE];
  const lm26 = landmarks[BODY_SCALE_BETA.RIGHT_KNEE];

  if (!lm11 || !lm12 || !lm23 || !lm24) {
    return { shoulder: null, chest: null, waist: null, hip: null };
  }

  // Landmark y values are normalized [0,1], convert to mask pixel Y
  const shoulderY = ((lm11.y + lm12.y) / 2) * maskH;
  const waistY = ((lm23.y + lm24.y) / 2) * maskH;
  const chestY = shoulderY + (waistY - shoulderY) * 0.40;

  let hipY = null;
  if (lm25 && lm26) {
    const kneeY = ((lm25.y + lm26.y) / 2) * maskH;
    hipY = waistY + (kneeY - waistY) * 0.20;
  }

  return {
    shoulder: extractSilhouetteWidthAtY(maskData, maskW, maskH, shoulderY, 5, 0.5),
    chest: extractSilhouetteWidthAtY(maskData, maskW, maskH, chestY, 5, 0.5),
    waist: extractSilhouetteWidthAtY(maskData, maskW, maskH, waistY, 5, 0.5),
    hip: hipY !== null
      ? extractSilhouetteWidthAtY(maskData, maskW, maskH, hipY, 5, 0.5)
      : null,
  };
}

function buildClothingOutlinePoints(landmarks) {
  if (!Array.isArray(landmarks)) return null;
  const leftShoulder = landmarks[BODY_SCALE_BETA.LEFT_SHOULDER];
  const rightShoulder = landmarks[BODY_SCALE_BETA.RIGHT_SHOULDER];
  const leftHip = landmarks[BODY_SCALE_BETA.LEFT_HIP];
  const rightHip = landmarks[BODY_SCALE_BETA.RIGHT_HIP];
  const leftAnkle = landmarks[BODY_SCALE_BETA.LEFT_ANKLE];
  const rightAnkle = landmarks[BODY_SCALE_BETA.RIGHT_ANKLE];
  if (
    !leftShoulder || !rightShoulder || !leftHip || !rightHip || !leftAnkle || !rightAnkle
    || typeof leftShoulder.x !== "number" || typeof leftShoulder.y !== "number"
    || typeof rightShoulder.x !== "number" || typeof rightShoulder.y !== "number"
    || typeof leftHip.x !== "number" || typeof leftHip.y !== "number"
    || typeof rightHip.x !== "number" || typeof rightHip.y !== "number"
    || typeof leftAnkle.x !== "number" || typeof leftAnkle.y !== "number"
    || typeof rightAnkle.x !== "number" || typeof rightAnkle.y !== "number"
  ) {
    return null;
  }
  const shoulderOffset = Math.abs(rightShoulder.x - leftShoulder.x) * 0.07;
  const leftShoulderOuter = {
    x: Math.max(0, leftShoulder.x - shoulderOffset),
    y: leftShoulder.y,
  };
  const rightShoulderOuter = {
    x: Math.min(1, rightShoulder.x + shoulderOffset),
    y: rightShoulder.y,
  };
  const innerHipX = (leftHip.x + rightHip.x) / 2;
  const innerAnkleX = (leftAnkle.x + rightAnkle.x) / 2;
  const innerInseamTop = {
    x: innerHipX,
    y: (leftHip.y + rightHip.y) / 2,
  };
  const innerInseamBottom = {
    x: innerAnkleX,
    y: Math.min(1, (leftAnkle.y + rightAnkle.y) / 2),
  };
  return {
    leftShoulderOuter,
    rightShoulderOuter,
    innerInseamTop,
    innerInseamBottom,
  };
}

function toRenderablePoint(landmark, worldLandmark = null) {
  if (!landmark || typeof landmark.x !== "number" || typeof landmark.y !== "number") {
    return null;
  }
  const worldZ = worldLandmark && typeof worldLandmark.z === "number" ? worldLandmark.z : null;
  const localZ = typeof landmark.z === "number" ? landmark.z : null;
  const depthZ = worldZ !== null ? worldZ : localZ;
  return {
    x: landmark.x,
    y: landmark.y,
    z: depthZ,
    confidence: getLandmarkConfidence(landmark),
  };
}

function midpointPoint(a, b) {
  if (!a || !b) return null;
  if (
    typeof a.x !== "number" || typeof a.y !== "number" ||
    typeof b.x !== "number" || typeof b.y !== "number"
  ) {
    return null;
  }
  const aZ = typeof a.z === "number" ? a.z : null;
  const bZ = typeof b.z === "number" ? b.z : null;
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    z: aZ !== null && bZ !== null ? (aZ + bZ) / 2 : (aZ ?? bZ),
    confidence: ((a.confidence || 0) + (b.confidence || 0)) / 2,
  };
}

function lerpPoint(a, b, t) {
  if (!a || !b) return null;
  if (
    typeof a.x !== "number" || typeof a.y !== "number" ||
    typeof b.x !== "number" || typeof b.y !== "number"
  ) {
    return null;
  }
  const alpha = clamp01(t);
  const aZ = typeof a.z === "number" ? a.z : null;
  const bZ = typeof b.z === "number" ? b.z : null;
  return {
    x: a.x + (b.x - a.x) * alpha,
    y: a.y + (b.y - a.y) * alpha,
    z: aZ !== null && bZ !== null ? (aZ + (bZ - aZ) * alpha) : (aZ ?? bZ),
    confidence: (a.confidence || 0) * (1 - alpha) + (b.confidence || 0) * alpha,
  };
}

function pickBestBodyAnchor(landmarks, worldLandmarks, leftIdx, rightIdx) {
  const left = toRenderablePoint(
    landmarks[leftIdx],
    Array.isArray(worldLandmarks) ? worldLandmarks[leftIdx] : null,
  );
  const right = toRenderablePoint(
    landmarks[rightIdx],
    Array.isArray(worldLandmarks) ? worldLandmarks[rightIdx] : null,
  );
  if (left && right) {
    return midpointPoint(left, right);
  }
  if (!left) return right;
  if (!right) return left;
  return (left.confidence || 0) >= (right.confidence || 0) ? left : right;
}

function buildVirtualSpinePoints(landmarks, worldLandmarks) {
  if (!Array.isArray(landmarks)) return null;
  const shoulderAnchor = pickBestBodyAnchor(landmarks, worldLandmarks, 11, 12);
  const hipAnchor = pickBestBodyAnchor(landmarks, worldLandmarks, 23, 24);
  if (!shoulderAnchor || !hipAnchor) return null;

  const headPoint = toRenderablePoint(
    landmarks[BODY_SCALE_BETA.HEAD_LANDMARK],
    Array.isArray(worldLandmarks) ? worldLandmarks[BODY_SCALE_BETA.HEAD_LANDMARK] : null,
  );
  const neckMid = headPoint ? lerpPoint(shoulderAnchor, headPoint, 0.35) : shoulderAnchor;
  const chestMid = lerpPoint(shoulderAnchor, hipAnchor, 0.33);
  const spineMid = lerpPoint(shoulderAnchor, hipAnchor, 0.66);
  const pelvisMid = hipAnchor;
  if (!neckMid || !chestMid || !spineMid || !pelvisMid) {
    return null;
  }

  return {
    shoulderAnchor,
    hipAnchor,
    neckMid,
    chestMid,
    spineMid,
    pelvisMid,
  };
}

function computeSpineAxisStability(spinePoints) {
  if (!spinePoints || !spinePoints.chestMid || !spinePoints.pelvisMid) {
    return 0;
  }
  const top = spinePoints.chestMid;
  const bottom = spinePoints.pelvisMid;
  const dx = Math.abs(top.x - bottom.x);
  const dy = Math.abs(top.y - bottom.y);
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || dy <= 0.02) {
    return 0;
  }
  const tiltRatio = dx / dy;
  return clamp01(1 - (tiltRatio / 0.8));
}

function computeWorldLandmarkCoverage(worldLandmarks) {
  if (!Array.isArray(worldLandmarks) || REQUIRED_JOINT_INDEXES.length === 0) {
    return 0;
  }
  let validCount = 0;
  REQUIRED_JOINT_INDEXES.forEach((idx) => {
    const lm = worldLandmarks[idx];
    if (!lm) return;
    if (
      Number.isFinite(lm.x) &&
      Number.isFinite(lm.y) &&
      Number.isFinite(lm.z)
    ) {
      validCount += 1;
    }
  });
  return clamp01(validCount / REQUIRED_JOINT_INDEXES.length);
}

function renderBodyScaleDimensionMetrics(meas) {
  const est = meas && meas.estimate ? meas.estimate : null;
  const shoulderWidth = est && est.shoulder_width_cm !== null && est.shoulder_width_cm !== undefined
    ? `${est.shoulder_width_cm} cm`
    : "- cm";
  const waistWidth = est && est.waist_width_cm !== null && est.waist_width_cm !== undefined
    ? `${est.waist_width_cm} cm`
    : "- cm";
  const shoulderCirc = est && est.shoulder_circumference_cm !== null && est.shoulder_circumference_cm !== undefined
    ? `${est.shoulder_circumference_cm} cm`
    : "- cm";
  const waistCirc = est && est.waist_circumference_cm !== null && est.waist_circumference_cm !== undefined
    ? `${est.waist_circumference_cm} cm`
    : "- cm";
  const armLeft = est && est.arm_left_length_cm !== null && est.arm_left_length_cm !== undefined
    ? `${est.arm_left_length_cm} cm`
    : "- cm";
  const armRight = est && est.arm_right_length_cm !== null && est.arm_right_length_cm !== undefined
    ? `${est.arm_right_length_cm} cm`
    : "- cm";
  const legLeft = est && est.leg_left_length_cm !== null && est.leg_left_length_cm !== undefined
    ? `${est.leg_left_length_cm} cm`
    : "- cm";
  const legRight = est && est.leg_right_length_cm !== null && est.leg_right_length_cm !== undefined
    ? `${est.leg_right_length_cm} cm`
    : "- cm";
  const torso = est && est.torso_length_cm !== null && est.torso_length_cm !== undefined
    ? `${est.torso_length_cm} cm`
    : "- cm";
  const inseam = est && est.inseam_length_cm !== null && est.inseam_length_cm !== undefined
    ? `${est.inseam_length_cm} cm`
    : "- cm";

  if (bsUI.shoulderWidth) bsUI.shoulderWidth.textContent = shoulderWidth;
  if (bsUI.waistWidth) bsUI.waistWidth.textContent = waistWidth;
  if (bsUI.shoulderCircumference) bsUI.shoulderCircumference.textContent = shoulderCirc;
  if (bsUI.waistCircumference) bsUI.waistCircumference.textContent = waistCirc;
  if (bsUI.armLengthLeft) bsUI.armLengthLeft.textContent = armLeft;
  if (bsUI.armLengthRight) bsUI.armLengthRight.textContent = armRight;
  if (bsUI.legLengthLeft) bsUI.legLengthLeft.textContent = legLeft;
  if (bsUI.legLengthRight) bsUI.legLengthRight.textContent = legRight;
  if (bsUI.torsoLength) bsUI.torsoLength.textContent = torso;
  if (bsUI.inseamLength) bsUI.inseamLength.textContent = inseam;
}

// ── On-screen measurement result log ──────────────────────────────────
let _measurementLogCounter = 0;

function appendMeasurementResultToScreen(meas, sampleId, mode) {
  const panel = document.getElementById("measurementLogEntries");
  if (!panel) return;
  // Remove placeholder on first entry
  const placeholder = panel.querySelector(".measurement-log-placeholder");
  if (placeholder) placeholder.remove();

  _measurementLogCounter++;
  const est = meas.estimate || {};
  const isPass = meas.status === "pass";
  const ts = new Date().toLocaleTimeString("ko-KR", { hour12: false });

  const fmtCm = (v) => (v !== null && v !== undefined ? `${v}` : "-");

  const entry = document.createElement("div");
  entry.className = `measurement-log-entry ${isPass ? "is-pass" : "is-reject"}`;
  entry.id = `mlog-${sampleId}`;
  entry.innerHTML = `
    <div class="mlog-header">
      <span>#${_measurementLogCounter} [${ts}] ${mode}</span>
      <span class="${isPass ? "mlog-status-pass" : "mlog-status-reject"}">
        ${isPass ? "PASS" : `REJECT (${meas.reject_code || "?"})`}
      </span>
    </div>
    <div class="mlog-grid">
      <div class="mlog-item"><span class="mlog-label">신장</span><span class="mlog-val">${fmtCm(est.height_cm)} cm</span></div>
      <div class="mlog-item"><span class="mlog-label">신뢰도</span><span class="mlog-val">${Math.round((est.confidence || 0) * 100)}%</span></div>
      <div class="mlog-item"><span class="mlog-label">어깨 너비</span><span class="mlog-val">${fmtCm(est.shoulder_width_cm)} cm</span></div>
      <div class="mlog-item"><span class="mlog-label">허리 너비</span><span class="mlog-val">${fmtCm(est.waist_width_cm)} cm</span></div>
      <div class="mlog-item"><span class="mlog-label">어깨 둘레</span><span class="mlog-val">${fmtCm(est.shoulder_circumference_cm)} cm</span></div>
      <div class="mlog-item"><span class="mlog-label">허리 둘레</span><span class="mlog-val">${fmtCm(est.waist_circumference_cm)} cm</span></div>
      <div class="mlog-item"><span class="mlog-label">왼팔</span><span class="mlog-val">${fmtCm(est.arm_left_length_cm)} cm</span></div>
      <div class="mlog-item"><span class="mlog-label">오른팔</span><span class="mlog-val">${fmtCm(est.arm_right_length_cm)} cm</span></div>
      <div class="mlog-item"><span class="mlog-label">왼다리</span><span class="mlog-val">${fmtCm(est.leg_left_length_cm)} cm</span></div>
      <div class="mlog-item"><span class="mlog-label">오른다리</span><span class="mlog-val">${fmtCm(est.leg_right_length_cm)} cm</span></div>
      <div class="mlog-item"><span class="mlog-label">몸통</span><span class="mlog-val">${fmtCm(est.torso_length_cm)} cm</span></div>
      <div class="mlog-item"><span class="mlog-label">인심</span><span class="mlog-val">${fmtCm(est.inseam_length_cm)} cm</span></div>
    </div>
    <div class="mlog-depth" id="mlog-depth-${sampleId}">Depth: 대기 중...</div>
  `;
  panel.prepend(entry);
}

function updateMeasurementLogDepth(sampleId, depthMeta) {
  const depthEl = document.getElementById(`mlog-depth-${sampleId}`);
  if (!depthEl || !depthMeta) return;
  const gate = depthMeta.latency_ms <= BODY_SCALE_BETA.DEPTH_LATENCY_BUDGET_MS ? "PASS" : "OVER";
  depthEl.innerHTML = `
    <span class="mlog-label">Depth</span>
    <span class="mlog-val">${depthMeta.depth_source}</span> |
    <span class="mlog-label">latency</span> <span class="mlog-val">${depthMeta.latency_ms}ms (${gate})</span> |
    <span class="mlog-label">shoulder_depth</span> <span class="mlog-val">${depthMeta.shoulder_depth_cm ?? "-"} cm</span> |
    <span class="mlog-label">waist_depth</span> <span class="mlog-val">${depthMeta.waist_depth_cm ?? "-"} cm</span> |
    <span class="mlog-label">distance</span> <span class="mlog-val">${depthMeta.subject_distance_m ?? "-"} m</span>
  `;
}

function resetFrontSideCaptureFlow(resetMetrics = false) {
  cancelGtAutoCountdown();
  bodyScaleBetaState.captureStep = "front";
  bodyScaleBetaState.frontCapture = null;
  bodyScaleBetaState.sideCapture = null;
  bodyScaleBetaState.qualityGateSnapshot = null;
  bodyScaleBetaState.guideScore = 0;
  bodyScaleBetaState.depthMeta = null;
  bodyScaleBetaState.depthBenchmark.running = false;
  bodyScaleBetaState.depthBenchmark.lastLatencyMs = null;
  bodyScaleBetaState.depthBenchmark.gatePassed = false;
  bodyScaleBetaState.trackingOverlayActive = false;
  bodyScaleBetaState.trackingStartStreak = 0;
  bodyScaleBetaState.trackingLostStreak = 0;
  bodyScaleBetaState.trackingLostMissStreak = 0;
  bodyScaleBetaState.trackingLostInvalidStreak = 0;
  bodyScaleBetaState.trackingLostErrorStreak = 0;
  bodyScaleBetaState.trackingConfidence = 0;
  bodyScaleBetaState.spineAxisStability = 0;
  bodyScaleBetaState.worldLandmarkCoverage = 0;
  bodyScaleBetaState.spine3dConfidence = 0;
  bodyScaleBetaState.spineVirtualPoints = null;
  bodyScaleBetaState.clothingShoulderOutlinePx = null;
  bodyScaleBetaState.clothingInseamOutlinePx = null;
  bodyScaleBetaState.outlineConfidence = 0;
  clearTemporalBuffer();
  syncGuideTrackingVisibilityFromState();
  if (resetMetrics) {
    renderBodyScaleDimensionMetrics(null);
  }
  updateCaptureStepUI();
}

function updateCaptureStepUI() {
  const step = bodyScaleBetaState.captureStep;
  if (bsUI.captureStep) {
    if (step === "front") bsUI.captureStep.textContent = "STEP 1/2 · 정면 캡처";
    else if (step === "side") bsUI.captureStep.textContent = "STEP 2/2 · 측면 캡처";
    else bsUI.captureStep.textContent = "STEP DONE · 측정 완료";
  }
  if (bsUI.stepProgressBar) {
    const width = step === "front" ? 10 : step === "side" ? 55 : 100;
    bsUI.stepProgressBar.style.width = `${width}%`;
  }
  const measureBtn = document.getElementById("measureNowButton");
  if (measureBtn) {
    if (step === "front") measureBtn.textContent = "정면 캡처 (Step 1/2)";
    else if (step === "side") measureBtn.textContent = "측면 캡처 + 측정 (Step 2/2)";
    else measureBtn.textContent = "다시 정면부터 시작";
  }
  setPoseTemplateStep(step);
}

function setPoseTemplateStep(step) {
  if (!bsUI.poseTemplateFront || !bsUI.poseTemplateSide) return;
  const frontActive = step === "front";
  const sideActive = step === "side" || step === "done";
  bsUI.poseTemplateFront.classList.toggle("is-active", frontActive);
  bsUI.poseTemplateSide.classList.toggle("is-active", sideActive);
  if (bsUI.poseTemplateHint) {
    if (step === "side") {
      bsUI.poseTemplateHint.textContent = "측면: 몸을 옆으로 돌리고 팔은 몸통에 가깝게";
    } else if (step === "done") {
      bsUI.poseTemplateHint.textContent = "캡처 완료";
    } else {
      bsUI.poseTemplateHint.textContent = "정면: 대자 형태로 전신을 템플릿에 맞춰 정렬";
    }
  }
}

function setPoseTemplateStatus({ ready }) {
  if (!bsUI.poseTemplateOverlay) return;
  bsUI.poseTemplateOverlay.classList.toggle("is-ready", Boolean(ready));
  bsUI.poseTemplateOverlay.classList.toggle("is-adjust", !ready);
}

function setPoseTemplateVisibility(visible) {
  if (!bsUI.poseTemplateOverlay) return;
  bsUI.poseTemplateOverlay.classList.toggle("is-hidden", !visible);
}

function setTrackingOverlayVisibility(visible) {
  if (!bsUI.guideCanvas) return;
  bsUI.guideCanvas.classList.toggle("is-visible", Boolean(visible));
}

function syncGuideTrackingVisibilityFromState() {
  setPoseTemplateVisibility(!bodyScaleBetaState.trackingOverlayActive);
  setTrackingOverlayVisibility(bodyScaleBetaState.trackingOverlayActive || DEBUG_GUIDE_SKELETON);
}

function updateGuideTrackingMode(quality) {
  if (!quality) return;
  const trackingSignal = Boolean(quality.poseDetected && quality.kpPass);
  const failureReason = quality.poseFailureReason;
  if (trackingSignal) {
    bodyScaleBetaState.trackingStartStreak += 1;
    bodyScaleBetaState.trackingLostStreak = 0;
    bodyScaleBetaState.trackingLostMissStreak = 0;
    bodyScaleBetaState.trackingLostInvalidStreak = 0;
    bodyScaleBetaState.trackingLostErrorStreak = 0;
  } else {
    bodyScaleBetaState.trackingLostStreak += 1;
    bodyScaleBetaState.trackingStartStreak = 0;
    if (failureReason === "RECOVERY_WARMUP") {
      bodyScaleBetaState.trackingLostStreak = Math.max(0, bodyScaleBetaState.trackingLostStreak - 1);
      bodyScaleBetaState.trackingLostMissStreak = Math.max(0, bodyScaleBetaState.trackingLostMissStreak - 1);
      bodyScaleBetaState.trackingLostInvalidStreak = Math.max(0, bodyScaleBetaState.trackingLostInvalidStreak - 1);
      bodyScaleBetaState.trackingLostErrorStreak = Math.max(0, bodyScaleBetaState.trackingLostErrorStreak - 1);
    } else if (failureReason === "NO_LANDMARKS" || failureReason === "LANDMARKER_NOT_READY") {
      bodyScaleBetaState.trackingLostMissStreak += 1;
      bodyScaleBetaState.trackingLostInvalidStreak = Math.max(0, bodyScaleBetaState.trackingLostInvalidStreak - 1);
      bodyScaleBetaState.trackingLostErrorStreak = Math.max(0, bodyScaleBetaState.trackingLostErrorStreak - 1);
    } else if (failureReason === "INVALID_LANDMARKS") {
      bodyScaleBetaState.trackingLostInvalidStreak += 1;
      bodyScaleBetaState.trackingLostMissStreak = Math.max(0, bodyScaleBetaState.trackingLostMissStreak - 1);
      bodyScaleBetaState.trackingLostErrorStreak = Math.max(0, bodyScaleBetaState.trackingLostErrorStreak - 1);
    } else if (failureReason === "DETECT_THROW") {
      bodyScaleBetaState.trackingLostErrorStreak += 1;
      bodyScaleBetaState.trackingLostMissStreak = Math.max(0, bodyScaleBetaState.trackingLostMissStreak - 1);
      bodyScaleBetaState.trackingLostInvalidStreak = Math.max(0, bodyScaleBetaState.trackingLostInvalidStreak - 1);
    } else {
      bodyScaleBetaState.trackingLostMissStreak = Math.max(0, bodyScaleBetaState.trackingLostMissStreak - 1);
      bodyScaleBetaState.trackingLostInvalidStreak = Math.max(0, bodyScaleBetaState.trackingLostInvalidStreak - 1);
      bodyScaleBetaState.trackingLostErrorStreak = Math.max(0, bodyScaleBetaState.trackingLostErrorStreak - 1);
    }
  }

  if (
    !bodyScaleBetaState.trackingOverlayActive &&
    bodyScaleBetaState.trackingStartStreak >= GUIDE_TRACKING_SWITCH_POLICY.trackingStartFrames
  ) {
    bodyScaleBetaState.trackingOverlayActive = true;
  }
  if (
    bodyScaleBetaState.trackingOverlayActive &&
    (
      bodyScaleBetaState.trackingLostStreak >= GUIDE_TRACKING_SWITCH_POLICY.trackingLostFrames ||
      bodyScaleBetaState.trackingLostMissStreak >= GUIDE_TRACKING_SWITCH_POLICY.trackingLostMissFrames ||
      bodyScaleBetaState.trackingLostInvalidStreak >= GUIDE_TRACKING_SWITCH_POLICY.trackingLostInvalidFrames ||
      bodyScaleBetaState.trackingLostErrorStreak >= GUIDE_TRACKING_SWITCH_POLICY.trackingLostErrorFrames
    )
  ) {
    bodyScaleBetaState.trackingOverlayActive = false;
  }

  syncGuideTrackingVisibilityFromState();
}

function drawHybridBodyGuideOverlay(landmarks, worldLandmarks, frameWidth, frameHeight) {
  if (!bsUI.guideCanvas) return;
  const canvas = bsUI.guideCanvas;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  ctx.clearRect(0, 0, w, h);

  // [Silhouette] 실루엣 마스크 오버레이 (emerald, 20% opacity fill)
  const segMask = runtime.pose.latestSegMask;
  if (segMask && segMask.data && segMask.width > 0 && segMask.height > 0) {
    const offscreen = new OffscreenCanvas(segMask.width, segMask.height);
    const offCtx = offscreen.getContext("2d");
    const imgData = offCtx.createImageData(segMask.width, segMask.height);
    const px = imgData.data;
    for (let i = 0, n = segMask.width * segMask.height; i < n; i++) {
      if (segMask.data[i] >= 0.5) {
        const base = i * 4;
        px[base]     = 16;
        px[base + 1] = 185;
        px[base + 2] = 129;
        px[base + 3] = 50;
      }
    }
    offCtx.putImageData(imgData, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(offscreen, 0, 0, w, h);
    ctx.restore();
  }

  if (!Array.isArray(landmarks)) return;
  const spinePoints = buildVirtualSpinePoints(landmarks, worldLandmarks);
  const clothingOutlinePoints = buildClothingOutlinePoints(landmarks);

  // 실루엣 마스크가 활성 상태면 핵심 6개 관절 점만 표시 (오버레이 간소화)
  const silhouetteActive = segMask && segMask.data && segMask.width > 0;
  const activeDotIndexes = silhouetteActive
    ? [11, 12, 23, 24, 27, 28]  // 어깨2 + 고관절2 + 발목2
    : ACTIVE_TRACKING_DOT_INDEXES;

  const depthSamples = [];
  activeDotIndexes.forEach((idx) => {
    const point = toRenderablePoint(
      landmarks[idx],
      Array.isArray(worldLandmarks) ? worldLandmarks[idx] : null,
    );
    if (point && typeof point.z === "number" && Number.isFinite(point.z)) {
      depthSamples.push(point.z);
    }
  });
  if (spinePoints) {
    [spinePoints.neckMid, spinePoints.chestMid, spinePoints.spineMid, spinePoints.pelvisMid]
      .forEach((point) => {
        if (point && typeof point.z === "number" && Number.isFinite(point.z)) {
          depthSamples.push(point.z);
        }
      });
  }

  if (clothingOutlinePoints) {
    ctx.strokeStyle = "rgba(245,158,11,0.88)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(clothingOutlinePoints.leftShoulderOuter.x * w, clothingOutlinePoints.leftShoulderOuter.y * h);
    ctx.lineTo(clothingOutlinePoints.rightShoulderOuter.x * w, clothingOutlinePoints.rightShoulderOuter.y * h);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(clothingOutlinePoints.innerInseamTop.x * w, clothingOutlinePoints.innerInseamTop.y * h);
    ctx.lineTo(clothingOutlinePoints.innerInseamBottom.x * w, clothingOutlinePoints.innerInseamBottom.y * h);
    ctx.stroke();
  }
  const depthMin = depthSamples.length ? Math.min(...depthSamples) : null;
  const depthMax = depthSamples.length ? Math.max(...depthSamples) : null;
  const depthSpread = depthMin !== null && depthMax !== null ? Math.abs(depthMax - depthMin) : 0;

  const depthStyle = (z, baseRadius = 2.4) => {
    if (!Number.isFinite(z) || !Number.isFinite(depthSpread) || depthSpread < 1e-5) {
      return { radius: baseRadius, alpha: 0.9 };
    }
    const normalized = clamp01((z - depthMin) / depthSpread);
    const nearFactor = 1 - normalized;
    return {
      radius: baseRadius + nearFactor * 1.7,
      alpha: 0.5 + nearFactor * 0.45,
    };
  };

  const pairs = [
    [BODY_SCALE_BETA.LEFT_SHOULDER, BODY_SCALE_BETA.RIGHT_SHOULDER],
    [BODY_SCALE_BETA.LEFT_HIP, BODY_SCALE_BETA.RIGHT_HIP],
    [BODY_SCALE_BETA.LEFT_SHOULDER, BODY_SCALE_BETA.LEFT_ELBOW],
    [BODY_SCALE_BETA.LEFT_ELBOW, BODY_SCALE_BETA.LEFT_WRIST],
    [BODY_SCALE_BETA.RIGHT_SHOULDER, BODY_SCALE_BETA.RIGHT_ELBOW],
    [BODY_SCALE_BETA.RIGHT_ELBOW, BODY_SCALE_BETA.RIGHT_WRIST],
    [BODY_SCALE_BETA.LEFT_HIP, BODY_SCALE_BETA.LEFT_KNEE],
    [BODY_SCALE_BETA.LEFT_KNEE, BODY_SCALE_BETA.LEFT_ANKLE],
    [BODY_SCALE_BETA.RIGHT_HIP, BODY_SCALE_BETA.RIGHT_KNEE],
    [BODY_SCALE_BETA.RIGHT_KNEE, BODY_SCALE_BETA.RIGHT_ANKLE],
  ];
  ctx.save();
  ctx.strokeStyle = "rgba(16,185,129,0.82)";
  ctx.lineWidth = 1.8;
  pairs.forEach(([a, b]) => {
    const la = landmarks[a];
    const lb = landmarks[b];
    if (!la || !lb) return;
    if (typeof la.x !== "number" || typeof la.y !== "number") return;
    if (typeof lb.x !== "number" || typeof lb.y !== "number") return;
    ctx.beginPath();
    ctx.moveTo(la.x * w, la.y * h);
    ctx.lineTo(lb.x * w, lb.y * h);
    ctx.stroke();
  });

  if (spinePoints) {
    const orderedSpinePoints = [
      spinePoints.neckMid,
      spinePoints.chestMid,
      spinePoints.spineMid,
      spinePoints.pelvisMid,
    ];
    ctx.strokeStyle = "rgba(56,189,248,0.88)";
    ctx.lineWidth = 2.2;
    for (let i = 0; i < orderedSpinePoints.length - 1; i += 1) {
      const from = orderedSpinePoints[i];
      const to = orderedSpinePoints[i + 1];
      if (!from || !to) continue;
      ctx.beginPath();
      ctx.moveTo(from.x * w, from.y * h);
      ctx.lineTo(to.x * w, to.y * h);
      ctx.stroke();
    }
  }

  activeDotIndexes.forEach((idx) => {
    const point = toRenderablePoint(
      landmarks[idx],
      Array.isArray(worldLandmarks) ? worldLandmarks[idx] : null,
    );
    if (!point) return;
    const style = depthStyle(point.z, 2.35);
    ctx.fillStyle = `rgba(16,185,129,${style.alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(point.x * w, point.y * h, style.radius, 0, Math.PI * 2);
    ctx.fill();
  });

  if (spinePoints) {
    const spineNodes = [spinePoints.neckMid, spinePoints.chestMid, spinePoints.spineMid, spinePoints.pelvisMid];
    spineNodes.forEach((point) => {
      if (!point) return;
      const style = depthStyle(point.z, 3.1);
      ctx.fillStyle = `rgba(59,130,246,${Math.max(0.6, style.alpha).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(point.x * w, point.y * h, style.radius, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  if (clothingOutlinePoints) {
    ctx.fillStyle = "rgba(245,158,11,0.95)";
    [
      clothingOutlinePoints.leftShoulderOuter,
      clothingOutlinePoints.rightShoulderOuter,
      clothingOutlinePoints.innerInseamTop,
      clothingOutlinePoints.innerInseamBottom,
    ].forEach((point) => {
      ctx.beginPath();
      ctx.arc(point.x * w, point.y * h, 2.8, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  ctx.restore();

  // [Silhouette] 측정 밴드 수평선 — 어깨/허리 높이에 주황색 점선
  const lm11 = landmarks[BODY_SCALE_BETA.LEFT_SHOULDER];
  const lm12 = landmarks[BODY_SCALE_BETA.RIGHT_SHOULDER];
  const lm23 = landmarks[BODY_SCALE_BETA.LEFT_HIP];
  const lm24 = landmarks[BODY_SCALE_BETA.RIGHT_HIP];
  const hasSilhouette = bodyScaleBetaState && bodyScaleBetaState.silhouetteShoulderPx != null;
  if (hasSilhouette && lm11 && lm12 && lm23 && lm24) {
    const shoulderY = ((lm11.y + lm12.y) / 2) * h;
    const waistY    = ((lm23.y + lm24.y) / 2) * h;
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = "rgba(245,158,11,0.85)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, shoulderY);
    ctx.lineTo(w, shoulderY);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, waistY);
    ctx.lineTo(w, waistY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
}

function clearHybridBodyGuideOverlay() {
  if (!bsUI.guideCanvas) return;
  const ctx = bsUI.guideCanvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, bsUI.guideCanvas.width, bsUI.guideCanvas.height);
}

function resetBodyScaleBetaTrackingState(resetMetrics = false, preserveCaptureStep = false) {
  if (!preserveCaptureStep && bodyScaleBetaState.captureStep !== "done") {
    resetFrontSideCaptureFlow(false);
  }
  bodyScaleBetaState.headYRatio = null;
  bodyScaleBetaState.footYRatio = null;
  bodyScaleBetaState.pixelHeightPx = null;
  bodyScaleBetaState.shoulderDistPx = null;
  bodyScaleBetaState.waistDistPx = null;
  bodyScaleBetaState.upperArmLeftPx = null;
  bodyScaleBetaState.upperArmRightPx = null;
  bodyScaleBetaState.forearmLeftPx = null;
  bodyScaleBetaState.forearmRightPx = null;
  bodyScaleBetaState.thighLeftPx = null;
  bodyScaleBetaState.thighRightPx = null;
  bodyScaleBetaState.lowerLegLeftPx = null;
  bodyScaleBetaState.lowerLegRightPx = null;
  bodyScaleBetaState.torsoLeftPx = null;
  bodyScaleBetaState.torsoRightPx = null;
  bodyScaleBetaState.torsoCenterPx = null;
  bodyScaleBetaState.inseamLeftPx = null;
  bodyScaleBetaState.inseamRightPx = null;
  bodyScaleBetaState.stableFrames = 0;
  bodyScaleBetaState.headInBand = false;
  bodyScaleBetaState.footInBand = false;
  bodyScaleBetaState.bodySpanOk = false;
  bodyScaleBetaState.sideShoulderRatio = null;
  bodyScaleBetaState.sideHipRatio = null;
  bodyScaleBetaState.framingReady = false;
  bodyScaleBetaState.trackingStartStreak = 0;
  bodyScaleBetaState.trackingLostStreak = 0;
  bodyScaleBetaState.trackingLostMissStreak = 0;
  bodyScaleBetaState.trackingLostInvalidStreak = 0;
  bodyScaleBetaState.trackingLostErrorStreak = 0;
  bodyScaleBetaState.worldHeightCm = null;
  bodyScaleBetaState.cachedWorldLandmarks = null;
  bodyScaleBetaState.cachedNormLandmarks = null;
  bodyScaleBetaState.lastLandmarkTsMs = null;
  bodyScaleBetaState.sideProfileOk = false;
  bodyScaleBetaState.trackingConfidence = 0;
  bodyScaleBetaState.spineAxisStability = 0;
  bodyScaleBetaState.worldLandmarkCoverage = 0;
  bodyScaleBetaState.spine3dConfidence = 0;
  bodyScaleBetaState.spineVirtualPoints = null;
  bodyScaleBetaState.clothingShoulderOutlinePx = null;
  bodyScaleBetaState.clothingInseamOutlinePx = null;
  bodyScaleBetaState.outlineConfidence = 0;
  bodyScaleBetaState.qualityGateSnapshot = null;
  clearTemporalBuffer();
  clearHybridBodyGuideOverlay();
  if (resetMetrics) {
    renderBodyScaleDimensionMetrics(null);
    if (bsUI.heightCm) bsUI.heightCm.textContent = "- cm";
    if (bsUI.confidence) bsUI.confidence.textContent = "-";
    if (bsUI.measureStatus) bsUI.measureStatus.textContent = "-";
  }
  updateBodyScaleBetaUI();
}

/**
 * Extract head/foot landmarks from the current MediaPipe pose result.
 * Called once per frame inside the capture loop.
 *
 * @param {Array} landmarks       - raw normalized-coord landmarks (0..1)
 * @param {number} videoWidth
 * @param {number} videoHeight
 * @param {Array|null} worldLandmarks - world-coord landmarks (meters, hip-centred) or null
 */
function updateBodyScaleBetaFromLandmarks(landmarks, videoWidth, videoHeight, worldLandmarks) {
  if (!landmarks || !Array.isArray(landmarks) || !videoHeight || !videoWidth) return;

  // キャッシュ world landmarks for Path B
  bodyScaleBetaState.cachedWorldLandmarks = worldLandmarks || null;
  bodyScaleBetaState.cachedNormLandmarks = landmarks;
  const headLm = landmarks[BODY_SCALE_BETA.HEAD_LANDMARK];
  const footLms = BODY_SCALE_BETA.FOOT_LANDMARKS.map((i) => landmarks[i]).filter(Boolean);

  const captureStep = bodyScaleBetaState.captureStep;

  if (!headLm || footLms.length === 0) {
    bodyScaleBetaState.framingReady = false;
    bodyScaleBetaState.stableFrames = Math.max(0, bodyScaleBetaState.stableFrames - 1);
    updateBodyScaleBetaUI();
    return;
  }

  const footYRatio = Math.max(...footLms.map((lm) => (typeof lm.y === "number" ? lm.y : 0)));
  const headYRatio = typeof headLm.y === "number" ? headLm.y : 0;
  const pixelHeightPx = (footYRatio - headYRatio) * videoHeight;

  bodyScaleBetaState.headYRatio = headYRatio;
  bodyScaleBetaState.footYRatio = footYRatio;
  bodyScaleBetaState.pixelHeightPx = pixelHeightPx > 0 ? pixelHeightPx : null;
  bodyScaleBetaState.shoulderDistPx = computeLandmarkDistancePx(
    landmarks,
    BODY_SCALE_BETA.SHOULDER_LANDMARKS,
    videoWidth,
    videoHeight,
  );
  bodyScaleBetaState.waistDistPx = computeLandmarkDistancePx(
    landmarks,
    BODY_SCALE_BETA.HIP_LANDMARKS,
    videoWidth,
    videoHeight,
  );
  bodyScaleBetaState.upperArmLeftPx = computeLandmarkDistancePx(
    landmarks,
    [BODY_SCALE_BETA.LEFT_SHOULDER, BODY_SCALE_BETA.LEFT_ELBOW],
    videoWidth,
    videoHeight,
  );
  bodyScaleBetaState.upperArmRightPx = computeLandmarkDistancePx(
    landmarks,
    [BODY_SCALE_BETA.RIGHT_SHOULDER, BODY_SCALE_BETA.RIGHT_ELBOW],
    videoWidth,
    videoHeight,
  );
  bodyScaleBetaState.forearmLeftPx = computeLandmarkDistancePx(
    landmarks,
    [BODY_SCALE_BETA.LEFT_ELBOW, BODY_SCALE_BETA.LEFT_WRIST],
    videoWidth,
    videoHeight,
  );
  bodyScaleBetaState.forearmRightPx = computeLandmarkDistancePx(
    landmarks,
    [BODY_SCALE_BETA.RIGHT_ELBOW, BODY_SCALE_BETA.RIGHT_WRIST],
    videoWidth,
    videoHeight,
  );
  bodyScaleBetaState.thighLeftPx = computeLandmarkDistancePx(
    landmarks,
    [BODY_SCALE_BETA.LEFT_HIP, BODY_SCALE_BETA.LEFT_KNEE],
    videoWidth,
    videoHeight,
  );
  bodyScaleBetaState.thighRightPx = computeLandmarkDistancePx(
    landmarks,
    [BODY_SCALE_BETA.RIGHT_HIP, BODY_SCALE_BETA.RIGHT_KNEE],
    videoWidth,
    videoHeight,
  );
  bodyScaleBetaState.lowerLegLeftPx = computeLandmarkDistancePx(
    landmarks,
    [BODY_SCALE_BETA.LEFT_KNEE, BODY_SCALE_BETA.LEFT_ANKLE],
    videoWidth,
    videoHeight,
  );
  bodyScaleBetaState.lowerLegRightPx = computeLandmarkDistancePx(
    landmarks,
    [BODY_SCALE_BETA.RIGHT_KNEE, BODY_SCALE_BETA.RIGHT_ANKLE],
    videoWidth,
    videoHeight,
  );
  bodyScaleBetaState.torsoLeftPx = computeLandmarkDistancePx(
    landmarks,
    [BODY_SCALE_BETA.LEFT_SHOULDER, BODY_SCALE_BETA.LEFT_HIP],
    videoWidth,
    videoHeight,
  );
  bodyScaleBetaState.torsoRightPx = computeLandmarkDistancePx(
    landmarks,
    [BODY_SCALE_BETA.RIGHT_SHOULDER, BODY_SCALE_BETA.RIGHT_HIP],
    videoWidth,
    videoHeight,
  );
  bodyScaleBetaState.torsoCenterPx = computeMidpointDistancePx(
    landmarks,
    [BODY_SCALE_BETA.LEFT_SHOULDER, BODY_SCALE_BETA.RIGHT_SHOULDER],
    [BODY_SCALE_BETA.LEFT_HIP, BODY_SCALE_BETA.RIGHT_HIP],
    videoWidth,
    videoHeight,
  );
  bodyScaleBetaState.inseamLeftPx = computeLandmarkDistancePx(
    landmarks,
    [BODY_SCALE_BETA.LEFT_HIP, BODY_SCALE_BETA.LEFT_ANKLE],
    videoWidth,
    videoHeight,
  );
  bodyScaleBetaState.inseamRightPx = computeLandmarkDistancePx(
    landmarks,
    [BODY_SCALE_BETA.RIGHT_HIP, BODY_SCALE_BETA.RIGHT_ANKLE],
    videoWidth,
    videoHeight,
  );
  const clothingOutline = estimateClothingOutlineFromLandmarks(
    landmarks,
    videoWidth,
    videoHeight,
  );
  bodyScaleBetaState.clothingShoulderOutlinePx = clothingOutline.shoulderOutlinePx;
  bodyScaleBetaState.clothingInseamOutlinePx = clothingOutline.inseamOutlinePx;
  bodyScaleBetaState.outlineConfidence = clothingOutline.outlineConfidence;

  // Silhouette width extraction from segmentation mask
  const segMask = runtime.pose.latestSegMask;
  if (segMask && segMask.data && segMask.width > 0 && segMask.height > 0) {
    const silWidths = extractAllSilhouetteWidths(
      segMask.data, segMask.width, segMask.height, landmarks,
    );
    // Scale from mask pixel space to video pixel space
    const maskToVideoX = videoWidth / segMask.width;
    bodyScaleBetaState.silhouetteShoulderPx = silWidths.shoulder != null
      ? silWidths.shoulder * maskToVideoX : null;
    bodyScaleBetaState.silhouetteWaistPx = silWidths.waist != null
      ? silWidths.waist * maskToVideoX : null;
    bodyScaleBetaState.silhouetteChestPx = silWidths.chest != null
      ? silWidths.chest * maskToVideoX : null;
    bodyScaleBetaState.silhouetteHipPx = silWidths.hip != null
      ? silWidths.hip * maskToVideoX : null;
    bodyScaleBetaState.silhouetteMaskAvailable = true;
    // Phase 1 dual logging: keypoint vs silhouette comparison
    if (bodyScaleBetaState.shoulderDistPx != null && bodyScaleBetaState.silhouetteShoulderPx != null) {
      console.log(
        `[Silhouette] shoulder kp: ${Math.round(bodyScaleBetaState.shoulderDistPx)}`
        + ` sil: ${Math.round(bodyScaleBetaState.silhouetteShoulderPx)}`
        + ` | waist kp: ${Math.round(bodyScaleBetaState.waistDistPx || 0)}`
        + ` sil: ${Math.round(bodyScaleBetaState.silhouetteWaistPx || 0)}`,
      );
    }
  } else {
    bodyScaleBetaState.silhouetteShoulderPx = null;
    bodyScaleBetaState.silhouetteWaistPx = null;
    bodyScaleBetaState.silhouetteChestPx = null;
    bodyScaleBetaState.silhouetteHipPx = null;
    bodyScaleBetaState.silhouetteMaskAvailable = false;
  }

  // Path B: world landmarks에서 키 추정
  bodyScaleBetaState.worldHeightCm = estimateHeightFromWorldLandmarks(bodyScaleBetaState.cachedWorldLandmarks);
  bodyScaleBetaState.lastLandmarkTsMs = performance.now();

  // 1) head_y_ratio ≤ 0.40  : 코 landmark이 화면 상단 40% 이내
  // 2) foot_y_ratio ≥ 0.92  : 발이 화면 하단 8% 이내
  // 3) body-span   ≥ 0.50  : 전신이 프레임 50% 이상 점유 (신뢰성 확보)
  const headInBand = headYRatio <= BODY_SCALE_BETA.HEAD_MAX_RATIO;
  const footInBand = footYRatio >= (1.0 - BODY_SCALE_BETA.BOTTOM_BAND_RATIO);
  const bodySpan = footYRatio - headYRatio;
  const bodySpanOk = bodySpan >= BODY_SCALE_BETA.BODY_SPAN_MIN;
  const spineVirtualPoints = buildVirtualSpinePoints(landmarks, worldLandmarks);
  const spineAxisStability = computeSpineAxisStability(spineVirtualPoints);
  const worldLandmarkCoverage = computeWorldLandmarkCoverage(worldLandmarks);
  const spine3dConfidence = worldLandmarkCoverage > 0
    ? clamp01((worldLandmarkCoverage * 0.55) + (spineAxisStability * 0.45))
    : 0;
  const leftShoulderLm = landmarks[BODY_SCALE_BETA.LEFT_SHOULDER];
  const rightShoulderLm = landmarks[BODY_SCALE_BETA.RIGHT_SHOULDER];
  const leftHipLm = landmarks[BODY_SCALE_BETA.LEFT_HIP];
  const rightHipLm = landmarks[BODY_SCALE_BETA.RIGHT_HIP];
  const isSideStep = bodyScaleBetaState.captureStep === "side";
  const shoulderReliable = isSideStep
    ? (isLandmarkReliable(leftShoulderLm) || isLandmarkReliable(rightShoulderLm))
    : (isLandmarkReliable(leftShoulderLm) && isLandmarkReliable(rightShoulderLm));
  const hipReliable = isSideStep
    ? (isLandmarkReliable(leftHipLm) || isLandmarkReliable(rightHipLm))
    : (isLandmarkReliable(leftHipLm) && isLandmarkReliable(rightHipLm));
  const shoulderRatio = shoulderReliable && typeof bodyScaleBetaState.shoulderDistPx === "number"
    ? bodyScaleBetaState.shoulderDistPx / Math.max(videoWidth, 1)
    : null;
  const hipRatio = hipReliable && typeof bodyScaleBetaState.waistDistPx === "number"
    ? bodyScaleBetaState.waistDistPx / Math.max(videoWidth, 1)
    : null;
  const sideWidthSignalReady = shoulderRatio !== null && hipRatio !== null;
  const sideWidthProfileOk = sideWidthSignalReady
    && shoulderRatio <= BODY_SCALE_BETA.SIDE_SHOULDER_MAX_RATIO
    && hipRatio <= BODY_SCALE_BETA.SIDE_HIP_MAX_RATIO;
  const sideProfileOk = !isSideStep
    ? true
    : (
      (sideWidthSignalReady ? sideWidthProfileOk : true) &&
      spineAxisStability >= POSE_THRESHOLDS.sideSpineAxisMin
    );
  const allGateOk = headInBand && footInBand && bodySpanOk && (!isSideStep || sideProfileOk);

  bodyScaleBetaState.headInBand = headInBand;
  bodyScaleBetaState.footInBand = footInBand;
  bodyScaleBetaState.bodySpanOk = bodySpanOk;
  bodyScaleBetaState.sideProfileOk = sideProfileOk;
  bodyScaleBetaState.sideShoulderRatio = shoulderRatio;
  bodyScaleBetaState.sideHipRatio = hipRatio;
  bodyScaleBetaState.spineVirtualPoints = spineVirtualPoints;
  bodyScaleBetaState.spineAxisStability = spineAxisStability;
  bodyScaleBetaState.worldLandmarkCoverage = worldLandmarkCoverage;
  bodyScaleBetaState.spine3dConfidence = spine3dConfidence;
  bodyScaleBetaState.guideScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        (headInBand ? 25 : 0) +
        (footInBand ? 25 : 0) +
        (bodySpanOk ? 20 : 0) +
        (sideProfileOk ? 15 : 0) +
        (spineAxisStability * 15),
      ),
    ),
  );

  if (allGateOk) {
    bodyScaleBetaState.stableFrames = Math.min(
      BODY_SCALE_BETA.ALIGN_STABLE_N,
      bodyScaleBetaState.stableFrames + 1,
    );
    if (captureStep === "side") {
      pushTemporalSampleForStep("side");
    } else if (captureStep === "front") {
      pushTemporalSampleForStep("front");
    }
  } else {
    bodyScaleBetaState.stableFrames = Math.max(0, bodyScaleBetaState.stableFrames - 3);
    if (bodyScaleBetaState.stableFrames === 0) {
      if (captureStep === "side") {
        clearTemporalBuffer("side");
      } else if (captureStep === "front") {
        clearTemporalBuffer("front");
      }
    }
  }

  bodyScaleBetaState.framingReady =
    allGateOk && bodyScaleBetaState.stableFrames >= BODY_SCALE_BETA.ALIGN_STABLE_N;

  // GT auto-countdown: start when framing is ready, cancel when lost
  if (gtMode.enabled && gtMode.subjectId) {
    const _step = bodyScaleBetaState.captureStep;
    if (bodyScaleBetaState.framingReady && gtAutoTriggerTimer === null
        && (_step === "front" || _step === "side")) {
      startGtAutoCountdown();
    } else if (!bodyScaleBetaState.framingReady && gtAutoTriggerTimer !== null) {
      cancelGtAutoCountdown();
    }
  } else if (gtAutoTriggerTimer !== null) {
    cancelGtAutoCountdown();
  }

  drawHybridBodyGuideOverlay(landmarks, worldLandmarks, videoWidth, videoHeight);
  updateBodyScaleBetaUI();
}

function updateBodyScaleBetaUI() {
  const s = bodyScaleBetaState;
  updateCaptureStepUI();
  if (s.headYRatio === null) {
    const vw = ui.preview ? (ui.preview.videoWidth || ui.preview.clientWidth || 1280) : 1280;
    const vh = ui.preview ? (ui.preview.videoHeight || ui.preview.clientHeight || 720) : 720;
    drawHybridBodyGuideOverlay(null, null, vw, vh);
  }
  setPoseTemplateStatus({
    ready: s.framingReady,
    guideScore: s.guideScore,
  });

  // Framing band visual feedback
  if (bsUI.topBand) {
    bsUI.topBand.classList.toggle("band-ok", s.headInBand);
  }
  if (bsUI.bottomBand) {
    bsUI.bottomBand.classList.toggle("band-ok", s.footInBand);
  }

  if (bsUI.framingStatus) {
    if (s.framingReady) {
      bsUI.framingStatus.textContent = "✅ 정렬 완료";
    } else if (s.headYRatio !== null) {
      const issues = [];
      if (!s.headInBand) issues.push("머리 상단 밖");
      if (!s.footInBand) issues.push("발 하단 밖");
      if (s.captureStep === "side" && !s.sideProfileOk) {
        if (s.spineAxisStability < POSE_THRESHOLDS.sideSpineAxisMin) {
          issues.push("척추축 불안정(상체/골반 중심선 틀어짐)");
        }
        if (s.sideShoulderRatio === null || s.sideHipRatio === null) {
          issues.push("측면 주요 관절 인식 부족");
        } else if (
          s.sideShoulderRatio > BODY_SCALE_BETA.SIDE_SHOULDER_MAX_RATIO ||
          s.sideHipRatio > BODY_SCALE_BETA.SIDE_HIP_MAX_RATIO
        ) {
          issues.push("측면 정렬 부족(어깨/골반 폭 과다)");
        }
      }
      bsUI.framingStatus.textContent = issues.length ? `⚠ ${issues.join(" / ")}` : "안정화 중";
    } else {
      bsUI.framingStatus.textContent = "대기 중 (포즈 없음)";
    }
  }

  if (bsUI.stableFrames) {
    bsUI.stableFrames.textContent = `${s.stableFrames} / ${BODY_SCALE_BETA.ALIGN_STABLE_N}`;
  }

  if (bsUI.pixelHeight) {
    bsUI.pixelHeight.textContent =
      s.pixelHeightPx !== null ? `${s.pixelHeightPx.toFixed(1)} px` : "- px";
  }
  if (bsUI.guideScore) {
    bsUI.guideScore.textContent = `정합도: ${s.guideScore}/100`;
  }
  if (ui.framingGuide) {
    if (s.captureStep === "side") {
      ui.framingGuide.textContent =
        "STEP 2/2: 몸을 옆으로 돌리고 어깨/골반 폭이 좁게 보이도록 정렬하세요. 발 위치는 고정하세요.";
    } else if (s.captureStep === "done") {
      ui.framingGuide.textContent =
        "정면/측면 캡처가 완료되었습니다. 결과를 확인하거나 '캡처 초기화'로 다시 측정할 수 있습니다.";
    } else {
      ui.framingGuide.textContent =
        "STEP 1/2: 정면 대자 템플릿(머리/양팔/양다리)을 맞춰 서 주세요. 손과 발이 템플릿 끝점에 가깝게 오도록 정렬하세요.";
    }
  }
}

/**
 * World landmark에서 키 추정 (Path B).
 * MediaPipe world_landmarks: Hip 중심 기준 미터 단위 3D 좌표.
 * nose.y - foot.y 차이의 절댓값 × 100 → cm
 *
 * @param {Array|null} worldLandmarks
 * @returns {number|null} 추정 키 (cm), 비현실 범위이면 null
 */
function estimateHeightFromWorldLandmarks(worldLandmarks) {
  if (!worldLandmarks || !Array.isArray(worldLandmarks)) return null;

  const headLm = worldLandmarks[BODY_SCALE_BETA.WORLD_HEAD_LANDMARK]; // nose
  const footLms = BODY_SCALE_BETA.WORLD_FOOT_LANDMARKS
    .map((i) => worldLandmarks[i])
    .filter(Boolean);

  if (!headLm || footLms.length === 0) return null;

  const headY = typeof headLm.y === "number" ? headLm.y : null;
  const footY = Math.max(...footLms.map((lm) => (typeof lm.y === "number" ? lm.y : -Infinity)));

  if (headY === null || !Number.isFinite(footY)) return null;

  const heightM = Math.abs(footY - headY);
  const heightCm = heightM * 100;

  // 비현실 범위 필터 (100~250 cm)
  if (heightCm < 100 || heightCm > 250) return null;
  return Math.round(heightCm * 10) / 10;
}

/**
 * 3-Path 스케일 팩터 계산 (클라이언트 선계산용).
 *
 * @param {number} pixelHeightPx
 * @param {number|null} refHeightCm   - Path A (user input)
 * @param {number|null} worldHeightCm - Path B (world landmark)
 * @returns {{ scaleCmPerPx: number, scaleSource: string }}
 */
function computeScaleCmPerPx(pixelHeightPx, refHeightCm, worldHeightCm) {
  if (refHeightCm !== null && refHeightCm > 0) {
    return { scaleCmPerPx: refHeightCm / pixelHeightPx, scaleSource: "user_input" };
  }
  if (worldHeightCm !== null && worldHeightCm > 0) {
    return { scaleCmPerPx: worldHeightCm / pixelHeightPx, scaleSource: "world_landmark" };
  }
  // Path C: pinhole fallback
  const heightFallback =
    (BODY_SCALE_BETA.FALLBACK_ASSUMED_DISTANCE_MM * pixelHeightPx) /
    BODY_SCALE_BETA.FALLBACK_FOCAL_PX /
    10.0;
  return { scaleCmPerPx: heightFallback / pixelHeightPx, scaleSource: "pinhole_fallback" };
}

/**
 * 현재 상태로 스케일 팩터를 즉시 재계산해 UI에 반영.
 * (API 호출 전 선계산 — 사용자에게 즉각적인 피드백)
 */
function _recomputeClientScale() {
  const s = bodyScaleBetaState;
  if (!s.pixelHeightPx) return;

  const { scaleCmPerPx, scaleSource } = computeScaleCmPerPx(
    s.pixelHeightPx,
    s.refHeightCm,
    s.worldHeightCm,
  );

  s.scaleCmPerPx = scaleCmPerPx;
  s.scaleSource = scaleSource;

  // 즉시 추정 신장 UI 반영
  if (s.framingReady && bsUI.heightCm) {
    const estimatedH = scaleCmPerPx * s.pixelHeightPx;
    bsUI.heightCm.textContent = `~${estimatedH.toFixed(1)} cm (${scaleSource.replace(/_/g, " ")})`;
  }
}

const TEMPORAL_ALIGNMENT_KEYS = Object.freeze([
  "headYRatio",
  "footYRatio",
  "pixelHeightPx",
  "shoulderDistPx",
  "waistDistPx",
  "upperArmLeftPx",
  "upperArmRightPx",
  "forearmLeftPx",
  "forearmRightPx",
  "thighLeftPx",
  "thighRightPx",
  "lowerLegLeftPx",
  "lowerLegRightPx",
  "torsoLeftPx",
  "torsoRightPx",
  "torsoCenterPx",
  "inseamLeftPx",
  "inseamRightPx",
  "clothingShoulderOutlinePx",
  "clothingInseamOutlinePx",
  "outlineConfidence",
  "silhouetteShoulderPx",
  "silhouetteWaistPx",
  "silhouetteChestPx",
  "silhouetteHipPx",
]);

function median(values) {
  if (!Array.isArray(values) || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

function trimmedMean(values, trimRatio) {
  if (!Array.isArray(values) || values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const trimCount = Math.floor(sorted.length * trimRatio);
  const start = Math.min(trimCount, sorted.length - 1);
  const end = Math.max(start + 1, sorted.length - trimCount);
  const trimmed = sorted.slice(start, end);
  if (!trimmed.length) return null;
  return trimmed.reduce((sum, value) => sum + value, 0) / trimmed.length;
}

function fuseMetricValues(values) {
  if (!Array.isArray(values) || values.length === 0) return null;
  const clean = values.filter((value) => Number.isFinite(value));
  if (!clean.length) return null;
  if (BODY_SCALE_BETA.TEMPORAL_FUSION_METHOD === "median") {
    return median(clean);
  }
  if (BODY_SCALE_BETA.TEMPORAL_FUSION_METHOD === "trimmed_mean") {
    return trimmedMean(clean, BODY_SCALE_BETA.TEMPORAL_TRIM_RATIO);
  }
  const med = median(clean);
  const tmean = trimmedMean(clean, BODY_SCALE_BETA.TEMPORAL_TRIM_RATIO);
  if (med === null) return tmean;
  if (tmean === null) return med;
  return (med + tmean) / 2;
}

function pushTemporalSampleForStep(step) {
  if (step !== "front" && step !== "side") return;
  if (!bodyScaleBetaState.temporalBuffers || !Array.isArray(bodyScaleBetaState.temporalBuffers[step])) {
    bodyScaleBetaState.temporalBuffers = { front: [], side: [] };
  }
  const s = bodyScaleBetaState;
  if (s.headYRatio === null || s.footYRatio === null || !Number.isFinite(s.pixelHeightPx)) return;
  const sample = {
    headYRatio: s.headYRatio,
    footYRatio: s.footYRatio,
    pixelHeightPx: s.pixelHeightPx,
    shoulderDistPx: s.shoulderDistPx,
    waistDistPx: s.waistDistPx,
    upperArmLeftPx: s.upperArmLeftPx,
    upperArmRightPx: s.upperArmRightPx,
    forearmLeftPx: s.forearmLeftPx,
    forearmRightPx: s.forearmRightPx,
    thighLeftPx: s.thighLeftPx,
    thighRightPx: s.thighRightPx,
    lowerLegLeftPx: s.lowerLegLeftPx,
    lowerLegRightPx: s.lowerLegRightPx,
    torsoLeftPx: s.torsoLeftPx,
    torsoRightPx: s.torsoRightPx,
    torsoCenterPx: s.torsoCenterPx,
    inseamLeftPx: s.inseamLeftPx,
    inseamRightPx: s.inseamRightPx,
    clothingShoulderOutlinePx: s.clothingShoulderOutlinePx,
    clothingInseamOutlinePx: s.clothingInseamOutlinePx,
    outlineConfidence: s.outlineConfidence,
    silhouetteShoulderPx: s.silhouetteShoulderPx,
    silhouetteWaistPx: s.silhouetteWaistPx,
    silhouetteChestPx: s.silhouetteChestPx,
    silhouetteHipPx: s.silhouetteHipPx,
    stableFrames: s.stableFrames,
  };
  const bucket = bodyScaleBetaState.temporalBuffers[step];
  bucket.push(sample);
  if (bucket.length > BODY_SCALE_BETA.TEMPORAL_WINDOW_SIZE) {
    bucket.shift();
  }
}

function fuseTemporalSnapshot(step) {
  if (step !== "front" && step !== "side") return null;
  const bucket = bodyScaleBetaState.temporalBuffers?.[step];
  if (!Array.isArray(bucket) || bucket.length === 0) return null;
  const fused = {};
  for (const key of TEMPORAL_ALIGNMENT_KEYS) {
    const values = bucket
      .map((sample) => sample[key])
      .filter((value) => Number.isFinite(value));
    const fusedValue = fuseMetricValues(values);
    fused[key] = fusedValue !== null ? Number(fusedValue.toFixed(4)) : null;
  }
  fused.stableFrames = Math.min(
    BODY_SCALE_BETA.ALIGN_STABLE_N,
    ...bucket.map((sample) => sample.stableFrames || 0),
  );
  // silhouetteMaskAvailable is boolean, not fused numerically.
  fused.silhouetteMaskAvailable = fused.silhouetteShoulderPx != null
    || fused.silhouetteWaistPx != null;
  fused.temporalWindowSize = bucket.length;
  fused.temporalFusionMethod = BODY_SCALE_BETA.TEMPORAL_FUSION_METHOD;
  fused.temporalTrimRatio = BODY_SCALE_BETA.TEMPORAL_TRIM_RATIO;
  return fused;
}

function clearTemporalBuffer(step) {
  if (step === "front" || step === "side") {
    bodyScaleBetaState.temporalBuffers[step] = [];
    return;
  }
  bodyScaleBetaState.temporalBuffers = { front: [], side: [] };
}

function buildAlignmentPayloadFromSnapshot(snapshot) {
  if (!snapshot) return null;
  return {
    head_y_ratio: Math.max(0, Math.min(1, snapshot.headYRatio)),
    foot_y_ratio: Math.max(0, Math.min(1, snapshot.footYRatio)),
    pixel_height_px: snapshot.pixelHeightPx,
    shoulder_dist_px: snapshot.shoulderDistPx,
    waist_dist_px: snapshot.waistDistPx,
    upper_arm_left_px: snapshot.upperArmLeftPx,
    upper_arm_right_px: snapshot.upperArmRightPx,
    forearm_left_px: snapshot.forearmLeftPx,
    forearm_right_px: snapshot.forearmRightPx,
    thigh_left_px: snapshot.thighLeftPx,
    thigh_right_px: snapshot.thighRightPx,
    lower_leg_left_px: snapshot.lowerLegLeftPx,
    lower_leg_right_px: snapshot.lowerLegRightPx,
    torso_left_px: snapshot.torsoLeftPx,
    torso_right_px: snapshot.torsoRightPx,
    torso_center_px: snapshot.torsoCenterPx,
    inseam_left_px: snapshot.inseamLeftPx,
    inseam_right_px: snapshot.inseamRightPx,
    clothing_shoulder_outline_px: snapshot.clothingShoulderOutlinePx,
    clothing_inseam_outline_px: snapshot.clothingInseamOutlinePx,
    outline_confidence: snapshot.outlineConfidence,
    silhouette_shoulder_px: snapshot.silhouetteShoulderPx || null,
    silhouette_waist_px: snapshot.silhouetteWaistPx || null,
    silhouette_chest_px: snapshot.silhouetteChestPx || null,
    silhouette_hip_px: snapshot.silhouetteHipPx || null,
    silhouette_mask_available: snapshot.silhouetteMaskAvailable || null,
    temporal_window_size: snapshot.temporalWindowSize || null,
    temporal_fusion_method: snapshot.temporalFusionMethod || null,
    temporal_trim_ratio: Number.isFinite(snapshot.temporalTrimRatio) ? snapshot.temporalTrimRatio : null,
    stable_pass_count: snapshot.stableFrames,
  };
}

function snapshotCurrentAlignmentState({ useTemporalFusion = true } = {}) {
  const step = bodyScaleBetaState.captureStep === "side" ? "side" : "front";
  if (useTemporalFusion) {
    const fused = fuseTemporalSnapshot(step);
    if (fused) return fused;
  }
  const s = bodyScaleBetaState;
  if (s.headYRatio === null || s.footYRatio === null || !s.pixelHeightPx) return null;
  return {
    headYRatio: s.headYRatio,
    footYRatio: s.footYRatio,
    pixelHeightPx: s.pixelHeightPx,
    shoulderDistPx: s.shoulderDistPx,
    waistDistPx: s.waistDistPx,
    upperArmLeftPx: s.upperArmLeftPx,
    upperArmRightPx: s.upperArmRightPx,
    forearmLeftPx: s.forearmLeftPx,
    forearmRightPx: s.forearmRightPx,
    thighLeftPx: s.thighLeftPx,
    thighRightPx: s.thighRightPx,
    lowerLegLeftPx: s.lowerLegLeftPx,
    lowerLegRightPx: s.lowerLegRightPx,
    torsoLeftPx: s.torsoLeftPx,
    torsoRightPx: s.torsoRightPx,
    torsoCenterPx: s.torsoCenterPx,
    inseamLeftPx: s.inseamLeftPx,
    inseamRightPx: s.inseamRightPx,
    clothingShoulderOutlinePx: s.clothingShoulderOutlinePx,
    clothingInseamOutlinePx: s.clothingInseamOutlinePx,
    outlineConfidence: s.outlineConfidence,
    silhouetteShoulderPx: s.silhouetteShoulderPx,
    silhouetteWaistPx: s.silhouetteWaistPx,
    silhouetteChestPx: s.silhouetteChestPx,
    silhouetteHipPx: s.silhouetteHipPx,
    silhouetteMaskAvailable: s.silhouetteMaskAvailable,
    temporalWindowSize: 1,
    temporalFusionMethod: "median",
    temporalTrimRatio: 0,
    stableFrames: s.stableFrames,
  };
}

// ── Depth Anything V2 ONNX Runtime Web inference ──────────────────────
const DEPTH_MODEL_PATH = "./models/depth-anything-v2-metric-indoor-small.onnx";
const DEPTH_INPUT_SIZE = 518;  // ViT-S default
const DEPTH_IMAGENET_MEAN = [0.485, 0.456, 0.406];
const DEPTH_IMAGENET_STD  = [0.229, 0.224, 0.225];

/**
 * Lazy-load the ONNX Runtime Web library from CDN.
 * Returns the global `ort` object.
 */
async function ensureOrtLoaded() {
  if (typeof ort !== "undefined") return ort;
  await new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.3/dist/ort.min.js";
    script.onload = resolve;
    script.onerror = () => reject(new Error("Failed to load ONNX Runtime Web"));
    document.head.appendChild(script);
  });
  if (typeof ort === "undefined") throw new Error("ort global not defined after script load");
  return ort;
}

/**
 * Lazy-load the Depth Anything V2 ONNX session.
 * Caches the session in bodyScaleBetaState.depthSession.
 */
async function ensureDepthSession() {
  if (bodyScaleBetaState.depthSession) return bodyScaleBetaState.depthSession;
  if (bodyScaleBetaState.depthSessionLoading) {
    // Wait for in-progress load
    while (bodyScaleBetaState.depthSessionLoading) {
      await new Promise((r) => setTimeout(r, 100));
    }
    return bodyScaleBetaState.depthSession;
  }
  bodyScaleBetaState.depthSessionLoading = true;
  try {
    const ortLib = await ensureOrtLoaded();
    ortLib.env.wasm.numThreads = 1;
    let session = null;
    let usedProvider = "wasm";
    // Try WebGL first (GPU); int64 ops may cause failure, so fall back to WASM.
    try {
      session = await ortLib.InferenceSession.create(DEPTH_MODEL_PATH, {
        executionProviders: ["webgl"],
      });
      usedProvider = "webgl";
    } catch (webglErr) {
      console.warn("[Depth] WebGL unavailable (" + webglErr.message + "), using WASM");
      session = await ortLib.InferenceSession.create(DEPTH_MODEL_PATH, {
        executionProviders: ["wasm"],
      });
    }
    console.info("[Depth] ONNX session created — provider:", usedProvider);
    bodyScaleBetaState.depthSession = session;
    return session;
  } catch (err) {
    console.error("[Depth] ONNX session load failed:", err);
    return null;
  } finally {
    bodyScaleBetaState.depthSessionLoading = false;
  }
}

/**
 * Capture the current video frame into a canvas and preprocess for
 * Depth Anything V2 (resize to 518x518, ImageNet normalize, CHW float32).
 * Returns { tensor, width, height } or null on failure.
 */
function preprocessFrameForDepth() {
  const video = ui.preview;
  if (!video || video.videoWidth <= 0 || video.videoHeight <= 0) return null;
  const canvas = document.createElement("canvas");
  canvas.width = DEPTH_INPUT_SIZE;
  canvas.height = DEPTH_INPUT_SIZE;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(video, 0, 0, DEPTH_INPUT_SIZE, DEPTH_INPUT_SIZE);
  const imgData = ctx.getImageData(0, 0, DEPTH_INPUT_SIZE, DEPTH_INPUT_SIZE);
  const pixels = imgData.data; // RGBA
  const chw = new Float32Array(3 * DEPTH_INPUT_SIZE * DEPTH_INPUT_SIZE);
  const area = DEPTH_INPUT_SIZE * DEPTH_INPUT_SIZE;
  for (let i = 0; i < area; i++) {
    const r = pixels[i * 4] / 255.0;
    const g = pixels[i * 4 + 1] / 255.0;
    const b = pixels[i * 4 + 2] / 255.0;
    chw[i]            = (r - DEPTH_IMAGENET_MEAN[0]) / DEPTH_IMAGENET_STD[0];
    chw[area + i]     = (g - DEPTH_IMAGENET_MEAN[1]) / DEPTH_IMAGENET_STD[1];
    chw[2 * area + i] = (b - DEPTH_IMAGENET_MEAN[2]) / DEPTH_IMAGENET_STD[2];
  }
  return chw;
}

/**
 * Extract body depth (front-to-back thickness) at shoulder and waist
 * keypoints from the depth map using the elliptical-section model.
 *
 * The center of the body is closest to the camera (smallest depth).
 * The edges curve away (larger depth). The difference approximates
 * the semi-minor axis of the body cross-section.
 *
 * @param {Float32Array} depthMap - HxW metric depth values (meters)
 * @param {number} depthW - depth map width
 * @param {number} depthH - depth map height
 * @param {Array} landmarks - MediaPipe normalized landmarks (0-1)
 * @returns {{ shoulderDepthCm, waistDepthCm, confidence, rawDepths }}
 */
function extractBodyDepthFromMap(depthMap, depthW, depthH, landmarks) {
  const toIdx = (nx, ny) => {
    const x = Math.max(0, Math.min(depthW - 1, Math.round(nx * (depthW - 1))));
    const y = Math.max(0, Math.min(depthH - 1, Math.round(ny * (depthH - 1))));
    return { x, y };
  };

  // 3x3 neighborhood average for robustness
  const getDepth = (px, py) => {
    let sum = 0, count = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = Math.max(0, Math.min(depthW - 1, px + dx));
        const y = Math.max(0, Math.min(depthH - 1, py + dy));
        const d = depthMap[y * depthW + x];
        if (Number.isFinite(d) && d > 0) { sum += d; count++; }
      }
    }
    return count > 0 ? sum / count : 0;
  };

  const lShoulder = landmarks[11]; // LEFT_SHOULDER
  const rShoulder = landmarks[12]; // RIGHT_SHOULDER
  const lHip      = landmarks[23]; // LEFT_HIP
  const rHip      = landmarks[24]; // RIGHT_HIP

  if (!lShoulder || !rShoulder || !lHip || !rHip) {
    return { shoulderDepthCm: null, waistDepthCm: null, confidence: 0, rawDepths: {} };
  }

  // Multi-point horizontal profile sampling for robust curvature detection
  const PROFILE_N = 11;
  const sampleHorizontalProfile = (lm_left, lm_right) => {
    const depths = [];
    for (let i = 0; i < PROFILE_N; i++) {
      const t = i / (PROFILE_N - 1);
      const nx = lm_left.x + t * (lm_right.x - lm_left.x);
      const ny = lm_left.y + t * (lm_right.y - lm_left.y);
      const { x, y } = toIdx(nx, ny);
      depths.push(getDepth(x, y));
    }
    return depths;
  };

  const shoulderProfile = sampleHorizontalProfile(lShoulder, rShoulder);
  const waistProfile = sampleHorizontalProfile(lHip, rHip);

  // Compute semi-minor from profile: edge average - center min
  const computeSemiMinor = (profile) => {
    const valid = profile.filter((d) => d > 0);
    if (valid.length < 3) return { semiMinor: 0, centerDepth: 0, edgeAvg: 0 };
    // Edge = average of first 2 and last 2 samples
    const edgeSamples = [profile[0], profile[1], profile[PROFILE_N - 2], profile[PROFILE_N - 1]].filter((d) => d > 0);
    const edgeAvg = edgeSamples.reduce((a, b) => a + b, 0) / edgeSamples.length;
    // Center = minimum of middle 5 samples (closest to camera)
    const mid = Math.floor(PROFILE_N / 2);
    const centerSamples = profile.slice(mid - 2, mid + 3).filter((d) => d > 0);
    const centerDepth = Math.min(...centerSamples);
    const semiMinor = Math.max(0, edgeAvg - centerDepth);
    return { semiMinor, centerDepth, edgeAvg };
  };

  const shoulder = computeSemiMinor(shoulderProfile);
  const waist = computeSemiMinor(waistProfile);

  // Geometric correction factors:
  // The depth differential between landmark edges and center captures only the
  // front-surface curvature of the body cross-section, not the full front-to-back
  // thickness. Correction accounts for:
  //   1. Depth model resolution limits at ~3m distance
  //   2. Body surface is flatter than a perfect ellipse (especially torso front)
  //   3. Shoulder landmarks are near the body edge (~0.9a), hip landmarks are
  //      more inset (~0.5a), requiring different correction per body part.
  // Empirically calibrated: shoulder ~3.0x, waist/hip ~7.0x.
  const SHOULDER_CORRECTION = 3.0;
  const WAIST_CORRECTION = 7.0;

  const rawShoulderDepthCm = shoulder.semiMinor * 2 * SHOULDER_CORRECTION * 100;
  const shoulderDepthCm = rawShoulderDepthCm > 2.0
    ? Math.round(Math.min(35, rawShoulderDepthCm) * 100) / 100
    : null;

  const rawWaistDepthCm = waist.semiMinor * 2 * WAIST_CORRECTION * 100;
  const waistDepthCm = rawWaistDepthCm > 2.0
    ? Math.round(Math.min(40, rawWaistDepthCm) * 100) / 100
    : null;

  // Confidence: proportion of valid depth samples
  const allDepths = [...shoulderProfile, ...waistProfile];
  const validCount = allDepths.filter((d) => d > 0).length;
  const confidence = Math.round((validCount / allDepths.length) * 100) / 100;

  return {
    shoulderDepthCm,
    waistDepthCm,
    confidence,
    rawDepths: {
      shoulderSemiMinor: Math.round(shoulder.semiMinor * 10000) / 10000,
      waistSemiMinor: Math.round(waist.semiMinor * 10000) / 10000,
      shoulderCenterM: Math.round(shoulder.centerDepth * 1000) / 1000,
      waistCenterM: Math.round(waist.centerDepth * 1000) / 1000,
      shoulderEdgeAvgM: Math.round(shoulder.edgeAvg * 1000) / 1000,
      waistEdgeAvgM: Math.round(waist.edgeAvg * 1000) / 1000,
    },
  };
}

async function runDepthBenchmarkForCurrentFrame() {
  bodyScaleBetaState.depthBenchmark.running = true;
  const resolvedVariant = bodyScaleBetaState.depthBenchmark.modelVariant;
  const start = performance.now();

  let depthResult = null;
  try {
    const session = await ensureDepthSession();
    if (!session) throw new Error("Depth session unavailable");

    const inputData = preprocessFrameForDepth();
    if (!inputData) throw new Error("Frame capture failed");

    const ortLib = await ensureOrtLoaded();
    const inputTensor = new ortLib.Tensor(
      "float32", inputData, [1, 3, DEPTH_INPUT_SIZE, DEPTH_INPUT_SIZE],
    );

    // Run inference — output name varies by export; try common names.
    const feeds = {};
    const inputName = session.inputNames[0] || "image";
    feeds[inputName] = inputTensor;
    const results = await session.run(feeds);
    const outputName = session.outputNames[0] || "depth";
    const depthTensor = results[outputName];
    const depthMap = depthTensor.data;
    // Output shape: [1, H, W] or [1, 1, H, W]
    const depthH = depthTensor.dims.length === 4 ? depthTensor.dims[2] : depthTensor.dims[1];
    const depthW = depthTensor.dims.length === 4 ? depthTensor.dims[3] : depthTensor.dims[2];

    const landmarks = bodyScaleBetaState.cachedNormLandmarks;
    if (landmarks) {
      depthResult = extractBodyDepthFromMap(depthMap, depthW, depthH, landmarks);
    }
  } catch (err) {
    console.warn("[Depth] Inference failed, falling back to metadata-only:", err.message);
  }

  const latencyMs = Math.round(performance.now() - start);
  const gatePassed = latencyMs <= BODY_SCALE_BETA.DEPTH_LATENCY_BUDGET_MS;

  bodyScaleBetaState.depthBenchmark.running = false;
  bodyScaleBetaState.depthBenchmark.lastLatencyMs = latencyMs;
  bodyScaleBetaState.depthBenchmark.gatePassed = gatePassed;

  const depthConfidence = depthResult
    ? Math.min(0.95, 0.50 + depthResult.confidence * 0.45)
    : (gatePassed ? 0.48 : 0.30);

  // Camera-to-subject distance from depth map center (useful for scale verification)
  const subjectDistanceM = depthResult
    ? Math.round(((depthResult.rawDepths.shoulderCenterM + depthResult.rawDepths.waistCenterM) / 2) * 1000) / 1000
    : null;

  bodyScaleBetaState.depthMeta = {
    depth_source: depthResult ? "depth_anything_onnx" : "depth_anything_browser_benchmark",
    model_variant: resolvedVariant,
    latency_ms: latencyMs,
    confidence: Math.round(depthConfidence * 100) / 100,
    shoulder_depth_cm: depthResult ? depthResult.shoulderDepthCm : null,
    waist_depth_cm: depthResult ? depthResult.waistDepthCm : null,
    subject_distance_m: subjectDistanceM,
  };

  // Always log depth results for GT comparison (console + eventLog)
  const depthComparisonData = {
    shoulder: {
      depthModelCm: depthResult ? depthResult.shoulderDepthCm : null,
      fixedRatio: bodyScaleBetaState.shoulderDistPx ? "width×0.65" : "N/A",
    },
    waist: {
      depthModelCm: depthResult ? depthResult.waistDepthCm : null,
      fixedRatio: bodyScaleBetaState.waistDistPx ? "width×0.75" : "N/A",
    },
    subjectDistanceM,
    latencyMs,
    rawDepths: depthResult ? depthResult.rawDepths : null,
  };
  console.info("[Depth] Model vs fixed-ratio comparison:", depthComparisonData);
  pushEventLog("DEPTH_BENCHMARK_RESULT", {
    eventSchemaVersion: "v4",
    modelVariant: resolvedVariant,
    gatePassed,
    depthMeta: bodyScaleBetaState.depthMeta,
    comparison: depthComparisonData,
  });

  return bodyScaleBetaState.depthMeta;
}

function evaluateMeasurementGateForCapture({ frontCapture, sideCapture, mode, capturedQuality }) {
  const s = bodyScaleBetaState;
  const q = capturedQuality || runtime.quality || {};
  const nowPerfMs = performance.now();
  const landmarkAgeMs = typeof s.lastLandmarkTsMs === "number"
    ? Math.max(0, nowPerfMs - s.lastLandmarkTsMs)
    : Number.POSITIVE_INFINITY;
  const staleLandmarkOk = landmarkAgeMs <= BODY_SCALE_BETA.LANDMARK_STALE_TIMEOUT_MS;
  const qualityGatePassed = Boolean(q.allPass && runtime.latestGateStatus !== GateStatus.REJECT);
  const frontSideReady = Boolean(frontCapture && sideCapture);
  const grade = BODY_SCALE_BETA.ACCURACY_GRADE;
  const gradeThresholds = BODY_SCALE_BETA.GRADE_THRESHOLDS[grade] || BODY_SCALE_BETA.GRADE_THRESHOLDS.standard;
  const reasons = [];
  if (!staleLandmarkOk && mode === "live") reasons.push("LANDMARK_STALE");
  if (!qualityGatePassed && mode === "live") reasons.push("QUALITY_GATE_FAIL");
  if (!frontSideReady) reasons.push("FRONT_SIDE_CAPTURE_REQUIRED");
  if (gradeThresholds.requireRefHeight && !(s.refHeightCm > 0)) {
    reasons.push("GRADE_REF_HEIGHT_REQUIRED");
  }
  if ((q.trackingConfidence || 0) < gradeThresholds.minTrackingConfidence) {
    reasons.push("LOW_TRACKING_CONFIDENCE");
  }
  if ((s.guideScore || 0) < gradeThresholds.minGuideScore) {
    reasons.push("LOW_GUIDE_SCORE");
  }
  if ((q.spineAxisStability || 0) < gradeThresholds.minSpineStability) {
    reasons.push("LOW_SPINE_STABILITY");
  }
  if (Number.isFinite(q.motion) && q.motion > gradeThresholds.maxMotionScore) {
    reasons.push("MOTION_TOO_HIGH");
  }

  let environmentGrade = "standard_indoor";
  if (
    !q.poseDetected ||
    !staleLandmarkOk ||
    (Number.isFinite(q.luma) && (q.luma < (POSE_THRESHOLDS.lumaMin * 0.7) || q.luma > (POSE_THRESHOLDS.lumaMax * 1.35))) ||
    (Number.isFinite(q.blur) && q.blur < (POSE_THRESHOLDS.blurMin * 0.4))
  ) {
    environmentGrade = "extreme";
  } else if (!q.lumaPass || !q.blurPass || !q.motionPass || !q.kpPass || (q.trackingConfidence || 0) < 0.65) {
    environmentGrade = "varied_indoor";
  }
  const measurable = environmentGrade !== "extreme" && reasons.length === 0;
  return {
    measurable,
    environment_grade: environmentGrade,
    hard_gate_passed: reasons.length === 0,
    stale_landmark_ok: staleLandmarkOk,
    quality_gate_passed: qualityGatePassed,
    front_side_ready: frontSideReady,
    reasons,
  };
}

function shouldEvaluateDepthAssist(qualityGateSnapshot, scaleSource) {
  if (!qualityGateSnapshot || qualityGateSnapshot.environment_grade === "extreme") {
    return false;
  }
  const grade = BODY_SCALE_BETA.ACCURACY_GRADE;
  if (grade === "estimate") {
    const source = scaleSource || bodyScaleBetaState.scaleSource || "pinhole_fallback";
    return source !== "user_input";
  }
  // For standard/premium grades, always run depth when session is available.
  // Depth runs async (non-blocking) and results are needed for GT comparison
  // and 1-step transition Go/No-Go decision.
  return true;
}

async function triggerBodyScaleMeasurement(triggerSource, measurementMode) {
  if (bodyScaleBetaState.isMeasuring) return;

  const s = bodyScaleBetaState;
  const mode = measurementMode || "live";
  if (mode === "live") {
    const gradeThresholds = BODY_SCALE_BETA.GRADE_THRESHOLDS[BODY_SCALE_BETA.ACCURACY_GRADE] || BODY_SCALE_BETA.GRADE_THRESHOLDS.standard;
    if (
      gradeThresholds.requireRefHeight &&
      !(s.refHeightCm > 0)
    ) {
      if (bsUI.measureStatus) bsUI.measureStatus.textContent = `${BODY_SCALE_BETA.ACCURACY_GRADE} 등급에서는 키(cm) 입력이 필수입니다.`;
      if (bsUI.warning) bsUI.warning.textContent = "키 입력 후 정면/측면 캡처를 진행해 주세요.";
      return;
    }
    if (!runtime.quality.poseDetected) {
      if (bsUI.measureStatus) bsUI.measureStatus.textContent = "포즈 재감지 필요";
      return;
    }
    const nowPerfMs = performance.now();
    const landmarkAgeMs = typeof s.lastLandmarkTsMs === "number"
      ? Math.max(0, nowPerfMs - s.lastLandmarkTsMs)
      : Number.POSITIVE_INFINITY;
    if (landmarkAgeMs > BODY_SCALE_BETA.LANDMARK_STALE_TIMEOUT_MS) {
      if (bsUI.measureStatus) bsUI.measureStatus.textContent = "포즈 갱신 대기";
      return;
    }
    const snapshot = snapshotCurrentAlignmentState({ useTemporalFusion: true });
    if (!snapshot) {
      if (bsUI.measureStatus) bsUI.measureStatus.textContent = "포즈 감지 없음";
      return;
    }
    if (!s.framingReady) {
      if (bsUI.measureStatus) bsUI.measureStatus.textContent = "정렬 미완료";
      return;
    }

    if (s.captureStep === "done") {
      resetFrontSideCaptureFlow(true);
      if (bsUI.measureStatus) bsUI.measureStatus.textContent = "정면 캡처부터 다시 시작합니다.";
      return;
    }
    if (s.captureStep === "front") {
      snapshot._capturedQuality = Object.assign({}, runtime.quality || {});
      s.frontCapture = snapshot;
      s.captureStep = "side";
      s.stableFrames = 0;
      s._sideTransitionTs = Date.now();
      runtime.gatePassedAt = null;
      clearTemporalBuffer("side");
      cancelGtAutoCountdown();
      updateCaptureStepUI();
      if (bsUI.measureStatus) bsUI.measureStatus.textContent = "정면 캡처 완료";
      if (bsUI.warning) {
        bsUI.warning.textContent = "측면 촬영 준비: 몸을 옆으로 천천히 돌려 어깨/골반을 세로선에 맞춰주세요.";
      }
      setTimeout(() => {
        if (bsUI.measureStatus) bsUI.measureStatus.textContent = "측면 자세를 잡은 뒤 안정되면 자동 캡처됩니다.";
      }, BODY_SCALE_BETA.STEP_COUNTDOWN_MS);
      return;
    }
    if (s.captureStep === "side") {
      snapshot._capturedQuality = Object.assign({}, runtime.quality || {});
      s.sideCapture = snapshot;
      s.captureStep = "done";
      updateCaptureStepUI();
    }
  }

  const frontCapture = s.frontCapture;
  const sideCapture = s.sideCapture;
  if (!frontCapture || !sideCapture) {
    if (bsUI.measureStatus) bsUI.measureStatus.textContent = "정면/측면 캡처가 모두 필요합니다.";
    return;
  }

  bodyScaleBetaState.isMeasuring = true;
  bodyScaleBetaState.sampleCounter += 1;
  const sampleId = `webcam-beta-${Date.now()}-${bodyScaleBetaState.sampleCounter}`;
  if (bsUI.measureStatus) bsUI.measureStatus.textContent = "측정 중…";

  const scaleProbe = computeScaleCmPerPx(
    frontCapture.pixelHeightPx,
    s.refHeightCm,
    s.worldHeightCm,
  );
  const capturedQuality = sideCapture._capturedQuality || frontCapture._capturedQuality || null;
  const qualityGateSnapshot = evaluateMeasurementGateForCapture({ frontCapture, sideCapture, mode, capturedQuality });
  s.qualityGateSnapshot = qualityGateSnapshot;

  // Depth evaluation flag — actual inference deferred until after API response.
  // WASM ONNX inference is CPU-bound and blocks the main thread (~6.5s),
  // so we run it AFTER the measurement result is displayed to avoid UI freeze.
  let depthMeta = null;
  const evaluateDepth = shouldEvaluateDepthAssist(qualityGateSnapshot, scaleProbe.scaleSource);

  // 센서 서버에서 거리 fetch (500ms 타임아웃, 실패 시 null 폴백)
  let sensorDistanceMm = null;
  if (SENSOR_SERVER_URL) {
    try {
      const sensorResp = await Promise.race([
        fetch(`${SENSOR_SERVER_URL}/sensor/distance`),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("sensor timeout")), SENSOR_FETCH_TIMEOUT_MS)
        ),
      ]);
      if (sensorResp.ok) {
        const sensorData = await sensorResp.json();
        if (sensorData.status === "OK" && typeof sensorData.distance_mm === "number") {
          sensorDistanceMm = sensorData.distance_mm;
        }
      }
    } catch (sensorErr) {
      console.warn("[Sensor] fetch 실패 (폴백 사용):", sensorErr.message);
    }
  }

  const calibration = {};
  if (s.refHeightCm !== null) calibration.ref_height_cm = s.refHeightCm;
  if (s.weightKg !== null) calibration.weight_kg = s.weightKg;
  if (s.worldHeightCm !== null && s.refHeightCm === null) calibration.world_height_cm = s.worldHeightCm;
  if (sensorDistanceMm !== null) calibration.assumed_distance_mm = sensorDistanceMm;

  const payload = {
    contract_version: "v1",
    source: "webcam_beta",
    sample_id: sampleId,
    observed_at: new Date().toISOString(),
    frame_ts_ms: Math.round(performance.now()),
    measurement_mode: mode,
    alignment: buildAlignmentPayloadFromSnapshot(frontCapture), // legacy
    alignment_front: buildAlignmentPayloadFromSnapshot(frontCapture),
    alignment_side: buildAlignmentPayloadFromSnapshot(sideCapture),
    policy: {
      accuracy_grade: BODY_SCALE_BETA.ACCURACY_GRADE,
    },
    quality_gate: qualityGateSnapshot,
    depth_meta: depthMeta, // null — depth runs async; service uses fixed ratios
    calibration,
  };

  try {
    const resp = await fetch(BODY_SCALE_BETA.API_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!resp.ok) {
      const errBody = await resp.json().catch(() => ({}));
      const errCode = (errBody && errBody.code) ? errBody.code : resp.status;
      pushBodyScaleApiErrorLog({
        sampleId,
        triggerSource,
        mode,
        httpStatus: resp.status,
        errorCode: typeof errCode === "string" ? errCode : `HTTP_${resp.status}`,
        details: errBody && errBody.details,
      });
      if (bsUI.measureStatus) bsUI.measureStatus.textContent = `오류: ${errCode}`;
      return;
    }
    const body = await resp.json();
    const meas = body.normalized && body.normalized.webcam_body_scale_measurement;
    if (!meas) return;
    bodyScaleBetaState.lastMeasurement = meas;
    if (bsUI.measureStatus) {
      bsUI.measureStatus.textContent = meas.status === "pass" ? "✅ PASS" : `❌ REJECT (${meas.reject_code})`;
    }
    if (bsUI.heightCm) {
      const h = meas.estimate.height_cm;
      bsUI.heightCm.textContent = h !== null && h !== undefined ? `${h} cm` : "- cm";
    }
    if (bsUI.confidence) {
      bsUI.confidence.textContent = `${Math.round((meas.estimate.confidence || 0) * 100)}%`;
    }
    renderBodyScaleDimensionMetrics(meas);
    appendMeasurementResultToScreen(meas, sampleId, mode);
    pushEventLog("BODYSCALE_BETA_MEASURED", {
      eventSchemaVersion: "v4",
      triggerSource,
      sampleId,
      mode,
      accuracyGrade: BODY_SCALE_BETA.ACCURACY_GRADE,
      poseBackend: runtime.quality.poseBackend,
      detectLatencyMs: runtime.quality.detectLatencyMs,
      poseBenchmark: getPoseBenchmarkSnapshot(),
      captureStepFlow: "front_side_required",
      qualityGate: qualityGateSnapshot,
      status: meas.status,
      rejectCode: meas.reject_code,
      depthMeta,
      shoulderWidthCm: meas.estimate.shoulder_width_cm,
      waistWidthCm: meas.estimate.waist_width_cm,
      shoulderDepthCm: meas.estimate.body_parts?.shoulder?.depth_cm || null,
      waistDepthCm: meas.estimate.body_parts?.waist?.depth_cm || null,
      shoulderCircumferenceCm: meas.estimate.shoulder_circumference_cm,
      waistCircumferenceCm: meas.estimate.waist_circumference_cm,
      armLeftLengthCm: meas.estimate.arm_left_length_cm,
      armRightLengthCm: meas.estimate.arm_right_length_cm,
      legLeftLengthCm: meas.estimate.leg_left_length_cm,
      legRightLengthCm: meas.estimate.leg_right_length_cm,
      torsoLengthCm: meas.estimate.torso_length_cm,
      inseamLengthCm: meas.estimate.inseam_length_cm,
      clothingShoulderWidthCm: meas.estimate.clothing_shoulder_width_cm,
      clothingInseamLengthCm: meas.estimate.clothing_inseam_length_cm,
      clothingOutlineConfidence: meas.estimate.outline_confidence,
      trackingConfidence: runtime.quality.trackingConfidence,
      spineAxisStability: runtime.quality.spineAxisStability,
      worldLandmarkCoverage: runtime.quality.worldLandmarkCoverage,
      spine3dConfidence: runtime.quality.spine3dConfidence,
      poseFailureReasonAtCapture: runtime.quality.poseFailureReason,
      alignmentFrontReady: meas.alignment_front?.alignment_ready || false,
      alignmentSideReady: meas.alignment_side?.alignment_ready || false,
    });

    // GT benchmark: store result + auto-export + soft reset on successful measurement
    if (gtMode.enabled && gtMode.autoExport && meas.status === "pass") {
      storeGtRunResult(meas, depthMeta, qualityGateSnapshot);
      await gtAutoExportAndAdvance();
      return; // soft reset will restart the capture loop
    }
  } catch (err) {
    pushBodyScaleApiErrorLog({
      sampleId,
      triggerSource,
      mode,
      errorCode: "NETWORK_ERROR",
      details: [],
    });
    if (bsUI.measureStatus) bsUI.measureStatus.textContent = "네트워크 오류";
    if (bsUI.warning) bsUI.warning.textContent = "FastAPI 서버에 연결할 수 없습니다.";
  } finally {
    bodyScaleBetaState.isMeasuring = false;
  }

  // Depth inference — deferred until AFTER API response + UI update.
  // WASM ONNX inference blocks the main thread (~6.5s), so running it here
  // ensures measurement results are already visible to the user.
  if (evaluateDepth) {
    if (bsUI.warning) bsUI.warning.textContent = "Depth 보조 분석 중 (비동기)…";
    setTimeout(() => {
      runDepthBenchmarkForCurrentFrame().then((result) => {
        if (result) {
          bodyScaleBetaState.depthMeta = result;
          const gate = result.latency_ms <= BODY_SCALE_BETA.DEPTH_LATENCY_BUDGET_MS ? "PASS" : "OVER";
          if (bsUI.warning) {
            bsUI.warning.textContent = `Depth 비동기 완료: ${gate} (${result.latency_ms}ms)`;
          }
          pushEventLog("DEPTH_ASYNC_COMPLETE", {
            eventSchemaVersion: "v4",
            sampleId,
            depthMeta: result,
            latencyBudgetMs: BODY_SCALE_BETA.DEPTH_LATENCY_BUDGET_MS,
            gate,
          });
          updateMeasurementLogDepth(sampleId, result);
        }
      }).catch((err) => {
        console.warn("[Depth] Background inference failed:", err.message);
      });
    }, 100); // small delay to flush DOM updates before WASM blocks
  } else {
    s.depthMeta = null;
  }
}

async function detectPoseFromImageFile(file) {
  const imgUrl = URL.createObjectURL(file);
  const img = new Image();
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = reject;
    img.src = imgUrl;
  });

  const visionModule = runtime.pose.visionModule;
  if (!visionModule) {
    URL.revokeObjectURL(imgUrl);
    throw new Error("VISION_MODULE_NOT_READY");
  }
  const filesetResolver = await visionModule.FilesetResolver.forVisionTasks(
    `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${POSE_CDN_VERSION}/wasm`,
  );
  const imageLandmarker = await visionModule.PoseLandmarker.createFromOptions(filesetResolver, {
    runningMode: "IMAGE",
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
    outputSegmentationMasks: true,
    baseOptions: {
      modelAssetPath: POSE_MODEL_URL,
      delegate: "CPU",
    },
  });
  const poseResult = imageLandmarker.detect(img);
  imageLandmarker.close();
  URL.revokeObjectURL(imgUrl);
  return { img, poseResult };
}

function buildAlignmentFromPhotoLandmarks(landmarks, width, height, poseResult) {
  const headLm = landmarks[BODY_SCALE_BETA.HEAD_LANDMARK];
  const footLms = BODY_SCALE_BETA.FOOT_LANDMARKS.map((i) => landmarks[i]).filter(Boolean);
  if (!headLm || footLms.length === 0) return null;
  const headYRatio = typeof headLm.y === "number" ? headLm.y : 0;
  const footYRatio = Math.max(...footLms.map((lm) => (typeof lm.y === "number" ? lm.y : 0)));
  const pixelHeightPx = (footYRatio - headYRatio) * height;
  if (!Number.isFinite(pixelHeightPx) || pixelHeightPx <= 0) return null;
  const clothingOutline = estimateClothingOutlineFromLandmarks(landmarks, width, height);

  // Extract silhouette from photo segmentation mask if available
  let silhouetteShoulderPx = null;
  let silhouetteWaistPx = null;
  let silhouetteChestPx = null;
  let silhouetteHipPx = null;
  let silhouetteMaskAvailable = false;
  if (poseResult && poseResult.segmentationMasks && poseResult.segmentationMasks.length > 0) {
    const mask = poseResult.segmentationMasks[0];
    try {
      if (typeof mask.getAsFloat32Array === "function") {
        const maskData = mask.getAsFloat32Array();
        const silWidths = extractAllSilhouetteWidths(maskData, mask.width, mask.height, landmarks);
        const maskToImageX = width / mask.width;
        silhouetteShoulderPx = silWidths.shoulder != null ? silWidths.shoulder * maskToImageX : null;
        silhouetteWaistPx = silWidths.waist != null ? silWidths.waist * maskToImageX : null;
        silhouetteChestPx = silWidths.chest != null ? silWidths.chest * maskToImageX : null;
        silhouetteHipPx = silWidths.hip != null ? silWidths.hip * maskToImageX : null;
        silhouetteMaskAvailable = true;
      }
    } catch (_e) { /* mask extraction failed, fall through to keypoint-only */ }
  }

  return {
    head_y_ratio: Math.max(0, Math.min(1, headYRatio)),
    foot_y_ratio: Math.max(0, Math.min(1, footYRatio)),
    pixel_height_px: pixelHeightPx,
    shoulder_dist_px: computeLandmarkDistancePx(landmarks, BODY_SCALE_BETA.SHOULDER_LANDMARKS, width, height),
    waist_dist_px: computeLandmarkDistancePx(landmarks, BODY_SCALE_BETA.HIP_LANDMARKS, width, height),
    upper_arm_left_px: computeLandmarkDistancePx(landmarks, [BODY_SCALE_BETA.LEFT_SHOULDER, BODY_SCALE_BETA.LEFT_ELBOW], width, height),
    upper_arm_right_px: computeLandmarkDistancePx(landmarks, [BODY_SCALE_BETA.RIGHT_SHOULDER, BODY_SCALE_BETA.RIGHT_ELBOW], width, height),
    forearm_left_px: computeLandmarkDistancePx(landmarks, [BODY_SCALE_BETA.LEFT_ELBOW, BODY_SCALE_BETA.LEFT_WRIST], width, height),
    forearm_right_px: computeLandmarkDistancePx(landmarks, [BODY_SCALE_BETA.RIGHT_ELBOW, BODY_SCALE_BETA.RIGHT_WRIST], width, height),
    thigh_left_px: computeLandmarkDistancePx(landmarks, [BODY_SCALE_BETA.LEFT_HIP, BODY_SCALE_BETA.LEFT_KNEE], width, height),
    thigh_right_px: computeLandmarkDistancePx(landmarks, [BODY_SCALE_BETA.RIGHT_HIP, BODY_SCALE_BETA.RIGHT_KNEE], width, height),
    lower_leg_left_px: computeLandmarkDistancePx(landmarks, [BODY_SCALE_BETA.LEFT_KNEE, BODY_SCALE_BETA.LEFT_ANKLE], width, height),
    lower_leg_right_px: computeLandmarkDistancePx(landmarks, [BODY_SCALE_BETA.RIGHT_KNEE, BODY_SCALE_BETA.RIGHT_ANKLE], width, height),
    torso_left_px: computeLandmarkDistancePx(landmarks, [BODY_SCALE_BETA.LEFT_SHOULDER, BODY_SCALE_BETA.LEFT_HIP], width, height),
    torso_right_px: computeLandmarkDistancePx(landmarks, [BODY_SCALE_BETA.RIGHT_SHOULDER, BODY_SCALE_BETA.RIGHT_HIP], width, height),
    torso_center_px: computeMidpointDistancePx(
      landmarks,
      [BODY_SCALE_BETA.LEFT_SHOULDER, BODY_SCALE_BETA.RIGHT_SHOULDER],
      [BODY_SCALE_BETA.LEFT_HIP, BODY_SCALE_BETA.RIGHT_HIP],
      width,
      height,
    ),
    inseam_left_px: computeLandmarkDistancePx(landmarks, [BODY_SCALE_BETA.LEFT_HIP, BODY_SCALE_BETA.LEFT_ANKLE], width, height),
    inseam_right_px: computeLandmarkDistancePx(landmarks, [BODY_SCALE_BETA.RIGHT_HIP, BODY_SCALE_BETA.RIGHT_ANKLE], width, height),
    clothing_shoulder_outline_px: clothingOutline.shoulderOutlinePx,
    clothing_inseam_outline_px: clothingOutline.inseamOutlinePx,
    outline_confidence: clothingOutline.outlineConfidence,
    silhouette_shoulder_px: silhouetteShoulderPx,
    silhouette_waist_px: silhouetteWaistPx,
    silhouette_chest_px: silhouetteChestPx,
    silhouette_hip_px: silhouetteHipPx,
    silhouette_mask_available: silhouetteMaskAvailable || null,
    temporal_window_size: BODY_SCALE_BETA.TEMPORAL_WINDOW_SIZE,
    temporal_fusion_method: BODY_SCALE_BETA.TEMPORAL_FUSION_METHOD,
    temporal_trim_ratio: BODY_SCALE_BETA.TEMPORAL_TRIM_RATIO,
    stable_pass_count: BODY_SCALE_BETA.ALIGN_STABLE_N,
  };
}

async function measureFromUploadedPhoto(frontFile, sideFile, refHeightCm, weightKg) {
  if (bsUI.measureStatus) bsUI.measureStatus.textContent = "정면/측면 사진 분석 중…";
  bodyScaleBetaState.isMeasuring = true;
  try {
    const [frontDetected, sideDetected] = await Promise.all([
      detectPoseFromImageFile(frontFile),
      detectPoseFromImageFile(sideFile),
    ]);
    const frontLandmarks = frontDetected?.poseResult?.landmarks?.[0] || null;
    const sideLandmarks = sideDetected?.poseResult?.landmarks?.[0] || null;
    if (!frontLandmarks || !sideLandmarks) {
      if (bsUI.measureStatus) bsUI.measureStatus.textContent = "포즈 미감지";
      return;
    }
    const alignmentFront = buildAlignmentFromPhotoLandmarks(frontLandmarks, frontDetected.img.width, frontDetected.img.height, frontDetected.poseResult);
    const alignmentSide = buildAlignmentFromPhotoLandmarks(sideLandmarks, sideDetected.img.width, sideDetected.img.height, sideDetected.poseResult);
    if (!alignmentFront || !alignmentSide) {
      if (bsUI.measureStatus) bsUI.measureStatus.textContent = "정렬 계산 실패";
      return;
    }

    bodyScaleBetaState.sampleCounter += 1;
    const sampleId = `photo-${Date.now()}-${bodyScaleBetaState.sampleCounter}`;
    const worldLandmarks = frontDetected?.poseResult?.worldLandmarks?.[0] || null;
    const worldHeightCm = estimateHeightFromWorldLandmarks(worldLandmarks);
    const scaleProbe = computeScaleCmPerPx(
      alignmentFront.pixel_height_px,
      refHeightCm,
      worldHeightCm,
    );
    const qualityGateSnapshot = {
      measurable: true,
      environment_grade: "standard_indoor",
      hard_gate_passed: true,
      stale_landmark_ok: true,
      quality_gate_passed: true,
      front_side_ready: true,
      reasons: [],
    };
    // Depth runs non-blocking for photo mode as well
    let depthMeta = null;
    if (shouldEvaluateDepthAssist(qualityGateSnapshot, scaleProbe.scaleSource)) {
      runDepthBenchmarkForCurrentFrame().then((result) => {
        if (result) {
          bodyScaleBetaState.depthMeta = result;
          pushEventLog("DEPTH_ASYNC_COMPLETE", {
            eventSchemaVersion: "v4",
            sampleId,
            depthMeta: result,
            latencyBudgetMs: BODY_SCALE_BETA.DEPTH_LATENCY_BUDGET_MS,
            gate: result.latency_ms <= BODY_SCALE_BETA.DEPTH_LATENCY_BUDGET_MS ? "PASS" : "OVER",
          });
        }
      }).catch((err) => {
        console.warn("[Depth] Photo mode background inference failed:", err.message);
      });
    }
    const calibration = { ref_height_cm: refHeightCm };
    if (weightKg) calibration.weight_kg = weightKg;
    if (worldHeightCm && !refHeightCm) calibration.world_height_cm = worldHeightCm;

    const payload = {
      contract_version: "v1",
      source: "webcam_beta",
      sample_id: sampleId,
      observed_at: new Date().toISOString(),
      frame_ts_ms: 0,
      measurement_mode: "photo",
      alignment: alignmentFront,
      alignment_front: alignmentFront,
      alignment_side: alignmentSide,
      policy: {
        accuracy_grade: BODY_SCALE_BETA.ACCURACY_GRADE,
      },
      quality_gate: qualityGateSnapshot,
      depth_meta: depthMeta, // null — depth async; service uses fixed ratios
      calibration,
    };

    const resp = await fetch(BODY_SCALE_BETA.API_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!resp.ok) {
      const errBody = await resp.json().catch(() => ({}));
      pushBodyScaleApiErrorLog({
        sampleId,
        triggerSource: "PHOTO_UPLOAD",
        mode: "photo",
        httpStatus: resp.status,
        errorCode:
          (errBody && typeof errBody.code === "string" && errBody.code)
            ? errBody.code
            : `HTTP_${resp.status}`,
        details: errBody && errBody.details,
      });
      if (bsUI.measureStatus) bsUI.measureStatus.textContent = `오류: ${errBody.code || resp.status}`;
      return;
    }

    const body = await resp.json();
    const meas = body.normalized && body.normalized.webcam_body_scale_measurement;
    if (!meas) return;
    if (bsUI.measureStatus) {
      bsUI.measureStatus.textContent = meas.status === "pass" ? "✅ PASS (사진)" : `❌ REJECT (${meas.reject_code})`;
    }
    if (bsUI.heightCm && meas.estimate.height_cm !== null && meas.estimate.height_cm !== undefined) {
      bsUI.heightCm.textContent = `${meas.estimate.height_cm} cm`;
    }
    if (bsUI.confidence) bsUI.confidence.textContent = `${Math.round(meas.estimate.confidence * 100)}%`;
    renderBodyScaleDimensionMetrics(meas);
    appendMeasurementResultToScreen(meas, sampleId, "photo");
    if (depthMeta) updateMeasurementLogDepth(sampleId, depthMeta);
    if (bsUI.warning) {
      bsUI.warning.textContent = `[사진] front+side+depth(${depthMeta?.latency_ms || "-"}ms) 기반 측정 완료`;
    }
    pushEventLog("BODYSCALE_BETA_MEASURED", {
      eventSchemaVersion: "v4",
      triggerSource: "PHOTO_UPLOAD",
      sampleId,
      mode: "photo",
      accuracyGrade: BODY_SCALE_BETA.ACCURACY_GRADE,
      poseBackend: runtime.quality.poseBackend,
      detectLatencyMs: runtime.quality.detectLatencyMs,
      poseBenchmark: getPoseBenchmarkSnapshot(),
      captureStepFlow: "photo_front_side_required",
      qualityGate: qualityGateSnapshot,
      status: meas.status,
      rejectCode: meas.reject_code,
      depthMeta,
      shoulderWidthCm: meas.estimate.shoulder_width_cm,
      waistWidthCm: meas.estimate.waist_width_cm,
      shoulderDepthCm: meas.estimate.body_parts?.shoulder?.depth_cm || null,
      waistDepthCm: meas.estimate.body_parts?.waist?.depth_cm || null,
      shoulderCircumferenceCm: meas.estimate.shoulder_circumference_cm,
      waistCircumferenceCm: meas.estimate.waist_circumference_cm,
      armLeftLengthCm: meas.estimate.arm_left_length_cm,
      armRightLengthCm: meas.estimate.arm_right_length_cm,
      legLeftLengthCm: meas.estimate.leg_left_length_cm,
      legRightLengthCm: meas.estimate.leg_right_length_cm,
      torsoLengthCm: meas.estimate.torso_length_cm,
      inseamLengthCm: meas.estimate.inseam_length_cm,
      clothingShoulderWidthCm: meas.estimate.clothing_shoulder_width_cm,
      clothingInseamLengthCm: meas.estimate.clothing_inseam_length_cm,
      clothingOutlineConfidence: meas.estimate.outline_confidence,
      trackingConfidence: runtime.quality.trackingConfidence,
      spineAxisStability: runtime.quality.spineAxisStability,
      worldLandmarkCoverage: runtime.quality.worldLandmarkCoverage,
      spine3dConfidence: runtime.quality.spine3dConfidence,
      poseFailureReasonAtCapture: runtime.quality.poseFailureReason,
      alignmentFrontReady: meas.alignment_front?.alignment_ready || false,
      alignmentSideReady: meas.alignment_side?.alignment_ready || false,
    });
  } catch (err) {
    pushBodyScaleApiErrorLog({
      sampleId: null,
      triggerSource: "PHOTO_UPLOAD",
      mode: "photo",
      errorCode: "NETWORK_OR_ANALYSIS_ERROR",
      details: [],
    });
    if (bsUI.measureStatus) bsUI.measureStatus.textContent = "네트워크/분석 오류";
    if (bsUI.warning) bsUI.warning.textContent = "사진 측정 중 오류가 발생했습니다.";
  } finally {
    bodyScaleBetaState.isMeasuring = false;
  }
}

init().catch((error) => {
  const mapped = mapMediaError(error);
  setError(mapped.code, mapped.message);
});
