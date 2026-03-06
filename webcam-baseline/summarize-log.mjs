#!/usr/bin/env node

import fs from "node:fs/promises";
import path from "node:path";

function toNumberOrNull(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function mean(values) {
  if (values.length === 0) {
    return null;
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function max(values) {
  if (values.length === 0) {
    return null;
  }
  return Math.max(...values);
}

function min(values) {
  if (values.length === 0) {
    return null;
  }
  return Math.min(...values);
}

function formatNumber(value, digits = 2, suffix = "") {
  if (value === null) {
    return "n/a";
  }
  return `${value.toFixed(digits)}${suffix}`;
}

function parseTsMs(ts) {
  const parsed = Date.parse(ts);
  return Number.isFinite(parsed) ? parsed : null;
}

function rangesOverlap(startA, endA, startB, endB) {
  return startA <= endB && startB <= endA;
}

function classifyInferredStall(window, visibilityWindows, stallEventWindows) {
  const startMs = parseTsMs(window.startTs);
  const endMs = parseTsMs(window.endTs);

  if (startMs === null || endMs === null) {
    return "loop_pause_or_restart";
  }

  const overlapsVisibility = visibilityWindows.some((item) => rangesOverlap(startMs, endMs, item.startMs, item.endMs));
  if (overlapsVisibility) {
    return "visibility_pause_or_power_saving";
  }

  const overlapsStallEvent = stallEventWindows.some((item) => rangesOverlap(startMs, endMs, item.startMs, item.endMs));
  if (overlapsStallEvent) {
    return "actual_frame_delay";
  }

  return "loop_pause_or_restart";
}

function hasPermissionRetryRecovery(sortedEventsByTs) {
  for (let index = 0; index < sortedEventsByTs.length; index += 1) {
    const current = sortedEventsByTs[index].entry;
    if (current.event !== "CAMERA_REQUEST_FAILED" || current.errorCode !== "PERMISSION_DENIED") {
      continue;
    }

    let hasRetryRequested = false;
    for (let lookahead = index + 1; lookahead < sortedEventsByTs.length; lookahead += 1) {
      const candidate = sortedEventsByTs[lookahead].entry;

      if (candidate.event === "RETRY_REQUESTED") {
        hasRetryRequested = true;
      }

      if (candidate.event === "CAMERA_STREAM_READY") {
        if (hasRetryRequested || candidate.trigger === "RETRY_BUTTON") {
          return true;
        }
        break;
      }
    }
  }

  return false;
}

function hasVisibilityRecovery(visibilityPausedEvents, visibilityResumedEvents, streamRecoveredEvents) {
  if (visibilityPausedEvents.length === 0 || visibilityResumedEvents.length === 0) {
    return false;
  }

  const loopRestoreObserved = visibilityResumedEvents.some((entry) => entry.resumePath === "LOOP_RESTORED");
  if (loopRestoreObserved) {
    return true;
  }

  return streamRecoveredEvents.length > 0;
}

function normalizePayload(parsed) {
  if (Array.isArray(parsed)) {
    const logs = parsed.map((item) => ({
      type: "metric",
      ts: item.ts,
      state: "running",
      windowFps: toNumberOrNull(item.fps),
      windowDropRate: null,
      cumulativeDropRate: toNumberOrNull(item.dropRate),
      stallCount: null,
      resolution: item.resolution,
      heapMb: toNumberOrNull(item.heapMb),
    }));

    return {
      schema: "legacy-array-v1",
      app: "unknown",
      environment: null,
      gateConfig: null,
      logs,
    };
  }

  if (parsed && Array.isArray(parsed.logs)) {
    return {
      schema: parsed.schemaVersion || "capture-runtime-v2",
      app: parsed.app || "webcam-baseline",
      environment: parsed.environment || null,
      gateConfig: parsed.gateConfig || null,
      logs: parsed.logs,
    };
  }

  throw new Error("지원하지 않는 로그 형식입니다. 배열 또는 { logs: [...] } JSON이 필요합니다.");
}

function summarizeLogs(payload) {
  const metricLogs = payload.logs.filter(
    (entry) => entry && (entry.type === "metric" || typeof entry.windowFps === "number" || typeof entry.fps === "number"),
  );
  const eventLogs = payload.logs.filter((entry) => entry && entry.type === "event");
  const stallEvents = eventLogs.filter((entry) => entry.event === "STALL");
  const tracksStoppedEvents = eventLogs.filter((entry) => entry.event === "TRACKS_STOPPED");
  const visibilityPausedEvents = eventLogs.filter((entry) => entry.event === "VISIBILITY_PAUSED");
  const visibilityResumedEvents = eventLogs.filter((entry) => entry.event === "VISIBILITY_RESUMED");
  const visibilityStateChangedEvents = eventLogs.filter((entry) => entry.event === "VISIBILITY_STATE_CHANGED");
  const streamRecoveredEvents = eventLogs.filter((entry) => entry.event === "STREAM_RECOVERED");
  const streamRecoverFailedEvents = eventLogs.filter((entry) => entry.event === "STREAM_RECOVER_FAILED");
  const cameraRequestStartedEvents = eventLogs.filter((entry) => entry.event === "CAMERA_REQUEST_STARTED");
  const cameraStreamReadyEvents = eventLogs.filter((entry) => entry.event === "CAMERA_STREAM_READY");
  const cameraRequestFailedEvents = eventLogs.filter((entry) => entry.event === "CAMERA_REQUEST_FAILED");
  const retryRequestedEvents = eventLogs.filter((entry) => entry.event === "RETRY_REQUESTED");
  const poseInitStartedEvents = eventLogs.filter((entry) => entry.event === "POSE_INIT_STARTED");
  const poseInitReadyEvents = eventLogs.filter((entry) => entry.event === "POSE_INIT_READY");
  const poseInitFailedEvents = eventLogs.filter((entry) => entry.event === "POSE_INIT_FAILED");
  const poseResultMissingEvents = eventLogs.filter((entry) => entry.event === "POSE_RESULT_MISSING");
  const gateRejectedEvents = eventLogs.filter((entry) => entry.event === "GATE_REJECTED");
  const gatePassedEvents = eventLogs.filter((entry) => entry.event === "GATE_PASSED");
  const triggerFiredEvents = eventLogs.filter((entry) => entry.event === "TRIGGER_FIRED");
  const triggerHandlerFailedEvents = eventLogs.filter((entry) => entry.event === "TRIGGER_HANDLER_FAILED");

  const fpsValues = metricLogs
    .map((entry) => toNumberOrNull(entry.windowFps ?? entry.fps))
    .filter((value) => value !== null);
  const windowDropValues = metricLogs
    .map((entry) => toNumberOrNull(entry.windowDropRate))
    .filter((value) => value !== null);
  const cumulativeDropValues = metricLogs
    .map((entry) => toNumberOrNull(entry.cumulativeDropRate ?? entry.dropRate))
    .filter((value) => value !== null);
  const kpValues = metricLogs.map((entry) => toNumberOrNull(entry.kpConfidence)).filter((value) => value !== null);
  const motionValues = metricLogs.map((entry) => toNumberOrNull(entry.motion)).filter((value) => value !== null);
  const lumaValues = metricLogs.map((entry) => toNumberOrNull(entry.luma)).filter((value) => value !== null);
  const blurValues = metricLogs.map((entry) => toNumberOrNull(entry.blur)).filter((value) => value !== null);
  const stablePassValues = metricLogs
    .map((entry) => toNumberOrNull(entry.stablePassCount))
    .filter((value) => value !== null);
  const gateStatusValues = metricLogs
    .map((entry) => (typeof entry.gateStatus === "string" ? entry.gateStatus : null))
    .filter((value) => value !== null);
  const rejectCodeValues = metricLogs
    .map((entry) => (typeof entry.rejectCode === "string" ? entry.rejectCode : null))
    .filter((value) => value !== null && value !== "NONE");
  const heapValues = metricLogs.map((entry) => toNumberOrNull(entry.heapMb)).filter((value) => value !== null);
  const resolutions = Array.from(
    new Set(metricLogs.map((entry) => (typeof entry.resolution === "string" ? entry.resolution : null)).filter(Boolean)),
  );
  const stallGaps = stallEvents.map((entry) => toNumberOrNull(entry.gapMs)).filter((value) => value !== null);
  const metricTimeMs = metricLogs
    .map((entry) => {
      return parseTsMs(entry.ts);
    })
    .filter((value) => value !== null);

  const inferredStallWindows = [];
  for (let index = 1; index < metricTimeMs.length; index += 1) {
    const gapMs = metricTimeMs[index] - metricTimeMs[index - 1];
    if (gapMs > 2000) {
      inferredStallWindows.push({
        startTs: metricLogs[index - 1].ts,
        endTs: metricLogs[index].ts,
        gapMs,
      });
    }
  }

  const inferredStallGaps = inferredStallWindows.map((item) => item.gapMs);

  const metricStart = metricLogs[0]?.ts || null;
  const metricEnd = metricLogs[metricLogs.length - 1]?.ts || null;
  const metricEndMs = parseTsMs(metricEnd);
  const finalCumulativeDrop = cumulativeDropValues.length > 0 ? cumulativeDropValues[cumulativeDropValues.length - 1] : null;
  const lastMetricStallCount = metricLogs.length > 0 ? toNumberOrNull(metricLogs[metricLogs.length - 1]?.stallCount) : null;

  const stallEventWindows = stallEvents
    .map((entry) => {
      const startMs = parseTsMs(entry.startTs);
      const endMs = parseTsMs(entry.endTs);
      if (startMs === null || endMs === null) {
        return null;
      }
      return {
        startMs,
        endMs,
      };
    })
    .filter(Boolean);

  const sortedEventsByTs = [...eventLogs]
    .map((entry) => ({
      entry,
      tsMs: parseTsMs(entry.ts),
    }))
    .filter((item) => item.tsMs !== null)
    .sort((left, right) => left.tsMs - right.tsMs);

  const pendingVisibilityPauses = [];
  const visibilityWindows = [];

  sortedEventsByTs.forEach((item) => {
    if (item.entry.event === "VISIBILITY_PAUSED") {
      pendingVisibilityPauses.push({
        startTs: item.entry.ts,
        startMs: item.tsMs,
      });
      return;
    }

    if (item.entry.event === "VISIBILITY_RESUMED" && pendingVisibilityPauses.length > 0) {
      const started = pendingVisibilityPauses.shift();
      visibilityWindows.push({
        startTs: started.startTs,
        endTs: item.entry.ts,
        durationMs: Math.max(0, item.tsMs - started.startMs),
        startMs: started.startMs,
        endMs: item.tsMs,
      });
    }
  });

  pendingVisibilityPauses.forEach((started) => {
    const fallbackEndMs = metricEndMs ?? started.startMs;
    visibilityWindows.push({
      startTs: started.startTs,
      endTs: metricEnd || started.startTs,
      durationMs: Math.max(0, fallbackEndMs - started.startMs),
      startMs: started.startMs,
      endMs: fallbackEndMs,
    });
  });

  const inferredStallClassification = inferredStallWindows.map((window) => ({
    ...window,
    cause: classifyInferredStall(window, visibilityWindows, stallEventWindows),
  }));

  const classificationCounts = {
    visibility_pause_or_power_saving: 0,
    loop_pause_or_restart: 0,
    actual_frame_delay: 0,
  };

  inferredStallClassification.forEach((item) => {
    classificationCounts[item.cause] += 1;
  });

  const permissionDeniedFailures = cameraRequestFailedEvents.filter((entry) => entry.errorCode === "PERMISSION_DENIED");
  const scenarioFlags = {
    permissionRetryRecovered: hasPermissionRetryRecovery(sortedEventsByTs),
    visibilityRecoveryObserved: hasVisibilityRecovery(
      visibilityPausedEvents,
      visibilityResumedEvents,
      streamRecoveredEvents,
    ),
  };

  const gateStatusCounts = {
    waiting: 0,
    reject: 0,
    pass: 0,
  };
  gateStatusValues.forEach((value) => {
    if (Object.prototype.hasOwnProperty.call(gateStatusCounts, value)) {
      gateStatusCounts[value] += 1;
    }
  });

  const rejectCodeCounts = {
    LOW_LIGHT: 0,
    MOTION_BLUR: 0,
    UNSTABLE_POSE: 0,
  };
  const rejectSource = gateRejectedEvents.length > 0 ? gateRejectedEvents.map((entry) => entry.rejectCode) : rejectCodeValues;
  rejectSource.forEach((value) => {
    if (Object.prototype.hasOwnProperty.call(rejectCodeCounts, value)) {
      rejectCodeCounts[value] += 1;
    }
  });

  const latestMetric = metricLogs.length > 0 ? metricLogs[metricLogs.length - 1] : null;

  return {
    schema: payload.schema,
    app: payload.app,
    environment: payload.environment,
    gateConfig: payload.gateConfig,
    metricSamples: metricLogs.length,
    eventSamples: eventLogs.length,
    metricStart,
    metricEnd,
    resolutions,
    windowFps: {
      average: mean(fpsValues),
      min: min(fpsValues),
      max: max(fpsValues),
    },
    windowDropRate: {
      average: mean(windowDropValues),
      max: max(windowDropValues),
    },
    cumulativeDropRate: {
      final: finalCumulativeDrop,
      max: max(cumulativeDropValues),
    },
    quality: {
      kpConfidence: {
        average: mean(kpValues),
        min: min(kpValues),
        max: max(kpValues),
      },
      motion: {
        average: mean(motionValues),
        max: max(motionValues),
      },
      luma: {
        average: mean(lumaValues),
        min: min(lumaValues),
        max: max(lumaValues),
      },
      blur: {
        average: mean(blurValues),
        min: min(blurValues),
        max: max(blurValues),
      },
      stablePassFrames: {
        max: max(stablePassValues),
      },
      gateStatusCounts,
      rejectCodeCounts,
      latest: {
        gateStatus: latestMetric?.gateStatus || null,
        rejectCode: latestMetric?.rejectCode || null,
        stablePassCount: toNumberOrNull(latestMetric?.stablePassCount),
      },
    },
    stall: {
      eventCount: stallEvents.length,
      countFromMetricTail: lastMetricStallCount,
      maxGapMs: max(stallGaps),
      inferredCountFromMetricTs: inferredStallGaps.length,
      inferredMaxGapMs: max(inferredStallGaps),
      visibilityPauseEvents: visibilityPausedEvents.length,
      visibilityResumeEvents: visibilityResumedEvents.length,
      visibilityStateChangedEvents: visibilityStateChangedEvents.length,
      streamRecoveredEvents: streamRecoveredEvents.length,
      streamRecoverFailedEvents: streamRecoverFailedEvents.length,
      events: stallEvents.map((entry) => ({
        startTs: entry.startTs,
        endTs: entry.endTs,
        gapMs: toNumberOrNull(entry.gapMs),
      })),
      visibilityWindows: visibilityWindows.map((item) => ({
        startTs: item.startTs,
        endTs: item.endTs,
        durationMs: item.durationMs,
      })),
      inferredFromMetricTs: inferredStallWindows,
      inferredClassification: {
        counts: classificationCounts,
        windows: inferredStallClassification,
      },
    },
    cameraFlow: {
      requestStartedEvents: cameraRequestStartedEvents.length,
      streamReadyEvents: cameraStreamReadyEvents.length,
      requestFailedEvents: cameraRequestFailedEvents.length,
      permissionDeniedFailures: permissionDeniedFailures.length,
      retryRequestedEvents: retryRequestedEvents.length,
    },
    poseFlow: {
      initStartedEvents: poseInitStartedEvents.length,
      initReadyEvents: poseInitReadyEvents.length,
      initFailedEvents: poseInitFailedEvents.length,
      resultMissingEvents: poseResultMissingEvents.length,
    },
    gateFlow: {
      rejectedEvents: gateRejectedEvents.length,
      passedEvents: gatePassedEvents.length,
      triggerFiredEvents: triggerFiredEvents.length,
      triggerHandlerFailedEvents: triggerHandlerFailedEvents.length,
    },
    scenario: scenarioFlags,
    heapMb: {
      average: mean(heapValues),
      max: max(heapValues),
    },
    trackStopEvents: tracksStoppedEvents.length,
  };
}

function printSummary(summary, inputPath, options) {
  console.log(`# Capture Summary: ${path.basename(inputPath)}`);
  console.log(`- schema: ${summary.schema}`);
  console.log(`- app: ${summary.app}`);
  console.log(`- browser label: ${summary.environment?.browserLabel || "n/a"}`);
  console.log(`- metric samples: ${summary.metricSamples}`);
  console.log(`- event samples: ${summary.eventSamples}`);
  console.log(`- metric start: ${summary.metricStart || "n/a"}`);
  console.log(`- metric end: ${summary.metricEnd || "n/a"}`);
  console.log(`- resolutions: ${summary.resolutions.length > 0 ? summary.resolutions.join(", ") : "n/a"}`);
  if (summary.gateConfig) {
    console.log(
      `- gate config(N/kp/motion/luma/blur): ${summary.gateConfig.stableWindow ?? "n/a"} / ${summary.gateConfig.kpMin ?? "n/a"} / ${summary.gateConfig.motionMax ?? "n/a"} / ${summary.gateConfig.lumaMin ?? "n/a"}~${summary.gateConfig.lumaMax ?? "n/a"} / ${summary.gateConfig.blurMin ?? "n/a"}`,
    );
  }
  console.log(
    `- window fps(avg/min/max): ${formatNumber(summary.windowFps.average)} / ${formatNumber(summary.windowFps.min)} / ${formatNumber(summary.windowFps.max)}`,
  );
  console.log(
    `- window drop(avg/max): ${formatNumber(summary.windowDropRate.average, 2, "%")} / ${formatNumber(summary.windowDropRate.max, 2, "%")}`,
  );
  console.log(
    `- cumulative drop(final/max): ${formatNumber(summary.cumulativeDropRate.final, 2, "%")} / ${formatNumber(summary.cumulativeDropRate.max, 2, "%")}`,
  );
  console.log(
    `- quality kp(avg/min/max): ${formatNumber(summary.quality.kpConfidence.average)} / ${formatNumber(summary.quality.kpConfidence.min)} / ${formatNumber(summary.quality.kpConfidence.max)}`,
  );
  console.log(
    `- quality motion(avg/max): ${formatNumber(summary.quality.motion.average, 4)} / ${formatNumber(summary.quality.motion.max, 4)}`,
  );
  console.log(
    `- quality luma(avg/min/max): ${formatNumber(summary.quality.luma.average, 1)} / ${formatNumber(summary.quality.luma.min, 1)} / ${formatNumber(summary.quality.luma.max, 1)}`,
  );
  console.log(
    `- quality blur(avg/min/max): ${formatNumber(summary.quality.blur.average, 1)} / ${formatNumber(summary.quality.blur.min, 1)} / ${formatNumber(summary.quality.blur.max, 1)}`,
  );
  console.log(
    `- gate status counts(waiting/reject/pass): ${summary.quality.gateStatusCounts.waiting} / ${summary.quality.gateStatusCounts.reject} / ${summary.quality.gateStatusCounts.pass}`,
  );
  console.log(
    `- reject counts(LOW_LIGHT/MOTION_BLUR/UNSTABLE_POSE): ${summary.quality.rejectCodeCounts.LOW_LIGHT} / ${summary.quality.rejectCodeCounts.MOTION_BLUR} / ${summary.quality.rejectCodeCounts.UNSTABLE_POSE}`,
  );
  console.log(
    `- latest gate(status/reject/stable): ${summary.quality.latest.gateStatus || "n/a"} / ${summary.quality.latest.rejectCode || "n/a"} / ${summary.quality.latest.stablePassCount ?? "n/a"}`,
  );
  console.log(`- stable pass frames max: ${formatNumber(summary.quality.stablePassFrames.max, 0)}`);
  console.log(
    `- stall(eventCount/metricTail/maxGapMs): ${summary.stall.eventCount} / ${summary.stall.countFromMetricTail ?? "n/a"} / ${formatNumber(summary.stall.maxGapMs, 0, "ms")}`,
  );
  console.log(
    `- inferred stall from metric ts(count/maxGapMs): ${summary.stall.inferredCountFromMetricTs} / ${formatNumber(summary.stall.inferredMaxGapMs, 0, "ms")}`,
  );
  console.log(
    `- visibility pause/resume events: ${summary.stall.visibilityPauseEvents} / ${summary.stall.visibilityResumeEvents}`,
  );
  console.log(`- visibility state changed events: ${summary.stall.visibilityStateChangedEvents}`);
  console.log(
    `- stream recover events(success/fail): ${summary.stall.streamRecoveredEvents} / ${summary.stall.streamRecoverFailedEvents}`,
  );
  console.log(
    `- camera requests(started/ready/failed): ${summary.cameraFlow.requestStartedEvents} / ${summary.cameraFlow.streamReadyEvents} / ${summary.cameraFlow.requestFailedEvents}`,
  );
  console.log(
    `- permission denied failures / retry requests: ${summary.cameraFlow.permissionDeniedFailures} / ${summary.cameraFlow.retryRequestedEvents}`,
  );
  console.log(
    `- pose init(started/ready/failed) + missing result: ${summary.poseFlow.initStartedEvents} / ${summary.poseFlow.initReadyEvents} / ${summary.poseFlow.initFailedEvents} + ${summary.poseFlow.resultMissingEvents}`,
  );
  console.log(
    `- gate events(rejected/passed/trigger/handlerFail): ${summary.gateFlow.rejectedEvents} / ${summary.gateFlow.passedEvents} / ${summary.gateFlow.triggerFiredEvents} / ${summary.gateFlow.triggerHandlerFailedEvents}`,
  );
  console.log(
    `- inferred stall classification(visibility/loop/frame): ${summary.stall.inferredClassification.counts.visibility_pause_or_power_saving} / ${summary.stall.inferredClassification.counts.loop_pause_or_restart} / ${summary.stall.inferredClassification.counts.actual_frame_delay}`,
  );
  console.log(
    `- scenario flags(permissionRetryRecovered/visibilityRecoveryObserved): ${summary.scenario.permissionRetryRecovered} / ${summary.scenario.visibilityRecoveryObserved}`,
  );
  console.log(
    `- heap(avg/max): ${formatNumber(summary.heapMb.average, 2, "MB")} / ${formatNumber(summary.heapMb.max, 2, "MB")}`,
  );
  console.log(`- track stop events: ${summary.trackStopEvents}`);

  if (!options.showStalls) {
    return;
  }

  const eventStalls = [...summary.stall.events]
    .filter((item) => typeof item.gapMs === "number")
    .sort((left, right) => right.gapMs - left.gapMs)
    .slice(0, 10);

  const inferredStalls = [...summary.stall.inferredFromMetricTs]
    .sort((left, right) => right.gapMs - left.gapMs)
    .slice(0, 10);

  const classifiedInferredStalls = [...summary.stall.inferredClassification.windows]
    .sort((left, right) => right.gapMs - left.gapMs)
    .slice(0, 10);

  console.log("\n## Top STALL events");
  if (eventStalls.length === 0) {
    console.log("- n/a");
  } else {
    eventStalls.forEach((item, index) => {
      console.log(`- [${index + 1}] gap=${item.gapMs}ms | ${item.startTs} -> ${item.endTs}`);
    });
  }

  console.log("\n## Top inferred stalls from metric timestamps");
  if (inferredStalls.length === 0) {
    console.log("- n/a");
  } else {
    inferredStalls.forEach((item, index) => {
      console.log(`- [${index + 1}] gap=${item.gapMs}ms | ${item.startTs} -> ${item.endTs}`);
    });
  }

  console.log("\n## Inferred stall classification (Top 10)");
  if (classifiedInferredStalls.length === 0) {
    console.log("- n/a");
  } else {
    classifiedInferredStalls.forEach((item, index) => {
      console.log(`- [${index + 1}] cause=${item.cause} | gap=${item.gapMs}ms | ${item.startTs} -> ${item.endTs}`);
    });
  }
}

async function main() {
  const args = process.argv.slice(2);
  const inputPath = args.find((arg) => !arg.startsWith("--"));
  const showStalls = args.includes("--show-stalls");

  if (!inputPath) {
    console.error("Usage: node webcam-baseline/summarize-log.mjs <log-json-path> [--show-stalls]");
    process.exitCode = 1;
    return;
  }

  const absolutePath = path.resolve(inputPath);
  const raw = await fs.readFile(absolutePath, "utf8");
  const parsed = JSON.parse(raw);
  const payload = normalizePayload(parsed);
  const summary = summarizeLogs(payload);
  printSummary(summary, absolutePath, { showStalls });
}

main().catch((error) => {
  console.error(`[capture-log-summary] ${error.message}`);
  process.exitCode = 1;
});
