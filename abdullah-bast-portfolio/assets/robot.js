// Reuse the interactive Spline scene from the supplied template.
const robot = document.querySelector('.robot-3d');
const artwork = robot.parentElement;
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');

if (!motionPreference.matches) {
  robot.addEventListener('load-complete', () => artwork.classList.add('scene-ready'));
  robot.addEventListener('unload', () => artwork.classList.remove('scene-ready'));

  import('https://unpkg.com/@splinetool/viewer@1.12.69/build/spline-viewer.js').catch(() => {
    // The fallback image stays visible if the viewer cannot be loaded.
  });
}
