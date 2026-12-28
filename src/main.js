import { STEPS } from "./content.js";
import { FRAGMENT_SHADER, VERTEX_SHADER } from "./shaders.js";

const PARAM_DEFAULTS = {
  spectral: 0,
  solid: 0,
  glass: 0,
  audioWeight: 0,
  amp: 0.67,
  speed: 3.1,
  lorentz: 8,
  soft: 4,
  thickness: 3,
  scale: 0.62,
  visibleWidth: 1.2,
  freq: 1.55,
  chroma: 0.2,
  hue: 0,
  channels: 4,
  fill: 0.04,
  edge: 0.58,
  orbW: 0.25,
  orbH: 0.19,
  shape: 2.6,
  refraction: 0.09,
  refractionDepth: 0.2,
  gloss: 4,
  edgeGlow: 0,
  specular: 0,
  glassOpacity: 0,
  outerGlow: 1,
  caustic: 0.72,
  audioSensitivity: 0.54,
  audioSpeed: 1.64,
  audioAmp: 0.25,
  audioDensity: -0.18,
  audioDispersion: 0.36,
  breathing: 1,
  dynamicContrast: 2.1,
  reactionSpeed: 0.29,
  audioWidth: -0.05,
  audioTaper: -0.39,
  ribbonHeight: 1.1,
  coreGlow: 1,
  halo: 1,
  saturation: 0.95,
};

const UNIFORMS = {
  spectral: "u_spectral",
  solid: "u_solid",
  glass: "u_glass",
  audioWeight: "u_audioWeight",
  amp: "u_amp",
  speed: "u_speed",
  lorentz: "u_lorentz",
  soft: "u_soft",
  thickness: "u_thickness",
  scale: "u_scale",
  visibleWidth: "u_visibleWidth",
  freq: "u_freq",
  channels: "u_channels",
  chroma: "u_chroma",
  hue: "u_hue",
  fill: "u_fill",
  edge: "u_edge",
  orbW: "u_orbW",
  orbH: "u_orbH",
  shape: "u_shape",
  refraction: "u_refraction",
  refractionDepth: "u_refractionDepth",
  gloss: "u_gloss",
  edgeGlow: "u_edgeGlow",
  specular: "u_specular",
  glassOpacity: "u_glassOpacity",
  outerGlow: "u_outerGlow",
  caustic: "u_caustic",
  audioSpeed: "u_audioSpeed",
  audioAmp: "u_audioAmp",
  audioDensity: "u_audioDensity",
  audioDispersion: "u_audioDispersion",
  breathing: "u_breathing",
  dynamicContrast: "u_dynamicContrast",
  audioWidth: "u_audioWidth",
  audioTaper: "u_audioTaper",
  ribbonHeight: "u_ribbonHeight",
  coreGlow: "u_coreGlow",
  halo: "u_halo",
  saturation: "u_saturation",
};

const clamp = (value, minimum = 0, maximum = 1) =>
  Math.min(maximum, Math.max(minimum, value));

const smoothstep = (edge0, edge1, value) => {
  const progress = clamp((value - edge0) / (edge1 - edge0));
  return progress * progress * (3 - 2 * progress);
};

const easeToward = (current, target, rate, deltaSeconds) =>
  current + (target - current) * (1 - Math.exp(-rate * deltaSeconds));

const $ = (selector) => document.querySelector(selector);

class SiriRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "high-performance",
    });

    if (!this.gl) {
      throw new Error("WebGL 2 不可用");
    }

    this.gl = this.gl;
    this.program = this.createProgram();
    this.uniformLocations = {};
    this.current = { ...PARAM_DEFAULTS };
    this.target = { ...PARAM_DEFAULTS };
    this.time = 0;
    this.calmMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.timeScale = this.calmMotion ? 0.28 : 1;
    this.lastFrameTime = performance.now();
    this.resizeObserver = new ResizeObserver(() => this.resize());

    this.initializeGeometry();
    this.cacheUniforms();
    this.resizeObserver.observe(canvas);
    this.resize();

    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      window.dispatchEvent(
        new CustomEvent("siri-renderer-error", {
          detail: "图形上下文已暂停，正在等待恢复。",
        }),
      );
    });

    canvas.addEventListener("webglcontextrestored", () => {
      this.program = this.createProgram();
      this.initializeGeometry();
      this.cacheUniforms();
      window.dispatchEvent(new CustomEvent("siri-renderer-ready"));
    });
  }

  compileShader(type, source) {
    const gl = this.gl;
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader) || "未知着色器错误";
      gl.deleteShader(shader);
      throw new Error(message);
    }
    return shader;
  }

  createProgram() {
    const gl = this.gl;
    const vertex = this.compileShader(gl.VERTEX_SHADER, VERTEX_SHADER);
    const fragment = this.compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const message = gl.getProgramInfoLog(program) || "未知程序链接错误";
      gl.deleteProgram(program);
      throw new Error(message);
    }

    return program;
  }

  initializeGeometry() {
    const gl = this.gl;
    this.vertexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vertexBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );

    const positionLocation = gl.getAttribLocation(this.program, "a_position");
    gl.enableVertexAttribArray(positionLocation);
    gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);
  }

  cacheUniforms() {
    const gl = this.gl;
    const names = [
      "u_res",
      "u_time",
      "u_audio",
      "u_bands",
      ...Object.values(UNIFORMS),
    ];
    for (const name of names) {
      this.uniformLocations[name] = gl.getUniformLocation(this.program, name);
    }
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.6);
    const width = Math.max(1, Math.round(rect.width * pixelRatio));
    const height = Math.max(1, Math.round(rect.height * pixelRatio));
    if (this.canvas.width === width && this.canvas.height === height) {
      return;
    }
    this.canvas.width = width;
    this.canvas.height = height;
    this.gl.viewport(0, 0, width, height);
  }

  setTarget(values, immediate = false) {
    Object.assign(this.target, values);
    if (immediate) {
      Object.assign(this.current, this.target);
    }
  }

  mergeTarget(values) {
    Object.assign(this.target, values);
  }

  render(audioSignal) {
    const gl = this.gl;
    const now = performance.now();
    const deltaSeconds = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;
    this.time += deltaSeconds * this.timeScale;

    const smoothingRate = this.calmMotion ? 12 : 8.5;
    for (const key of Object.keys(PARAM_DEFAULTS)) {
      this.current[key] = easeToward(
        this.current[key],
        this.target[key],
        smoothingRate,
        deltaSeconds,
      );
    }

    gl.useProgram(this.program);
    gl.uniform2f(this.uniformLocations.u_res, this.canvas.width, this.canvas.height);
    gl.uniform1f(this.uniformLocations.u_time, this.time);
    gl.uniform1f(this.uniformLocations.u_audio, audioSignal.level);
    gl.uniform4f(
      this.uniformLocations.u_bands,
      audioSignal.bands[0],
      audioSignal.bands[1],
      audioSignal.bands[2],
      audioSignal.bands[3],
    );

    for (const [key, uniformName] of Object.entries(UNIFORMS)) {
      gl.uniform1f(this.uniformLocations[uniformName], this.current[key]);
    }

    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
}

class VoiceInput {
  constructor() {
    this.active = false;
    this.context = null;
    this.analyser = null;
    this.stream = null;
    this.timeData = null;
    this.frequencyData = null;
    this.level = 0;
    this.bands = [0, 0, 0, 0];
  }

  async enable() {
    if (this.active) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("当前浏览器不支持麦克风输入");
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) {
      stream.getTracks().forEach((track) => track.stop());
      throw new Error("当前浏览器不支持音频分析");
    }

    const context = new AudioContextClass();
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    analyser.minDecibels = -92;
    analyser.maxDecibels = -18;
    analyser.smoothingTimeConstant = 0.72;
    const source = context.createMediaStreamSource(stream);
    source.connect(analyser);

    this.stream = stream;
    this.context = context;
    this.analyser = analyser;
    this.timeData = new Float32Array(analyser.fftSize);
    this.frequencyData = new Float32Array(analyser.frequencyBinCount);
    this.active = true;
    this.level = 0;
    this.bands = [0, 0, 0, 0];

