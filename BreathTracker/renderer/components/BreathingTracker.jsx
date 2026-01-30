import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { getChestROI } from "../Utility/getChestROI";
// Dynamically import ApexCharts (avoid SSR)
const Chart = dynamic(() => import("react-apexcharts"), { ssr: false });

const BreathingTracker = () => {
   // DOM refs
   const videoRef = useRef(null);
   const canvasRef = useRef(null);
   const animationFrameRef = useRef(null);
   
   // Library refs
   const poseRef = useRef(null);
   const cameraRef = useRef(null);
   const opencvReadyRef = useRef(false);
   
   // Optical Flow state (OpenCV Mats)
   const prevGrayRef = useRef(null);      // Previous grayscale frame
   const pointsRef = useRef(null);        // Current tracking points (cv.Mat)
   const roiRef = useRef(null);           // Chest bounding box {x, y, w, h}
   const filteredValRef = useRef(0);      // Smoothed breathing value
   
   // ROI locking (prevent re-init spam)
   const lastRoiUpdateRef = useRef(0);
   const lastInitRef = useRef(0);
   
   // Baseline drift removal
   const baselineRef = useRef(0);
   
   // Graph data state
   const [series, setSeries] = useState([
     { name: "Breathing", data: [] }
   ]);
   
   // Constants
   const SMOOTHING_ALPHA = 0.2;        // Signal smoothing (0.2 = stable)
   const BASELINE_ALPHA = 0.02;        // Drift removal (0.02 = slow adaptation)
   const BUFFER_SIZE = 150;            // Graph shows last 150 points
   const ROI_UPDATE_INTERVAL = 1000;   // Update ROI every 1 second
   const INIT_INTERVAL = 1000;         // Reinit points max every 1 second

console.log(series,"series");
useEffect(() => {
  console.log(opencvReadyRef.current,"opencvReadyRef.current");
}, [opencvReadyRef.current]);
   useEffect(() => {
    let isMounted = true;
  
    const waitForOpenCV = async () => {
      console.log("🔍 [OpenCV Check] Starting OpenCV wait...");
      console.log("🔍 [OpenCV Check] typeof cv:", typeof cv);
      console.log("🔍 [OpenCV Check] window.cv exists:", typeof window.cv !== "undefined");
      
      return new Promise((resolve) => {
        // Check 1: Already fully loaded
        if (typeof cv !== "undefined" && cv.Mat) {
          console.log("✅ [OpenCV Check] Already loaded! cv.Mat exists");
          console.log("✅ [OpenCV Check] Available methods:", Object.keys(cv).slice(0, 10));
          opencvReadyRef.current = true;
          resolve();
          return;
        }
    
        // Check 2: cv exists but not initialized
        if (typeof cv !== "undefined") {
          console.log("⏳ [OpenCV Check] cv exists but Mat not ready. Waiting for onRuntimeInitialized...");
          cv.onRuntimeInitialized = () => {
            console.log("✅ [OpenCV Check] onRuntimeInitialized fired!");
            console.log("✅ [OpenCV Check] cv.Mat exists:", typeof cv.Mat !== "undefined");
            opencvReadyRef.current = true;
            resolve();
          };
          return;
        }
    
        // Check 3: cv doesn't exist yet, start polling
        console.log("⏳ [OpenCV Check] cv not found. Starting polling every 200ms...");
        let pollCount = 0;
        const checkInterval = setInterval(() => {
          pollCount++;
          console.log(`⏳ [OpenCV Check] Poll attempt ${pollCount}...`);
          
          if (typeof cv !== "undefined" && cv.Mat) {
            console.log("✅ [OpenCV Check] Polling succeeded! cv.Mat found");
            clearInterval(checkInterval);
            opencvReadyRef.current = true;
            resolve();
          }
        }, 200);
    
        // Timeout after 20 seconds
        setTimeout(() => {
          clearInterval(checkInterval);
          console.error("❌ [OpenCV Check] TIMEOUT after 20 seconds");
          console.error("❌ [OpenCV Check] typeof cv:", typeof cv);
          console.error("❌ [OpenCV Check] Script tag exists:", !!document.querySelector('#opencv-js'));
          console.error("❌ [OpenCV Check] Script loaded:", document.querySelector('#opencv-js')?.complete);
          resolve(); // Continue anyway
        }, 20000);
      });
    };
    const initMediaPipe = async () => {
      try {
        await waitForOpenCV();
        if (!opencvReadyRef.current) return;
  
        // Import MediaPipe modules
        const { Pose } = await import("@mediapipe/pose");
        const { Camera } = await import("@mediapipe/camera_utils");
  
        // Initialize Pose detector
        const pose = new Pose({
          locateFile: (file) =>
            `https://cdn.jsdelivr.net/npm/@mediapipe/pose/${file}`,
        });
  
        pose.setOptions({
          modelComplexity: 1,
          smoothLandmarks: true,
          minDetectionConfidence: 0.6,
          minTrackingConfidence: 0.6,
        });
  
        // MediaPipe callback: ONLY updates ROI, not breathing value
        pose.onResults((results) => {

          if (!isMounted || !results.poseLandmarks || !canvasRef.current) {
            return;
          }
  
          const landmarks = results.poseLandmarks;
          const width = canvasRef.current.width;
          const height = canvasRef.current.height;
  
          const roi = getChestROI(landmarks, width, height);

          if (roi) {
            const now = Date.now();
            // Lock ROI updates to 1-second intervals (prevents tracking reset spam)
            if (now - lastRoiUpdateRef.current > ROI_UPDATE_INTERVAL) {

              roiRef.current = roi;
              lastRoiUpdateRef.current = now;
            }
          }
        });
  
        poseRef.current = pose;

             // Setup video stream
      if (videoRef.current && canvasRef.current) {
        const camera = new Camera(videoRef.current, {
          onFrame: async () => {
            if (videoRef.current && poseRef.current) {
              await poseRef.current.send({ image: videoRef.current });
            }
          },
          width: 640,
          height: 480,
        });

        cameraRef.current = camera;
        camera.start();

        // Start OpenCV processing loop
        processFrame();
      }
    } catch (error) {
      console.error("Error initializing:", error);
    }
  };
  const processFrame = () => {
    // Exit if unmounted or not ready
    if (!isMounted || !videoRef.current || !canvasRef.current) {
      animationFrameRef.current = requestAnimationFrame(processFrame);
      return;
    }

    if (!opencvReadyRef.current || typeof cv === "undefined" || !cv.Mat) {
      animationFrameRef.current = requestAnimationFrame(processFrame);
      return;
    }

    if (videoRef.current.readyState !== 4) {
      animationFrameRef.current = requestAnimationFrame(processFrame);
      return;
    }

    try {
      const ctx = canvasRef.current.getContext("2d");
      const canvas = canvasRef.current;

      // Draw video to canvas (mirrored for user comfort)
      ctx.save();
      ctx.scale(-1, 1);
      ctx.drawImage(videoRef.current, -canvas.width, 0, canvas.width, canvas.height);
      ctx.restore();

      // Validate canvas
      if (canvas.width === 0 || canvas.height === 0) {
        animationFrameRef.current = requestAnimationFrame(processFrame);
        return;
      }

      // Convert canvas to OpenCV grayscale Mat
      let src = null;
      let gray = null;

      try {
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        if (!imageData || !imageData.data || imageData.data.length === 0) {
          animationFrameRef.current = requestAnimationFrame(processFrame);
          return;
        }

        src = cv.matFromImageData(imageData);
        if (!src || src.empty()) {
          if (src) src.delete();
          animationFrameRef.current = requestAnimationFrame(processFrame);
          return;
        }

        gray = new cv.Mat();
        cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);

        if (gray.empty()) {
          if (gray) gray.delete();
          if (src) src.delete();
          animationFrameRef.current = requestAnimationFrame(processFrame);
          return;
        }
      } catch (cvError) {
        console.error("OpenCV conversion error:", cvError);
        if (src) src.delete();
        if (gray) gray.delete();
        animationFrameRef.current = requestAnimationFrame(processFrame);
        return;
      }

      // Process optical flow if we have ROI
      if (roiRef.current && gray && !gray.empty()) {
        const roi = roiRef.current;

        // Validate ROI bounds
        if (roi.x < 0 || roi.y < 0 || 
            roi.x + roi.w > gray.cols || roi.y + roi.h > gray.rows) {
          gray.delete();
          src.delete();
          animationFrameRef.current = requestAnimationFrame(processFrame);
          return;
        }

        // BRANCH A: Initialize tracking points if lost
        const now = Date.now();
        const needsReinit = !pointsRef.current || pointsRef.current.rows < 5;
        const canReinit = now - lastInitRef.current > INIT_INTERVAL;

        if (needsReinit && canReinit) {
          lastInitRef.current = now;

          try {
            // Create mask limited to ROI
            let mask = new cv.Mat.zeros(gray.rows, gray.cols, cv.CV_8UC1);
            let rect = new cv.Rect(roi.x, roi.y, roi.w, roi.h);
            let roiMask = mask.roi(rect);
            roiMask.setTo(new cv.Scalar(255));

            // Find good features to track (corners, edges in shirt texture)
            let corners = new cv.Mat();
            cv.goodFeaturesToTrack(
              gray,
              corners,
              100,     // maxCorners: track up to 100 points
              0.3,     // qualityLevel: only strong corners
              7,       // minDistance: spread points apart
              mask,    // Only in chest ROI
              7,       // blockSize
              false,
              0.04
            );

            if (corners.rows > 0) {
              if (pointsRef.current) pointsRef.current.delete();
              pointsRef.current = corners;

              if (prevGrayRef.current) prevGrayRef.current.delete();
              prevGrayRef.current = gray.clone();
            } else {
              corners.delete();
              gray.delete();
              src.delete();
              animationFrameRef.current = requestAnimationFrame(processFrame);
              return;
            }

            mask.delete();
          } catch (initError) {
            console.error("Error initializing tracking:", initError);
            gray.delete();
            src.delete();
            animationFrameRef.current = requestAnimationFrame(processFrame);
            return;
          }
        }
        // BRANCH B: Track existing points with optical flow
        else if (prevGrayRef.current && !prevGrayRef.current.empty() && 
                 pointsRef.current && pointsRef.current.rows > 0) {
          try {
            let nextPts = new cv.Mat();
            let status = new cv.Mat();
            let err = new cv.Mat();

            // Lucas-Kanade Optical Flow
            cv.calcOpticalFlowPyrLK(
              prevGrayRef.current,  // Previous frame
              gray,                 // Current frame
              pointsRef.current,    // Previous points
              nextPts,              // Output: new positions
              status,               // Output: tracking status (1=success, 0=lost)
              err,
              new cv.Size(15, 15),  // Search window size
              2,                     // Pyramid levels
              new cv.TermCriteria(cv.TERM_CRITERIA_EPS | cv.TERM_CRITERIA_COUNT, 10, 0.03)
            );

            // Extract Y-axis motion (breathing signal)
            let sumY = 0;
            let count = 0;
            let goodPoints = [];

            if (status && nextPts && pointsRef.current) {
              for (let i = 0; i < status.rows; i++) {
                if (status.data[i] === 1) { // Successfully tracked
                  const oldY = pointsRef.current.data32F[i * 2 + 1];
                  const newY = nextPts.data32F[i * 2 + 1];
                  const dy = newY - oldY; // Vertical displacement
                  sumY += dy;
                  count++;
                  goodPoints.push(i);
                }
              }
            }

            // If we have enough good tracking points
            if (count > 5) {
              // Average vertical motion (raw signal)
              const avgMotion = -(sumY / count) * 25; // Invert and scale
              // Negative because chest expansion = upward movement = negative pixel change

              // Remove baseline drift (slow changes from posture/camera)
              baselineRef.current =
                BASELINE_ALPHA * avgMotion +
                (1 - BASELINE_ALPHA) * baselineRef.current;

              const motion = avgMotion - baselineRef.current;

              // Smooth signal (removes jitter)
              filteredValRef.current =
                SMOOTHING_ALPHA * motion +
                (1 - SMOOTHING_ALPHA) * filteredValRef.current;

              // Update graph
              setSeries((prev) => {
                const newData = [...prev[0].data, filteredValRef.current]
                  .slice(-BUFFER_SIZE);
                return [{ name: "Breathing", data: newData }];
              });

              // Keep only successfully tracked points for next frame
              if (goodPoints.length > 0) {
                let goodPts = new cv.Mat(goodPoints.length, 1, cv.CV_32FC2);
                for (let i = 0; i < goodPoints.length; i++) {
                  const idx = goodPoints[i];
                  goodPts.data32F[i * 2] = nextPts.data32F[idx * 2];
                  goodPts.data32F[i * 2 + 1] = nextPts.data32F[idx * 2 + 1];
                }

                pointsRef.current.delete();
                pointsRef.current = goodPts;
              }

              // Visualize tracking points on canvas
              ctx.save();
              ctx.scale(-1, 1); // Unmirror for drawing
              for (let i = 0; i < goodPoints.length; i++) {
                const idx = goodPoints[i];
                const x = nextPts.data32F[idx * 2];
                const y = nextPts.data32F[idx * 2 + 1];
                ctx.beginPath();
                ctx.arc(-x, y, 2, 0, 2 * Math.PI); // Mirror x-coordinate
                ctx.fillStyle = "#00ff00";
                ctx.fill();
              }
              ctx.restore();
            }

            // Update previous frame
            if (prevGrayRef.current) prevGrayRef.current.delete();
            prevGrayRef.current = gray.clone();

            // Cleanup
            nextPts.delete();
            status.delete();
            err.delete();
          } catch (flowError) {
            console.error("Optical flow error:", flowError);
            gray.delete();
            src.delete();
            animationFrameRef.current = requestAnimationFrame(processFrame);
            return;
          }
        }

        gray.delete();
      } else {
        gray.delete();
      }

      if (src) src.delete();
    } catch (error) {
      console.error("Frame processing error:", error);
    }

    // Continue loop
    animationFrameRef.current = requestAnimationFrame(processFrame);
  };
  initMediaPipe();

  // Cleanup on unmount
  return () => {
    isMounted = false;

    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }

    if (cameraRef.current) {
      cameraRef.current.stop();
    }

    if (poseRef.current) {
      poseRef.current.close();
    }

    // Delete OpenCV Mats to free memory
    if (prevGrayRef.current) {
      try { prevGrayRef.current.delete(); } catch (e) {}
    }
    if (pointsRef.current) {
      try { pointsRef.current.delete(); } catch (e) {}
    }
  };
}, []);

