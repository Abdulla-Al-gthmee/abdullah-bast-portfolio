let runtimePromise;
const root = new URL(".", import.meta.url);
const vendor = new URL("vendor/", root);
const revision = new URL(import.meta.url).search;

function runtime() {
  if (!runtimePromise) {
    runtimePromise = (async () => {
      const [{ default: ort }, response] = await Promise.all([
        import("./vendor/ort.wasm.min.mjs"),
        fetch(new URL("model/materials-config.json" + revision, root))
      ]);
      if (!response.ok) throw new Error("Model configuration is unavailable");
      const config = await response.json();
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.wasmPaths = vendor.href;
      const model = new URL("model/farz-materials.onnx" + revision, root);
      const session = await ort.InferenceSession.create(model.href, { executionProviders: ["wasm"] });
      return { ort, config, session };
    })().catch(error => {
      runtimePromise = undefined;
      throw error;
    });
  }
  return runtimePromise;
}

export function summarize(probabilities, inScope, config) {
  const [first, second] = config.labels
    .map((label, index) => ({ label, probability: probabilities[index] }))
    .sort((a, b) => b.probability - a.probability);
  const score = first.probability * inScope;
  const gap = (first.probability - second.probability) * inScope;
  const threshold = config.thresholds?.[first.label] ?? config.threshold;
  const accepted = score >= threshold && gap >= config.margin;
  const candidate = score >= .35 && first.probability >= .50 ? first.label : null;
  return { label: accepted ? first.label : null, candidate, score, accepted };
}

export async function classifyImage(image) {
  const { ort, config, session } = await runtime();
  const size = config.input_size;
  const pixels = document.createElement("canvas");
  pixels.width = size;
  pixels.height = size;
  const context = pixels.getContext("2d", { willReadFrequently: true, alpha: false });
  context.imageSmoothingQuality = "high";
  context.fillStyle = "#fff";
  context.fillRect(0, 0, size, size);
  context.drawImage(image, 0, 0, size, size);
  const data = context.getImageData(0, 0, size, size).data;
  const planeSize = size * size;
  const input = new Float32Array(3 * planeSize);
  for (let channel = 0; channel < 3; channel++) {
    for (let pixel = 0; pixel < planeSize; pixel++) {
      input[channel * planeSize + pixel] = (data[pixel * 4 + channel] / 255 - config.mean[channel]) / config.std[channel];
    }
  }
  const tensor = new ort.Tensor("float32", input, [1, 3, size, size]);
  const { material_probabilities: probabilities, in_scope: inScope } = await session.run({ image: tensor });
  return summarize(probabilities.data, inScope.data[0], config);
}
