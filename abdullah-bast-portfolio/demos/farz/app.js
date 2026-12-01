import { classifyImage } from "./classifier.js?v=materials-3";

const paths = {
  brand: '<path d="M3 8V5a2 2 0 0 1 2-2h3m8 0h3a2 2 0 0 1 2 2v3m0 8v3a2 2 0 0 1-2 2h-3m-8 0H5a2 2 0 0 1-2-2v-3"/><path d="M8 16c1-6 5-8 9-8-1 6-4 9-9 8Zm0 0 5-4"/>',
  camera: '<path d="M13.997 4a2 2 0 0 1 1.76 1.05l.48.9A2 2 0 0 0 18 7h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h2a2 2 0 0 0 1.76-1.05l.48-.9A2 2 0 0 1 10 4z"/><circle cx="12" cy="13" r="3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4m14-7-5-5-5 5m5-5v12"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>',
  scan: '<path d="M4 7V5a1 1 0 0 1 1-1h2m10 0h2a1 1 0 0 1 1 1v2m0 10v2a1 1 0 0 1-1 1h-2m-10 0H5a1 1 0 0 1-1-1v-2m0-5h16"/>',
  "scan-image": '<path d="M4 7V5a1 1 0 0 1 1-1h2m10 0h2a1 1 0 0 1 1 1v2m0 10v2a1 1 0 0 1-1 1h-2m-10 0H5a1 1 0 0 1-1-1v-2m4-3 2-2 2 2 2-3 2 3"/><circle cx="9.5" cy="9" r=".7"/>',
  cpu: '<rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6" rx=".5"/><path d="M9 2v3m6-3v3m-6 14v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3"/>',
  shield: '<path d="M12 22c4-2 8-5 8-10V5l-8-3-8 3v7c0 5 4 8 8 10Z"/><path d="m9 12 2 2 4-4"/>',
  metal: '<rect x="6" y="4" width="12" height="16" rx="2"/><path d="M6 7h12M6 17h12m-9-7h6m-6 3h4"/>',
  plastic: '<path d="M9 3h6v3H9zM10 6v2l-3 3v8a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-8l-3-3V6m-7 7h10m-10 4h10"/>',
  glass: '<path d="M5 5h14l-2 14H7L5 5Zm1 4h12M9 12l.5 4"/>',
  paper: '<path d="M6 3h8l4 4v14H6V3Zm8 0v5h4M9 12h6m-6 4h6"/>',
  trash: '<path d="M4 7h16m-11 0V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  alert: '<path d="M10.3 4.5 2.8 17.8A1.5 1.5 0 0 0 4.1 20h15.8a1.5 1.5 0 0 0 1.3-2.2L13.7 4.5a2 2 0 0 0-3.4 0ZM12 9v4m0 3h.01"/>'
};

function renderIcons(scope = document) {
  for (const element of scope.querySelectorAll("[data-icon]")) {
    const path = paths[element.dataset.icon];
    if (!path) continue;
    element.setAttribute("aria-hidden", "true");
    element.innerHTML = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" focusable="false">' + path + "</svg>";
  }
}
renderIcons();

const byId = id => document.getElementById(id);
const fileInput = byId("file-input");
const dropZone = byId("drop-zone");
const dropButton = byId("drop-button");
const preview = byId("preview-image");
const removeImage = byId("remove-image");
const fileLabel = byId("file-label");
const uploadError = byId("upload-error");
const resultStatus = byId("result-status");
const cameraDialog = byId("camera-dialog");
const cameraVideo = byId("camera-video");
const cameraMessage = byId("camera-message");
const captureImage = byId("capture-image");
const samples = [...document.querySelectorAll("[data-sample]")];
const bins = [...document.querySelectorAll("[data-bin]")];

const materialInfo = {
  metal: { title: "معدن", bin: "حاوية المعدن", tip: "إذا كانت القطعة عبوة معدنية، أفرغها قبل الفرز." },
  plastic: { title: "بلاستيك", bin: "حاوية البلاستيك", tip: "أفرغ العبوة وتحقّق من قبول نوع البلاستيك لدى خدمة التدوير المحلية." },
  glass: { title: "زجاج", bin: "حاوية الزجاج", tip: "اسأل خدمة الفرز المحلية عن طريقة التعامل مع الزجاج المكسور." },
  paper: { title: "ورق", bin: "حاوية الورق", tip: "ضع الورق في الحاوية إذا كان جافًا وخاليًا من بقايا الطعام." }
};
const acceptedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
let imageSequence = 0;
let objectUrl;
let stream;
let cameraSequence = 0;
let binTimer;