    if (context.state === "suspended") {
      await context.resume();
    }
  }

  async disable() {
    this.active = false;
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    if (this.context) {
      try {
        await this.context.close();
      } catch {
        // The context may already be closed by the browser.
      }
      this.context = null;
    }
    this.analyser = null;
  }

  sample(deltaSeconds, sensitivity, reactionSpeed) {
    const reaction = clamp(reactionSpeed, 0.05, 1);
    const releaseRate = 1.3 + reaction * 9.8;
    const attackRate = 6.5 + reaction * 39.0;
    if (!this.active || !this.analyser || !this.context) {
      this.level = easeToward(this.level, 0, releaseRate, deltaSeconds);
      this.bands = this.bands.map((band) => easeToward(band, 0, releaseRate, deltaSeconds));
      return {
        level: this.level,
        bands: this.bands,
      };
    }

    this.analyser.getFloatTimeDomainData(this.timeData);
    let sumSquares = 0;
    for (let index = 0; index < this.timeData.length; index += 1) {
      const sample = this.timeData[index];
      sumSquares += sample * sample;
    }
    const rms = Math.sqrt(sumSquares / this.timeData.length);
    const gain = clamp(0.55 + sensitivity * 1.65, 0.45, 2.45);
    const rawLevel = clamp((rms - 0.012) * 5.2, 0, 1) * gain;
    this.level = easeToward(
      this.level,
      clamp(rawLevel),
      rawLevel > this.level ? attackRate : releaseRate,
      deltaSeconds,
    );

    this.analyser.getFloatFrequencyData(this.frequencyData);
    const sampleRate = this.context.sampleRate;
    const binWidth = sampleRate / this.analyser.fftSize;
    const ranges = [
      [80, 260],
      [260, 700],
      [700, 1650],
      [1650, 4200],
    ];

    this.bands = ranges.map(([low, high], index) => {
      const firstBin = Math.max(1, Math.floor(low / binWidth));
      const lastBin = Math.min(
        this.frequencyData.length - 1,
        Math.ceil(high / binWidth),
      );
      let sum = 0;
      let count = 0;
      for (let bin = firstBin; bin <= lastBin; bin += 1) {
        const decibels = this.frequencyData[bin];
        sum += clamp((decibels + 86) / 62, 0, 1);
        count += 1;
      }
      const target = count > 0 ? clamp((sum / count) * (0.72 + this.level * 0.75)) : 0;
      return easeToward(
        this.bands[index],
        target,
        target > this.bands[index] ? attackRate * 0.82 : releaseRate * 1.08,
        deltaSeconds,
      );
    });

    return {
      level: this.level,
      bands: this.bands,
    };
  }
}

class ScriptPlayer {
  constructor({ onLine, onStop, onStepComplete }) {
    this.onLine = onLine;
    this.onStop = onStop;
    this.onStepComplete = onStepComplete;
    this.playing = false;
    this.speaking = false;
    this.stepIndex = 0;
    this.lineIndex = 0;
    this.advanceTimer = 0;
    this.safetyTimer = 0;
    this.voices = [];
    this.supported = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

    if (this.supported) {
      const loadVoices = () => {
        this.voices = window.speechSynthesis.getVoices();
      };
      loadVoices();
      window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
    }
  }

  start(stepIndex, lineIndex = 0) {
    this.cancelTimers();
    this.playing = true;
    this.stepIndex = stepIndex;
    this.lineIndex = lineIndex;
    this.speaking = false;
    this.speakCurrentLine();
  }

  stop({ silent = false } = {}) {
    if (!this.playing && !this.speaking) return;
    this.playing = false;
    this.speaking = false;
    this.cancelTimers();
    if (this.supported) {
      window.speechSynthesis.cancel();
    }
    if (!silent) {
      this.onStop();
    }
  }

  cancelTimers() {
    window.clearTimeout(this.advanceTimer);
    window.clearTimeout(this.safetyTimer);
  }

  chooseVoice(speaker) {
    if (!this.voices.length && this.supported) {
      this.voices = window.speechSynthesis.getVoices();
    }
    const chineseVoices = this.voices.filter((voice) =>
      /^zh([-_]|$)/i.test(voice.lang || ""),
    );
    const preferred =
      chineseVoices.find((voice) => /tingting|ting-ting|xiaoxiao|meijia/i.test(voice.name)) ||
      chineseVoices[0] ||
      this.voices.find((voice) => /chinese|中文|普通话/i.test(voice.name || voice.lang || ""));
    if (!preferred) return null;
    if (speaker === "GPT") {
      return chineseVoices.find((voice) => voice !== preferred) || preferred;
    }
    return preferred;
  }

