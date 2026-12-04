const THREE = window.THREE;

export const GodRaysShader = {
  uniforms: {
    tDiffuse: { value: null },
    tDepth: { value: null },
    uSunScreenPos: { value: new THREE.Vector2(0.5, 0.8) },
    uExposure: { value: 0.28 },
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
      float mask = smoothstep(18.0, 40.0, linearDepth);
      vec3 rays = vec3(0.0);
      const int SAMPLES = 24;
      for(int i=0; i<SAMPLES; i++){
        float t = float(i)/float(SAMPLES);
        vec2 offset = (vUv - uSunScreenPos) * t * 0.38;
        rays += texture2D(tDiffuse, vUv - offset).rgb * (1.0 - t);
      }
      rays /= float(SAMPLES);
      vec3 tint = vec3(1.0, 0.88, 0.68);
      gl_FragColor = vec4(base.rgb + rays * mask * uExposure * tint, base.a);
    }`
};

export const FilmGrainShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrainAmount: { value: 0.016 }
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uGrainAmount; varying vec2 vUv;
    float rand(vec2 c){ return fract(sin(dot(c.xy,vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec4 t=texture2D(tDiffuse,vUv);
      float l=dot(t.rgb,vec3(0.299,0.587,0.114));
      vec3 g=mix(vec3(l),t.rgb,0.92);
      vec3 shadowTint = vec3(-0.018, 0.008, 0.028);
      vec3 highlightTint = vec3(0.026, 0.008, -0.016);
      g += mix(shadowTint, highlightTint, smoothstep(0.2, 0.7, l));
      float n=(rand(vUv+fract(uTime))-0.5)*uGrainAmount*(1.0-l*0.8);
      gl_FragColor=vec4(g+n,t.a);
    }`
};