function showError(message = "") {
  uploadError.textContent = message;
  uploadError.hidden = !message;
}

function showStatus(title, text, icon = "scan-image") {
  resultStatus.innerHTML = '<div class="result-empty"><span class="' + (icon === "busy" ? "spinner" : "empty-icon") + '"></span><strong></strong><p></p></div>';
  if (icon !== "busy") resultStatus.querySelector("span").dataset.icon = icon;
  resultStatus.querySelector("strong").textContent = title;
  resultStatus.querySelector("p").textContent = text;
  renderIcons(resultStatus);
}

function setBins(label) {
  clearTimeout(binTimer);
  for (const bin of bins) {
    const open = bin.dataset.bin === label;
    bin.classList.toggle("is-open", open);
    bin.querySelector("small").textContent = open ? "مفتوحة" : "مغلقة";
  }
  if (label) binTimer = setTimeout(() => setBins(), 7000);
}

function renderResult(result) {
  if (!result.accepted) {
    const likely = result.candidate && materialInfo[result.candidate].title;
    const title = likely ? `الاحتمال الأقرب ${likely}` : "لم يتضح نوع المادة";
    const tip = result.candidate === "plastic" || result.candidate === "glass"
      ? "صوّر العبوة من الجانب بحيث تظهر الحواف والقاعدة. تبقى الحاويات مغلقة."
      : "قرّب الكاميرا وصوّر قطعة واحدة بإضاءة أوضح. تبقى الحاويات مغلقة.";
    showStatus(title, tip, "alert");
    return;
  }
  const info = materialInfo[result.label];
  const percent = Math.round(result.score * 100);
  resultStatus.innerHTML = '<div class="result-filled"><div class="result-title"><span></span><div><strong></strong><p></p></div></div><div class="confidence-line"><span>ثقة النموذج في التصنيف</span><bdi></bdi></div><div class="progress" aria-hidden="true"><i></i></div><p class="result-tip"></p></div>';
  resultStatus.firstElementChild.classList.add(result.label);
  resultStatus.querySelector(".result-title > span").dataset.icon = result.label;
  resultStatus.querySelector("strong").textContent = info.title;
  resultStatus.querySelector(".result-title p").textContent = info.bin;
  resultStatus.querySelector("bdi").textContent = percent + "%";
  resultStatus.querySelector(".progress").style.setProperty("--score", percent + "%");
  resultStatus.querySelector(".result-tip").textContent = info.tip;
  renderIcons(resultStatus);
  setBins(result.label);
}

function beginImage(key) {
  showError();
  setBins();
  for (const button of samples) button.setAttribute("aria-pressed", String(button.dataset.sample === key));
  showStatus("جارٍ تحليل الصورة…", "قد يستغرق تجهيز النموذج بضع ثوانٍ في أول استخدام.", "busy");
  return ++imageSequence;
}

function unsetPreview() {
  preview.removeAttribute("src");
  preview.hidden = true;
  dropButton.hidden = false;
  removeImage.hidden = true;
  fileLabel.hidden = true;
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = undefined;
}

async function loadImage(url, name, sequence, isObjectUrl = false) {
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    if (isObjectUrl) URL.revokeObjectURL(url);
    if (sequence === imageSequence) {
      unsetPreview();
      showStatus("تعذّر قراءة الصورة", "اختر صورة أخرى بصيغة JPG أو PNG أو WebP.", "alert");
    }
    return;
  }
  if (sequence !== imageSequence) {
    if (isObjectUrl) URL.revokeObjectURL(url);
    return;
  }
  unsetPreview();
  if (isObjectUrl) objectUrl = url;
  preview.src = url;
  preview.hidden = false;
  dropButton.hidden = true;
  removeImage.hidden = false;
  fileLabel.textContent = name;
  fileLabel.hidden = false;
  try {
    const result = await classifyImage(image);
    if (sequence === imageSequence) renderResult(result);
  } catch (error) {
    if (sequence !== imageSequence) return;
    console.error("Classification error", error);
    showStatus("تعذّر تشغيل التحليل", "أعد اختيار الصورة للمحاولة مرة أخرى.", "alert");
  }
}

