const THREE = window.THREE;

export const GodRaysShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uSunScreenPos: { value: new THREE.Vector2(0.5, 0.8) },
    uExposure: { value: 0.06 },
    uCameraNear: { value: 0.1 },
    uCameraFar: { value: 56.0 }
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    #include <packing>
    uniform sampler2D tDiffuse; uniform sampler2D tDepth;
    uniform vec2 uSunScreenPos; uniform float uExposure;
    uniform float uCameraNear; uniform float uCameraFar;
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
      vec3 tint = vec3(0.80, 0.89, 0.89);
      gl_FragColor = vec4(base.rgb + rays * mask * uExposure * tint, base.a);
    }`
};

export const FilmGrainShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrainAmount: { value: 0.014 },
    uGradeStrength: { value: 1.15 }
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uGrainAmount; uniform float uGradeStrength; varying vec2 vUv;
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
      vec3 baseCol = mix(t.rgb, softAvg, 0.22 * clamp(gStr, 0.0, 1.0));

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

      // Restrained 35mm film grain
      float n = (rand(vUv + fract(uTime)) - 0.5) * uGrainAmount * (1.0 - l * 0.7);
      gl_FragColor = vec4(clamp(graded + n, 0.0, 1.0), t.a);
    }`
};