  speakCurrentLine() {
    if (!this.playing) return;
    const step = STEPS[this.stepIndex];
    const line = step.script[this.lineIndex];
    if (!line) {
      this.finishStep();
      return;
    }

    this.onLine(line, this.stepIndex, this.lineIndex);
    this.speaking = true;

    const estimatedDuration = clamp(
      line.text.length * (line.speaker === "GPT" ? 148 : 158) + 1000,
      2200,
      16000,
    );

    if (this.supported) {
      const utterance = new SpeechSynthesisUtterance(line.text);
      utterance.lang = "zh-CN";
      utterance.rate = line.speaker === "GPT" ? 1.03 : 1.08;
      utterance.pitch = line.speaker === "GPT" ? 0.82 : 1.04;
      utterance.volume = 1;
      const voice = this.chooseVoice(line.speaker);
      if (voice) utterance.voice = voice;
      utterance.onend = () => this.completeLine();
      utterance.onerror = () => this.completeLine();
      window.speechSynthesis.speak(utterance);
    }

    this.safetyTimer = window.setTimeout(
      () => this.completeLine(),
      this.supported ? estimatedDuration + 2600 : estimatedDuration,
    );
  }

  completeLine() {
    if (!this.playing) return;
    window.clearTimeout(this.safetyTimer);
    if (!this.speaking) return;
    this.speaking = false;
    this.advanceTimer = window.setTimeout(() => {
      if (!this.playing) return;
      this.lineIndex += 1;
      this.speakCurrentLine();
    }, 280);
  }

  finishStep() {
    const nextStep = this.stepIndex + 1;
    if (nextStep >= STEPS.length) {
      this.stop();
      return;
    }
    this.stepIndex = nextStep;
    this.lineIndex = 0;
    this.onStepComplete(nextStep);
    this.speakCurrentLine();
  }

  getLevel(timeSeconds) {
    if (!this.playing || !this.speaking) return 0;
    const phrase =
      clamp(0.34 + 0.34 * Math.sin(timeSeconds * 3.7 + 0.4) + 0.26 * Math.sin(timeSeconds * 1.9 + 1.7));
    const syllable =
      0.48 + 0.34 * Math.sin(timeSeconds * 10.8) + 0.18 * Math.sin(timeSeconds * 21.4 + 1.1);
    const gate = smoothstep(0.14, 0.72, phrase * 0.72 + syllable * 0.42);
    return clamp(gate * (0.34 + phrase * 0.58) + 0.045);
  }

  getBands(timeSeconds) {
    const level = this.getLevel(timeSeconds);
    return [
      level * (0.64 + 0.30 * Math.sin(timeSeconds * 4.1 + 0.2)),
      level * (0.72 + 0.26 * Math.sin(timeSeconds * 5.6 + 1.4)),
      level * (0.60 + 0.34 * Math.sin(timeSeconds * 6.8 + 2.6)),
      level * (0.52 + 0.38 * Math.sin(timeSeconds * 8.3 + 4.1)),
    ].map((value) => clamp(value));
  }
}

const dom = {
  canvas: $("#gl-canvas"),
  app: $("#app"),
  voiceState: $("#voice-state"),
  voiceStateLabel: $("#voice-state-label"),
  panelScroll: $("#panel-scroll"),
  stepEyebrow: $("#step-eyebrow"),
  stepTitle: $("#step-title"),
  stepEn: $("#step-en"),
  stepDescription: $("#step-description"),
  stepFormula: $("#step-formula"),
  controls: $("#controls"),
  resetButton: $("#reset-button"),
  prevStep: $("#prev-step"),
  nextStep: $("#next-step"),
  stepDots: $("#step-dots"),
  micButton: $("#mic-button"),
  micButtonLabel: $("#mic-button-label"),
  scriptButton: $("#script-button"),
  scriptButtonLabel: $("#script-button-label"),
  scriptCaption: $("#script-caption"),
  scriptSpeaker: $("#script-speaker"),
  scriptText: $("#script-text"),
};

const controlValues = Object.fromEntries(
  STEPS.map((step) => [
    step.id,
    Object.fromEntries(step.controls.map((control) => [control.id, control.value])),
  ]),
);

