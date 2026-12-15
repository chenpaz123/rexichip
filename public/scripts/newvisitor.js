import { getShows } from "./getshows.js";

document.addEventListener("DOMContentLoaded", function () {
  getShows();
});

const onFormSubmit = async () => {
  document.getElementById("loading-modal").style.display = "block";
  console.log("in onFormSubmit");
  console.log(document.getElementById("show-list").value);
  var show = document.getElementById("show-list").value;
  var chipnum = document.getElementById("chipnum").value;
  var brucelladate = document.getElementById("brucelladate").value;
  const file = document.getElementById("file").files[0];
  let image;
  try {
    image = await getimagedata(file);
  } catch (error) {
    console.log(error);
    hideLoadingModal();
    // e.g. a HEIC photo on a browser that can't decode it: say how to fix it, not "no image"
    showLoadingModal(file ? "לא הצלחנו לקרוא את התמונה. שמרו אותה כ-JPG ונסו שוב" : "אין תמונה");
    return;
  }
  await sendData(show, chipnum, fixdate(brucelladate), image);
};
document.getElementById("button1").addEventListener("click", onFormSubmit);

function fixdate(date) {
  const [year, month, day] = date.split("-");
  date = `${day}/${month}/${year}`;
  console.log(date);
  return date;
}

const sendData = async (show, chipnum, brucelladate, image) => {
  const showdate = extractDate(show);
  try {
    console.log("in try");

    const res = await fetch("/visitordata", {
      method: "POST",
      body: JSON.stringify({
        showdate: showdate,
        image: image,
        chipnum: chipnum,
        show: show,
        brucelladate: brucelladate,
      }),
      headers: {
        "Content-Type": "application/json",
      },
    });
    console.log("after fetch");
    const data = await res.json();
    console.log("after json");
    console.log(data);

    switch (data["status"]) {
      // 201: the server already checked the typed date and chip and saved the Brucella date.
      case 201:
        hideLoadingModal();
        showLoadingModal("ברוצלה נוספה בהצלחה");
        break;

      case 408:
        hideLoadingModal();
        showLoadingModal("התאריך שהוזן לא תואם לאישור");
        break;

      case 401:
        hideLoadingModal();
        showLoadingModal("אין מספר שבב");
        break;

      case 402:
        hideLoadingModal();
        showLoadingModal("ברוצלה לא בתוקף");
        break;

      case 403:
        hideLoadingModal();
        showLoadingModal("אין תאריך ברוצלה");
        break;

      case 405:
        hideLoadingModal();
        showLoadingModal("אין תמונה");
        break;

      case 406:
        hideLoadingModal();
        showLoadingModal("מספר שבב לא תואם");
        break;
      case 407:
        hideLoadingModal();
        showLoadingModal("ברוצלה לא שלילית");
        break;

      default:
        hideLoadingModal();
        showLoadingModal("שגיאה בהוספת ברוצלה");
        break;
    }
  } catch (error) {
    console.log("in catch");
    console.log(error);
    showLoadingModal(`brucella not added because of error: ${error}`);
  }
};

// shortcut: Vercel caps request bodies at ~4.5 MB; the 2000 px / 0.85 JPEG resize keeps typical photos well under it, but a huge image could still exceed it. Upgrade to a signed-URL or blob upload if that happens.
const MAX_SIDE = 2000;
const getimagedata = async (file) => {
  if (!file || !file.type.startsWith("image/")) throw new Error("not an image");
  let img;
  if (window.createImageBitmap) {
    img = await createImageBitmap(file); // applies EXIF rotation by default
  } else {
    const objectUrl = URL.createObjectURL(file);
    try {
      img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("image failed to load"));
        el.src = objectUrl;
      });
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height)); // never upscale
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
  canvas.height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; // JPEG has no alpha: transparent PNGs would turn black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  if (img.close) img.close();
  const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  return dataUrl.length > 4_200_000 ? canvas.toDataURL("image/jpeg", 0.6) : dataUrl; // stay under Vercel's ~4.5 MB body cap
};

const extractDate = (str) => {
  return str.split("-")[1].trim();
};

const showLoadingModal = (message) => {
  const loadingModal = document.getElementById("loading-modal");
  const loadingMessage = document.getElementById("loadingMessage");
  loadingMessage.textContent = message;
  const circle = document.getElementById("circle");
  const closeButton = document.getElementById("closeButton");
  circle.style.display = "none";
  closeButton.style.display = "block"; // Show the close button
  loadingModal.classList.add("show");
  loadingModal.style.display = "block";
};

const hideLoadingModal = () => {
  const loadingModal = document.getElementById("loading-modal");
  loadingModal.classList.remove("show");
  loadingModal.style.display = "none";
};

document.getElementById("closeButton").addEventListener("click", () => {
  hideLoadingModal();
  location.reload();
});
