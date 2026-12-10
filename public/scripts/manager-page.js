import firebasejson from "./firebaseconfig.json" with { type: "json" };
import { initializeApp } from "https://www.gstatic.com/firebasejs/9.19.1/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signOut,
} from "https://www.gstatic.com/firebasejs/9.19.1/firebase-auth.js";

const auth = getAuth(initializeApp(firebasejson));
// Resolves once Firebase restores the session signed in on manager-login.html.
const userReady = new Promise((resolve) => {
  const stop = onAuthStateChanged(auth, (user) => {
    stop();
    resolve(user);
  });
});

// Manager actions send the Firebase ID token; the server checks it (requireManager).
const managerFetch = async (url, method, body) => {
  try {
    const user = await userReady;
    const response = await fetch(url, {
      method: method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${await user.getIdToken()}`,
      },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    console.log(data);
    if (data.status === 401) alert("אין לך הרשאת מנהל");
    else if (data.status >= 400 && data.message) alert(data.message);
    getShows();
  } catch (error) {
    console.log(error);
  }
};

const getShows = async () => {
  try {
    const response = await fetch("/getallshows");
    const data = await response.json();
    console.log(data);
    const shows = data.shows;
    console.log(shows);
    const showList = document.querySelector("tbody");
    showList.innerHTML = "";
    if (shows.length === 0) {
      showList.innerHTML = "<tr><td colspan='7'>No shows available</td></tr>";
    } else {
      shows.forEach((show) => {
        displayShow(show);
        setupEventListenersForShow(show);
      });
    }
  } catch (error) {
    console.log(error);
  }
};

window.addEventListener("DOMContentLoaded", () => {
  getShows();
});

const displayShow = (show) => {
  console.log(show);
  const showList = document.querySelector("tbody");
  console.log(showList);
  const showRow = document.createElement("tr");

  showRow.innerHTML = `
<th scope="row">${show.name}</th>
<td>${show.date}</td>
<td>${show.desc}</td>
<td>
<button
  type="button"
  class="btn btn-primary"
  data-bs-toggle="modal"
  data-bs-target="#updateShowModal"
  id="updateBtn-${show.name}"
>
  Update
</button>
</td>
<td>
<button
  type="button"
  class="btn btn-danger"
  data-bs-toggle="modal"
  data-bs-target="#deleteShowModal"
  id="deleteBtn-${show.name}"
>
  Delete
</button>
</td>
`;

  showList.appendChild(showRow);
};

const setupEventListenersForShow = (show) => {
  const deleteBtn = document.getElementById(`deleteBtn-${show.name}`);
  deleteBtn.addEventListener("click", () => {
    const deleteShowButtonsure = document.getElementById(
      "deleteShowButtonsure"
    );
    // onclick (not addEventListener) so opening the modal for another show replaces the handler
    deleteShowButtonsure.onclick = async () => {
      await deleteShow(show);

      // Close the modal
      const deleteShowModalElement = document.getElementById("deleteShowModal");
      const deleteShowModal = bootstrap.Modal.getInstance(deleteShowModalElement);
      deleteShowModal.hide();
    };
  });

  const updateBtn = document.getElementById(`updateBtn-${show.name}`);
  updateBtn.addEventListener("click", () => {
    // Start from the current values, so changing only the description keeps name and date.
    document.getElementById("updateshowName").value = show.name;
    document.getElementById("updateshowDate").value = show.date.split(".").reverse().join("-"); // DD.MM.YYYY -> YYYY-MM-DD
    document.getElementById("updateshowDescription").value = show.desc || "";
    const updateShowButton = document.getElementById("updateShowButton");
    // onclick (not addEventListener) so opening the modal for another show replaces the handler
    updateShowButton.onclick = async () => {
      const oldshow = show;
      console.log(oldshow);
      const updatedShow = {
        name: document.getElementById("updateshowName").value,
        date: document.getElementById("updateshowDate").value,
        desc: document.getElementById("updateshowDescription").value,
      };
      console.log(updatedShow);
      await updateShow(oldshow, updatedShow);

      const updateShowModalElement = document.getElementById("updateShowModal");
      const updateShowModal = bootstrap.Modal.getInstance(
        updateShowModalElement
      );
      updateShowModal.hide();
    };
  });
};
const updateShow = (oldshow, updatedShow) =>
  managerFetch("/updateshow", "PATCH", { oldshow: oldshow, updatedshow: updatedShow });

const deleteShow = (show) => managerFetch("/deleteshow", "DELETE", show);

const createShow = (show) => managerFetch("/createshow", "POST", show);
//handle it with the button in the modal
const createShowButton = document.getElementById("createShowButton");
createShowButton.addEventListener(
  "click",
  async function createShowAndCloseModal() {
    const show = {
      showName: document.getElementById("createshowName111").value,
      date: document.getElementById("createshowDate").value,
      desc: document.getElementById("createshowDescription").value,
    };
    console.log("after click");
    console.log(show);
    await createShow(show);

    // Close the modal
    const createShowModalElement = document.getElementById("createShowModal");
    const createShowModal = bootstrap.Modal.getInstance(createShowModalElement);
    createShowModal.hide();
  }
);
userReady.then((user) => {
  if (!user || !localStorage.getItem("user")) {
    localStorage.removeItem("user");
    window.location.href = "manager-login.html";
  }
});

document.getElementById("logout").addEventListener("click", async () => {
  localStorage.removeItem("user");
  await signOut(auth);
  window.location.href = "manager-login.html";
});