let renderer;
let microphoneActive = false;
let microphoneEnabledDuringStep = false;
let currentStepIndex = 0;
let lastVoiceError = "";
const voiceInput = new VoiceInput();

function targetForStep(step) {
  return {
    ...PARAM_DEFAULTS,
    ...step.base,
    ...controlValues[step.id],
  };
}

function formatValue(control, value) {
  if (Number.isInteger(control.step)) {
    return String(Math.round(value));
  }
  return Number(value).toFixed(2);
}

function updateRangeFill(input, control) {
  const progress = ((Number(input.value) - control.min) / (control.max - control.min)) * 100;
  input.style.setProperty("--fill", `${clamp(progress, 0, 100)}%`);
}

function createMicrophoneControl() {
  const wrapper = document.createElement("div");
  wrapper.className = "microphone-control";

  const copy = document.createElement("div");
  copy.className = "microphone-copy";
  copy.innerHTML = `
    <span class="microphone-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <path d="M12 15.5a3.5 3.5 0 0 0 3.5-3.5V6a3.5 3.5 0 1 0-7 0v6a3.5 3.5 0 0 0 3.5 3.5Zm-6-3.5a6 6 0 0 0 12 0M12 18v3m-4 0h8" />
      </svg>
    </span>
    <span>
      <span class="microphone-title">麦克风输入</span>
      <span class="microphone-helper">允许捕获声音进行交互</span>
    </span>
  `;
  const textElement = copy.querySelector("span:last-child");
  textElement.style.display = "flex";
  textElement.style.flexDirection = "column";
  textElement.querySelector(".microphone-title").style.display = "block";
  textElement.querySelector(".microphone-helper").style.display = "block";

  const toggle = document.createElement("button");
  toggle.className = "switch";
  toggle.type = "button";
  toggle.id = "microphone-switch";
  toggle.setAttribute("role", "switch");
  toggle.setAttribute("aria-label", "麦克风输入");
  toggle.setAttribute("aria-checked", String(microphoneActive));

  wrapper.append(copy, toggle);
  toggle.addEventListener("click", () => {
    if (microphoneActive) {
      disableMicrophone();
    } else {
      enableMicrophone();
    }
  });
  return wrapper;
}

function renderControls(step) {
  dom.controls.replaceChildren();

  if (step.hasMicrophone) {
    dom.controls.append(createMicrophoneControl());
  }

  for (const control of step.controls) {
    const row = document.createElement("div");
    row.className = "control";

    const head = document.createElement("div");
    head.className = "control-head";

    const label = document.createElement("label");
    label.className = "control-label";
    label.htmlFor = `control-${step.id}-${control.id}`;
    label.textContent = control.label;

    const value = document.createElement("output");
    value.className = "control-value";
    value.htmlFor = label.htmlFor;
    value.textContent = formatValue(control, controlValues[step.id][control.id]);

    const input = document.createElement("input");
    input.id = label.htmlFor;
    input.type = "range";
    input.min = String(control.min);
    input.max = String(control.max);
    input.step = String(control.step);
    input.value = String(controlValues[step.id][control.id]);
    input.setAttribute("aria-label", control.label);
    input.setAttribute("aria-valuetext", value.textContent);
    updateRangeFill(input, control);

    const helper = document.createElement("p");
    helper.className = "control-helper";
    helper.textContent = control.helper;

    input.addEventListener("input", () => {
      const nextValue = Number(input.value);
      controlValues[step.id][control.id] = nextValue;
      value.textContent = formatValue(control, nextValue);
      input.setAttribute("aria-valuetext", value.textContent);
      updateRangeFill(input, control);
      renderer.mergeTarget({ [control.id]: nextValue });
    });

    head.append(label, value);
    row.append(head, input, helper);
    dom.controls.append(row);
  }
}

function renderStepDots() {
  dom.stepDots.replaceChildren();
  STEPS.forEach((step, index) => {
    const dot = document.createElement("button");
    dot.type = "button";
    dot.className = "step-dot";
    dot.setAttribute("role", "tab");
    dot.setAttribute("aria-label", `第 ${index + 1} 步：${step.title}`);
    dot.setAttribute("aria-selected", String(index === currentStepIndex));
    dot.addEventListener("click", () => selectStep(index));
    dom.stepDots.append(dot);
  });
}

