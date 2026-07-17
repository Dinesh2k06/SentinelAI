/**
 * Generates a stable SHA-256 hash representing the browser fingerprint
 * using canvas, user agent, resolution, and locale traits.
 */
export async function getDeviceFingerprint(): Promise<string> {
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    let canvasData = "";
    if (ctx) {
      ctx.textBaseline = "top";
      ctx.font = "14px 'Arial'";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = "#f60";
      ctx.fillRect(125, 1, 62, 20);
      ctx.fillStyle = "#069";
      ctx.fillText("SentinelAI, InsdrThreatDetct 1.0", 2, 15);
      ctx.fillStyle = "rgba(102, 204, 0, 0.7)";
      ctx.fillText("SentinelAI, InsdrThreatDetct 1.0", 4, 17);
      canvasData = canvas.toDataURL();
    }

    const fingerprintPayload = [
      navigator.userAgent,
      navigator.language,
      navigator.languages ? navigator.languages.join(",") : "",
      screen.colorDepth,
      screen.width + "x" + screen.height,
      new Date().getTimezoneOffset(),
      navigator.platform || "",
      canvasData
    ].join("|");

    const msgBuffer = new TextEncoder().encode(fingerprintPayload);
    const hashBuffer = await crypto.subtle.digest("SHA-256", msgBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    return hashHex;
  } catch (error) {
    console.error("Fingerprint generation failed, returning fallback", error);
    // Simple fallback string
    return "sentinelai-fallback-fingerprint-9999";
  }
}

/**
 * Returns a clean, user-friendly device name based on User Agent parsing
 */
export function getDeviceName(): string {
  const ua = navigator.userAgent;
  let browser = "Web Browser";
  let os = "Unknown System";

  if (ua.includes("Firefox/")) browser = "Firefox";
  else if (ua.includes("Edg/")) browser = "Microsoft Edge";
  else if (ua.includes("Chrome/")) browser = "Chrome";
  else if (ua.includes("Safari/")) browser = "Safari";
  else if (ua.includes("Opera/") || ua.includes("OPR/")) browser = "Opera";

  if (ua.includes("Windows NT")) os = "Windows OS";
  else if (ua.includes("Macintosh")) os = "macOS";
  else if (ua.includes("Linux")) os = "Linux OS";
  else if (ua.includes("Android")) os = "Android OS";
  else if (ua.includes("iPhone") || ua.includes("iPad")) os = "iOS Device";

  return `${browser} on ${os}`;
}