function handleFile(file) {
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    showError("حجم الصورة أكبر من 10 ميغابايت. اختر صورة أصغر.");
    return;
  }
  if (!acceptedTypes.has(file.type) && (file.type || !/\.(jpe?g|png|webp)$/i.test(file.name))) {
    showError("صيغة الصورة غير مدعومة. اختر JPG أو PNG أو WebP.");
    return;
  }
  const sequence = beginImage();
  loadImage(URL.createObjectURL(file), file.name, sequence, true);
}

dropButton.addEventListener("click", () => fileInput.click());
byId("upload-button").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => {
  const [file] = fileInput.files;
  fileInput.value = "";
  handleFile(file);
});
removeImage.addEventListener("click", () => {
  imageSequence++;
  for (const button of samples) button.setAttribute("aria-pressed", "false");
  unsetPreview();
  showError();
  setBins();
  showStatus("بانتظار صورة", "ستظهر نتيجة التحليل هنا.");
  dropButton.focus();
});
dropZone.addEventListener("dragover", event => {
  event.preventDefault();
  event.dataTransfer.dropEffect = "copy";
  dropZone.classList.add("is-dragging");
});
dropZone.addEventListener("dragleave", event => {
  if (!dropZone.contains(event.relatedTarget)) dropZone.classList.remove("is-dragging");
});
dropZone.addEventListener("drop", event => {
  event.preventDefault();
  dropZone.classList.remove("is-dragging");
  handleFile(event.dataTransfer.files[0]);
});
for (const sample of samples) {
  sample.setAttribute("aria-pressed", "false");
  sample.addEventListener("click", () => {
    const sequence = beginImage(sample.dataset.sample);
    resultStatus.scrollIntoView({ block: "nearest" });
    loadImage(sample.querySelector("img").src, sample.textContent.trim(), sequence);
  });
}

function stopCamera() {
  cameraSequence++;
  stream?.getTracks().forEach(track => track.stop());
  stream = undefined;
  cameraVideo.srcObject = null;
  cameraVideo.classList.remove("is-ready");
  cameraMessage.hidden = false;
  captureImage.disabled = true;
}

async function openCamera() {
  showError();
  const request = ++cameraSequence;
  cameraMessage.textContent = "بانتظار إذن الكاميرا…";
  cameraDialog.showModal();
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera API unavailable");
    const newStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    if (request !== cameraSequence || !cameraDialog.open) {
      newStream.getTracks().forEach(track => track.stop());
      return;
    }
    stream = newStream;
    cameraVideo.srcObject = stream;
    await cameraVideo.play();
    if (request !== cameraSequence || !cameraDialog.open) return;
    cameraVideo.classList.add("is-ready");
    cameraMessage.hidden = true;
    captureImage.disabled = false;
  } catch (error) {
    if (request !== cameraSequence || !cameraDialog.open) return;
    stopCamera();
    cameraMessage.textContent = error.name === "NotAllowedError"
      ? "اسمح للمتصفح باستخدام الكاميرا وأعد المحاولة، أو ارفع صورة من جهازك."
      : "تعذّر فتح الكاميرا. تحقّق من اتصالها أو ارفع صورة من جهازك.";
  }
}

byId("camera-button").addEventListener("click", openCamera);
byId("close-camera").addEventListener("click", () => cameraDialog.close());
cameraDialog.addEventListener("close", stopCamera);
captureImage.addEventListener("click", () => {
  if (!cameraVideo.videoWidth || !cameraVideo.videoHeight) return;
  captureImage.disabled = true;
  const canvas = document.createElement("canvas");
  const scale = Math.min(1280 / cameraVideo.videoWidth, 1);
  canvas.width = Math.round(cameraVideo.videoWidth * scale);
  canvas.height = Math.round(cameraVideo.videoHeight * scale);
  canvas.getContext("2d").drawImage(cameraVideo, 0, 0, canvas.width, canvas.height);
  canvas.toBlob(blob => {
    if (!cameraDialog.open) return;
    if (!blob) {
      cameraDialog.close();
      showError("تعذّر التقاط الصورة. جرّب مرة أخرى.");
      return;
    }
    cameraDialog.close();
    const sequence = beginImage();
    loadImage(URL.createObjectURL(blob), "صورة من الكاميرا", sequence, true);
  }, "image/jpeg", .92);
});

const navLinks = [...document.querySelectorAll("nav a")];
function highlightNav() {
  const target = location.hash || "#classify";
  for (const link of navLinks) {
    const match = link.hash === target;
    link.classList.toggle("nav-current", match);
    if (match) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}
window.addEventListener("hashchange", highlightNav);
highlightNav();
