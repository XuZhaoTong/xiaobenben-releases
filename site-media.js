(() => {
  const dialog = document.querySelector("[data-media-dialog]");
  if (!dialog || typeof dialog.showModal !== "function") return;

  const image = dialog.querySelector("img");
  const caption = dialog.querySelector("figcaption");
  const close = dialog.querySelector("[data-media-close]");

  const hide = () => {
    dialog.close();
    image.removeAttribute("src");
  };

  document.querySelectorAll("[data-media-src]").forEach((trigger) => {
    trigger.addEventListener("click", () => {
      image.src = trigger.dataset.mediaSrc;
      image.alt = trigger.dataset.mediaAlt || "";
      caption.textContent = trigger.dataset.mediaCaption || "";
      dialog.showModal();
    });
  });

  close.addEventListener("click", hide);
  dialog.addEventListener("click", (event) => {
    const rect = dialog.getBoundingClientRect();
    const outside = event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
    if (outside) hide();
  });
})();
