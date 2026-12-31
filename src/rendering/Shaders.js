const THREE = window.THREE;

export const GodRaysShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uSunScreenPos: { value: new THREE.Vector2(0.5, 0.8) },
    uExposure: { value: 0.06 },
    uCameraNear: { value: 0.1 },
    uCameraFar: { value: 56.0 },
    uTint: { value: new THREE.Vector3(0.80, 0.89, 0.89) }
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    #include <packing>
    uniform sampler2D tDiffuse; uniform sampler2D tDepth;
    uniform vec2 uSunScreenPos; uniform float uExposure;
    uniform float uCameraNear; uniform float uCameraFar;
    uniform vec3 uTint;
    varying vec2 vUv;
    void main(){
      vec4 base = texture2D(tDiffuse, vUv);
      float depth = texture2D(tDepth, vUv).x;
      float viewZ = perspectiveDepthToViewZ(depth, uCameraNear, uCameraFar);
      float linearDepth = -viewZ;
      float mask = smoothstep(20.0, 44.0, linearDepth);
      vec3 rays = vec3(0.0);
      const int SAMPLES = 20;
      for(int i=0; i<SAMPLES; i++){
        float t = float(i)/float(SAMPLES);
        vec2 offset = (vUv - uSunScreenPos) * t * 0.34;
        vec3 s = texture2D(tDiffuse, vUv - offset).rgb;
        float sLum = dot(s, vec3(0.2126, 0.7152, 0.0722));
        float skyWeight = smoothstep(0.24, 0.70, sLum);
        rays += s * skyWeight * (1.0 - t);
      }
      rays /= float(SAMPLES);
      gl_FragColor = vec4(base.rgb + rays * mask * uExposure * uTint, base.a);
    }`
};

export const FilmGrainShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrainAmount: { value: 0.014 },
    uGradeStrength: { value: 0.0 },
    uNewMoonStrength: { value: 0.0 },
    uTwilightStrength: { value: 1.0 },
    uDisplayBrightness: { value: 0.0 },
    uDisplayContrast: { value: 1.0 },
    uDisplaySaturation: { value: 1.0 },
    uDisplayShadows: { value: 0.0 },
    uDisplayHighlights: { value: 0.0 }
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uGrainAmount; uniform float uGradeStrength; uniform float uNewMoonStrength; uniform float uTwilightStrength;
    uniform float uDisplayBrightness; uniform float uDisplayContrast; uniform float uDisplaySaturation; uniform float uDisplayShadows; uniform float uDisplayHighlights;
    varying vec2 vUv;
    float rand(vec2 c){ return fract(sin(dot(c.xy,vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec4 t = texture2D(tDiffuse, vUv);

      // Gentle photographic softness via tight 4-tap optical diffusion
      vec2 softOff = vec2(0.00065, 0.00085);
      vec3 softAvg = (
        texture2D(tDiffuse, vUv + vec2(softOff.x, 0.0)).rgb +
        texture2D(tDiffuse, vUv - vec2(softOff.x, 0.0)).rgb +
        texture2D(tDiffuse, vUv + vec2(0.0, softOff.y)).rgb +
        texture2D(tDiffuse, vUv - vec2(0.0, softOff.y)).rgb
      ) * 0.25;
      float gStr = clamp(uGradeStrength, 0.0, 1.3);
      float nmStr = clamp(uNewMoonStrength, 0.0, 1.0);
      float twStr = clamp(uTwilightStrength, 0.0, 1.0);
      float diffBlend = max(max(clamp(gStr, 0.0, 1.0), nmStr * 0.72), twStr * 0.85);
      vec3 baseCol = mix(t.rgb, softAvg, 0.22 * diffBlend);

      float l = dot(baseCol, vec3(0.2126, 0.7152, 0.0722));

      // Muted filmic desaturation while preserving authentic Pacific Northwest forest greens
      vec3 graded = mix(vec3(l), baseCol, mix(0.93, 0.71, clamp(gStr / 1.15, 0.0, 1.0)));
      float greenness = clamp(baseCol.g - max(baseCol.r, baseCol.b), 0.0, 0.28);
      graded.g += greenness * 0.09 * gStr;

      // Deep cool teal & blue-grey shadow undertone with subtle detail lift (no crushed blacks)
      float shadowMask = smoothstep(0.60, 0.06, l);
      graded += vec3(0.007, 0.010, 0.012) * gStr * smoothstep(0.32, 0.0, l);
      graded += vec3(-0.021, 0.004, 0.025) * gStr * shadowMask;

      // Soft highlight roll-off & cool diffused upper midtones
      graded = graded / (1.0 + max(vec3(0.0), graded - 0.64) * 0.42);
      float upperMidMask = smoothstep(0.28, 0.65, l) * smoothstep(0.94, 0.68, l);
      graded += vec3(-0.008, 0.002, 0.011) * gStr * upperMidMask;

      // Balanced soft cinematic contrast
      vec3 softCurve = graded * graded * (3.0 - 2.0 * clamp(graded, 0.0, 1.0));
      graded = mix(graded, clamp(softCurve, 0.0, 1.0), 0.16 * clamp(gStr, 0.0, 1.15));

      // New Moon (2009) warm filmic woodland grade: muted olive-moss greens,
      // warm ochre earth, lifted umber shadows, and soft parchment-amber haze
      if (nmStr > 0.0) {
        vec3 nm = mix(vec3(l), baseCol, 0.82);
        float nmGreen = clamp(baseCol.g - max(baseCol.r, baseCol.b), 0.0, 0.35);
        nm += vec3(0.052, 0.022, -0.044) * nmGreen;
        float nmEarth = clamp(baseCol.r - baseCol.b, 0.0, 0.30);
        nm += vec3(0.028, 0.012, -0.018) * nmEarth;

        float nmShadow = smoothstep(0.54, 0.04, l);
        nm += vec3(0.028, 0.020, 0.012) * smoothstep(0.32, 0.0, l);
        nm += vec3(0.018, 0.008, -0.016) * nmShadow;

        nm = nm / (1.0 + max(vec3(0.0), nm - 0.68) * 0.34);
        float nmHigh = smoothstep(0.24, 0.88, l);
        nm += vec3(0.028, 0.015, -0.018) * nmHigh;

        vec3 nmCurve = nm * nm * (3.0 - 2.0 * clamp(nm, 0.0, 1.0));
        nm = mix(nm, clamp(nmCurve, 0.0, 1.0), 0.12);
        graded = mix(graded, nm, nmStr);
      }

      // Twilight (2008) emerald-cool woodland grade: deep moss & fern greens,
      // cool pine-teal shadows, cooled bark warmth, and luminous seafoam-cyan mist
      if (twStr > 0.0) {
        vec3 tw = mix(vec3(l), baseCol, 0.92);
        float twGreen = clamp(baseCol.g - max(baseCol.r, baseCol.b), 0.0, 0.35);
        tw += vec3(-0.026, 0.074, 0.008) * twGreen;

        float twWarm = clamp(baseCol.r - baseCol.b, 0.0, 0.30);
        tw += vec3(-0.055, 0.008, 0.028) * twWarm;

        float twShadow = smoothstep(0.58, 0.04, l);
        tw *= mix(1.0, 0.88, twShadow * 0.72);
        tw += vec3(0.003, 0.010, 0.011) * smoothstep(0.26, 0.0, l);
        tw += vec3(-0.026, 0.012, 0.024) * twShadow;

        tw = tw / (1.0 + max(vec3(0.0), tw - 0.62) * 0.38);
        float twHigh = smoothstep(0.24, 0.82, l);
        tw += vec3(-0.024, 0.018, 0.026) * twHigh;

        vec3 twCurve = tw * tw * (3.0 - 2.0 * clamp(tw, 0.0, 1.0));
        tw = mix(tw, clamp(twCurve, 0.0, 1.0), 0.22);
        graded = mix(graded, tw, twStr);
      }

      // User Display Settings (strict no-op when at defaults)
      float grainLum = l;
      bool hasDisplayAdj = abs(uDisplayBrightness) > 0.0001
        || abs(uDisplayContrast - 1.0) > 0.0001
        || abs(uDisplaySaturation - 1.0) > 0.0001
        || abs(uDisplayShadows) > 0.0001
        || abs(uDisplayHighlights) > 0.0001;
      if (hasDisplayAdj) {
        vec3 disp = clamp(graded, 0.0, 1.0);
        float dLum = dot(disp, vec3(0.2126, 0.7152, 0.0722));
        float dShadowMask = pow(1.0 - smoothstep(0.0, 0.55, dLum), 1.45);
        float dHighMask = pow(smoothstep(0.45, 1.0, dLum), 1.45);
        if (abs(uDisplayShadows) > 0.0001) {
          disp += uDisplayShadows * dShadowMask * 0.42;
        }
        if (abs(uDisplayHighlights) > 0.0001) {
          disp += uDisplayHighlights * dHighMask * 0.42;
        }
        if (abs(uDisplayBrightness) > 0.0001) {
          disp += uDisplayBrightness * 0.48;
        }
        if (abs(uDisplayContrast - 1.0) > 0.0001) {
          disp = (disp - 0.5) * uDisplayContrast + 0.5;
        }
        if (abs(uDisplaySaturation - 1.0) > 0.0001) {
          float dSatLum = dot(clamp(disp, 0.0, 1.0), vec3(0.2126, 0.7152, 0.0722));
          disp = mix(vec3(dSatLum), disp, uDisplaySaturation);
        }
        graded = clamp(disp, 0.0, 1.0);
        grainLum = dot(graded, vec3(0.2126, 0.7152, 0.0722));
      }

      // Restrained 35mm film grain
      float n = (rand(vUv + fract(uTime)) - 0.5) * uGrainAmount * (1.0 - grainLum * 0.7);
      gl_FragColor = vec4(clamp(graded + n, 0.0, 1.0), t.a);
    }`
};
