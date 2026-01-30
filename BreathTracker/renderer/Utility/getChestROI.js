export const getChestROI = (landmarks, width, height) => {
    const leftShoulder = landmarks[11];
    const rightShoulder = landmarks[12];
    const leftHip = landmarks[23];
    const rightHip = landmarks[24];
  
    if (!leftShoulder || !rightShoulder || !leftHip || !rightHip) {
      return null;
    }
  
    // Calculate chest region: from shoulders to 70% toward hips
    const shoulderY = (leftShoulder.y + rightShoulder.y) / 2;
    const hipY = (leftHip.y + rightHip.y) / 2;
    
    // Calculate bounding box
    const x1 = Math.min(leftShoulder.x, rightShoulder.x) * width;
    const x2 = Math.max(leftShoulder.x, rightShoulder.x) * width;
    const y1 = Math.min(leftShoulder.y, rightShoulder.y) * height;
    const y2 = (shoulderY + (hipY - shoulderY) * 0.7) * height; // 70% down to hips (safer)
  
    let x = Math.floor(x1);
    let y = Math.floor(y1);
    let w = Math.floor(x2 - x1);
    let h = Math.floor(y2 - y1);
  
    // CRITICAL: Clamp ROI to image bounds
    x = Math.max(0, Math.min(x, width - 10));
    y = Math.max(0, Math.min(y, height - 10));
    w = Math.max(10, Math.min(w, width - x));
    h = Math.max(10, Math.min(h, height - y));
  
    // Validate box size
    if (w < 10 || h < 10) return null;
  
    return { x, y, w, h };
  };