function renderStep(index, { fromScript = false, immediate = false } = {}) {
  if (!fromScript) {
    scriptPlayer.stop();
  }

  currentStepIndex = index;
  const step = STEPS[index];
  dom.stepEyebrow.textContent = step.eyebrow;
  dom.stepTitle.textContent = step.title;
  dom.stepEn.textContent = step.en;
  dom.stepDescription.textContent = step.description;
  dom.stepFormula.textContent = step.formula;
  dom.prevStep.disabled = index === 0;
  dom.nextStep.disabled = index === STEPS.length - 1;
  dom.app.dataset.step = step.id;
  const url = new URL(window.location.href);
  url.searchParams.set("step", String(index + 1));
  window.history.replaceState(null, "", url);

  renderControls(step);
  renderStepDots();
  dom.panelScroll.scrollTop = 0;
  renderer.setTarget(targetForStep(step), immediate);
  syncVoiceUI();
}

function selectStep(index, options = {}) {
  if (index < 0 || index >= STEPS.length) return;
  renderStep(index, options);
}

function resetCurrentStep() {
  const step = STEPS[currentStepIndex];
  controlValues[step.id] = Object.fromEntries(
    step.controls.map((control) => [control.id, control.value]),
  );
  renderStep(currentStepIndex, { immediate: false });
}

function syncVoiceUI() {
  const scriptRunning = scriptPlayer.playing;
  const step = STEPS[currentStepIndex];

  let mode = "idle";
  let stateLabel = "静默待机";
  if (microphoneActive) {
    mode = "listening";
    stateLabel = "正在聆听";
  } else if (scriptRunning) {
    mode = "script";
    stateLabel = "文案演示中";
  } else if (lastVoiceError) {
    mode = "error";
    stateLabel = lastVoiceError;
  }

  dom.voiceState.dataset.mode = mode;
  dom.voiceStateLabel.textContent = stateLabel;

  const micEngaged = microphoneActive && step.hasMicrophone;
  dom.micButton.classList.toggle("is-active", micEngaged);
  dom.micButton.setAttribute("aria-pressed", String(micEngaged));
  dom.micButtonLabel.textContent = micEngaged
    ? "正在聆听"
    : microphoneActive
      ? "麦克风已开启"
      : "开启麦克风";

  dom.scriptButton.classList.toggle("is-active", scriptRunning);
  dom.scriptButton.setAttribute("aria-pressed", String(scriptRunning));
  dom.scriptButtonLabel.textContent = scriptRunning ? "停止脚本文案" : "播放脚本文案";

  const microphoneSwitch = $("#microphone-switch");
  if (microphoneSwitch) {
    microphoneSwitch.setAttribute("aria-checked", String(microphoneActive));
  }
}

async function enableMicrophone() {
  lastVoiceError = "";
  scriptPlayer.stop();

  if (currentStepIndex !== STEPS.length - 1) {
    selectStep(STEPS.length - 1, { immediate: false });
  }

  try {
    await voiceInput.enable();
    microphoneActive = true;
    microphoneEnabledDuringStep = true;
  } catch (error) {
    microphoneActive = false;
    const denied = error?.name === "NotAllowedError" || error?.name === "SecurityError";
    lastVoiceError = denied ? "未获得麦克风权限" : "麦克风暂不可用";
    dom.voiceStateLabel.textContent = lastVoiceError;
    dom.voiceState.dataset.mode = "error";
  }

  syncVoiceUI();
}

async function disableMicrophone() {
  microphoneActive = false;
  microphoneEnabledDuringStep = false;
  await voiceInput.disable();
  syncVoiceUI();
}

function showScriptLine(line) {
  dom.scriptSpeaker.textContent = line.speaker;
  dom.scriptText.textContent = line.text;
  dom.scriptCaption.hidden = false;
}

function hideScriptCaption() {
  dom.scriptCaption.hidden = true;
}

function handleScriptStepComplete(nextStepIndex) {
  renderStep(nextStepIndex, { fromScript: true, immediate: false });
}

const scriptPlayer = new ScriptPlayer({
  onLine: showScriptLine,
  onStop: () => {
    hideScriptCaption();
    syncVoiceUI();
  },
  onStepComplete: handleScriptStepComplete,
});