const chartOptions = {
  chart: {
    type: "area",
    animations: {
      enabled: true,
      easing: "linear",
      dynamicAnimation: {
        speed: 100,
      },
    },
    toolbar: { show: false },
    zoom: { enabled: false },
  },
  dataLabels: { enabled: false },
  stroke: {
    curve: "smooth",
    width: 2,
  },
  fill: {
    type: "gradient",
    gradient: {
      shadeIntensity: 1,
      opacityFrom: 0.7,
      opacityTo: 0.3,
    },
  },
  xaxis: {
    labels: { show: false },
    axisBorder: { show: false },
    axisTicks: { show: false },
  },
  yaxis: {
    title: { text: "Breathing Amplitude" },
    labels: {
      formatter: (val) => val.toFixed(2),
    },
  },
  grid: {
    borderColor: "#e7e7e7",
    row: { colors: ["#f3f3f3", "transparent"], opacity: 0.5 },
  },
  tooltip: { enabled: false },
  colors: ["#00E396"],
};
  return (
    <div
    style={{
      minHeight: "100vh",
      background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
      padding: "20px",
    }}
  >
    <div
      style={{
        maxWidth: "1200px",
        margin: "0 auto",
      }}
    >
      <h1
        style={{
          textAlign: "center",
          color: "white",
          fontSize: "2.5rem",
          marginBottom: "30px",
        }}
      >
        AURAFLOW - Breathing Tracker
      </h1>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "20px",
          marginBottom: "20px",
        }}
      >
        {/* Camera Feed with Tracking Points */}
        <div
          style={{
            background: "white",
            borderRadius: "15px",
            padding: "20px",
            boxShadow: "0 8px 32px rgba(0,0,0,0.1)",
          }}
        >
          <h2 style={{ marginTop: 0, color: "#333" }}>Camera Feed</h2>
          <video
            ref={videoRef}
            style={{ display: "none" }}
            playsInline
            muted
          />
          <canvas
            ref={canvasRef}
            width={640}
            height={480}
            style={{
              width: "100%",
              height: "auto",
              borderRadius: "10px",
            }}
          />
        </div>

        {/* Breathing Waveform Graph */}
        <div
          style={{
            background: "white",
            borderRadius: "15px",
            padding: "20px",
            boxShadow: "0 8px 32px rgba(0,0,0,0.1)",
          }}
        >
          <h2 style={{ marginTop: 0, color: "#333" }}>Breathing Pattern</h2>
          {series[0].data.length > 0 && (
            <Chart
              options={chartOptions}
              series={series}
              type="area"
              height={400}
            />
          )}
        </div>
      </div>


    </div>
  </div>
);
  
};

export default BreathingTracker;