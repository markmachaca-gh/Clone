function showLogo(img) {
  if (!img.naturalWidth) return;
  img.hidden = false;
  img.nextElementSibling.hidden = true;
}

document.addEventListener('load', (event) => {
  if (event.target instanceof HTMLImageElement && event.target.classList.contains('brand-logo')) showLogo(event.target);
}, true);

document.querySelectorAll('img.brand-logo').forEach((img) => {
  if (img.complete) showLogo(img);
});