async function toggleScriptPlayback() {
  if (scriptPlayer.playing) {
    scriptPlayer.stop();
    return;
  }

  if (microphoneActive) {
    await disableMicrophone();
  }
  lastVoiceError = "";
  renderStep(currentStepIndex, { fromScript: true, immediate: false });
  scriptPlayer.start(currentStepIndex, 0);
  syncVoiceUI();
}

async function toggleMicrophoneFromDock() {
  if (microphoneActive) {
    await disableMicrophone();
    return;
  }
  await enableMicrophone();
}

function bindGlobalControls() {
  dom.prevStep.addEventListener("click", () => selectStep(currentStepIndex - 1));
  dom.nextStep.addEventListener("click", () => selectStep(currentStepIndex + 1));
  dom.resetButton.addEventListener("click", resetCurrentStep);
  dom.micButton.addEventListener("click", toggleMicrophoneFromDock);
  dom.scriptButton.addEventListener("click", toggleScriptPlayback);

  window.addEventListener("keydown", (event) => {
    if (event.target instanceof HTMLInputElement) return;
    if (event.key === "ArrowLeft") selectStep(currentStepIndex - 1);
    if (event.key === "ArrowRight") selectStep(currentStepIndex + 1);
    if (event.key === " " && event.target instanceof HTMLButtonElement) return;
    if (event.code === "Space") {
      event.preventDefault();
      toggleMicrophoneFromDock();
    }
  });

  window.addEventListener("siri-renderer-error", (event) => {
    lastVoiceError = event.detail;
    dom.voiceState.dataset.mode = "error";
    dom.voiceStateLabel.textContent = event.detail;
  });

  window.addEventListener("siri-renderer-ready", () => {
    renderer.resize();
    renderer.setTarget(targetForStep(STEPS[currentStepIndex]), true);
    lastVoiceError = "";
    syncVoiceUI();
  });
}

function startAnimationLoop() {
  let previousTime = performance.now();
  let smoothedScriptLevel = 0;
  let smoothedScriptBands = [0, 0, 0, 0];
  const frame = (now) => {
    const deltaSeconds = Math.min(0.05, Math.max(0.001, (now - previousTime) / 1000));
    previousTime = now;
    const timeSeconds = now / 1000;

    const sensitivity = renderer.current.audioSensitivity;
    const reaction = clamp(renderer.current.reactionSpeed, 0.05, 1);
    const microphoneSignal = voiceInput.sample(deltaSeconds, sensitivity, reaction);

    const attackRate = 6.5 + reaction * 39;
    const releaseRate = 1.3 + reaction * 9.8;
    const scriptTarget = scriptPlayer.playing ? scriptPlayer.getLevel(timeSeconds) : 0;
    const scriptBandTargets = scriptPlayer.playing ? scriptPlayer.getBands(timeSeconds) : [0, 0, 0, 0];
    smoothedScriptLevel = easeToward(
      smoothedScriptLevel,
      scriptTarget,
      scriptTarget > smoothedScriptLevel ? attackRate : releaseRate,
      deltaSeconds,
    );
    smoothedScriptBands = smoothedScriptBands.map((band, index) =>
      easeToward(
        band,
        scriptBandTargets[index],
        scriptBandTargets[index] > band ? attackRate * 0.9 : releaseRate * 1.05,
        deltaSeconds,
      ),
    );

    let signal = microphoneSignal;
    if (smoothedScriptLevel > microphoneSignal.level) {
      signal = {
        level: smoothedScriptLevel,
        bands: smoothedScriptBands.map((band, index) =>
          Math.max(band, microphoneSignal.bands[index] * 0.15),
        ),
      };
    }

    renderer.render(signal);
    window.requestAnimationFrame(frame);
  };
  window.requestAnimationFrame(frame);
}

function initialize() {
  try {
    renderer = new SiriRenderer(dom.canvas);
  } catch (error) {
    console.error(error);
    dom.voiceState.dataset.mode = "error";
    dom.voiceStateLabel.textContent = "当前浏览器无法启动 WebGL 2";
    return;
  }

  bindGlobalControls();
  const requestedStep = Number(new URLSearchParams(window.location.search).get("step"));
  const initialStep = Number.isFinite(requestedStep)
    ? clamp(Math.round(requestedStep) - 1, 0, STEPS.length - 1)
    : 0;
  renderStep(initialStep, { immediate: true });
  startAnimationLoop();
}

initialize();
