/* The sea. One full-screen WebGL2 fragment shader, no libraries.
 *
 *   above water : sky, clouds and sun, the Mukalla shore (limewashed town, palace, minaret) with the
 *                 Hadramawt plateau behind it, wooden boats, a moving sea with Fresnel reflections
 *                 of all of that, sun glitter and foam.
 *   under water : Snell's window, light shafts, caustics on the sand, absorption, drifting particles.
 *
 * The camera sinks through the surface when the person signs in (dive) and comes back up on sign-out.
 * Public API: MFM.sea.init(canvas) / dive() / rise() / setDim() / pointer() / stats().
 * URL switches for testing: ?q=0.5 locks the render scale, ?t=12 freezes the clock.
 */
(function (root) {
  'use strict';
  const MFM = root.MFM = root.MFM || {};

  const VERT = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

  const FRAG = `#version 300 es
precision highp float;
precision highp int;
out vec4 fragColor;

uniform vec2  uRes;
uniform float uTime;
uniform vec2  uLook;
uniform float uCamY;
uniform float uPitch;
uniform float uDim;
uniform float uSplash;

#define PI  3.14159265
#define TAU 6.28318530718
const float FL = 2.35;
const vec3 L = normalize(vec3(0.40, 0.205, -0.892));
const vec3 HAZE = vec3(0.64, 0.78, 0.89);

// ------------------------------------------------------------------ noise
float h21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
             mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.7); a *= 0.5; }
  return s;
}
float fbm3(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 3; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.7); a *= 0.5; }
  return s;
}
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }

// -------------------------------------------------------------------- sea
float waveH(vec2 p, float t, float detail) {
  float h = 0.0;
  h += sin(dot(p, vec2(0.90, 0.40)) * 0.55 + t * 0.85) * 0.55;
  h += sin(dot(p, vec2(-0.50, 0.80)) * 1.05 + t * 1.15) * 0.30;
  h += sin(dot(p, vec2(0.20, -1.00)) * 2.20 + t * 1.65) * 0.15;
  h += sin(dot(p, vec2(1.00, 0.10)) * 4.00 - t * 2.05) * 0.07 * detail;
  h += (fbm3(p * 1.9 + vec2(t * 0.22, -t * 0.15)) - 0.5) * 0.24 * detail;
  return h * 0.20;
}
vec3 waveN(vec2 p, float t, float dist) {
  float e = 0.03 + dist * 0.002;
  float detail = 1.0 / (1.0 + dist * 0.12);
  float hC = waveH(p, t, detail);
  float hX = waveH(p + vec2(e, 0.0), t, detail);
  float hZ = waveH(p + vec2(0.0, e), t, detail);
  float att = 1.0 / (1.0 + dist * 0.030);
  return normalize(vec3(-(hX - hC) / e * att, 1.0, -(hZ - hC) / e * att));
}

// ------------------------------------------------------------------ shore
float terr(float x, float s) {
  float n = fbm(vec2(x, s));
  float q = floor(n * 6.0) / 6.0;
  float f = fract(n * 6.0);
  return mix(q + smoothstep(0.62, 1.0, f) / 6.0, n, 0.10);
}
float townRow(float az, float s, float amp) {
  float b1 = floor(az / (0.0125 * s)), b2 = floor(az / (0.0205 * s) + 3.3);
  float h1 = (0.0100 + 0.0230 * h21(vec2(b1, 1.7 + s))) * amp;
  float h2 = (0.0080 + 0.0200 * h21(vec2(b2, 8.1 + s))) * amp;
  return max(h1, h2);
}
// one row of limewashed houses. the near row also carries the palace and the minaret.
vec4 townLayer(float az, float e, float px, float s, float amp, float haze, bool special) {
  float env = smoothstep(-0.66, -0.58, az) * (1.0 - smoothstep(0.17, 0.25, az));
  float ht = townRow(az, s, amp) * env;
  float kind = 0.0;
  if (special) {
    if (az > -0.335 && az < -0.185) {
      float cren = step(0.5, fract(az / 0.0055)) * 0.0030;
      float tw = (az < -0.315 || az > -0.205) ? 0.062 : 0.0;
      ht = max(ht, max(0.042 + cren, tw));
      kind = 1.0;
    }
    float m = abs(az - 0.045);
    if (m < 0.0042) { ht = max(ht, 0.074); kind = 2.0; }
    if (m < 0.0075) { ht = max(ht, 0.056); kind = 2.0; }
  }
  float at = clamp((ht - e) / px + 0.5, 0.0, 1.0);
  if (at <= 0.0 || ht <= 0.0) return vec4(0.0);
  float fx = fract(az / (0.0125 * s));
  float shade = 1.0 - 0.36 * smoothstep(0.72, 0.92, fx);
  float top = smoothstep(0.0025, 0.0, ht - e);
  vec3 wall = vec3(0.70, 0.58, 0.45) * shade;
  wall = mix(wall, vec3(0.99, 0.93, 0.80), top * 0.85);
  if (kind > 0.5) wall = mix(vec3(0.80, 0.67, 0.52), vec3(1.0, 0.95, 0.84), top * 0.8);
  float wy = fract(e / 0.0046), wx = fract(az / 0.0036);
  float win = step(wy, 0.50) * step(wx, 0.52) * step(0.0024, e) * (1.0 - smoothstep(0.0011, 0.0024, px));
  wall = mix(wall, vec3(0.10, 0.17, 0.25), win * 0.70);
  wall *= 1.0 - 0.14 * smoothstep(0.0030, 0.0, e);
  wall = mix(wall, HAZE, haze);
  return vec4(wall, at);
}
vec4 coast(vec3 d) {
  float e = d.y / max(length(d.xz), 1e-3);
  if (e > 0.165) return vec4(0.0);
  float az = atan(d.x, -d.z);
  float px = 2.0 / (uRes.y * FL);
  vec3 col = vec3(0.0);
  float alpha = 0.0;

  // far mesas (the Hadramawt plateau)
  float hf = 0.060 + 0.105 * terr(az * 2.6 + 2.0, 3.0);
  float af = clamp((hf - e) / px + 0.5, 0.0, 1.0);
  if (af > 0.0) {
    float dp = clamp((hf - e) / 0.060, 0.0, 1.0);
    vec3 c = mix(vec3(0.82, 0.60, 0.42), vec3(0.54, 0.38, 0.33), dp);
    c *= 0.94 + 0.06 * sin(e * 90.0 + az * 3.0);
    c = mix(c, HAZE, 0.30);
    col = c; alpha = af;
  }
  // nearer ridge
  float hn = 0.026 + 0.052 * terr(az * 4.6 + 7.0, 9.0);
  float an = clamp((hn - e) / px + 0.5, 0.0, 1.0);
  if (an > 0.0) {
    float dp = clamp((hn - e) / 0.040, 0.0, 1.0);
    vec3 c = mix(vec3(0.66, 0.44, 0.29), vec3(0.40, 0.28, 0.22), dp);
    c *= 0.94 + 0.06 * sin(e * 140.0 + az * 5.0);
    c = mix(c, HAZE, 0.10);
    col = mix(col, c, an); alpha = alpha + an * (1.0 - alpha);
  }
  // the old fort on the ridge
  float fz = abs(az + 0.48);
  if (fz < 0.020) {
    float fh = hn + 0.010 + 0.004 * step(0.5, fract(az / 0.004));
    float afort = clamp((fh - e) / px + 0.5, 0.0, 1.0) * step(0.0, e - hn + 0.0045);
    col = mix(col, vec3(0.34, 0.26, 0.22), afort);
    alpha = alpha + afort * (1.0 - alpha);
  }
  // the town: a hazier row behind, the near row in front
  vec4 tf = townLayer(az + 0.004, e, px, 0.8, 1.30, 0.30, false);
  col = mix(col, tf.rgb, tf.a); alpha = alpha + tf.a * (1.0 - alpha);
  vec4 tn = townLayer(az, e, px, 1.0, 1.0, 0.04, true);
  col = mix(col, tn.rgb, tn.a); alpha = alpha + tn.a * (1.0 - alpha);
  return vec4(col, alpha);
}

// -------------------------------------------------------------------- sky
vec3 skyBase(vec3 d) {
  float e = clamp(d.y, 0.0, 1.0);
  vec3 zen = vec3(0.04, 0.20, 0.52);
  vec3 mid = vec3(0.20, 0.48, 0.80);
  vec3 c = mix(HAZE, mid, smoothstep(0.0, 0.20, e));
  c = mix(c, zen, smoothstep(0.16, 0.85, e));
  float s = max(dot(d, L), 0.0);
  c += vec3(1.0, 0.80, 0.52) * pow(s, 8.0) * 0.12;
  c += vec3(1.0, 0.88, 0.66) * pow(s, 80.0) * 0.45;
  c += vec3(1.0, 0.95, 0.86) * (pow(s, 1800.0) * 26.0 + smoothstep(0.99983, 0.99995, s) * 55.0);
  return c;
}
vec3 cloudLayer(vec3 d, vec3 base) {
  if (d.y < 0.012) return base;
  vec2 uv = d.xz / (d.y + 0.14) * 0.85 + vec2(uTime * 0.012, 0.0);
  float c  = fbm(uv * 1.3);
  float c2 = fbm(uv * 1.3 + normalize(L.xz) * 0.07);
  float cov = smoothstep(0.57, 0.80, c) * (1.0 - 0.92 * smoothstep(0.975, 0.997, dot(d, L)));
  float lit = clamp(0.55 + (c - c2) * 5.0, 0.0, 1.0);
  vec3 cc = mix(vec3(0.55, 0.63, 0.75), vec3(1.0, 0.97, 0.92), lit);
  cc += vec3(1.0, 0.85, 0.6) * pow(max(dot(d, L), 0.0), 12.0) * 0.22;
  float fade = smoothstep(0.012, 0.15, d.y);
  return mix(base, cc, cov * fade * 0.92);
}
vec3 sky(vec3 d) {
  vec3 c = cloudLayer(d, skyBase(d));
  vec4 k = coast(d);
  return mix(c, k.rgb, k.a);
}

// ------------------------------------------------------------------ boats
float triD(vec2 p, vec2 a, vec2 b, vec2 c) {
  if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) < 0.0) { vec2 t = b; b = c; c = t; }
  vec2 e0 = b - a, e1 = c - b, e2 = a - c;
  vec2 n0 = normalize(vec2(e0.y, -e0.x)), n1 = normalize(vec2(e1.y, -e1.x)), n2 = normalize(vec2(e2.y, -e2.x));
  return max(max(dot(p - a, n0), dot(p - b, n1)), dot(p - c, n2));
}
float boxD(vec2 p, vec2 c, vec2 b) { vec2 d = abs(p - c) - b; return max(d.x, d.y); }

// local boat space: metres, +u is the bow, v is up from the waterline. returns rgb + alpha.
vec4 boatLocal(vec2 q, float kind, float pxm) {
  vec3 col = vec3(0.0);
  float a = 0.0;
  float yb = -0.40 + 0.95 * pow(abs(q.x) / 4.7, 2.4);
  float yt = 1.10 + 1.15 * smoothstep(2.2, 4.7, q.x) + 0.45 * smoothstep(-3.3, -4.7, q.x);
  float dh = max(max(yb - q.y, q.y - yt), abs(q.x) - 4.7);
  float ah = clamp(0.5 - dh / pxm, 0.0, 1.0);
  if (ah > 0.0) {
    vec3 hull = vec3(0.17, 0.09, 0.06);
    if (kind > 0.5) hull = vec3(0.92, 0.93, 0.92);
    if (q.y > 0.18 && q.y < 0.40) hull = (kind > 0.5) ? vec3(0.10, 0.34, 0.62) : vec3(0.08, 0.42, 0.48);
    if (q.y > 0.72) hull = (kind > 0.5) ? vec3(0.96, 0.96, 0.95) : vec3(0.86, 0.84, 0.76);
    hull *= 0.92 + 0.10 * smoothstep(-4.5, 4.5, -q.x);
    col = hull; a = ah;
  }
  if (kind < 0.5) {
    // lateen sail on a slanted yard
    float ds = triD(q, vec2(2.9, 1.30), vec2(-3.9, 1.55), vec2(0.9, 8.3));
    float as = clamp(0.5 - ds / pxm, 0.0, 1.0);
    if (as > 0.0) {
      vec3 sc = vec3(0.95, 0.92, 0.84) * (0.93 + 0.07 * step(0.5, fract(q.y * 0.8 + q.x * 0.22)));
      col = mix(col, sc, as); a = a + as * (1.0 - a);
    }
    float dm = boxD(q, vec2(0.9, 4.3), vec2(0.07, 3.1));
    float am = clamp(0.5 - dm / pxm, 0.0, 1.0);
    col = mix(col, vec3(0.20, 0.12, 0.08), am); a = a + am * (1.0 - a);
  } else {
    float dc = boxD(q, vec2(-1.6, 1.95), vec2(1.15, 0.85));
    float ac = clamp(0.5 - dc / pxm, 0.0, 1.0);
    col = mix(col, vec3(0.97, 0.97, 0.96), ac); a = a + ac * (1.0 - a);
    float dw = boxD(q, vec2(-1.0, 2.0), vec2(0.55, 0.32));
    col = mix(col, vec3(0.12, 0.20, 0.28), clamp(0.5 - dw / pxm, 0.0, 1.0) * ac);
    float dk = boxD(q, vec2(-4.9, 0.55), vec2(0.35, 0.55));
    float ak = clamp(0.5 - dk / pxm, 0.0, 1.0);
    col = mix(col, vec3(0.12, 0.12, 0.13), ak); a = a + ak * (1.0 - a);
  }
  return vec4(col, a);
}
vec3 drawBoat(vec3 col, vec2 p, vec3 B, float kind, float yaw, float pitch, float camY, float ph) {
  float dist = B.y;
  float s = FL / dist;
  float bx = FL * tan(atan(B.x / dist) + yaw);
  float by = FL * tan(-atan(camY / dist) - pitch);
  vec2 q = (p - vec2(bx, by)) / s;
  if (abs(q.x) > 9.0 || q.y > 10.0 || q.y < -5.5) return col;
  float roll = sin(uTime * 0.7 + ph) * 0.035;
  float cr = cos(roll), sr = sin(roll);
  q = mat2(cr, -sr, sr, cr) * q;
  q.y -= sin(uTime * 0.9 + ph * 1.7) * 0.10;
  float pxm = (2.0 / uRes.y) / s;
  if (q.y >= -0.02) {
    vec4 b = boatLocal(q, kind, pxm);
    b.a *= smoothstep(-0.02, 0.05, q.y);
    return mix(col, b.rgb, b.a);
  }
  vec2 qr = vec2(q.x + 0.20 * sin(q.y * 6.0 + uTime * 2.0 + ph), -q.y);
  vec4 b = boatLocal(qr, kind, pxm * 2.0);
  vec3 rc = b.rgb * 0.62 + vec3(0.00, 0.05, 0.09);
  return mix(col, rc, b.a * 0.55 * exp(q.y * 0.35));
}

// ------------------------------------------------------------- under water
vec3 caustic(vec2 uv, float time) {
  vec2 p = mod(uv * TAU, TAU) - 250.0;
  vec2 i = p;
  float c = 1.0;
  for (int n = 0; n < 4; n++) {
    float t = time * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + t) / 0.005), p.y / (cos(i.y + t) / 0.005)));
  }
  c /= 4.0;
  c = 1.17 - pow(c, 1.4);
  return vec3(pow(abs(c), 8.0));
}
vec3 waterFog(vec3 rd, float camY) {
  float up = clamp(rd.y * 1.6 + 0.45, 0.0, 1.0);
  float depth = clamp(-camY / 12.0, 0.0, 1.0);
  vec3 deepc = vec3(0.002, 0.034, 0.075);
  vec3 midc  = vec3(0.008, 0.150, 0.235);
  vec3 nearc = vec3(0.060, 0.480, 0.560);
  vec3 c = mix(midc, deepc, depth * 0.75 + (1.0 - up) * 0.45);
  return mix(c, nearc, up * (1.0 - depth * 0.8) * 0.85);
}
vec3 underwater(vec3 ro, vec3 rd) {
  float camD = -ro.y;
  vec3 fog = waterFog(rd, ro.y);
  vec3 col = fog;
  float tEnd = 60.0;
  if (rd.y > 0.0) {
    float t = camD / rd.y;
    vec3 sp = ro + rd * t;
    vec3 nUp = waveN(sp.xz, uTime, t * 0.4);
    vec3 rf = refract(rd, -nUp, 1.333);
    vec3 surf;
    if (dot(rf, rf) < 1e-4) {
      vec3 rr = reflect(rd, -nUp);
      surf = waterFog(vec3(rr.x, -rr.y * 0.4, rr.z), ro.y - 2.0) * 1.25;
    } else {
      float cosI = clamp(dot(rd, nUp), 0.0, 1.0);
      float fr = 0.02 + 0.98 * pow(1.0 - cosI, 5.0);
      vec3 skyc = sky(rf);
      surf = mix(skyc, waterFog(reflect(rd, -nUp), ro.y), clamp(fr, 0.0, 0.85));
    }
    float a = exp(-t * 0.040);
    col = mix(fog, surf, a * 0.92);
    tEnd = min(t, 60.0);
  } else {
    float D = 7.0;
    float tb = (-D - ro.y) / rd.y;
    tEnd = min(tb, 70.0);
    if (tb < 70.0) {
      vec3 bp = ro + rd * tb;
      float ripple = fbm3(bp.xz * vec2(0.55, 1.7));
      vec3 sand = vec3(0.66, 0.60, 0.46) * (0.50 + 0.65 * ripple);
      vec3 cs = caustic(bp.xz * 0.11, uTime * 0.55);
      vec3 lit = sand * (0.30 + 1.7 * cs.x) * exp(-D * 0.07);
      vec3 trans = exp(-vec3(0.20, 0.052, 0.030) * tb);
      col = lit * trans + fog * (1.0 - trans);
    }
  }
  // light shafts
  vec3 Ld = normalize(refract(-L, vec3(0.0, 1.0, 0.0), 1.0 / 1.333));
  float shaft = 0.0;
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float span = min(tEnd, 42.0);
  for (int i = 0; i < 12; i++) {
    float ti = (float(i) + jit) / 12.0 * span;
    vec3 q = ro + rd * ti;
    float z = -q.y;
    if (z > 0.0) {
      vec2 s = q.xz + Ld.xz * (z / Ld.y);
      float pat = smoothstep(0.45, 0.88, vnoise(s * 0.20 + vec2(uTime * 0.05, 0.0)));
      pat *= 0.55 + 0.45 * sin(dot(s, vec2(0.8, 0.6)) * 0.9 + uTime * 0.7);
      shaft += pat * exp(-z * 0.075) * (span / 12.0);
    }
  }
  float phase = 0.35 + 0.65 * pow(max(dot(rd, -Ld), 0.0), 3.0);
  col += vec3(0.42, 0.80, 0.86) * shaft * 0.060 * phase;
  return col;
}

float snow(vec2 uv, float scale, float speed, float seed) {
  vec2 g = uv * scale;
  g.y += uTime * speed;
  vec2 id = floor(g), f = fract(g) - 0.5;
  float r = h21(id + seed);
  vec2 c = (vec2(h21(id + seed + 7.1), h21(id + seed + 3.3)) - 0.5) * 0.6;
  float d = length(f - c);
  return smoothstep(0.07 + 0.05 * r, 0.0, d) * step(0.62, r);
}
float bubbles(vec2 p, float amount) {
  float acc = 0.0;
  for (int l = 0; l < 3; l++) {
    float sc = 4.0 + float(l) * 5.0;
    vec2 g = p * sc;
    g.y -= uTime * (0.7 + float(l) * 0.5);
    vec2 id = floor(g), f = fract(g) - 0.5;
    float r = h21(id + float(l) * 11.0);
    vec2 c = (vec2(h21(id + 1.7), h21(id + 4.1)) - 0.5) * 0.5;
    float rad = 0.07 + 0.17 * r;
    float d = length(f - c);
    float ring = smoothstep(rad, rad - 0.035, d) * 0.35 + smoothstep(rad - 0.03, rad, d) * smoothstep(rad + 0.03, rad, d) * 0.9;
    acc += ring * step(1.0 - amount * 0.5, r);
  }
  return acc;
}

// --------------------------------------------------------------- main
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }

void main() {
  vec2 p = (gl_FragCoord.xy * 2.0 - uRes) / uRes.y;
  float yaw = uLook.x * 0.045;
  float pitch = uPitch - uLook.y * 0.018;
  float bob = sin(uTime * 0.55) * 0.05;
  vec3 ro = vec3(sin(uTime * 0.04) * 0.4, uCamY + bob, 0.0);
  vec3 rd = rotY(yaw) * rotX(pitch) * normalize(vec3(p.x, p.y, -FL));
  vec3 col;

  if (ro.y > 0.0) {
    if (rd.y >= -0.0004) {
      col = sky(rd);
    } else {
      float t = min(-ro.y / rd.y, 900.0);
      vec3 pos = ro + rd * t;
      vec3 n = waveN(pos.xz, uTime, t);
      float ndv = clamp(dot(n, -rd), 0.0, 1.0);
      float F = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
      vec3 r = reflect(rd, n);
      r.y = abs(r.y);
      vec3 refl = sky(r);
      float wh = waveH(pos.xz, uTime, 1.0 / (1.0 + t * 0.12));
      float sss = clamp(0.48 + wh * 2.4, 0.0, 1.0) * clamp(dot(n, L) * 0.5 + 0.62, 0.0, 1.0);
      vec3 deep = vec3(0.006, 0.060, 0.130);
      vec3 turq = vec3(0.012, 0.330, 0.400);
      vec3 body = mix(deep, turq, sss * 0.85 + 0.08);
      col = mix(body, refl * 0.92, F);
      float glitter = pow(max(dot(r, L), 0.0), 420.0) * 9.0 * (1.0 - smoothstep(0.0, 160.0, t) * 0.5);
      col += vec3(1.0, 0.92, 0.75) * glitter;
      float crest = smoothstep(0.10, 0.34, wh) * (1.0 - smoothstep(18.0, 70.0, t));
      float foam = smoothstep(0.55, 0.85, fbm3(pos.xz * 3.2 + vec2(uTime * 0.3, 0.0))) * crest;
      col = mix(col, vec3(0.94, 0.98, 0.98), foam * 0.35);
      col = mix(col, HAZE, 1.0 - exp(-t * 0.0011));
    }
    // boats
    col = drawBoat(col, p, vec3(-14.0, 112.0, 0.0), 0.0, yaw, pitch, ro.y, 0.0);
    col = drawBoat(col, p, vec3(-70.0, 190.0, 0.0), 0.0, yaw, pitch, ro.y, 2.1);
    col = drawBoat(col, p, vec3(40.0, 150.0, 0.0), 1.0, yaw, pitch, ro.y, 4.3);
    // glow around the sun
    vec2 sunP = vec2(FL * tan(atan(L.x, -L.z) + yaw), FL * tan(asin(L.y) - pitch));
    float gd = length(p - sunP);
    col += vec3(1.0, 0.86, 0.60) * (0.10 / (1.0 + gd * gd * 5.0) + 0.05 * exp(-gd * 2.2));
  } else {
    col = underwater(ro, rd);
    float sA = snow(p + uLook * 0.08, 14.0, 0.12, 1.0) * 0.55 + snow(p + uLook * 0.04, 26.0, 0.18, 5.0) * 0.40 + snow(p, 44.0, 0.25, 9.0) * 0.30;
    col += vec3(0.55, 0.80, 0.85) * sA * 0.22;
  }

  // crossing the surface: foam, bubbles, a wash of white
  float cross = 1.0 - smoothstep(0.0, 1.3, abs(ro.y));
  float wob = fbm3(p * 5.0 + uTime * 2.5);
  col = mix(col, vec3(0.78, 0.94, 0.97), cross * (0.26 + 0.30 * wob));
  float bub = bubbles(p, uSplash);
  col += vec3(0.75, 0.95, 1.0) * bub * uSplash * 0.55;

  col *= mix(1.0, 0.60, uDim);
  col = aces(col * 0.82);
  col = pow(col, vec3(1.0 / 1.08));
  float vg = 1.0 - 0.32 * pow(length(p * vec2(0.62, 0.78)), 2.4);
  col *= vg;
  col += (h21(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * 0.010;
  fragColor = vec4(col, 1.0);
}`;

  const PRESETS = {
    surface: { camY: 2.1, pitch: 0.05, dim: 0.0 },
    deep: { camY: -3.4, pitch: 0.24, dim: 0.16 },
  };
  const ease = {
    inOut: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
    out: (x) => 1 - Math.pow(1 - x, 3),
  };
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;

  const qs = new URLSearchParams(root.location.search);
  const lockQ = qs.has('q') ? Math.max(0.15, Math.min(1.5, parseFloat(qs.get('q')) || 0.6)) : null;
  const fixedT = qs.has('t') ? parseFloat(qs.get('t')) || 0 : null;

  const sea = {
    ok: false,
    state: { camY: PRESETS.surface.camY, pitch: PRESETS.surface.pitch, dim: PRESETS.surface.dim, splash: 0 },
    look: { x: 0, y: 0, tx: 0, ty: 0 },
    scale: lockQ || 0.7,
    mode: 'surface',
  };
  let gl = null, prog = null, canvas = null, U = {};
  let raf = 0, running = false, anim = null, still = false, lastNow = 0, avg = 16, framesSince = 0, frames = 0, t0 = performance.now(), failed = 0;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader error');
    return s;
  }

  function resize() {
    if (!canvas) return;
    const dpr = Math.min(root.devicePixelRatio || 1, 2);
    const w = Math.max(2, Math.floor(canvas.clientWidth * dpr * sea.scale));
    const h = Math.max(2, Math.floor(canvas.clientHeight * dpr * sea.scale));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
  }

  function draw(now) {
    resize();
    const t = fixedT !== null ? fixedT : (now - t0) / 1000 + 3.0;
    const L = sea.look;
    L.x += (L.tx - L.x) * 0.06; L.y += (L.ty - L.y) * 0.06;
    gl.uniform2f(U.uRes, canvas.width, canvas.height);
    gl.uniform1f(U.uTime, t);
    gl.uniform2f(U.uLook, L.x, L.y);
    gl.uniform1f(U.uCamY, sea.state.camY);
    gl.uniform1f(U.uPitch, sea.state.pitch);
    gl.uniform1f(U.uDim, sea.state.dim);
    gl.uniform1f(U.uSplash, sea.state.splash);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function tick(now) {
    raf = 0;
    if (!running) return;
    if (anim) {
      const k = Math.min(1, (now - anim.t0) / anim.ms);
      anim.step(k);
      if (k >= 1) { const done = anim.done; anim = null; if (done) done(); }
    }
    try { draw(now); failed = 0; } catch (e) { if (++failed > 3) { running = false; document.documentElement.classList.add('no-gl'); return; } }
    // adapt the render scale to the machine
    if (lastNow) {
      const dt = Math.min(100, now - lastNow);
      avg = avg * 0.92 + dt * 0.08;
      if (!lockQ && !still && ++framesSince > 20) {
        if (avg > 26 && sea.scale > 0.34) { sea.scale = Math.max(0.34, sea.scale * 0.86); framesSince = 0; }
        else if (avg < 17.5 && sea.scale < 1.0 && framesSince > 120) { sea.scale = Math.min(1.0, sea.scale * 1.07); framesSince = 0; }
      }
    }
    lastNow = now; frames++;
    if (!still || anim) raf = requestAnimationFrame(tick);
  }

  function kick() {
    if (!sea.ok) return;
    running = true;
    if (!raf) raf = requestAnimationFrame(tick);
  }

  function reduce() { return !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches); }

  /** Animate the camera. step(k) gets 0..1 and writes sea.state. */
  function play(ms, step, done) {
    if (!sea.ok) { step(1); if (done) done(); return Promise.resolve(); }
    return new Promise((resolve) => {
      if (anim && anim.done) anim.done();
      if (reduce() || ms <= 0) { step(1); anim = null; kick(); if (done) done(); resolve(); return; }
      anim = { t0: performance.now(), ms, step, done: () => { if (done) done(); resolve(); } };
      kick();
    });
  }

  sea.init = function (el) {
    canvas = el;
    try {
      gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
      if (!gl) throw new Error('webgl2 unavailable');
      prog = gl.createProgram();
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      ['uRes', 'uTime', 'uLook', 'uCamY', 'uPitch', 'uDim', 'uSplash'].forEach((n) => { U[n] = gl.getUniformLocation(prog, n); });
      sea.ok = true;
    } catch (e) {
      console.warn('sea: falling back to the still backdrop -', e.message);
      document.documentElement.classList.add('no-gl');
      sea.ok = false;
      return false;
    }
    still = reduce();
    root.addEventListener('resize', () => { if (still) kick(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { running = false; } else { lastNow = 0; kick(); } });
    kick();
    return true;
  };

  sea.setMode = function (name, ms) {
    const to = PRESETS[name]; if (!to) return Promise.resolve();
    sea.mode = name;
    const from = { camY: sea.state.camY, pitch: sea.state.pitch, dim: sea.state.dim };
    return play(ms === undefined ? 0 : ms, (k) => {
      const e = ease.inOut(k);
      sea.state.camY = lerp(from.camY, to.camY, e); sea.state.pitch = lerp(from.pitch, to.pitch, e); sea.state.dim = lerp(from.dim, to.dim, e);
    });
  };

  /** The sign-in moment: plunge through the surface and settle underwater. */
  sea.dive = function (dim) {
    const A = PRESETS.surface, B = PRESETS.deep, dimEnd = dim === undefined ? B.dim : dim;
    sea.mode = 'deep';
    return play(2600, (k) => {
      const e = ease.inOut(k);
      sea.state.camY = lerp(A.camY, B.camY, e);
      sea.state.pitch = lerp(A.pitch, B.pitch, e) - 0.50 * Math.sin(Math.PI * smooth(0.08, 0.92, k));
      sea.state.dim = lerp(A.dim, dimEnd, smooth(0.55, 1, k));
      sea.state.splash = Math.exp(-Math.pow((k - 0.46) / 0.12, 2));
    }, () => { sea.state.splash = 0; });
  };

  sea.rise = function () {
    const A = PRESETS.deep, B = PRESETS.surface, from = { dim: sea.state.dim, camY: sea.state.camY, pitch: sea.state.pitch };
    sea.mode = 'surface';
    return play(2200, (k) => {
      const e = ease.inOut(k);
      sea.state.camY = lerp(from.camY, B.camY, e);
      sea.state.pitch = lerp(from.pitch, B.pitch, e) + 0.18 * Math.sin(Math.PI * smooth(0.1, 0.9, k));
      sea.state.dim = lerp(from.dim, B.dim, smooth(0.0, 0.6, k));
      sea.state.splash = Math.exp(-Math.pow((k - 0.58) / 0.12, 2));
    }, () => { sea.state.splash = 0; });
  };

  sea.setDim = function (v, ms) {
    const from = sea.state.dim;
    return play(ms === undefined ? 600 : ms, (k) => { sea.state.dim = lerp(from, v, ease.out(k)); });
  };

  sea.pointer = function (x, y) { sea.look.tx = x; sea.look.ty = y; if (still) kick(); };
  sea.stats = function () { return { ok: sea.ok, scale: +sea.scale.toFixed(2), w: canvas ? canvas.width : 0, h: canvas ? canvas.height : 0, avgMs: +avg.toFixed(1), frames, mode: sea.mode, state: Object.assign({}, sea.state) }; };
  sea.stop = function () { running = false; };
  sea.start = kick;

  MFM.sea = sea;
})(window);
